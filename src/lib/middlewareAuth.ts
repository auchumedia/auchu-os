// ══════════════════════════════════════════════════════════════════════════════
// Logique d'authentification de src/middleware.ts, extraite pour être
// testable sans mocker Next.js ou Supabase (cf. scripts/test-middleware-auth.mts).
//
// Correctif de l'incident de prod du 2026-12-10 : supabase.auth.getUser()
// sans plafond dans le middleware a rendu TOUTE l'app inaccessible (y
// compris /auth/login) quand Supabase Auth est devenu lent ou en erreur
// réseau (526). gotrue-js ne lance pas d'exception dans ce cas : quand la
// session doit être rafraîchie, _refreshAccessToken() retente avec un
// backoff exponentiel qui peut courir jusqu'à 30s (AUTO_REFRESH_TICK_
// DURATION_MS, @supabase/auth-js) avant de se résoudre — ce qui dépasse la
// limite de 25s du runtime Edge et tue la fonction avant toute réponse.
// ══════════════════════════════════════════════════════════════════════════════

import { isAuthSessionMissingError } from '@supabase/supabase-js'

// ── Classification de route ──────────────────────────────────────────────────
// Reprend exactement les règles historiques de middleware.ts (routes
// publiques, auth, portail client, invitations) — aucun changement de
// comportement ici, seulement extrait pour être testable isolément.
export interface RouteFlags {
  isAuthRoute: boolean
  isPublicRoute: boolean
  isPortalRoute: boolean
  isInviteRoute: boolean
  isCallbackRoute: boolean
  hasAuthError: boolean
  isProtectedRoute: boolean
}

export function classifyRoute(pathname: string, hasAuthError: boolean): RouteFlags {
  const isAuthRoute = pathname.startsWith('/auth')
  const isPublicRoute = pathname === '/'
    || pathname === '/confidentialite'
    || pathname === '/conditions'
  const isPortalRoute = pathname.startsWith('/portail') || pathname.startsWith('/api/portail')
  const isInviteRoute = pathname.startsWith('/invite') || pathname.startsWith('/api/invitations')
  const isCallbackRoute = pathname.startsWith('/auth/callback')
  const isProtectedRoute = !isAuthRoute && !isPublicRoute && !isPortalRoute && !isInviteRoute

  return { isAuthRoute, isPublicRoute, isPortalRoute, isInviteRoute, isCallbackRoute, hasAuthError, isProtectedRoute }
}

// ── Décision d'accès ──────────────────────────────────────────────────────────
export type AuthOutcome =
  | { type: 'next' }
  | { type: 'redirect'; pathname: string }
  | { type: 'service_unavailable' }

// authFailed = la vérification de session a échoué ou dépassé son délai
// (incident réseau/SSL côté Supabase Auth) — à distinguer d'une absence de
// session normale (visiteur non connecté, cas quotidien). Sur une route
// protégée, un échec de vérification ferme l'accès (fail closed : jamais de
// passage sans vérification réelle). Les routes publiques, /auth/login, le
// portail client et les invitations ne dépendent jamais de ce check pour
// s'afficher — un incident Supabase ne doit jamais les bloquer, seulement
// faire échouer la soumission du formulaire le cas échéant.
export function decideAuthOutcome(
  user: { id: string } | null,
  authFailed: boolean,
  route: RouteFlags,
): AuthOutcome {
  if (authFailed) {
    return route.isProtectedRoute ? { type: 'service_unavailable' } : { type: 'next' }
  }

  if (!user && route.isProtectedRoute) {
    return { type: 'redirect', pathname: '/auth/login' }
  }

  // Ne pas rediriger les routes /auth/callback — elles doivent s'exécuter même
  // si l'utilisateur a déjà une session (ex: clic sur lien de confirmation email).
  //
  // Ne pas rediriger /auth/login?error=... vers /dashboard — c'est exactement
  // le cas d'un compte authentifié mais sans organisation/membership
  // (dashboard/layout.tsx, getOrgContext cas 3) qu'on vient de renvoyer vers
  // le login : sans cette exemption, cette règle le bouncerait aussitôt vers
  // /dashboard, qui le renverrait à nouveau ici → boucle infinie. La page de
  // connexion déconnecte ce compte côté navigateur dès qu'elle voit ce
  // paramètre, donc la session ne reste jamais "coincée" côté client.
  if (user && route.isAuthRoute && !route.isCallbackRoute && !route.hasAuthError) {
    return { type: 'redirect', pathname: '/dashboard' }
  }

  return { type: 'next' }
}

// ── Appel borné à supabase.auth.getUser() ─────────────────────────────────────
// Deux filets combinés :
//   1) le fetch personnalisé donné au client Supabase (createTimeoutFetch
//      ci-dessous) coupe chaque requête HTTP individuelle via
//      AbortSignal.timeout ;
//   2) ce budget global empêche les retries internes de gotrue-js (backoff
//      exponentiel pouvant courir jusqu'à 30s, voir _refreshAccessToken dans
//      @supabase/auth-js) de s'additionner et d'approcher les 25s de la
//      limite du runtime Edge.
// Prend un callback générique (pas le client Supabase) pour rester testable
// sans réseau ni mock de fetch.
//
// Une AuthSessionMissingError (aucune session — visiteur non connecté) est
// un résultat NORMAL, pas un échec : elle ne doit jamais déclencher le
// fail-closed, sinon chaque visiteur anonyme recevrait un 503 au lieu d'être
// redirigé vers /auth/login.
export async function getUserWithDeadline<T>(
  getUser: () => Promise<{ data: { user: T | null }; error: unknown }>,
  timeoutMs: number,
): Promise<{ user: T | null; authFailed: boolean }> {
  let timer: ReturnType<typeof setTimeout> | undefined

  const timeout = new Promise<'timeout'>(resolve => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs)
  })

  try {
    const result = await Promise.race([getUser(), timeout])
    if (result === 'timeout') return { user: null, authFailed: true }

    const { data, error } = result
    if (error) {
      if (isAuthSessionMissingError(error)) return { user: null, authFailed: false }
      return { user: null, authFailed: true }
    }
    return { user: data.user, authFailed: false }
  } catch {
    return { user: null, authFailed: true }
  } finally {
    clearTimeout(timer)
  }
}

// ── fetch personnalisé pour le client Supabase du middleware ─────────────────
// AbortSignal.timeout(ms) doit être explicitement branché sur l'appel réseau
// (passé dans les options de fetch) — un AbortController/signal créé mais
// jamais passé à l'appel ne coupe rien. C'est cette fonction, fournie via
// `global.fetch` au client Supabase, qui garantit que chaque tentative HTTP
// (y compris celles retentées en interne par gotrue-js) est réellement
// interrompue après timeoutMs plutôt que de pendre indéfiniment.
export function createTimeoutFetch(timeoutMs: number): typeof fetch {
  return (input: RequestInfo | URL, init?: RequestInit) =>
    fetch(input, { ...init, signal: AbortSignal.timeout(timeoutMs) })
}

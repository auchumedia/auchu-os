// ══════════════════════════════════════════════════════════════════════════════
// Test local de src/lib/middlewareAuth.ts — la logique d'auth de
// src/middleware.ts, extraite pour être testable sans Next.js ni réseau vers
// Supabase. Lancer : node scripts/test-middleware-auth.mts
// (ou npm run test:middleware-auth)
//
// Couvre le correctif de l'incident de prod du 2026-12-10 : un appel sans
// plafond à supabase.auth.getUser() dans le middleware a rendu TOUTE l'app
// inaccessible (y compris /auth/login) quand Supabase Auth est devenu lent
// ou en erreur réseau (526, ~25-30s de retries internes chez gotrue-js,
// au-delà de la limite de 25s du runtime Edge).
//
// Vérifie : succès, timeout, erreur réseau → les routes protégées ne
// laissent JAMAIS passer sans vérification réelle (503 fail-closed), tandis
// que /auth/login, les pages publiques, le portail client et les
// invitations s'affichent toujours, même pendant une panne Supabase Auth.
// Vérifie aussi que AbortSignal.timeout est réellement branché sur l'appel
// réseau (pas seulement créé sans effet) en interrompant une vraie requête
// vers un serveur local qui ne répond jamais.
// ══════════════════════════════════════════════════════════════════════════════

import http from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  classifyRoute, decideAuthOutcome, getUserWithDeadline, createTimeoutFetch,
} from '../src/lib/middlewareAuth.ts'

let failures = 0

function assert(cond: boolean, label: string) {
  if (cond) {
    console.log(`  ✓ ${label}`)
  } else {
    console.log(`  ✗ ${label}`)
    failures++
  }
}

type GetUserResult = { data: { user: { id: string } | null }; error: unknown }
type GetUser = () => Promise<GetUserResult>

function ok(id = 'u1'): GetUser {
  return () => Promise.resolve({ data: { user: { id } }, error: null })
}
// Cas normal du quotidien : visiteur sans cookie de session — ce n'est PAS
// une panne et ne doit jamais déclencher le fail-closed.
function sessionMissing(): GetUser {
  return () => Promise.resolve({
    data: { user: null },
    error: { __isAuthError: true, name: 'AuthSessionMissingError', status: 400 },
  })
}
function retryableError(): GetUser {
  return () => Promise.resolve({
    data: { user: null },
    error: { __isAuthError: true, name: 'AuthRetryableFetchError', status: 526 },
  })
}
function networkError(): GetUser {
  return () => Promise.reject(new Error('fetch failed'))
}
// Simule Supabase Auth qui ne répond jamais (incident réel du 2026-12-10).
function hangs(): GetUser {
  return () => new Promise(() => {})
}

async function simulate(pathname: string, hasAuthError: boolean, getUser: GetUser, timeoutMs = 150) {
  const route = classifyRoute(pathname, hasAuthError)
  const { user, authFailed } = await getUserWithDeadline(getUser, timeoutMs)
  return decideAuthOutcome(user, authFailed, route)
}

async function testAbortActuallyWired() {
  const server = http.createServer(() => { /* ne répond jamais */ })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()))
  const { port } = server.address() as AddressInfo

  const timeoutMs = 300
  const fetchWithTimeout = createTimeoutFetch(timeoutMs)
  const start = Date.now()
  let outcome: 'aborted' | 'succeeded' | 'guard_fired' = 'succeeded'

  try {
    await Promise.race([
      fetchWithTimeout(`http://127.0.0.1:${port}/`),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('guard')), timeoutMs + 2000)
      }),
    ])
  } catch (e) {
    outcome = (e as Error).message === 'guard' ? 'guard_fired' : 'aborted'
  } finally {
    server.close()
  }

  const elapsed = Date.now() - start
  assert(
    outcome === 'aborted',
    "createTimeoutFetch interrompt réellement une requête qui ne répond jamais — AbortSignal.timeout est branché sur l'appel, pas seulement créé sans effet"
  )
  assert(
    elapsed < timeoutMs + 1000,
    `l'interruption survient près du délai configuré (${elapsed}ms pour un timeout de ${timeoutMs}ms), pas après une attente par défaut plus longue`
  )
}

async function main() {
  console.log('Scénario 1 — succès : route protégée + utilisateur authentifié → accès normal')
  {
    const outcome = await simulate('/dashboard', false, ok())
    assert(outcome.type === 'next', '/dashboard avec session valide → next')
  }

  console.log('\nScénario 2 — succès : visiteur anonyme (pas de panne) sur route protégée → redirection login, jamais 503')
  {
    const outcome = await simulate('/dashboard', false, sessionMissing())
    assert(
      outcome.type === 'redirect' && outcome.pathname === '/auth/login',
      "/dashboard sans session (AuthSessionMissingError, cas normal) → redirect /auth/login"
    )
  }

  console.log("\nScénario 3 — timeout Supabase Auth : route protégée → 503, jamais d'accès")
  {
    const start = Date.now()
    const outcome = await simulate('/dashboard', false, hangs(), 150)
    const elapsed = Date.now() - start
    assert(outcome.type === 'service_unavailable', '/dashboard avec Supabase Auth qui ne répond jamais → 503 (fail closed)')
    assert(elapsed < 150 + 500, `le plafond coupe réellement l'attente (${elapsed}ms), ne pend pas indéfiniment`)
  }

  console.log("\nScénario 4 — erreur réseau Supabase Auth (526 ou autre) : route protégée → 503, jamais d'accès")
  {
    const outcome = await simulate('/dashboard', false, retryableError(), 150)
    assert(outcome.type === 'service_unavailable', '/dashboard avec erreur 526 → 503 (fail closed)')
  }
  {
    const outcome = await simulate('/dashboard/clients/123', false, networkError(), 150)
    assert(outcome.type === 'service_unavailable', 'toute route protégée (pas seulement /dashboard) → 503 en cas de panne réseau')
  }

  console.log('\nScénario 4bis — zone /moi (cf. docs/workspaces-plan.md "Option A") : mêmes garanties que /dashboard')
  {
    const outcome = await simulate('/moi', false, ok())
    assert(outcome.type === 'next', '/moi avec session valide → next')
  }
  {
    const outcome = await simulate('/moi', false, sessionMissing())
    assert(
      outcome.type === 'redirect' && outcome.pathname === '/auth/login',
      "/moi sans session (visiteur non authentifié, cas normal) → redirect /auth/login"
    )
  }
  {
    const outcome = await simulate('/moi/mes-taches', false, sessionMissing())
    assert(
      outcome.type === 'redirect' && outcome.pathname === '/auth/login',
      "/moi/mes-taches sans session → redirect /auth/login, jamais d'accès direct à une sous-page de /moi"
    )
  }
  {
    const outcome = await simulate('/moi', false, hangs(), 150)
    assert(outcome.type === 'service_unavailable', '/moi avec Supabase Auth qui ne répond jamais → 503 (fail closed)')
  }
  {
    const outcome = await simulate('/moi/mes-taches', false, retryableError(), 150)
    assert(outcome.type === 'service_unavailable', '/moi/mes-taches avec erreur 526 → 503 (fail closed)')
  }
  {
    const outcome = await simulate('/moi/mes-taches', false, networkError(), 150)
    assert(outcome.type === 'service_unavailable', '/moi/mes-taches avec panne réseau → 503 (fail closed)')
  }

  console.log("\nScénario 5 — /auth/login s'affiche TOUJOURS, même pendant une panne Supabase Auth")
  for (const [label, getUser] of [
    ['timeout', hangs()],
    ['erreur réseau', networkError()],
    ['erreur 526', retryableError()],
    ['succès sans session', sessionMissing()],
  ] as const) {
    const outcome = await simulate('/auth/login', false, getUser, 150)
    assert(outcome.type === 'next', `/auth/login (${label}) → next, la page de connexion se rend toujours`)
  }

  console.log("\nScénario 6 — pages publiques, portail client et invitations jamais bloqués par une panne Supabase Auth")
  for (const pathname of ['/', '/confidentialite', '/conditions', '/portail/abc', '/api/portail/status', '/invite/xyz', '/api/invitations/create']) {
    const outcome = await simulate(pathname, false, hangs(), 150)
    assert(outcome.type === 'next', `${pathname} pendant une panne Supabase Auth → next (jamais bloqué)`)
  }

  console.log("\nScénario 7 — logique existante préservée (exemption ?error=no_access, callback, redirection rôle)")
  {
    const outcome = await simulate('/auth/login', true, ok())
    assert(outcome.type === 'next', "/auth/login?error=... avec utilisateur authentifié → next (pas de boucle de redirection)")
  }
  {
    const outcome = await simulate('/auth/callback', false, ok())
    assert(outcome.type === 'next', '/auth/callback avec utilisateur authentifié → next (jamais redirigé)')
  }
  {
    const outcome = await simulate('/auth/login', false, ok())
    assert(
      outcome.type === 'redirect' && outcome.pathname === '/dashboard',
      '/auth/login avec utilisateur déjà authentifié (hors callback/error) → redirect /dashboard'
    )
  }

  console.log('\nScénario 8 — getUserWithDeadline distingue absence de session (normal) et échec réel')
  {
    const r1 = await getUserWithDeadline(sessionMissing(), 150)
    assert(r1.authFailed === false && r1.user === null, 'AuthSessionMissingError → authFailed=false (résultat normal, pas une panne)')
    const r2 = await getUserWithDeadline(retryableError(), 150)
    assert(r2.authFailed === true && r2.user === null, 'AuthRetryableFetchError (526) → authFailed=true')
    const r3 = await getUserWithDeadline(networkError(), 150)
    assert(r3.authFailed === true && r3.user === null, 'rejet réseau générique → authFailed=true')
    const r4 = await getUserWithDeadline(ok('u42'), 150)
    assert(r4.authFailed === false && r4.user?.id === 'u42', 'succès → authFailed=false, utilisateur retourné')
  }

  console.log("\nScénario 9 — AbortSignal.timeout réellement branché sur l'appel fetch (pas seulement créé)")
  await testAbortActuallyWired()

  console.log(failures === 0 ? '\n✅ Tous les tests passent.' : `\n❌ ${failures} test(s) en échec.`)
  process.exitCode = failures === 0 ? 0 : 1
}

main().catch(e => {
  console.error('Le script de test a planté de façon inattendue —', e)
  process.exitCode = 1
})

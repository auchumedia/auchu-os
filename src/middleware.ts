import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet: { name: string; value: string; options?: any }[]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const isAuthRoute   = request.nextUrl.pathname.startsWith('/auth')
  const isPublicRoute = request.nextUrl.pathname === '/'
    || request.nextUrl.pathname === '/confidentialite'
    || request.nextUrl.pathname === '/conditions'
  // Les routes API consommées anonymement par ces pages publiques doivent être
  // exemptées elles aussi — sinon le middleware les redirige vers /auth/login
  // (307) au lieu de laisser passer la requête, cassant silencieusement le
  // fetch côté client (JSON attendu, HTML de la page de login reçu à la place).
  const isPortalRoute = request.nextUrl.pathname.startsWith('/portail')
    || request.nextUrl.pathname.startsWith('/api/portail')
  const isInviteRoute = request.nextUrl.pathname.startsWith('/invite')
    || request.nextUrl.pathname.startsWith('/api/invitations')

  if (!user && !isAuthRoute && !isPublicRoute && !isPortalRoute && !isInviteRoute) {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/login'
    return NextResponse.redirect(url)
  }

  // Ne pas rediriger les routes /auth/callback — elles doivent s'exécuter même
  // si l'utilisateur a déjà une session (ex: clic sur lien de confirmation email)
  const isCallbackRoute = request.nextUrl.pathname.startsWith('/auth/callback')

  // Ne pas rediriger /auth/login?error=... vers /dashboard — c'est exactement
  // le cas d'un compte authentifié mais sans organisation/membership
  // (dashboard/layout.tsx, getOrgContext cas 3) qu'on vient de renvoyer vers
  // le login : sans cette exemption, cette règle le bouncerait aussitôt vers
  // /dashboard, qui le renverrait à nouveau ici → boucle infinie. La page de
  // connexion déconnecte ce compte côté navigateur dès qu'elle voit ce
  // paramètre, donc la session ne reste jamais "coincée" côté client.
  const hasAuthError = request.nextUrl.searchParams.has('error')

  if (user && isAuthRoute && !isCallbackRoute && !hasAuthError) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}

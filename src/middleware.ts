import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { classifyRoute, decideAuthOutcome, getUserWithDeadline, createTimeoutFetch } from '@/lib/middlewareAuth'

// Budget pour la vérification de session auprès de Supabase Auth — voir
// src/lib/middlewareAuth.ts pour le détail de l'incident que ce plafond
// corrige (panne totale de l'app le 2026-12-10 : un appel sans plafond a
// dépassé la limite de 25s du runtime Edge).
const AUTH_TIMEOUT_MS = 4000

const SERVICE_UNAVAILABLE_HTML = `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Service temporairement indisponible — AuchuOS</title>
  </head>
  <body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0a0a;color:#fff;font-family:system-ui,-apple-system,sans-serif;">
    <div style="text-align:center;padding:2rem;max-width:28rem;">
      <h1 style="font-size:1.25rem;font-weight:600;margin:0 0 0.5rem;">Service temporairement indisponible</h1>
      <p style="color:#999;font-size:0.95rem;margin:0;">Réessaie dans quelques minutes.</p>
    </div>
  </body>
</html>`

// Réponse statique — ne touche jamais Supabase et ne redirige jamais vers
// /auth/login, pour ne pas risquer de boucle si l'incident persiste.
function serviceUnavailableResponse() {
  return new NextResponse(SERVICE_UNAVAILABLE_HTML, {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'retry-after': '30',
    },
  })
}

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: createTimeoutFetch(AUTH_TIMEOUT_MS) },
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

  const hasAuthError = request.nextUrl.searchParams.has('error')
  const route = classifyRoute(request.nextUrl.pathname, hasAuthError)

  const { user, authFailed } = await getUserWithDeadline(
    () => supabase.auth.getUser(),
    AUTH_TIMEOUT_MS
  )

  const outcome = decideAuthOutcome(user, authFailed, route)

  if (outcome.type === 'service_unavailable') {
    return serviceUnavailableResponse()
  }

  if (outcome.type === 'redirect') {
    const url = request.nextUrl.clone()
    url.pathname = outcome.pathname
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}

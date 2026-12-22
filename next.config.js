/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co' },
    ],
  },
  // staleTimes.{dynamic,static} = 0 : désactive le Router Cache CÔTÉ CLIENT
  // de l'App Router pour toutes les routes. Couche DIFFÉRENTE des en-têtes
  // Cache-Control ci-dessous (qui ne gouvernent que le cache HTTP
  // navigateur/CDN) — le Router Cache vit en mémoire dans le routeur client
  // de Next.js et met en cache le payload RSC par URL, PAS par cookie.
  //
  // dynamic seul ne suffisait pas (incident du 2026-12-22) : nos <Link>
  // n'overridant jamais `prefetch`, Next les traite en kind "auto", dont le
  // statut passe par la fenêtre `static` (300s par défaut) avant d'être
  // "stale" plutôt qu'expiré — une entrée "stale" est réutilisée (avec le
  // rendu précédent recopié tel quel, cf. triggerLazyFetchForLeafSegments
  // dans next/dist/client/components/router-reducer/reducers/
  // navigate-reducer.js) plutôt que rejetée. Il fallait zéroer static aussi.
  // Complété par prefetch={false} sur les <Link> vers une page dont le
  // contenu dépend de l'espace actif (Sidebar, BottomNav, ActiveTimerBanner,
  // Bento.tsx — cf. src/lib/nav.ts, WORKSPACE_DEPENDENT_HREFS) : un <Link>
  // persistant (jamais démonté entre deux pages du dashboard) ne se
  // re-prefetch de toute façon jamais après son tout premier prefetch
  // (garde interne à Next, module-level, non réinitialisée par
  // router.refresh()) — le bug ne pouvait donc pas être neutralisé par la
  // seule configuration du Router Cache.
  experimental: {
    staleTimes: { dynamic: 0, static: 0 },
  },
  async headers() {
    return [
      {
        source: '/dashboard/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
          { key: 'Pragma', value: 'no-cache' },
        ],
      },
    ]
  },
}

module.exports = nextConfig

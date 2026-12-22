/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co' },
    ],
  },
  // staleTimes.dynamic = 0 : désactive le Router Cache CÔTÉ CLIENT de l'App
  // Router pour les routes dynamiques (/dashboard et consorts). C'est une
  // couche DIFFÉRENTE des en-têtes Cache-Control ci-dessous (qui ne
  // gouvernent que le cache HTTP navigateur/CDN) — le Router Cache vit en
  // mémoire dans le routeur client de Next.js et met en cache le payload
  // RSC par URL, PAS par cookie. Sans ce réglage, revenir sur /dashboard
  // via un <Link> (nav latérale) ou un prefetch pouvait réutiliser un
  // rendu capturé sous un autre espace (workspace_id) que celui actif,
  // produisant un affichage mélangé (ex. cartes Betrics + dashboard
  // AuchuMedia superposés) — cause racine du bug du 2026-12-22, voir
  // src/lib/workspacesServer.ts pour l'autre moitié du correctif.
  experimental: {
    staleTimes: { dynamic: 0 },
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

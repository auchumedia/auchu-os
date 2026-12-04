import type { MetadataRoute } from 'next'

// Convention Next.js App Router — génère /manifest.webmanifest automatiquement.
// Icônes référencées depuis public/ (icon-192.png, icon-512.png) — distinctes
// de src/app/icon.png (favicon App Router, résolu séparément par Next.js).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'AuchuOS',
    short_name: 'AuchuOS',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#000000',
    theme_color: '#000000',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }
}

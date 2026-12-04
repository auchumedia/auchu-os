import type { Metadata, Viewport } from 'next'
import { Bebas_Neue, DM_Sans } from 'next/font/google'
import '../styles/globals.css'

// Polices du site vitrine AuchuMedia (Nav.js / Home.js) : titres condensés
// majuscules en Bebas Neue, texte courant en DM Sans.
const bebasNeue = Bebas_Neue({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-bebas',
  display: 'swap',
})

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['300', '400', '500', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
})

// AuchuOS est un outil interne (accès strictement par invitation, cf.
// audit inscriptions) — jamais indexé par les moteurs de recherche.
export const metadata: Metadata = {
  title: {
    default: 'AuchuOS',
    template: '%s | AuchuOS',
  },
  description: 'Gérez vos contacts, projets, contenu et équipe avec des agents IA intégrés.',
  robots: { index: false, follow: false },
  // Favicon/icônes résolus automatiquement par convention de fichiers
  // (src/app/favicon.ico, icon.png, apple-icon.png) — pas besoin de les
  // déclarer ici, Next.js génère les balises <link> correspondantes.
}

// viewportFit: 'cover' est requis pour que env(safe-area-inset-bottom) renvoie
// une vraie valeur sur iOS (sinon 0, et le bottom nav se fait manger par la
// home indicator sur iPhone X+).
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="fr" className={`${bebasNeue.variable} ${dmSans.variable}`}>
      <body>{children}</body>
    </html>
  )
}

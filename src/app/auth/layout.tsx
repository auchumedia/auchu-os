// Passthrough — pas de nav/branding partagée ici. /auth/login gère son
// propre habillage plein écran (logo centré, fond bleu de marque) ; les
// autres routes sous /auth (signup → redirect, callback) ne rendent jamais
// de UI visible. Une nav séparée ici entrerait en conflit avec le "plein
// écran" de la page de connexion.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

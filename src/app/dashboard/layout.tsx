import AppShell from '@/components/layout/AppShell'

// Espace de l'agence — coquille partagée avec Perso et Betrics
// (cf. src/components/layout/AppShell.tsx).
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}

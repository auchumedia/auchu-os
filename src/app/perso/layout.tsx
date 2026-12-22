import AppShell from '@/components/layout/AppShell'

// Espace réservé au propriétaire du compte (un membre est renvoyé vers
// /dashboard par AppShell).
export default function Layout({ children }: { children: React.ReactNode }) {
  return <AppShell access="owner">{children}</AppShell>
}

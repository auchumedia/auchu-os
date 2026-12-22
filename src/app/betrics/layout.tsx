import AppShell from '@/components/layout/AppShell'

// Espace Betrics : propriétaire du compte + partenaires invités (qui ne
// voient que cet espace — cf. AppShell et migration 057).
export default function Layout({ children }: { children: React.ReactNode }) {
  return <AppShell access="betrics">{children}</AppShell>
}

import AppShell from '@/components/layout/AppShell'

export default function AgentsLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <div className="max-w-4xl">{children}</div>
    </AppShell>
  )
}

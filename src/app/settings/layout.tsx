import AppShell from '@/components/layout/AppShell'

// Paramètres dans la coquille commune (avant : page sans menu ni en-tête).
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <div className="max-w-4xl">{children}</div>
    </AppShell>
  )
}

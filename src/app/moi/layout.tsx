import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { getOrgContext } from '@/lib/org'
import { resolveWorkspaceZones, resolveHeaderWorkspaces } from '@/lib/workspacesServer'
import { fetchInitialActiveEntry } from '@/lib/timer/fetchInitialActiveEntry'
import DashboardShell from '@/components/layout/DashboardShell'

// Zone /moi = espace personnel (Moi), qui a absorbé Betrics — cf.
// docs/workspaces-plan.md "Option A". Seul le owner peut en avoir un (seul
// rôle pouvant posséder plusieurs espaces, cf. resolveWorkspaceZones,
// src/lib/workspacesServer.ts) : tout autre rôle, ou un owner dont la ligne
// `workspaces` personnelle n'existe pas (encore), est renvoyé vers
// /dashboard plutôt que de voir une zone vide.
export default async function MoiLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/auth/login')

  const ctx = await getOrgContext()
  if (!ctx) redirect('/auth/login?error=no_access')
  if (!ctx.isOwner) redirect('/dashboard')

  const zones = await resolveWorkspaceZones(ctx.userId)
  if (!zones.personal) redirect('/dashboard')

  const initialActiveEntry = await fetchInitialActiveEntry(supabase, ctx.userId)
  const headerWorkspaces = await resolveHeaderWorkspaces(ctx.userId)

  return (
    <DashboardShell
      agencyName={ctx.org?.name || user.user_metadata?.agency_name || 'Mon agence'}
      userName={ctx.userName || user.email || ''}
      role={ctx.role || 'owner'}
      workspaceKind={zones.personal.kind}
      headerWorkspaces={headerWorkspaces}
      showWorkspaceSwitcher
      initialActiveEntry={initialActiveEntry}
      agencyWorkspaceId={zones.agency.id}
    >
      {children}
    </DashboardShell>
  )
}

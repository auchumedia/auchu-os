import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getOrgContext } from '@/lib/org'
import { getBetricsAccess, ensureBetricsWorkspace, fetchWorkspacePeople } from '@/lib/betrics'
import { BETRICS_RESOURCES, type BetricsResource } from '@/lib/betricsResources'

export type BetricsPageData =
  | { status: 'missing_migration' }
  | { status: 'ok'; workspaceId: string; isOwner: boolean }

// Accès pour une page Betrics. Le propriétaire voit son espace créé
// automatiquement au premier passage ; un partenaire passe par son invitation.
export async function loadBetrics(): Promise<BetricsPageData> {
  const access = await getBetricsAccess()
  if (access) return { status: 'ok', workspaceId: access.workspaceId, isOwner: access.isOwner }

  const ctx = await getOrgContext()
  if (!ctx?.isOwner) redirect('/dashboard')
  const ws = await ensureBetricsWorkspace()
  if (ws && 'error' in ws) return { status: 'missing_migration' }
  if (!ws) redirect('/perso')
  return { status: 'ok', workspaceId: ws.id, isOwner: true }
}

export async function fetchRows(resource: BetricsResource, workspaceId: string) {
  const cfg = BETRICS_RESOURCES[resource]
  const supabase = await createClient()
  const { data } = await supabase.from(cfg.table).select('*')
    .eq('workspace_id', workspaceId)
    .order(cfg.order, { ascending: cfg.order !== 'created_at' })
  return (data ?? []) as any[]
}

export async function fetchPhases(workspaceId: string) {
  const rows = await fetchRows('phases', workspaceId)
  return rows.map(r => ({ id: r.id as string, title: r.title as string }))
}

export async function fetchPeople(workspaceId: string) {
  const people = await fetchWorkspacePeople(workspaceId)
  return people.map(p => ({ id: p.id, name: p.name, avatarUrl: p.avatarUrl }))
}

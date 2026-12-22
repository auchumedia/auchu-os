import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/org'

// Table absente : 42P01 (Postgres) ou PGRST205 (PostgREST récent).
const isMissingTable = (code?: string) => code === '42P01' || code === 'PGRST205'

// ══════════════════════════════════════════════════════════════════════════════
// Accès à l'espace Betrics (migration 057).
//   - Le propriétaire du compte possède la ligne workspaces (créée au premier
//     passage sur /betrics, cf. ensureBetricsWorkspace).
//   - Un partenaire invité y est lié par workspace_members et ne voit QUE cet
//     espace.
// Mémoïsé par requête comme getOrgContext.
// ══════════════════════════════════════════════════════════════════════════════

export interface BetricsAccess {
  workspaceId: string
  isOwner: boolean
}

export const getBetricsAccess = cache(async (): Promise<BetricsAccess | null> => {
  const user = await getAuthUser()
  if (!user) return null
  const supabase = await createClient()

  const [{ data: owned, error: ownedErr }, { data: membership }] = await Promise.all([
    supabase.from('workspaces').select('id').eq('owner_id', user.id).eq('slug', 'betrics').maybeSingle(),
    supabase.from('workspace_members').select('workspace_id, workspace:workspaces!inner(slug)')
      .eq('user_id', user.id).eq('workspace.slug', 'betrics').limit(1).maybeSingle(),
  ])

  // Table absente (migration 057 pas encore appliquée) : pas d'accès partenaire,
  // et la page Betrics affiche la marche à suivre au propriétaire.
  if (ownedErr && isMissingTable(ownedErr.code)) return null

  if (owned) return { workspaceId: owned.id, isOwner: true }
  if (membership) return { workspaceId: membership.workspace_id as string, isOwner: false }
  return null
})

// Crée l'espace Betrics du propriétaire s'il n'existe pas encore.
// Renvoie null si la migration 057 n'est pas appliquée.
export async function ensureBetricsWorkspace(): Promise<{ id: string } | { error: 'missing_migration' } | null> {
  const user = await getAuthUser()
  if (!user) return null
  const supabase = await createClient()
  const { data: existing, error } = await supabase
    .from('workspaces').select('id').eq('owner_id', user.id).eq('slug', 'betrics').maybeSingle()
  if (error) return isMissingTable(error.code) ? { error: 'missing_migration' } : null
  if (existing) return existing
  const { data: created } = await supabase
    .from('workspaces').insert({ owner_id: user.id, slug: 'betrics', name: 'Betrics' }).select('id').single()
  return created ?? null
}

// Membres de l'espace (propriétaire + partenaires) pour l'assignation des tâches.
export async function fetchWorkspacePeople(workspaceId: string) {
  const supabase = await createClient()
  const [{ data: ws }, { data: members }] = await Promise.all([
    supabase.from('workspaces').select('owner_id').eq('id', workspaceId).maybeSingle(),
    supabase.from('workspace_members').select('user_id, created_at').eq('workspace_id', workspaceId),
  ])
  const ids = [ws?.owner_id, ...(members ?? []).map(m => m.user_id)].filter(Boolean) as string[]
  if (ids.length === 0) return []
  const { data: profiles } = await supabase.from('profiles').select('id, full_name, email, avatar_url').in('id', ids)
  return ids.map(id => {
    const p = profiles?.find(x => x.id === id)
    return {
      id,
      name: p?.full_name || p?.email?.split('@')[0] || 'Membre',
      email: p?.email ?? null,
      avatarUrl: p?.avatar_url ?? null,
      isOwner: id === ws?.owner_id,
    }
  })
}
export type WorkspacePerson = Awaited<ReturnType<typeof fetchWorkspacePeople>>[number]

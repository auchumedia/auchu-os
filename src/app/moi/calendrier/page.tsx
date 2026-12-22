import { getOrgContext } from '@/lib/org'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { resolveWorkspaceZones } from '@/lib/workspacesServer'
import CalendrierClient from '../../dashboard/calendrier/CalendrierClient'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Calendrier' }

export default async function MoiCalendrierPage() {
  const ctx = await getOrgContext()
  if (!ctx) redirect('/auth/login')
  if (!ctx.isOwner) redirect('/dashboard')

  const supabase = await createClient()
  const zones = await resolveWorkspaceZones(ctx.userId)
  if (!zones.personal) redirect('/dashboard')

  const { data: clients } = await supabase
    .from('clients')
    .select('id, name')
    .eq('user_id', ctx.dataOwnerId)
    .order('name')

  // Propose aussi Betrics (absorbé, masqué du sélecteur principal) comme
  // cible possible à la création — cf. src/lib/workspacesServer.ts.
  const workspaceOptions = zones.sibling ? [zones.personal, zones.sibling] : undefined
  const workspaceIds = zones.sibling ? [zones.personal.id, zones.sibling.id] : [zones.personal.id]

  return (
    // key={workspace.id} : CalendrierClient charge ses événements dans un
    // useEffect au montage (fetchEvents) et garde sa propre liste en
    // useState — sans remontage, changer d'espace ne redéclenche pas ce
    // fetch et affiche encore le calendrier de l'ancien espace.
    <CalendrierClient
      key={zones.personal.id}
      userId={ctx.userId}
      role={ctx.role}
      dataOwnerId={ctx.dataOwnerId}
      canManageTeam={ctx.canManageTeamRoles}
      initialClients={clients ?? []}
      workspaces={workspaceOptions}
      workspaceIds={workspaceIds}
      defaultWorkspaceId={zones.personal.id}
    />
  )
}

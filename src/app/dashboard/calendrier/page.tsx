import { getOrgContext } from '@/lib/org'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { resolveWorkspaceZones } from '@/lib/workspacesServer'
import CalendrierClient from './CalendrierClient'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Calendrier' }

export default async function CalendrierPage() {
  const ctx = await getOrgContext()
  if (!ctx) redirect('/auth/login')

  const supabase = await createClient()
  const zones = await resolveWorkspaceZones(ctx.userId)

  const { data: clients } = await supabase
    .from('clients')
    .select('id, name')
    .eq('user_id', ctx.dataOwnerId)
    .order('name')

  return (
    // key={workspace.id} : CalendrierClient charge ses événements dans un
    // useEffect au montage (fetchEvents) et garde sa propre liste en
    // useState — sans remontage, changer d'espace ne redéclenche pas ce
    // fetch et affiche encore le calendrier de l'ancien espace.
    <CalendrierClient
      key={zones.agency.id}
      userId={ctx.userId}
      role={ctx.role}
      dataOwnerId={ctx.dataOwnerId}
      canManageTeam={ctx.canManageTeamRoles}
      initialClients={clients ?? []}
      workspaceIds={[zones.agency.id]}
      defaultWorkspaceId={zones.agency.id}
    />
  )
}

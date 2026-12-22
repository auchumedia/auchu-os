import { getOrgContext } from '@/lib/org'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { getWorkspaceContextFromCookies } from '@/lib/workspacesServer'
import { hiddenSiblingWorkspace } from '@/lib/workspaces'
import CalendrierClient from './CalendrierClient'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Calendrier' }

export default async function CalendrierPage() {
  const ctx = await getOrgContext()
  if (!ctx) redirect('/auth/login')

  const supabase = await createClient()
  const workspaceCtx = await getWorkspaceContextFromCookies({ isOwner: ctx.isOwner, userId: ctx.userId })

  const { data: clients } = await supabase
    .from('clients')
    .select('id, name')
    .eq('user_id', ctx.dataOwnerId)
    .order('name')

  // Dans "Moi" : propose aussi Betrics (absorbé, masqué du sélecteur
  // principal) comme cible possible à la création — cf. src/lib/workspaces.ts.
  const sibling = hiddenSiblingWorkspace(workspaceCtx)
  const workspaceOptions = sibling ? [workspaceCtx.current, sibling] : undefined

  return (
    // key={workspace.id} : CalendrierClient charge ses événements dans un
    // useEffect au montage (fetchEvents) et garde sa propre liste en
    // useState — sans remontage, changer d'espace ne redéclenche pas ce
    // fetch et affiche encore le calendrier de l'ancien espace.
    <CalendrierClient
      key={workspaceCtx.current.id}
      userId={ctx.userId}
      role={ctx.role}
      dataOwnerId={ctx.dataOwnerId}
      canManageTeam={ctx.canManageTeamRoles}
      initialClients={clients ?? []}
      workspaces={workspaceOptions}
      defaultWorkspaceId={workspaceCtx.current.id}
    />
  )
}

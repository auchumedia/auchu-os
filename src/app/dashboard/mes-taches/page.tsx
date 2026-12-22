import { createClient }   from '@/lib/supabase/server'
import { getOrgContext }  from '@/lib/org'
import { redirect }       from 'next/navigation'
import { getWorkspaceContextFromCookies } from '@/lib/workspacesServer'
import TachesBoard         from '../taches/TachesBoard'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Mes tâches' }

// Tâches qui me sont assignées, tous espaces confondus (Moi/AuchuMedia/
// Betrics) — seul le owner a plusieurs espaces (cf. src/lib/workspaces.ts :
// getWorkspaceContext ne renvoie une vraie liste que pour isOwner), donc
// réservé au owner pour l'instant (cf. demande explicite).
const TASK_SELECT = 'id, title, description, status, priority, deadline, client_id, assigned_to, assigned_by, workspace_id, created_at, client:clients(id, name, company)'

export default async function MesTachesPage() {
  const ctx = await getOrgContext()
  if (!ctx) redirect('/auth/login')
  if (!ctx.isOwner) redirect('/dashboard/taches')

  const supabase = await createClient()
  const workspaceCtx = await getWorkspaceContextFromCookies({ isOwner: ctx.isOwner, userId: ctx.userId })

  // Pas de .or(workspaceOrFilter(...)) ici, volontairement : cette page
  // montre les tâches assignées au owner à travers TOUS ses espaces.
  const { data: tasks } = await supabase
    .from('tasks')
    .select(TASK_SELECT)
    .eq('user_id', ctx.dataOwnerId)
    .eq('assigned_to', ctx.userId)
    .order('deadline', { ascending: true, nullsFirst: false })

  const { data: clientRows } = await supabase
    .from('clients')
    .select('id, name')
    .eq('user_id', ctx.dataOwnerId)
    .order('name')

  // Temps tracké — mêmes totaux que /dashboard/taches.
  const taskIds = (tasks ?? []).map(t => t.id)
  let timeTotals: Record<string, number> = {}
  if (taskIds.length > 0) {
    const { data: entries } = await supabase
      .from('time_entries')
      .select('task_id, duration_seconds')
      .in('task_id', taskIds)
      .not('duration_seconds', 'is', null)

    timeTotals = (entries ?? []).reduce((acc: Record<string, number>, e) => {
      acc[e.task_id] = (acc[e.task_id] ?? 0) + (e.duration_seconds ?? 0)
      return acc
    }, {})
  }

  const defaultWorkspaceId = workspaceCtx.all.find(w => w.kind === 'personal')?.id

  return (
    <div className="space-y-6">
      <TachesBoard
        view="org"
        currentUserId={ctx.userId}
        canCreate
        initialTasks={(tasks ?? []) as any}
        members={[{ id: ctx.userId, name: ctx.userName || ctx.userEmail }]}
        clients={clientRows ?? []}
        initialTimeTotals={timeTotals}
        pageTitle="Mes tâches"
        groupByMember={false}
        // workspaceCtx.all (pas .workspaces) : Betrics reste une cible
        // valide ici (pastille + sélecteur de création) même masqué du
        // sélecteur d'espaces principal, cf. src/lib/workspaces.ts.
        workspaces={workspaceCtx.all}
        defaultWorkspaceId={defaultWorkspaceId}
      />
    </div>
  )
}

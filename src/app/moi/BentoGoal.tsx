import type { createClient } from '@/lib/supabase/server'
import { isAgencyWorkspace, type Workspace } from '@/lib/workspaces'
import { RevenueChartCard, CalendarCard, WeekTasksCard, type BentoCalendarDay, type BentoWeekTask } from '../dashboard/Bento'
import GoalCard from './GoalCard'
import WorkspaceFinanceCard from './WorkspaceFinanceCard'
import NotesCard from './NotesCard'

type SupabaseClient = Awaited<ReturnType<typeof createClient>>

const DOW_LABELS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']

// ══════════════════════════════════════════════════════════════════════════════
// Tableau de bord d'un espace NON-agence (Betrics, Moi — kind 'product' ou
// 'personal'). Rendu uniquement pour l'owner (seul rôle qui peut avoir un
// espace hors AuchuMedia, cf. src/lib/workspaces.ts). Volontairement SANS
// Livrables/Clients/QuickBooks/Portail/Équipe — ces concepts restent
// agency-only (migration 060, clients/content_pieces non scopées).
// ══════════════════════════════════════════════════════════════════════════════
export default async function BentoGoal({
  supabase, ownerId, workspace, now, siblingWorkspace,
}: {
  supabase: SupabaseClient
  ownerId: string
  workspace: Workspace
  now: Date
  // Betrics, "absorbé" par l'espace "Moi" (masqué du sélecteur, cf.
  // src/lib/workspacesServer.ts resolveWorkspaceZones()) — présent
  // uniquement quand `workspace` est l'espace personnel. Ajoute sa propre
  // section objectif/finances, distincte de celle de `workspace`.
  siblingWorkspace?: Workspace | null
}) {
  // Garde défensive explicite (bug du 2026-12-22 : cartes Betrics/Moi
  // visibles dans AuchuMedia après un changement d'espace) — BentoGoal ne
  // doit JAMAIS produire quoi que ce soit pour l'espace agence, même si un
  // appelant l'invoquait par erreur avec le mauvais workspace (régression
  // future, mauvais param, etc.). Couplé au fait que BentoGoal n'est plus
  // monté que par src/app/moi/page.tsx (zone dédiée, cf. docs/workspaces-
  // plan.md "Option A") — ceci est le second filet, pas le correctif
  // principal.
  if (isAgencyWorkspace(workspace)) {
    console.error('[BentoGoal] rendu refusé : workspace agency reçu par erreur', workspace.id)
    return null
  }

  // Betrics "absorbé" : Mes tâches/Calendrier élargis aux deux espaces —
  // même principe que workspaceOrFilterMulti() (src/lib/workspaces.ts), ici
  // en requête directe puisque BentoGoal interroge déjà par workspace_id.
  const workspaceIds = siblingWorkspace ? [workspace.id, siblingWorkspace.id] : [workspace.id]

  const [goalData, sixMonthRevenue, thisMonth, calendarDays, weekTasks, noteRes, siblingData] = await Promise.all([
    fetchGoalWithProgress(supabase, ownerId, workspace, now),
    fetchSixMonthRevenue(supabase, ownerId, workspace.id, now),
    fetchThisMonthFinance(supabase, ownerId, workspace.id, now),
    fetchCalendarDays(supabase, ownerId, workspaceIds, now),
    fetchWeekTasks(supabase, ownerId, workspaceIds, now),
    supabase.from('user_notes').select('content').eq('user_id', ownerId).maybeSingle(),
    siblingWorkspace
      ? Promise.all([
          fetchGoalWithProgress(supabase, ownerId, siblingWorkspace, now),
          fetchThisMonthFinance(supabase, ownerId, siblingWorkspace.id, now),
        ])
      : null,
  ])

  const { goal, currentPeriodAmount } = goalData
  const [siblingGoalData, siblingThisMonth] = siblingData ?? [null, null]

  const kindLabel = workspace.kind === 'product' ? 'Produit' : 'Espace personnel'

  return (
    <div className="font-manrope flex flex-col gap-6">
      <div>
        <h1 className="m-0 text-[32px] md:text-[44px] leading-[1.1] font-light text-[#7A828D] tracking-tight">
          Où en est <b className="font-extrabold text-[#0B0B0F]">{workspace.name}</b> ?
        </h1>
        <p className="mt-2 text-sm text-gray-500">{kindLabel}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* key={`<slot>-${workspace.id}`} : ces composants client copient
            leurs props dans un useState au montage (titre/montant/période de
            l'objectif, contenu des notes) — sans key, React se contente de
            mettre à jour les props sur l'instance déjà montée et l'état
            interne reste celui de l'espace précédent après un changement
            d'espace. Préfixe distinct par composant obligatoire : les trois
            partagaient littéralement `key={workspace.id}` — des clés
            dupliquées entre frères dans le même conteneur, que React ne
            supporte pas (sa réconciliation ne garde qu'une correspondance
            clé→fibre par valeur de clé) et qui pouvait faire perdre à React
            la bonne position de ces nœuds lors d'un changement d'arbre
            simultané (bug du 2026-12-22). */}
        <GoalCard
          key={`goal-${workspace.id}`}
          workspace={workspace}
          goal={goal}
          currentAmount={currentPeriodAmount}
        />

        <RevenueChartCard data={sixMonthRevenue} />

        <WorkspaceFinanceCard
          key={`finance-${workspace.id}`}
          workspace={workspace}
          revenue={thisMonth.revenue}
          expenses={thisMonth.expenses}
          profit={thisMonth.profit}
        />

        <CalendarCard monthLabel={monthLabelFr(now)} days={calendarDays} />

        <WeekTasksCard tasks={weekTasks} />

        <NotesCard key={`notes-${workspace.id}`} initialContent={noteRes.data?.content ?? ''} />
      </div>

      {/* Section Betrics — distincte, cartes/écritures scopées à son propre
          workspace_id (jamais celui de "Moi", cf. GoalCard/WorkspaceFinanceCard
          qui envoient `workspace.id` explicitement à l'API). */}
      {siblingWorkspace && (
        <div className="flex flex-col gap-5 pt-2 border-t border-[#ECEEF1]">
          <h2 className="text-[20px] font-extrabold text-[#0B0B0F]">{siblingWorkspace.name}</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <GoalCard
              key={`goal-${siblingWorkspace.id}`}
              workspace={siblingWorkspace}
              goal={siblingGoalData?.goal ?? null}
              currentAmount={siblingGoalData?.currentPeriodAmount ?? 0}
            />
            <WorkspaceFinanceCard
              key={`finance-${siblingWorkspace.id}`}
              workspace={siblingWorkspace}
              revenue={siblingThisMonth?.revenue ?? 0}
              expenses={siblingThisMonth?.expenses ?? 0}
              profit={siblingThisMonth?.profit ?? 0}
            />
          </div>
        </div>
      )}
    </div>
  )
}

// Objectif + montant déjà atteint sur la période en cours (mois ou année
// selon goal.period) — factorisé pour servir à la fois l'espace principal
// et, le cas échéant, la section Betrics absorbée.
async function fetchGoalWithProgress(supabase: SupabaseClient, ownerId: string, workspace: Workspace, now: Date) {
  const monthStartISO = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0]
  const monthEndISO   = new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString().split('T')[0]
  const yearStartISO  = new Date(now.getFullYear(), 0, 1).toISOString().split('T')[0]

  const { data: goal } = await supabase
    .from('workspace_goals')
    .select('id, title, target_amount, period')
    .eq('workspace_id', workspace.id)
    .eq('user_id', ownerId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  let currentPeriodAmount = 0
  if (goal) {
    const startISO = goal.period === 'year' ? yearStartISO : monthStartISO
    const { data } = await supabase
      .from('finance_revenues')
      .select('amount')
      .eq('user_id', ownerId)
      .eq('workspace_id', workspace.id)
      .gte('entry_date', startISO)
      .lt('entry_date', monthEndISO)
    currentPeriodAmount = (data ?? []).reduce((s, r) => s + Number(r.amount), 0)
  }

  return { goal: goal ?? null, currentPeriodAmount }
}

function monthLabelFr(d: Date) {
  const label = d.toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

function capitalize(s: string) { return s.charAt(0).toUpperCase() + s.slice(1) }

async function fetchSixMonthRevenue(supabase: SupabaseClient, ownerId: string, workspaceId: string, now: Date) {
  const months: { key: string; label: string; start: Date; end: Date }[] = []
  for (let i = 5; i >= 0; i--) {
    const start = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const end   = new Date(now.getFullYear(), now.getMonth() - i + 1, 1)
    months.push({
      key: `${start.getFullYear()}-${start.getMonth()}`,
      label: start.toLocaleDateString('fr-CA', { month: 'short' }).replace('.', ''),
      start, end,
    })
  }
  const rangeStartISO = months[0].start.toISOString().split('T')[0]
  const rangeEndISO   = months[months.length - 1].end.toISOString().split('T')[0]

  const { data } = await supabase
    .from('finance_revenues')
    .select('amount, entry_date')
    .eq('user_id', ownerId)
    .eq('workspace_id', workspaceId)
    .gte('entry_date', rangeStartISO)
    .lt('entry_date', rangeEndISO)

  const totals = new Map(months.map(m => [m.key, 0]))
  for (const row of data ?? []) {
    const d = new Date(row.entry_date)
    const key = `${d.getFullYear()}-${d.getMonth()}`
    if (totals.has(key)) totals.set(key, (totals.get(key) ?? 0) + Number(row.amount))
  }
  return months.map(m => ({ label: capitalize(m.label), amount: totals.get(m.key) ?? 0 }))
}

async function fetchThisMonthFinance(supabase: SupabaseClient, ownerId: string, workspaceId: string, now: Date) {
  const startISO = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0]
  const endISO   = new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString().split('T')[0]

  const [revRes, expRes] = await Promise.all([
    supabase.from('finance_revenues').select('amount').eq('user_id', ownerId).eq('workspace_id', workspaceId).gte('entry_date', startISO).lt('entry_date', endISO),
    supabase.from('finance_expenses').select('amount').eq('user_id', ownerId).eq('workspace_id', workspaceId).gte('entry_date', startISO).lt('entry_date', endISO),
  ])
  const revenue  = (revRes.data ?? []).reduce((s, r) => s + Number(r.amount), 0)
  const expenses = (expRes.data ?? []).reduce((s, e) => s + Number(e.amount), 0)
  return { revenue, expenses, profit: revenue - expenses }
}

// Points du calendrier = événements (calendar_events) de cet espace (ou des
// deux, Moi+Betrics, si `workspaceIds` en contient deux — cf. appel dans
// BentoGoal ci-dessus) — pas de "livraison" hors agence (content_pieces
// reste agency-only, 060).
async function fetchCalendarDays(supabase: SupabaseClient, ownerId: string, workspaceIds: string[], now: Date): Promise<(BentoCalendarDay | null)[]> {
  const year = now.getFullYear()
  const month = now.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const startISO = new Date(year, month, 1).toISOString().split('T')[0]
  const endISO   = new Date(year, month + 1, 1).toISOString().split('T')[0]

  const { data } = await supabase
    .from('calendar_events')
    .select('date')
    .eq('user_id', ownerId)
    .in('workspace_id', workspaceIds)
    .gte('date', startISO)
    .lt('date', endISO)

  const eventDays = new Set((data ?? []).map(e => new Date(e.date as string).getDate()))
  const todayDay = now.getDate()
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7

  const cells: (BentoCalendarDay | null)[] = Array.from({ length: firstWeekday }, () => null)
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ day, isToday: day === todayDay, hasDelivery: eventDays.has(day) })
  }
  return cells
}

async function fetchWeekTasks(supabase: SupabaseClient, ownerId: string, workspaceIds: string[], now: Date): Promise<BentoWeekTask[]> {
  const todayISO = now.toISOString().split('T')[0]
  const weekEnd = new Date(now)
  weekEnd.setDate(weekEnd.getDate() + 6)
  const weekEndISO = weekEnd.toISOString().split('T')[0]

  const { data } = await supabase
    .from('tasks')
    .select('id, title, status, deadline, assigned_to')
    .eq('user_id', ownerId)
    .in('workspace_id', workspaceIds)
    .gte('deadline', todayISO)
    .lte('deadline', weekEndISO)
    .order('deadline', { ascending: true })
    .limit(8)

  return (data ?? []).map((t: any) => {
    const deadline = t.deadline ? new Date(t.deadline) : null
    const isLate = !!deadline && deadline < new Date(now.toDateString()) && t.status !== 'termine' && t.status !== 'approuve'
    return {
      id: t.id,
      title: t.title,
      clientName: null,
      deadline: t.deadline,
      status: t.status,
      isLate,
      dayLabel: deadline ? DOW_LABELS[deadline.getDay()] : '—',
      // Zone /moi (cf. docs/workspaces-plan.md "Option A") — jamais
      // /dashboard/taches, ce composant ne rend que l'espace personnel.
      href: '/moi/mes-taches',
    }
  })
}

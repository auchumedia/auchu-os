import { createClient }  from '@/lib/supabase/server'
import { getOrgContext } from '@/lib/org'
import { redirect }      from 'next/navigation'
import Link              from 'next/link'
import {
  CheckCircle2, Video, AlertTriangle,
} from 'lucide-react'
import FinanceSection from './FinanceSection'
import Bento, { type BentoCalendarDay, type BentoTeamMember, type BentoWeekTask } from './Bento'
import BentoGoal from './BentoGoal'
import { fetchClientDeliverableRows } from '@/lib/deliverablesServer'
import { monthKeyFromDate } from '@/lib/deliverables'
import { roleSortIndex } from '@/lib/roles'
import { cn, formatDate } from '@/lib/utils'
import { isAgencyWorkspace, workspaceOrFilter, type WorkspaceContext } from '@/lib/workspaces'
import { getWorkspaceContextFromCookies } from '@/lib/workspacesServer'
import type { OrgRole } from '@/types'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Tableau de bord' }

type SupabaseClient = Awaited<ReturnType<typeof createClient>>
type OrgCtx = NonNullable<Awaited<ReturnType<typeof getOrgContext>>>

const DOW_LABELS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']

// clientIds === null : pas de filtrage (owner/director, toute l'org).
// clientIds === [...] : scopé à une équipe (stratege/monteur).
async function resolveClientIds(supabase: SupabaseClient, ctx: OrgCtx): Promise<string[] | null> {
  if (ctx.isOwner || ctx.isDirector) return null
  if (!ctx.teamId) return []
  const { data: tc } = await supabase.from('team_clients').select('client_id').eq('team_id', ctx.teamId)
  return (tc ?? []).map(c => c.client_id)
}

const scopedIn = (ids: string[]) => (ids.length > 0 ? ids : ['00000000-0000-0000-0000-000000000000'])

function monthLabelFr(d: Date) {
  const label = d.toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

// ─── Nombre de contacts actifs visibles pour ce rôle — pour le sous-titre.
async function fetchActiveClientsCount(supabase: SupabaseClient, ownerId: string, clientIds: string[] | null): Promise<number> {
  let q = supabase.from('clients').select('id', { count: 'exact', head: true }).eq('user_id', ownerId).eq('status', 'actif')
  if (clientIds) q = q.in('id', scopedIn(clientIds))
  const { count } = await q
  return count ?? 0
}

// ─── Effectif de l'org (owner + membres actifs) — pour le sous-titre.
async function fetchOrgMemberCount(supabase: SupabaseClient, ctx: OrgCtx): Promise<number> {
  if (!ctx.org) return 1
  const { count } = await supabase
    .from('org_members').select('id', { count: 'exact', head: true })
    .eq('org_id', ctx.org.id).eq('status', 'actif')
  return 1 + (count ?? 0)
}

// ─── Revenus des 6 derniers mois (dont le mois courant) — owner uniquement,
//     jamais appelée si !ctx.isOwner (cf. dashboard/page.tsx, DashboardPage).
//     workspaceCtx : filtre additif (si .ready) pour qu'une donnée saisie
//     depuis Betrics/Perso ne remonte jamais dans le tableau de bord
//     AuchuMedia — tant que .ready === false (migrations pas encore
//     appliquées), aucun filtre n'est posé, comportement inchangé.
async function fetchSixMonthRevenue(supabase: SupabaseClient, ownerId: string, now: Date, workspaceCtx: WorkspaceContext) {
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

  let q = supabase
    .from('finance_revenues')
    .select('amount, entry_date')
    .eq('user_id', ownerId)
    .gte('entry_date', rangeStartISO)
    .lt('entry_date', rangeEndISO)
  if (workspaceCtx.ready) q = q.or(workspaceOrFilter(workspaceCtx.current))

  const { data } = await q

  const totals = new Map(months.map(m => [m.key, 0]))
  for (const row of data ?? []) {
    const d = new Date(row.entry_date)
    const key = `${d.getFullYear()}-${d.getMonth()}`
    if (totals.has(key)) totals.set(key, (totals.get(key) ?? 0) + Number(row.amount))
  }

  return months.map(m => ({ label: capitalize(m.label), amount: totals.get(m.key) ?? 0 }))
}

function capitalize(s: string) { return s.charAt(0).toUpperCase() + s.slice(1) }

// ─── Revenus/dépenses du mois courant — owner uniquement.
async function fetchThisMonthFinance(supabase: SupabaseClient, ownerId: string, now: Date, workspaceCtx: WorkspaceContext) {
  const startISO = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0]
  const endISO   = new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString().split('T')[0]

  let revQ = supabase.from('finance_revenues').select('amount').eq('user_id', ownerId).gte('entry_date', startISO).lt('entry_date', endISO)
  let expQ = supabase.from('finance_expenses').select('amount').eq('user_id', ownerId).gte('entry_date', startISO).lt('entry_date', endISO)
  if (workspaceCtx.ready) {
    revQ = revQ.or(workspaceOrFilter(workspaceCtx.current))
    expQ = expQ.or(workspaceOrFilter(workspaceCtx.current))
  }

  const [revRes, expRes] = await Promise.all([revQ, expQ])
  const revenue  = (revRes.data ?? []).reduce((s, r) => s + Number(r.amount), 0)
  const expenses = (expRes.data ?? []).reduce((s, e) => s + Number(e.amount), 0)
  return { revenue, expenses, profit: revenue - expenses }
}

// ─── Jours du mois avec au moins une livraison planifiée (content_pieces.
//     scheduled_at) — scopé comme le reste du tableau de bord (clientIds).
async function fetchCalendarDays(supabase: SupabaseClient, ownerId: string, clientIds: string[] | null, now: Date): Promise<(BentoCalendarDay | null)[]> {
  const year = now.getFullYear()
  const month = now.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const startISO = new Date(year, month, 1).toISOString().split('T')[0]
  const endISO   = new Date(year, month + 1, 1).toISOString().split('T')[0]

  let q = supabase
    .from('content_pieces')
    .select('scheduled_at, client_id')
    .eq('user_id', ownerId)
    .not('scheduled_at', 'is', null)
    .gte('scheduled_at', startISO)
    .lt('scheduled_at', endISO)
  if (clientIds) q = q.in('client_id', scopedIn(clientIds))

  const { data } = await q
  const deliveryDays = new Set((data ?? []).map(p => new Date(p.scheduled_at as string).getDate()))

  const todayDay = now.getDate()
  // Lundi = premier jour de la semaine — décalage de getDay() (0 = dimanche).
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7

  const cells: (BentoCalendarDay | null)[] = Array.from({ length: firstWeekday }, () => null)
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ day, isToday: day === todayDay, hasDelivery: deliveryDays.has(day) })
  }
  return cells
}

// ─── Tâches de la semaine (aujourd'hui → +6 jours) — scopée par rôle comme
//     /dashboard/taches (owner/director : toute l'org : sinon, assignées).
async function fetchWeekTasks(supabase: SupabaseClient, ctx: OrgCtx, ownerId: string, now: Date, workspaceCtx: WorkspaceContext): Promise<BentoWeekTask[]> {
  const todayISO = now.toISOString().split('T')[0]
  const weekEnd = new Date(now)
  weekEnd.setDate(weekEnd.getDate() + 6)
  const weekEndISO = weekEnd.toISOString().split('T')[0]

  let q = supabase
    .from('tasks')
    .select('id, title, status, deadline, client_id, assigned_to, client:clients(id, name)')
    .eq('user_id', ownerId)
    .gte('deadline', todayISO)
    .lte('deadline', weekEndISO)
    .order('deadline', { ascending: true })
    .limit(8)

  if (!ctx.isOwner && !ctx.isDirector) q = q.eq('assigned_to', ctx.userId)
  if (workspaceCtx.ready) q = q.or(workspaceOrFilter(workspaceCtx.current))

  const { data } = await q
  return (data ?? []).map((t: any) => {
    const deadline = t.deadline ? new Date(t.deadline) : null
    const isLate = !!deadline && deadline < new Date(now.toDateString()) && t.status !== 'termine' && t.status !== 'approuve'
    return {
      id: t.id,
      title: t.title,
      clientName: t.client?.name ?? null,
      deadline: t.deadline,
      status: t.status,
      isLate,
      dayLabel: deadline ? DOW_LABELS[deadline.getDay()] : '—',
      href: '/dashboard/taches',
    }
  })
}

// ─── Membres de l'org avec leur rôle — owner/director uniquement, lecture
//     seule (pas de permissions détaillées pour l'instant).
async function fetchTeamMembersForCard(supabase: SupabaseClient, ctx: OrgCtx): Promise<BentoTeamMember[]> {
  if (!ctx.org) return []
  const { data: orgMembersRaw } = await supabase
    .from('org_members')
    .select('user_id, role')
    .eq('org_id', ctx.org.id)
    .eq('status', 'actif')

  const ids = Array.from(new Set([ctx.org.owner_id, ...(orgMembersRaw ?? []).map(m => m.user_id)]))
  if (ids.length === 0) return []

  const { data: profiles } = await supabase.from('profiles').select('id, full_name, email, avatar_url').in('id', ids)
  const roleByUserId = new Map((orgMembersRaw ?? []).map(m => [m.user_id, m.role as OrgRole]))
  roleByUserId.set(ctx.org.owner_id, 'owner')

  return (profiles ?? [])
    .map(p => ({
      id: p.id,
      name: p.full_name || p.email || 'Membre',
      role: roleByUserId.get(p.id) ?? 'monteur',
      avatarUrl: p.avatar_url as string | null,
    }))
    .sort((a, b) => roleSortIndex(a.role) - roleSortIndex(b.role))
}

export default async function DashboardPage() {
  const ctx = await getOrgContext()
  if (!ctx) redirect('/auth/login')

  const supabase = await createClient()
  const ownerId  = ctx.dataOwnerId
  const now      = new Date()
  const orgName  = ctx.org?.name || 'AuchuMedia'

  // Espaces de travail (Phase 2, étape 1). Tant que workspaceCtx.ready est
  // false (migrations 059/060 pas encore appliquées, ou rôle non-owner),
  // workspaceCtx.current est un repli AuchuMedia inerte et AUCUNE requête
  // ci-dessous n'ajoute de filtre workspace_id — comportement strictement
  // identique à avant ce chantier.
  const workspaceCtx = await getWorkspaceContextFromCookies(supabase, { isOwner: ctx.isOwner, userId: ctx.userId })

  if (!isAgencyWorkspace(workspaceCtx.current)) {
    return (
      <BentoGoal
        supabase={supabase}
        ownerId={ownerId}
        workspace={workspaceCtx.current}
        now={now}
      />
    )
  }

  const clientIds = await resolveClientIds(supabase, ctx)
  const monthKey  = monthKeyFromDate(now)

  const [deliverables, activeClientsCount, memberCount, calendarDays, weekTasks] = await Promise.all([
    fetchClientDeliverableRows(supabase, ownerId, clientIds, monthKey, monthKey),
    fetchActiveClientsCount(supabase, ownerId, clientIds),
    fetchOrgMemberCount(supabase, ctx),
    fetchCalendarDays(supabase, ownerId, clientIds, now),
    fetchWeekTasks(supabase, ctx, ownerId, now, workspaceCtx),
  ])

  // ── Données financières : calculées UNIQUEMENT si owner (jamais pour un
  //    autre rôle, ni dans une variable, ni dans une prop) — cf. canViewFinance.
  let sixMonthRevenue: { label: string; amount: number }[] | undefined
  let thisMonth: { revenue: number; expenses: number; profit: number } | undefined
  if (ctx.isOwner) {
    [sixMonthRevenue, thisMonth] = await Promise.all([
      fetchSixMonthRevenue(supabase, ownerId, now, workspaceCtx),
      fetchThisMonthFinance(supabase, ownerId, now, workspaceCtx),
    ])
  }

  // ── Équipe : owner/director uniquement.
  const teamMembers = (ctx.isOwner || ctx.isDirector)
    ? await fetchTeamMembersForCard(supabase, ctx)
    : undefined

  const subtitle = `${orgName} · ${activeClientsCount} client${activeClientsCount !== 1 ? 's' : ''} actif${activeClientsCount !== 1 ? 's' : ''} · ${memberCount} membre${memberCount !== 1 ? 's' : ''}`

  return (
    <div className="space-y-8">
      <Bento
        orgName={orgName}
        subtitle={subtitle}
        monthLabel={monthLabelFr(now)}
        deliverableRows={deliverables.rows}
        sixMonthRevenue={sixMonthRevenue}
        thisMonth={thisMonth}
        calendarDays={calendarDays}
        weekTasks={weekTasks}
        teamMembers={teamMembers}
      />

      <FinanceSection isOwner={ctx.isOwner}>
        <ToDoColumn supabase={supabase} ctx={ctx} ownerId={ownerId} now={now} />
      </FinanceSection>
    </div>
  )
}

// ─── 3) "À faire maintenant" — rendue côté serveur, toujours au mois réel
//     (indépendante du sélecteur de mois de la bande de chiffres clés, qui
//     sert à consulter l'historique). Scopée par rôle comme le reste. ──────
async function ToDoColumn({
  supabase, ctx, ownerId, now,
}: {
  supabase: SupabaseClient
  ctx: OrgCtx
  ownerId: string
  now: Date
}) {
  const todayISO = now.toISOString().split('T')[0]
  const weekEnd = new Date(now)
  weekEnd.setDate(weekEnd.getDate() + 6)
  const weekEndISO = weekEnd.toISOString().split('T')[0]

  const clientIds = await resolveClientIds(supabase, ctx)

  let pendingApprovalQuery = supabase
    .from('content_pieces')
    .select('id, title, client:clients(id, name)')
    .eq('user_id', ownerId)
    .eq('status', 'pret')
    .order('updated_at', { ascending: false })
    .limit(6)
  let readyToShootQuery = supabase
    .from('content_pieces')
    .select('id, title, scheduled_at, client:clients(id, name)')
    .eq('user_id', ownerId)
    .eq('status', 'approuve')
    .gte('scheduled_at', todayISO)
    .lte('scheduled_at', weekEndISO)
    .order('scheduled_at', { ascending: true })
    .limit(6)

  if (clientIds) {
    pendingApprovalQuery = pendingApprovalQuery.in('client_id', scopedIn(clientIds))
    readyToShootQuery = readyToShootQuery.in('client_id', scopedIn(clientIds))
  }

  const [pendingApprovalRes, readyToShootRes, deliverables] = await Promise.all([
    pendingApprovalQuery,
    readyToShootQuery,
    fetchClientDeliverableRows(supabase, ownerId, clientIds, monthKeyFromDate(now), monthKeyFromDate(now)),
  ])

  const lateClients = deliverables.rows.filter(r => r.totalLate > 0).slice(0, 6)

  const pendingApproval = (pendingApprovalRes.data ?? []) as any[]
  const readyToShoot = (readyToShootRes.data ?? []) as any[]

  const hasAnything = pendingApproval.length > 0 || readyToShoot.length > 0 || lateClients.length > 0

  return (
    <section>
      <div className="flex items-center gap-2 mb-4">
        <AlertTriangle className="w-4 h-4 text-auchu-500" />
        <h2 className="font-semibold text-gray-900">À faire maintenant</h2>
      </div>

      {!hasAnything ? (
        <div className="card text-center py-10">
          <p className="text-sm text-gray-400">Rien à signaler pour l'instant — tout est à jour.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <ToDoList
            icon={CheckCircle2}
            iconClass="bg-amber-50 text-amber-600"
            title="En attente d'approbation"
            emptyLabel="Rien en attente."
            items={pendingApproval.map(p => ({
              id: p.id,
              primary: p.title,
              secondary: p.client?.name ?? 'Sans contact',
              href: p.client?.id ? `/dashboard/clients/${p.client.id}` : undefined,
            }))}
          />
          <ToDoList
            icon={Video}
            iconClass="bg-auchu-50 text-auchu-600"
            title="Prêts à filmer cette semaine"
            emptyLabel="Rien de prévu cette semaine."
            items={readyToShoot.map(p => ({
              id: p.id,
              primary: p.title,
              secondary: p.client?.name ?? 'Sans contact',
              meta: p.scheduled_at ? formatDate(p.scheduled_at) : undefined,
              href: p.client?.id ? `/dashboard/clients/${p.client.id}` : undefined,
            }))}
          />
          <ToDoList
            icon={AlertTriangle}
            iconClass="bg-red-50 text-red-600"
            title="Clients en retard"
            emptyLabel="Aucun contact en retard."
            items={lateClients.map(c => ({
              id: c.id,
              primary: c.name,
              secondary: `${c.totalLate} livrable${c.totalLate !== 1 ? 's' : ''} en retard`,
              href: `/dashboard/clients/${c.id}`,
            }))}
          />
        </div>
      )}
    </section>
  )
}

function ToDoList({
  icon: Icon, iconClass, title, emptyLabel, items,
}: {
  icon: React.ElementType
  iconClass: string
  title: string
  emptyLabel: string
  items: { id: string; primary: string; secondary?: string; meta?: string; href?: string }[]
}) {
  return (
    <div className="card p-0 overflow-hidden">
      <div className="flex items-center gap-2 px-4 pt-4 pb-3">
        <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0', iconClass)}>
          <Icon className="w-3.5 h-3.5" />
        </div>
        <p className="text-xs font-semibold text-gray-700">{title}</p>
        <span className="text-xs text-gray-400 ml-auto">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-gray-400 px-4 pb-4">{emptyLabel}</p>
      ) : (
        <div className="divide-y divide-gray-50">
          {items.map(item => {
            const content = (
              <div className="px-4 py-2.5">
                <p className="text-sm text-gray-900 truncate">{item.primary}</p>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  {item.secondary && <p className="text-xs text-gray-400 truncate">{item.secondary}</p>}
                  {item.meta && <span className="text-xs text-gray-400 flex-shrink-0">{item.meta}</span>}
                </div>
              </div>
            )
            return item.href ? (
              <Link key={item.id} href={item.href} className="block hover:bg-gray-50/70 transition-colors">
                {content}
              </Link>
            ) : (
              <div key={item.id}>{content}</div>
            )
          })}
        </div>
      )}
    </div>
  )
}

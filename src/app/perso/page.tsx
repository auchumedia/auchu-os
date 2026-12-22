import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowUpRight, Rocket, Building2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getOrgContext } from '@/lib/org'
import { getBetricsAccess } from '@/lib/betrics'
import { fetchClientDeliverableRows } from '@/lib/deliverablesServer'
import { monthKeyFromDate } from '@/lib/deliverables'
import { formatCurrency } from '@/lib/utils'
import { addDaysISO, localISODate } from '@/lib/localDate'
import PersoCalendar, { type CalendarItem } from './PersoCalendar'
import MyTasks, { type MyTask } from './MyTasks'
import NotesCard from './NotesCard'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Perso' }

// ══════════════════════════════════════════════════════════════════════════════
// Tableau de bord perso — vue d'ensemble de tous les projets :
//   - résumé de l'agence et de Betrics
//   - mes tâches (agence + Betrics)
//   - mon calendrier (tâches, contenus planifiés, tournages, contenu Betrics)
//   - notes perso (user_notes)
// ══════════════════════════════════════════════════════════════════════════════
export default async function PersoPage() {
  const ctx = await getOrgContext()
  if (!ctx?.isOwner) redirect('/dashboard')

  const supabase = await createClient()
  const betrics = await getBetricsAccess()
  const me = ctx.userId
  const ownerId = ctx.dataOwnerId
  const today = localISODate()
  const monthStart = today.slice(0, 8) + '01'
  // Fenêtre du calendrier : mois courant + le suivant (navigation sur 2 mois)
  const [y, m] = today.split('-').map(Number)
  const rangeEnd = new Date(Date.UTC(y, m + 1, 1)).toISOString().slice(0, 10)
  const mk = monthKeyFromDate(new Date(`${today}T12:00:00`))
  const ws = betrics?.workspaceId ?? null

  const [
    revenueRes, deliverables, openTasksRes, myTasksRes, contentRes, eventsRes, notesRes,
    phaseRes, wsTasksRes, goalsRes, metricsRes, wsContentRes,
  ] = await Promise.all([
    supabase.from('finance_revenues').select('amount').eq('user_id', ownerId).gte('entry_date', monthStart).lt('entry_date', addDaysISO(monthStart, 32).slice(0, 8) + '01'),
    fetchClientDeliverableRows(supabase, ownerId, null, mk, mk),
    supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('user_id', ownerId).in('status', ['a_faire', 'en_cours']),
    supabase.from('tasks').select('id, title, status, deadline, client:clients(name)').eq('assigned_to', me).in('status', ['a_faire', 'en_cours']).order('deadline', { ascending: true, nullsFirst: false }).limit(20),
    supabase.from('content_pieces').select('id, title, scheduled_at, client:clients(id, name)').eq('user_id', ownerId).gte('scheduled_at', monthStart).lt('scheduled_at', rangeEnd).limit(200),
    supabase.from('calendar_events').select('id, title, date, type').eq('user_id', ownerId).gte('date', monthStart).lt('date', rangeEnd).limit(200),
    supabase.from('user_notes').select('content').eq('user_id', me).maybeSingle(),
    ws ? supabase.from('ws_phases').select('title, status, end_date').eq('workspace_id', ws).order('position').limit(20) : Promise.resolve({ data: null }),
    ws ? supabase.from('ws_tasks').select('id, title, status, due_date, assigned_to').eq('workspace_id', ws).neq('status', 'termine').limit(100) : Promise.resolve({ data: null }),
    ws ? supabase.from('ws_goals').select('done').eq('workspace_id', ws) : Promise.resolve({ data: null }),
    ws ? supabase.from('ws_metrics').select('followers, waitlist, entry_date').eq('workspace_id', ws).order('entry_date', { ascending: false }).limit(1) : Promise.resolve({ data: null }),
    ws ? supabase.from('ws_content').select('id, title, planned_date').eq('workspace_id', ws).gte('planned_date', monthStart).lt('planned_date', rangeEnd).limit(200) : Promise.resolve({ data: null }),
  ])

  // ── Résumé agence
  const monthRevenue = (revenueRes.data ?? []).reduce((s, r: any) => s + Number(r.amount || 0), 0)
  const lateCount = deliverables.rows.reduce((s, r) => s + r.totalLate, 0)
  const deliveredCount = deliverables.rows.reduce((s, r) => s + r.totalDelivered, 0)
  const dueCount = deliverables.rows.reduce((s, r) => s + r.totalDue, 0)

  // ── Résumé Betrics
  const phases = (phaseRes.data ?? []) as { title: string; status: string; end_date: string | null }[]
  const currentPhase = phases.find(p => p.status === 'en_cours') ?? phases.find(p => p.status === 'a_venir') ?? null
  const wsTasks = (wsTasksRes.data ?? []) as { id: string; title: string; status: string; due_date: string | null; assigned_to: string | null }[]
  const goals = (goalsRes.data ?? []) as { done: boolean }[]
  const lastMetric = ((metricsRes.data ?? []) as { followers: number | null; waitlist: number | null }[])[0]

  // ── Mes tâches (agence + Betrics)
  const myTasks: MyTask[] = [
    ...((myTasksRes.data ?? []) as any[]).map(t => ({
      id: t.id, title: t.title, status: t.status, due: t.deadline as string | null,
      source: 'auchu' as const, context: t.client?.name ?? null, href: '/dashboard/taches',
    })),
    ...wsTasks.filter(t => t.assigned_to === me).map(t => ({
      id: t.id, title: t.title, status: t.status, due: t.due_date,
      source: 'betrics' as const, context: 'Betrics', href: '/betrics/taches',
    })),
  ].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))

  // ── Calendrier
  const calendar: CalendarItem[] = [
    ...myTasks.filter(t => t.due).map(t => ({ id: `t-${t.id}`, date: t.due!, title: t.title, kind: t.source === 'betrics' ? 'betrics' as const : 'task' as const, href: t.href })),
    ...((contentRes.data ?? []) as any[]).filter(c => c.scheduled_at).map(c => ({
      id: `c-${c.id}`, date: String(c.scheduled_at).slice(0, 10), title: c.client?.name ? `${c.title} · ${c.client.name}` : c.title,
      kind: 'content' as const, href: c.client?.id ? `/dashboard/clients/${c.client.id}` : '/dashboard',
    })),
    ...((eventsRes.data ?? []) as any[]).map(e => ({ id: `e-${e.id}`, date: e.date, title: e.title, kind: 'event' as const, href: '/dashboard/calendrier' })),
    ...((wsContentRes.data ?? []) as any[]).filter(c => c.planned_date).map(c => ({ id: `w-${c.id}`, date: c.planned_date, title: c.title, kind: 'betrics' as const, href: '/betrics/contenu' })),
  ]

  const firstName = (ctx.userName || '').split(' ')[0]
  const dateLabel = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Toronto' }).format(new Date())

  return (
    <div className="font-manrope flex flex-col gap-6">
      <div>
        <h1 className="m-0 text-[32px] md:text-[44px] leading-[1.1] font-light text-[#7A828D] tracking-tight">
          Salut <b className="font-extrabold text-[#0B0B0F]">{firstName}</b> 👋
        </h1>
        <p className="mt-2 text-sm text-gray-500 first-letter:uppercase">{dateLabel} · {myTasks.length} tâche{myTasks.length !== 1 ? 's' : ''} ouverte{myTasks.length !== 1 ? 's' : ''}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SummaryCard
          href="/dashboard"
          icon={<Building2 className="w-5 h-5" />}
          iconBg="#0B0B0F"
          title={ctx.org?.name || 'Auchu Media'}
          stats={[
            { label: 'Revenus ce mois', value: formatCurrency(monthRevenue) },
            { label: 'Livrables', value: `${deliveredCount} / ${dueCount}`, tone: lateCount > 0 ? 'warn' : undefined, sub: lateCount > 0 ? `${lateCount} en retard` : 'à jour' },
            { label: 'Tâches ouvertes', value: String(openTasksRes.count ?? 0) },
          ]}
        />
        <SummaryCard
          href="/betrics"
          icon={<Rocket className="w-5 h-5" />}
          iconBg="#0F7A43"
          title="Betrics"
          stats={ws ? [
            { label: 'Phase en cours', value: currentPhase?.title ?? '—', sub: currentPhase?.end_date ? `fin ${currentPhase.end_date}` : undefined },
            { label: 'Tâches ouvertes', value: String(wsTasks.length) },
            { label: 'Objectifs atteints', value: `${goals.filter(g => g.done).length} / ${goals.length}`, sub: lastMetric?.followers != null ? `${lastMetric.followers.toLocaleString('fr-CA')} abonnés IG` : undefined },
          ] : [
            { label: 'Espace', value: 'À configurer', sub: 'Ouvre Betrics pour démarrer' },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2">
          <MyTasks tasks={myTasks} today={today} />
        </div>
        <PersoCalendar items={calendar} today={today} />
      </div>

      <NotesCard initialContent={(notesRes.data as { content: string } | null)?.content ?? ''} />
    </div>
  )
}

function SummaryCard({
  href, icon, iconBg, title, stats,
}: {
  href: string
  icon: React.ReactNode
  iconBg: string
  title: string
  stats: { label: string; value: string; sub?: string; tone?: 'warn' }[]
}) {
  return (
    <Link href={href} className="group bg-white rounded-[32px] p-6 flex flex-col gap-5 hover:shadow-[0_12px_40px_rgba(20,25,40,0.08)] transition-shadow">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-full text-white flex items-center justify-center" style={{ background: iconBg }}>{icon}</span>
          <p className="text-[20px] font-extrabold text-[#0B0B0F]">{title}</p>
        </div>
        <span className="w-10 h-10 rounded-full bg-[#F0F1F3] text-[#0B0B0F] flex items-center justify-center group-hover:bg-[#0B0B0F] group-hover:text-white transition-colors">
          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
        </span>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {stats.map(s => (
          <div key={s.label} className="bg-[#F6F7F9] rounded-2xl px-4 py-3 min-w-0">
            <p className="text-[12px] font-semibold text-gray-500 truncate">{s.label}</p>
            <p className="text-[20px] font-extrabold text-[#0B0B0F] truncate mt-0.5">{s.value}</p>
            {s.sub && <p className={`text-[12px] truncate ${s.tone === 'warn' ? 'text-red-600 font-semibold' : 'text-gray-500'}`}>{s.sub}</p>}
          </div>
        ))}
      </div>
    </Link>
  )
}

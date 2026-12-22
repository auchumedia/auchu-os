import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getAuthUser, getOrgContext } from '@/lib/org'
import { getBetricsAccess } from '@/lib/betrics'
import { fetchClientDeliverableRows } from '@/lib/deliverablesServer'
import { monthKeyFromDate } from '@/lib/deliverables'

export const dynamic = 'force-dynamic'

// ══════════════════════════════════════════════════════════════════════════════
// Notifications — calculées à la volée à partir des données existantes
// (aucune table dédiée) :
//   - tâches qui me sont assignées (7 derniers jours)
//   - tâches terminées à approuver (owner/director) et mes tâches approuvées
//   - livrables en retard (clients visibles pour mon rôle)
//   - échéances proches : mes tâches dues aujourd'hui/demain ou dépassées
//   - nouveaux membres de l'organisation (14 derniers jours)
//   - Betrics : tâches qui me sont assignées
// Le « lu / non lu » est géré côté navigateur (date de dernière ouverture).
// ══════════════════════════════════════════════════════════════════════════════

export interface AppNotification {
  id: string
  type: 'task_assigned' | 'task_to_approve' | 'task_approved' | 'late_deliverables' | 'due_soon' | 'overdue' | 'new_member' | 'betrics_task'
  title: string
  body?: string
  href?: string
  date: string // ISO — sert au tri et au calcul du non-lu
}

const DAY = 24 * 60 * 60 * 1000

function isoDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export async function GET() {
  const [ctx, betrics] = await Promise.all([getOrgContext(), getBetricsAccess()])
  if (!ctx && !betrics) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const supabase = await createClient()
  const now = new Date()
  const since7 = new Date(now.getTime() - 7 * DAY).toISOString()
  const since14 = new Date(now.getTime() - 14 * DAY).toISOString()
  const todayISO = isoDate(now)
  const tomorrowISO = isoDate(new Date(now.getTime() + DAY))
  const items: AppNotification[] = []

  const jobs: Promise<void>[] = []

  if (ctx) {
    const me = ctx.userId
    const ownerId = ctx.dataOwnerId
    const canApprove = ctx.isOwner || ctx.isDirector

    // Tâches assignées à moi récemment (par quelqu'un d'autre)
    jobs.push((async () => {
      const { data } = await supabase
        .from('tasks').select('id, title, created_at, assigned_by, status')
        .eq('assigned_to', me).neq('assigned_by', me)
        .in('status', ['a_faire', 'en_cours'])
        .gte('created_at', since7)
        .order('created_at', { ascending: false }).limit(10)
      for (const t of data ?? []) {
        items.push({ id: `assigned:${t.id}`, type: 'task_assigned', title: 'Nouvelle tâche assignée', body: t.title, href: '/dashboard/taches', date: t.created_at })
      }
    })())

    // Mes tâches approuvées récemment
    jobs.push((async () => {
      const { data } = await supabase
        .from('tasks').select('id, title, approved_at')
        .eq('assigned_to', me).eq('status', 'approuve')
        .gte('approved_at', since7)
        .order('approved_at', { ascending: false }).limit(10)
      for (const t of data ?? []) {
        if (!t.approved_at) continue
        items.push({ id: `approved:${t.id}`, type: 'task_approved', title: 'Tâche approuvée ✓', body: t.title, href: '/dashboard/taches', date: t.approved_at })
      }
    })())

    // Tâches terminées en attente d'approbation (owner/director)
    if (canApprove) {
      jobs.push((async () => {
        const { data } = await supabase
          .from('tasks').select('id, title, updated_at')
          .eq('user_id', ownerId).eq('status', 'termine')
          .order('updated_at', { ascending: false }).limit(10)
        for (const t of data ?? []) {
          items.push({ id: `to_approve:${t.id}`, type: 'task_to_approve', title: 'Tâche à approuver', body: t.title, href: '/dashboard/taches', date: t.updated_at })
        }
      })())
    }

    // Échéances : mes tâches dues aujourd'hui / demain, ou déjà dépassées
    jobs.push((async () => {
      const { data } = await supabase
        .from('tasks').select('id, title, deadline')
        .eq('assigned_to', me).in('status', ['a_faire', 'en_cours'])
        .not('deadline', 'is', null).lte('deadline', tomorrowISO)
        .order('deadline', { ascending: true }).limit(10)
      for (const t of data ?? []) {
        const overdue = t.deadline < todayISO
        const label = overdue ? 'Échéance dépassée' : t.deadline === todayISO ? "Échéance aujourd'hui" : 'Échéance demain'
        items.push({
          id: `due:${t.id}:${t.deadline}`, type: overdue ? 'overdue' : 'due_soon',
          title: label, body: t.title, href: '/dashboard/taches',
          // Remonte une fois par jour tant que la tâche n'est pas faite.
          date: `${todayISO}T00:00:00.000Z`,
        })
      }
    })())

    // Livrables en retard
    jobs.push((async () => {
      let clientIds: string[] | null = null
      if (!canApprove) {
        if (!ctx.teamId) return
        const { data: tc } = await supabase.from('team_clients').select('client_id').eq('team_id', ctx.teamId)
        clientIds = (tc ?? []).map(c => c.client_id)
      }
      const mk = monthKeyFromDate(now)
      const { rows } = await fetchClientDeliverableRows(supabase, ownerId, clientIds, mk, mk)
      const late = rows.filter(r => r.totalLate > 0)
      if (late.length === 0) return
      const total = late.reduce((s, r) => s + r.totalLate, 0)
      items.push({
        id: `late:${todayISO}:${total}`, type: 'late_deliverables',
        title: `${total} livrable${total > 1 ? 's' : ''} en retard`,
        body: late.slice(0, 3).map(r => r.name).join(', ') + (late.length > 3 ? ` +${late.length - 3}` : ''),
        href: late.length === 1 ? `/dashboard/clients/${late[0].id}` : '/dashboard',
        date: `${todayISO}T00:00:00.000Z`,
      })
    })())

    // Nouveaux membres
    if (ctx.org && canApprove) {
      jobs.push((async () => {
        const { data } = await supabase
          .from('org_members').select('id, user_id, joined_at')
          .eq('org_id', ctx.org!.id).eq('status', 'actif')
          .gte('joined_at', since14)
          .order('joined_at', { ascending: false }).limit(10)
        if (!data?.length) return
        const { data: profiles } = await supabase.from('profiles').select('id, full_name, email').in('id', data.map(m => m.user_id))
        for (const m of data) {
          const p = profiles?.find(x => x.id === m.user_id)
          items.push({
            id: `member:${m.id}`, type: 'new_member', title: "Nouveau membre dans l'équipe",
            body: p?.full_name || p?.email || undefined, href: '/dashboard/equipe', date: m.joined_at,
          })
        }
      })())
    }
  }

  // Betrics : tâches qui me sont assignées
  if (betrics) {
    jobs.push((async () => {
      const user = await getAuthUser()
      if (!user) return
      const { data } = await supabase
        .from('ws_tasks').select('id, title, created_at, created_by')
        .eq('workspace_id', betrics.workspaceId).eq('assigned_to', user.id)
        .neq('status', 'termine').gte('created_at', since7)
        .order('created_at', { ascending: false }).limit(10)
      for (const t of data ?? []) {
        if (t.created_by === user.id) continue
        items.push({ id: `betrics:${t.id}`, type: 'betrics_task', title: 'Betrics · tâche assignée', body: t.title, href: '/betrics/taches', date: t.created_at })
      }
    })())
  }

  // Une source en erreur ne doit jamais faire tomber toute la cloche.
  await Promise.allSettled(jobs)
  items.sort((a, b) => b.date.localeCompare(a.date))

  return NextResponse.json({ items: items.slice(0, 30) }, { headers: { 'Cache-Control': 'no-store' } })
}

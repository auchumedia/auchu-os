import Link from 'next/link'
import { CheckCircle2, Video, AlertTriangle, ListTodo } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getOrgContext } from '@/lib/org'
import { workspaceOrFilter, isRealWorkspace, type Workspace } from '@/lib/workspaces'
import { cn, formatDate } from '@/lib/utils'
import type { BentoWeekTask } from './Bento'

type SupabaseClient = Awaited<ReturnType<typeof createClient>>
type OrgCtx = NonNullable<Awaited<ReturnType<typeof getOrgContext>>>

const DOW_LABELS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']

// ══════════════════════════════════════════════════════════════════════════════
// "À faire maintenant" — une seule carte pleine largeur, trois colonnes
// (refonte visuelle du dashboard AuchuMedia, apparence/regroupement
// seulement). Fusionne : les tâches de la semaine (ex-WeekTasksCard de
// Bento.tsx, retirée de la grille agence — toujours utilisée telle quelle
// par le tableau de bord "Moi", BentoGoal.tsx, jamais touchée ici), "En
// attente d'approbation" et "Prêts à filmer cette semaine" (déjà ici
// avant). "Clients en retard" est retiré (le retard est déjà visible dans
// Livrables du mois) — logique de données des colonnes restantes
// strictement inchangée : rendue côté serveur, toujours au mois/semaine
// réels, scopée par rôle via resolveClientIds comme le reste du dashboard.
// ══════════════════════════════════════════════════════════════════════════════

const scopedIn = (ids: string[]) => (ids.length > 0 ? ids : ['00000000-0000-0000-0000-000000000000'])

// clientIds === null : pas de filtrage (owner/director, toute l'org).
// clientIds === [...] : scopé à une équipe (stratege/monteur).
async function resolveClientIds(supabase: SupabaseClient, ctx: OrgCtx): Promise<string[] | null> {
  if (ctx.isOwner || ctx.isDirector) return null
  if (!ctx.teamId) return []
  const { data: tc } = await supabase.from('team_clients').select('client_id').eq('team_id', ctx.teamId)
  return (tc ?? []).map(c => c.client_id)
}

// Tâches de la semaine (aujourd'hui → +6 jours) — scopée par rôle comme
// /dashboard/taches (owner/director : toute l'org ; sinon, assignées).
// Reprise à l'identique de l'ancienne fetchWeekTasks (dashboard/page.tsx),
// déplacée ici puisque la colonne "Cette semaine" vit désormais dans cette
// carte plutôt que dans la grille bento.
async function fetchWeekTasks(supabase: SupabaseClient, ctx: OrgCtx, ownerId: string, now: Date, workspace: Workspace): Promise<BentoWeekTask[]> {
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
  if (isRealWorkspace(workspace)) q = q.or(workspaceOrFilter(workspace))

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

const STATUS_STYLES: Record<string, { label: string; bg: string; fg: string }> = {
  a_faire:  { label: 'À faire',   bg: '#F0F1F3', fg: '#0B0B0F' },
  en_cours: { label: 'En cours',  bg: '#E7EDFB', fg: '#2342C9' },
  termine:  { label: 'Terminé',   bg: '#E4F4EA', fg: '#0F7A43' },
  approuve: { label: 'Approuvé',  bg: '#E4F4EA', fg: '#0F7A43' },
  retard:   { label: 'En retard', bg: '#FBE7E5', fg: '#B3261E' },
}

export default async function ToDoSection({
  supabase, ctx, ownerId, now, workspace,
}: {
  supabase: SupabaseClient
  ctx: OrgCtx
  ownerId: string
  now: Date
  workspace: Workspace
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

  const [pendingApprovalRes, readyToShootRes, weekTasks] = await Promise.all([
    pendingApprovalQuery,
    readyToShootQuery,
    fetchWeekTasks(supabase, ctx, ownerId, now, workspace),
  ])

  const pendingApproval = (pendingApprovalRes.data ?? []) as any[]
  const readyToShoot = (readyToShootRes.data ?? []) as any[]

  return (
    <section className="font-manrope bg-white rounded-[32px] p-6 flex flex-col gap-5">
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-[#0B0B0F]" aria-hidden="true" />
        <h2 className="text-[20px] font-extrabold text-[#0B0B0F]">À faire maintenant</h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <WeekTasksColumn tasks={weekTasks} />
        <ToDoColumn
          divider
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
        <ToDoColumn
          divider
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
      </div>
    </section>
  )
}

function ColumnHeader({
  icon: Icon, iconClass, title, count,
}: {
  icon: React.ElementType
  iconClass: string
  title: string
  count: number
}) {
  return (
    <div className="flex items-center gap-2 mb-2">
      <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0', iconClass)}>
        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
      </div>
      <p className="text-sm font-bold text-[#0B0B0F] flex-1 truncate">{title}</p>
      <span className="text-xs text-gray-400 flex-shrink-0">{count}</span>
    </div>
  )
}

// Colonne "Cette semaine" — reprend l'affichage de l'ex-WeekTasksCard
// (pastille jour + pilule de statut), dans le langage visuel des deux
// autres colonnes (en-tête icône/titre/compteur).
function WeekTasksColumn({ tasks }: { tasks: BentoWeekTask[] }) {
  return (
    <div className="flex flex-col gap-1">
      <ColumnHeader icon={ListTodo} iconClass="bg-[#F0F1F3] text-[#0B0B0F]" title="Cette semaine" count={tasks.length} />
      {tasks.length === 0 ? (
        <p className="text-xs text-gray-400 py-4 text-center">Aucune tâche cette semaine.</p>
      ) : (
        <div className="flex flex-col">
          {tasks.map(t => {
            const style = t.isLate ? STATUS_STYLES.retard : (STATUS_STYLES[t.status] ?? STATUS_STYLES.a_faire)
            const content = (
              <div className="flex items-center gap-3 py-2.5">
                <div className="w-9 h-9 rounded-full bg-[#F0F1F3] flex items-center justify-center text-[11px] font-extrabold text-[#0B0B0F] flex-shrink-0">
                  {t.dayLabel}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm text-[#0B0B0F] truncate">{t.title}</p>
                  {t.clientName && <p className="text-xs text-gray-400 truncate">{t.clientName}</p>}
                </div>
                <span className="rounded-full px-2.5 py-1 text-[11px] font-bold flex-shrink-0" style={{ background: style.bg, color: style.fg }}>
                  {style.label}
                </span>
              </div>
            )
            return t.href ? (
              <Link key={t.id} href={t.href} className="border-t border-[#ECEEF1] first:border-t-0 hover:bg-gray-50/60 -mx-2 px-2 rounded-xl transition-colors">
                {content}
              </Link>
            ) : (
              <div key={t.id} className="border-t border-[#ECEEF1] first:border-t-0">{content}</div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function ToDoColumn({
  icon, iconClass, title, emptyLabel, items, divider,
}: {
  icon: React.ElementType
  iconClass: string
  title: string
  emptyLabel: string
  items: { id: string; primary: string; secondary?: string; meta?: string; href?: string }[]
  divider?: boolean
}) {
  return (
    <div className={cn('flex flex-col gap-1', divider && 'md:border-l md:border-[#ECEEF1] md:pl-6')}>
      <ColumnHeader icon={icon} iconClass={iconClass} title={title} count={items.length} />
      {items.length === 0 ? (
        <p className="text-xs text-gray-400 py-4 text-center">{emptyLabel}</p>
      ) : (
        <div className="flex flex-col">
          {items.map(item => {
            const content = (
              <div className="py-2.5">
                <p className="text-sm font-medium text-[#0B0B0F] truncate">{item.primary}</p>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  {item.secondary && <p className="text-xs text-gray-400 truncate">{item.secondary}</p>}
                  {item.meta && <span className="text-xs text-gray-400 flex-shrink-0">{item.meta}</span>}
                </div>
              </div>
            )
            return item.href ? (
              <Link
                key={item.id}
                href={item.href}
                className="border-t border-[#ECEEF1] first:border-t-0 hover:bg-gray-50/60 -mx-2 px-2 rounded-xl transition-colors"
              >
                {content}
              </Link>
            ) : (
              <div key={item.id} className="border-t border-[#ECEEF1] first:border-t-0">{content}</div>
            )
          })}
        </div>
      )}
    </div>
  )
}

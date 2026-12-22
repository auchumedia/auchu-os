import Link from 'next/link'
import { CheckCircle2, Video, AlertTriangle } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getOrgContext } from '@/lib/org'
import { fetchClientDeliverableRows } from '@/lib/deliverablesServer'
import { monthKeyFromDate } from '@/lib/deliverables'
import { cn, formatDate } from '@/lib/utils'

type SupabaseClient = Awaited<ReturnType<typeof createClient>>
type OrgCtx = NonNullable<Awaited<ReturnType<typeof getOrgContext>>>

// ══════════════════════════════════════════════════════════════════════════════
// "À faire maintenant" — extrait de l'ancien FinanceSection.tsx (supprimé,
// refonte visuelle du dashboard AuchuMedia) et restylé dans le langage
// visuel du nouveau bento (cartes blanches rounded-[32px], accent noir
// #0B0B0F, Manrope). Logique de données strictement inchangée : rendue côté
// serveur, toujours au mois réel (indépendante de toute navigation par
// mois), scopée par rôle via resolveClientIds comme le reste du dashboard.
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

export default async function ToDoSection({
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
    <section className="font-manrope">
      <div className="flex items-center gap-2 mb-4">
        <AlertTriangle className="w-4 h-4 text-[#0B0B0F]" aria-hidden="true" />
        <h2 className="text-[20px] font-extrabold text-[#0B0B0F]">À faire maintenant</h2>
      </div>

      {!hasAnything ? (
        <div className="bg-white rounded-[32px] p-10 text-center">
          <p className="text-sm text-gray-400">Rien à signaler pour l'instant — tout est à jour.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <ToDoCard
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
          <ToDoCard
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
          <ToDoCard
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

function ToDoCard({
  icon: Icon, iconClass, title, emptyLabel, items,
}: {
  icon: React.ElementType
  iconClass: string
  title: string
  emptyLabel: string
  items: { id: string; primary: string; secondary?: string; meta?: string; href?: string }[]
}) {
  return (
    <article className="bg-white rounded-[32px] p-6 flex flex-col gap-1">
      <div className="flex items-center gap-2 mb-2">
        <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0', iconClass)}>
          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
        </div>
        <p className="text-sm font-bold text-[#0B0B0F] flex-1 truncate">{title}</p>
        <span className="text-xs text-gray-400 flex-shrink-0">{items.length}</span>
      </div>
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
    </article>
  )
}

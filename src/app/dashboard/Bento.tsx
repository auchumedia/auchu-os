import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { cn, formatCurrency, avatarSolidColorFromName, getInitials } from '@/lib/utils'
import { roleLabel, manageableRoles } from '@/lib/roles'
import type { OrgRole } from '@/types'
import ThisMonthCard from './ThisMonthCard'
import DeliverablesCard from './DeliverablesCard'
import InviteMemberButton from '@/components/team/InviteMemberButton'

export interface BentoDeliverableRow {
  id: string
  name: string
  logo_url: string | null
  totalDue: number
  totalDelivered: number
  totalLate: number
}

export interface BentoCalendarDay {
  day: number
  isToday: boolean
  hasDelivery: boolean
}

export interface BentoWeekTask {
  id: string
  title: string
  clientName: string | null
  deadline: string | null
  status: string
  isLate: boolean
  dayLabel: string
  href?: string
}

export interface BentoTeamMember {
  id: string
  name: string
  role: OrgRole
  avatarUrl: string | null
}

const DOW = ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di']

const STATUS_STYLES: Record<string, { label: string; bg: string; fg: string }> = {
  a_faire:  { label: 'À faire',   bg: '#F0F1F3', fg: '#0B0B0F' },
  en_cours: { label: 'En cours',  bg: '#E7EDFB', fg: '#2342C9' },
  termine:  { label: 'Terminé',   bg: '#E4F4EA', fg: '#0F7A43' },
  approuve: { label: 'Approuvé',  bg: '#E4F4EA', fg: '#0F7A43' },
  retard:   { label: 'En retard', bg: '#FBE7E5', fg: '#B3261E' },
}

// ══════════════════════════════════════════════════════════════════════════════
// Grille bento du tableau de bord — purement visuelle, aucun calcul métier :
// toutes les données reçues en props sont déjà calculées/scopées par rôle
// côté serveur (dashboard/page.tsx). Les cartes "Revenus", "Ce mois-ci" et
// "Équipe" ne sont tout simplement pas rendues si les props correspondantes
// sont absentes — un non-owner/non-director ne les reçoit jamais (ni la
// donnée, ni le composant).
//
// Grille 12 colonnes (une seule sous md) : Livrables (8) + Équipe (4) ;
// Finances (4) + Revenus de l'année civile (8). "Cette semaine" (tâches),
// le mini-calendrier et "Clients en retard" vivent désormais ailleurs —
// fusionnés dans la carte "À faire maintenant" (ToDoSection.tsx) pour les
// deux premiers, retiré pour le troisième (redondant avec le retard déjà
// visible dans Livrables du mois). CalendarCard et WeekTasksCard restent
// exportés ci-dessous : toujours utilisés tels quels par le tableau de bord
// "Moi" (BentoGoal.tsx), jamais touchés par cette refonte agence.
// ══════════════════════════════════════════════════════════════════════════════
export default function Bento({
  orgName, subtitle, monthLabel,
  deliverableRows,
  yearRevenue,
  thisMonth,
  teamMembers,
  isOwner,
}: {
  orgName: string
  subtitle: string
  monthLabel: string
  deliverableRows: BentoDeliverableRow[]
  yearRevenue?: { year: number; currentMonthIndex: number; data: { label: string; amount: number }[] }
  thisMonth?: { revenue: number; expenses: number; profit: number }
  teamMembers?: BentoTeamMember[]
  isOwner: boolean
}) {
  return (
    <div className="font-manrope flex flex-col gap-6">
      <div>
        <h1 className="m-0 text-[32px] md:text-[44px] leading-[1.1] font-light text-[#7A828D] tracking-tight">
          Où en est <b className="font-extrabold text-[#0B0B0F]">{orgName}</b> ?
        </h1>
        <p className="mt-2 text-sm text-gray-500">{subtitle}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
        <DeliverablesCard initialRows={deliverableRows} initialMonthLabel={monthLabel} />

        {teamMembers && <TeamCard members={teamMembers} isOwner={isOwner} />}

        {thisMonth && (
          <ThisMonthCard revenue={thisMonth.revenue} expenses={thisMonth.expenses} profit={thisMonth.profit} />
        )}

        {yearRevenue && (
          <RevenueChartCard
            data={yearRevenue.data}
            title={`Revenus · ${yearRevenue.year}`}
            currentIndex={yearRevenue.currentMonthIndex}
            className="md:col-span-8"
          />
        )}
      </div>
    </div>
  )
}

// `className` : chaque appelant contrôle son propre placement dans sa grille
// (col-span-8 sur la grille 12 colonnes de l'agence ; aucune classe — donc
// span par défaut — sur la grille 3 colonnes du tableau de bord "Moi",
// BentoGoal.tsx, inchangée). `title`/`currentIndex` : optionnels, pour ne
// pas dupliquer ce composant entre les deux usages —
//   - Moi (BentoGoal.tsx) : fenêtre glissante de 6 mois, aucun des deux
//     prop fourni → titre par défaut "Revenus · 6 mois", mois courant =
//     dernière barre (comportement inchangé).
//   - Agence (dashboard/page.tsx) : année civile janvier→décembre, les deux
//     fournis explicitement → titre "Revenus · {année}", mois courant =
//     l'index réel du mois (pas forcément la dernière barre).
export function RevenueChartCard({
  data, className, title, currentIndex,
}: {
  data: { label: string; amount: number }[]
  className?: string
  title?: string
  currentIndex?: number
}) {
  const max = Math.max(1, ...data.map(d => d.amount))
  const total = data.reduce((s, d) => s + d.amount, 0)
  const best = data.reduce((b, d) => (d.amount > b.amount ? d : b), data[0])
  const activeIndex = currentIndex ?? data.length - 1
  const isCurrentMonth = (i: number) => i === activeIndex

  return (
    <article className={cn('bg-white rounded-[32px] p-6 flex flex-col gap-3.5', className)}>
      <div className="flex justify-between items-start gap-2">
        <div>
          <p className="text-[14px] font-semibold text-gray-500">{title ?? `Revenus · ${data.length} mois`}</p>
          <p className="text-[28px] font-extrabold text-[#0B0B0F] tracking-tight mt-0.5">{formatCurrency(total)}</p>
          {best && best.amount > 0 && (
            <p className="text-[12.5px] font-bold text-emerald-700">{best.label} · meilleur mois</p>
          )}
        </div>
        <span className="w-10 h-10 rounded-full bg-[#0B0B0F] text-white flex items-center justify-center flex-shrink-0">
          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
        </span>
      </div>
      <div className="flex items-end justify-between gap-2 h-[180px] mt-auto">
        {data.map((d, i) => (
          <div key={d.label} className="flex-1 flex flex-col items-center gap-2 justify-end h-full">
            <div
              className={cn('w-full max-w-[34px] rounded-full', isCurrentMonth(i) ? 'bg-[#0B0B0F]' : 'bg-[#E1E4E9]')}
              style={{ height: `${Math.max(4, Math.round((d.amount / max) * 100))}%` }}
              title={formatCurrency(d.amount)}
            />
            <span className="text-[11px] font-semibold text-gray-500">{d.label}</span>
          </div>
        ))}
      </div>
    </article>
  )
}

export function CalendarCard({ monthLabel, days }: { monthLabel: string; days: (BentoCalendarDay | null)[] }) {
  return (
    <article className="bg-white rounded-[32px] p-6">
      <div className="flex justify-between items-baseline gap-2">
        <p className="text-[20px] font-extrabold text-[#0B0B0F]">{monthLabel}</p>
      </div>
      <div className="grid grid-cols-7 gap-1 mt-3.5 text-center">
        {DOW.map(d => (
          <div key={d} className="text-[11.5px] font-bold text-gray-500 pb-1.5">{d}</div>
        ))}
        {days.map((d, i) => (
          <div
            key={i}
            className={cn(
              'h-8 flex flex-col items-center justify-center rounded-full text-[13px] font-semibold relative',
              d?.isToday ? 'bg-[#0B0B0F] text-white' : 'text-[#0B0B0F]'
            )}
          >
            {d?.day ?? ''}
            {d?.hasDelivery && (
              <span
                className={cn('absolute bottom-0.5 w-[4px] h-[4px] rounded-full', d.isToday ? 'bg-white' : 'bg-[#2342C9]')}
                aria-hidden="true"
              />
            )}
          </div>
        ))}
      </div>
    </article>
  )
}

export function WeekTasksCard({ tasks }: { tasks: BentoWeekTask[] }) {
  const done = tasks.filter(t => t.status === 'termine' || t.status === 'approuve').length

  return (
    <article className="md:col-span-2 bg-white rounded-[32px] p-6 flex flex-col gap-1">
      <div className="flex justify-between items-center mb-2">
        <p className="text-[20px] font-extrabold text-[#0B0B0F]">Cette semaine</p>
        <span className="text-[13px] font-semibold text-gray-500">
          {tasks.length === 0 ? 'Rien de prévu' : `${done} sur ${tasks.length} terminée${done !== 1 ? 's' : ''}`}
        </span>
      </div>
      {tasks.length === 0 ? (
        <p className="text-sm text-gray-400 py-6 text-center">Aucune tâche cette semaine.</p>
      ) : (
        tasks.map(t => {
          const style = t.isLate ? STATUS_STYLES.retard : (STATUS_STYLES[t.status] ?? STATUS_STYLES.a_faire)
          const content = (
            <>
              <div className="w-[42px] h-[42px] rounded-full bg-[#F0F1F3] flex items-center justify-center text-[12px] font-extrabold text-[#0B0B0F] flex-shrink-0">
                {t.dayLabel}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-[14.5px] text-[#0B0B0F] truncate">{t.title}</p>
                {t.clientName && <p className="text-[12.5px] text-gray-500 truncate">{t.clientName}</p>}
              </div>
              <span className="rounded-full px-3.5 py-1.5 text-[12.5px] font-bold flex-shrink-0" style={{ background: style.bg, color: style.fg }}>
                {style.label}
              </span>
            </>
          )
          return t.href ? (
            <Link key={t.id} href={t.href} className="flex items-center gap-3.5 py-3 border-t border-[#ECEEF1] first:border-t-0 hover:bg-gray-50/60 -mx-2 px-2 rounded-xl transition-colors">
              {content}
            </Link>
          ) : (
            <div key={t.id} className="flex items-center gap-3.5 py-3 border-t border-[#ECEEF1] first:border-t-0">
              {content}
            </div>
          )
        })
      )}
    </article>
  )
}

function TeamCard({ members, isOwner }: { members: BentoTeamMember[]; isOwner: boolean }) {
  return (
    <article className="md:col-span-4 bg-white rounded-[32px] p-6 flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-[20px] font-extrabold text-[#0B0B0F]">Équipe</p>
        {isOwner && <InviteMemberButton manageableRoles={manageableRoles('owner')} />}
      </div>
      {members.length === 0 ? (
        <p className="text-sm text-gray-400 py-4 text-center">Aucun membre pour l'instant.</p>
      ) : (
        <div className="flex flex-col">
          {members.map(m => {
            const badge = roleLabel(m.role)
            return (
              <div key={m.id} className="flex items-center gap-3 py-2.5 border-t border-[#ECEEF1] first:border-t-0">
                {m.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.avatarUrl} alt="" className="w-10 h-10 rounded-full object-cover flex-shrink-0" />
                ) : (
                  <div className={cn('w-10 h-10 rounded-full flex items-center justify-center text-white font-extrabold text-[13px] flex-shrink-0', avatarSolidColorFromName(m.name))}>
                    {getInitials(m.name)}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-[14px] text-[#0B0B0F] truncate">{m.name}</p>
                  <p className="text-[12.5px] text-gray-500 truncate">{badge.label}</p>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </article>
  )
}

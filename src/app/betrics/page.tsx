import Link from 'next/link'
import { ArrowUpRight, Lightbulb, Clapperboard, ListTodo, Target, CheckCircle2, Circle, CircleDot } from 'lucide-react'
import { cn } from '@/lib/utils'
import { localISODate } from '@/lib/localDate'
import SetupNeeded from './SetupNeeded'
import { loadBetrics, fetchRows, fetchPeople } from './data'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Betrics' }

const HORIZON = { court: 'Court terme', moyen: 'Moyen terme', long: 'Long terme' } as Record<string, string>

// Vue d'ensemble Betrics : où on en est vers le lancement, ce qui s'en vient.
export default async function BetricsPage() {
  const b = await loadBetrics()
  if (b.status !== 'ok') return <SetupNeeded />

  const ws = b.workspaceId
  const [phases, tasks, ideas, content, goals, metrics, people] = await Promise.all([
    fetchRows('phases', ws), fetchRows('tasks', ws), fetchRows('ideas', ws),
    fetchRows('content', ws), fetchRows('goals', ws), fetchRows('metrics', ws), fetchPeople(ws),
  ])
  const today = localISODate()

  const done = phases.filter(p => p.status === 'termine').length
  const current = phases.find(p => p.status === 'en_cours')
  const launchPhase = [...phases].reverse().find(p => p.end_date)
  const daysToLaunch = launchPhase?.end_date
    ? Math.ceil((new Date(`${launchPhase.end_date}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86400000)
    : null

  const openTasks = tasks.filter(t => t.status !== 'termine')
    .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'))
  const nextContent = content.filter(c => c.status !== 'publie')
    .sort((a, b) => (a.planned_date ?? '9999').localeCompare(b.planned_date ?? '9999'))
  const lastMetric = [...metrics].sort((a, b) => b.entry_date.localeCompare(a.entry_date))[0]
  const prevMetric = [...metrics].sort((a, b) => b.entry_date.localeCompare(a.entry_date))[1]
  const personName = (id: string | null) => people.find(p => p.id === id)?.name.split(' ')[0]

  return (
    <div className="font-manrope flex flex-col gap-6">
      <div>
        <h1 className="m-0 text-[32px] md:text-[44px] leading-[1.1] font-light text-[#7A828D] tracking-tight">
          Où en est <b className="font-extrabold text-[#0B0B0F]">Betrics</b> ?
        </h1>
        <p className="mt-2 text-sm text-gray-500">
          {current ? `Phase en cours : ${current.title}` : phases.length ? 'Aucune phase en cours' : 'Commence par tracer ta feuille de route'}
          {daysToLaunch != null && daysToLaunch >= 0 && ` · ${daysToLaunch} jour${daysToLaunch !== 1 ? 's' : ''} avant « ${launchPhase!.title} »`}
        </p>
      </div>

      {/* Feuille de route */}
      <Link href="/betrics/feuille-de-route" className="group bg-white rounded-[32px] p-6 flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[20px] font-extrabold text-[#0B0B0F]">Feuille de route</p>
            <p className="text-[13px] text-gray-500">{done} phase{done !== 1 ? 's' : ''} terminée{done !== 1 ? 's' : ''} sur {phases.length}</p>
          </div>
          <Arrow />
        </div>
        {phases.length === 0 ? (
          <p className="text-sm text-gray-400">Ajoute tes phases : Développement → Bêta privée → Bêta publique → Lancement…</p>
        ) : (
          <ol className="flex gap-2 overflow-x-auto pb-1">
            {phases.map((p, i) => (
              <li key={p.id} className={cn(
                'flex-1 min-w-[150px] rounded-2xl px-4 py-3 border-2',
                p.status === 'en_cours' ? 'border-[#0B0B0F] bg-white' : p.status === 'termine' ? 'border-transparent bg-emerald-50' : 'border-transparent bg-[#F6F7F9]'
              )}>
                <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-gray-500">
                  {p.status === 'termine' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : p.status === 'en_cours' ? <CircleDot className="w-3.5 h-3.5 text-[#2342C9]" /> : <Circle className="w-3.5 h-3.5" />}
                  Phase {i + 1}
                </div>
                <p className="font-extrabold text-[14.5px] text-[#0B0B0F] mt-1 truncate">{p.title}</p>
                {p.end_date && <p className="text-[12px] text-gray-500">fin {new Date(`${p.end_date}T12:00:00`).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' })}</p>}
              </li>
            ))}
          </ol>
        )}
      </Link>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
        <Kpi label="Tâches ouvertes" value={String(openTasks.length)} href="/betrics/taches" icon={ListTodo} />
        <Kpi label="Idées à trier" value={String(ideas.filter(i => i.status === 'idee').length)} href="/betrics/idees" icon={Lightbulb} />
        <Kpi label="Contenus en préparation" value={String(nextContent.length)} href="/betrics/contenu" icon={Clapperboard} />
        <Kpi
          label="Abonnés Instagram"
          value={lastMetric?.followers != null ? Number(lastMetric.followers).toLocaleString('fr-CA') : '—'}
          sub={lastMetric?.followers != null && prevMetric?.followers != null ? `${lastMetric.followers - prevMetric.followers >= 0 ? '+' : ''}${(lastMetric.followers - prevMetric.followers).toLocaleString('fr-CA')} depuis le ${prevMetric.entry_date}` : 'Entre tes stats'}
          href="/betrics/stats"
          icon={ArrowUpRight}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <ListCard title="Prochaines tâches" href="/betrics/taches" empty="Aucune tâche ouverte.">
          {openTasks.slice(0, 6).map(t => (
            <Row key={t.id} primary={t.title}
              secondary={[personName(t.assigned_to), t.status === 'en_cours' ? 'En cours' : null].filter(Boolean).join(' · ') || undefined}
              meta={t.due_date ? new Date(`${t.due_date}T12:00:00`).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' }) : undefined}
              late={!!t.due_date && t.due_date < today} />
          ))}
        </ListCard>

        <ListCard title="Contenu à venir" href="/betrics/contenu" empty="Aucune idée de contenu.">
          {nextContent.slice(0, 6).map(c => (
            <Row key={c.id} primary={c.title} secondary={`${String(c.format).charAt(0).toUpperCase()}${String(c.format).slice(1)} · ${({ idee: 'Idée', planifie: 'Planifié', tourne: 'Tourné', monte: 'Monté' } as Record<string, string>)[c.status] ?? c.status}`}
              meta={c.planned_date ? new Date(`${c.planned_date}T12:00:00`).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' }) : undefined} />
          ))}
        </ListCard>

        <ListCard title="Objectifs" href="/betrics/objectifs" empty="Aucun objectif." icon={Target}>
          {goals.filter(g => !g.done).slice(0, 6).map(g => {
            const pct = g.target_value ? Math.min(100, Math.round((Number(g.current_value ?? 0) / Number(g.target_value)) * 100)) : null
            return (
              <div key={g.id} className="py-2.5 border-t border-[#ECEEF1] first:border-t-0">
                <div className="flex justify-between gap-2">
                  <p className="font-bold text-[14px] text-[#0B0B0F] truncate">{g.title}</p>
                  <span className="text-[12px] text-gray-500 flex-shrink-0">{HORIZON[g.horizon]}</span>
                </div>
                {pct != null && (
                  <div className="h-1.5 rounded-full bg-[#ECEEF1] overflow-hidden mt-1.5">
                    <div className="h-full rounded-full bg-[#0B0B0F]" style={{ width: `${pct}%` }} />
                  </div>
                )}
              </div>
            )
          })}
        </ListCard>
      </div>
    </div>
  )
}

function Arrow() {
  return (
    <span className="w-10 h-10 rounded-full bg-[#F0F1F3] text-[#0B0B0F] flex items-center justify-center group-hover:bg-[#0B0B0F] group-hover:text-white transition-colors flex-shrink-0">
      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
    </span>
  )
}

function Kpi({ label, value, sub, href, icon: Icon }: { label: string; value: string; sub?: string; href: string; icon: React.ElementType }) {
  return (
    <Link href={href} className="bg-white rounded-[28px] p-5 flex flex-col gap-1 hover:shadow-[0_12px_40px_rgba(20,25,40,0.08)] transition-shadow">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-semibold text-gray-500">{label}</p>
        <Icon className="w-4 h-4 text-gray-400" aria-hidden="true" />
      </div>
      <p className="text-[30px] font-extrabold text-[#0B0B0F] tracking-tight tabular-nums">{value}</p>
      {sub && <p className="text-[12px] text-gray-500 truncate">{sub}</p>}
    </Link>
  )
}

function ListCard({ title, href, empty, children }: { title: string; href: string; empty: string; icon?: React.ElementType; children: React.ReactNode }) {
  const hasItems = Array.isArray(children) ? children.length > 0 : !!children
  return (
    <article className="bg-white rounded-[32px] p-6 flex flex-col gap-1">
      <Link href={href} className="group flex items-center justify-between mb-2">
        <p className="text-[20px] font-extrabold text-[#0B0B0F]">{title}</p>
        <Arrow />
      </Link>
      {hasItems ? children : <p className="text-sm text-gray-400 py-6 text-center">{empty}</p>}
    </article>
  )
}

function Row({ primary, secondary, meta, late }: { primary: string; secondary?: string; meta?: string; late?: boolean }) {
  return (
    <div className="flex items-center gap-3 py-2.5 border-t border-[#ECEEF1] first:border-t-0">
      <div className="flex-1 min-w-0">
        <p className="font-bold text-[14px] text-[#0B0B0F] truncate">{primary}</p>
        {secondary && <p className="text-[12.5px] text-gray-500 truncate">{secondary}</p>}
      </div>
      {meta && <span className={cn('text-[12.5px] flex-shrink-0', late ? 'text-red-600 font-bold' : 'text-gray-500')}>{meta}</span>}
    </div>
  )
}

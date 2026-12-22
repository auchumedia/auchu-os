import Link from 'next/link'
import { cn } from '@/lib/utils'

export interface MyTask {
  id: string
  title: string
  status: string
  due: string | null
  source: 'auchu' | 'betrics'
  context: string | null
  href: string
}

const SOURCE_STYLE = {
  auchu:   { label: 'Auchu',   cls: 'bg-[#0B0B0F] text-white' },
  betrics: { label: 'Betrics', cls: 'bg-[#0F7A43] text-white' },
}

function dueLabel(due: string | null, today: string) {
  if (!due) return { label: 'Sans date', cls: 'text-gray-400' }
  if (due < today) return { label: 'En retard', cls: 'text-red-600 font-bold' }
  if (due === today) return { label: "Aujourd'hui", cls: 'text-amber-600 font-bold' }
  const d = new Date(`${due}T12:00:00`)
  return { label: d.toLocaleDateString('fr-CA', { weekday: 'short', day: 'numeric', month: 'short' }), cls: 'text-gray-500' }
}

export default function MyTasks({ tasks, today }: { tasks: MyTask[]; today: string }) {
  return (
    <article className="bg-white rounded-[32px] p-6 flex flex-col gap-1 h-full">
      <div className="flex justify-between items-center mb-2">
        <p className="text-[20px] font-extrabold text-[#0B0B0F]">Mes tâches</p>
        <span className="text-[13px] font-semibold text-gray-500">{tasks.length} ouverte{tasks.length !== 1 ? 's' : ''}</span>
      </div>
      {tasks.length === 0 ? (
        <p className="text-sm text-gray-400 py-8 text-center">Aucune tâche ouverte. Profites-en ✌️</p>
      ) : (
        <div className="flex flex-col max-h-[460px] overflow-y-auto -mx-2 px-2">
          {tasks.map(t => {
            const due = dueLabel(t.due, today)
            const src = SOURCE_STYLE[t.source]
            return (
              <Link key={`${t.source}-${t.id}`} href={t.href} className="flex items-center gap-3.5 py-3 border-t border-[#ECEEF1] first:border-t-0 hover:bg-gray-50/60 -mx-2 px-2 rounded-xl transition-colors">
                <span className={cn('w-2.5 h-2.5 rounded-full flex-shrink-0', t.status === 'en_cours' ? 'bg-blue-500' : 'bg-gray-300')} aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-[14.5px] text-[#0B0B0F] truncate">{t.title}</p>
                  {t.context && <p className="text-[12.5px] text-gray-500 truncate">{t.context}</p>}
                </div>
                <span className={cn('text-[12.5px] flex-shrink-0', due.cls)}>{due.label}</span>
                <span className={cn('rounded-full px-2.5 py-1 text-[11px] font-bold flex-shrink-0', src.cls)}>{src.label}</span>
              </Link>
            )
          })}
        </div>
      )}
    </article>
  )
}

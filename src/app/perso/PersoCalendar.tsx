'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface CalendarItem {
  id: string
  date: string // AAAA-MM-JJ
  title: string
  kind: 'task' | 'content' | 'event' | 'betrics'
  href?: string
}

const KIND = {
  task:    { label: 'Tâche',      dot: 'bg-[#2342C9]' },
  content: { label: 'Contenu',    dot: 'bg-amber-500' },
  event:   { label: 'Événement',  dot: 'bg-violet-500' },
  betrics: { label: 'Betrics',    dot: 'bg-[#0F7A43]' },
} as const

const DOW = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

function pad(n: number) { return String(n).padStart(2, '0') }

// Calendrier perso — tâches, contenus planifiés, événements et contenu
// Betrics sur un mois ; clic sur un jour = liste du jour.
export default function PersoCalendar({ items, today }: { items: CalendarItem[]; today: string }) {
  const [ty, tm] = today.split('-').map(Number)
  const [offset, setOffset] = useState(0) // 0 = mois courant, 1 = suivant
  const [selected, setSelected] = useState(today)

  const year = tm + offset > 12 ? ty + 1 : ty
  const month = ((tm - 1 + offset) % 12) + 1
  const daysInMonth = new Date(year, month, 0).getDate()
  const firstWeekday = (new Date(year, month - 1, 1).getDay() + 6) % 7

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>()
    for (const it of items) {
      const arr = map.get(it.date) ?? []
      arr.push(it)
      map.set(it.date, arr)
    }
    return map
  }, [items])

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' })
  const selectedItems = byDate.get(selected) ?? []
  const selectedLabel = new Date(`${selected}T12:00:00`).toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <article className="bg-white rounded-[32px] p-6 flex flex-col gap-4">
      <div className="flex justify-between items-center">
        <p className="text-[20px] font-extrabold text-[#0B0B0F] first-letter:uppercase">{monthLabel}</p>
        <div className="flex gap-1">
          <button type="button" aria-label="Mois précédent" disabled={offset === 0} onClick={() => setOffset(0)}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-gray-100 disabled:opacity-30">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button type="button" aria-label="Mois suivant" disabled={offset === 1} onClick={() => setOffset(1)}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-gray-100 disabled:opacity-30">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {DOW.map((d, i) => <div key={i} className="text-[11.5px] font-bold text-gray-500 pb-1">{d}</div>)}
        {Array.from({ length: firstWeekday }).map((_, i) => <div key={`e${i}`} />)}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const iso = `${year}-${pad(month)}-${pad(i + 1)}`
          const dayItems = byDate.get(iso) ?? []
          const kinds = Array.from(new Set(dayItems.map(x => x.kind))).slice(0, 3)
          const isToday = iso === today
          const isSel = iso === selected
          return (
            <button
              key={iso}
              type="button"
              onClick={() => setSelected(iso)}
              className={cn(
                'h-9 rounded-full text-[13px] font-semibold flex flex-col items-center justify-center relative transition-colors',
                isToday ? 'bg-[#0B0B0F] text-white' : isSel ? 'bg-[#F0F1F3] text-[#0B0B0F]' : 'text-[#0B0B0F] hover:bg-gray-50'
              )}
            >
              {i + 1}
              {kinds.length > 0 && (
                <span className="absolute bottom-0.5 flex gap-[2px]" aria-hidden="true">
                  {kinds.map(k => <span key={k} className={cn('w-[4px] h-[4px] rounded-full', isToday ? 'bg-white' : KIND[k].dot)} />)}
                </span>
              )}
            </button>
          )
        })}
      </div>

      <div className="border-t border-[#ECEEF1] pt-3">
        <p className="text-[13px] font-bold text-[#0B0B0F] first-letter:uppercase mb-2">{selectedLabel}</p>
        {selectedItems.length === 0 ? (
          <p className="text-[12.5px] text-gray-400">Rien de prévu.</p>
        ) : (
          <ul className="flex flex-col gap-1.5 max-h-[180px] overflow-y-auto">
            {selectedItems.map(it => {
              const row = (
                <span className="flex items-center gap-2 text-[13px] text-[#0B0B0F]">
                  <span className={cn('w-2 h-2 rounded-full flex-shrink-0', KIND[it.kind].dot)} />
                  <span className="truncate flex-1">{it.title}</span>
                  <span className="text-[11px] text-gray-400 flex-shrink-0">{KIND[it.kind].label}</span>
                </span>
              )
              return <li key={it.id}>{it.href ? <Link href={it.href} className="block hover:opacity-70">{row}</Link> : row}</li>
            })}
          </ul>
        )}
      </div>
    </article>
  )
}

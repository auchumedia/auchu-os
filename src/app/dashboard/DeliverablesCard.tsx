'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn, avatarSolidColorFromName, getInitials } from '@/lib/utils'
import type { BentoDeliverableRow } from './Bento'

// Carte "Livrables du mois" — navigable par mois, pour TOUS les rôles (la
// RLS/le scoping équipe sont déjà gérés par /api/deliverables, exactement
// comme pour la ligne initiale calculée côté serveur par dashboard/page.tsx
// — cf. src/app/api/deliverables/route.ts). Extraite de Bento.tsx en
// composant client pour porter cette navigation ; initialRows/
// initialMonthLabel évitent un flash de chargement au premier rendu (mois
// réel déjà calculé côté serveur).
function toMonthParam(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
function monthLabelFr(d: Date) {
  const label = d.toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}
function currentMonthDate() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1)
}
// Mois affiché strictement avant le mois réel actuel — purement pour choisir
// le libellé "non livrés" vs "d'ici la fin du mois".
function isMonthInPast(d: Date) {
  const now = new Date()
  return d.getFullYear() * 12 + d.getMonth() < now.getFullYear() * 12 + now.getMonth()
}

export default function DeliverablesCard({
  initialRows, initialMonthLabel,
}: {
  initialRows: BentoDeliverableRow[]
  initialMonthLabel: string
}) {
  const [monthDate, setMonthDate] = useState(currentMonthDate)
  const isCurrentMonth = toMonthParam(monthDate) === toMonthParam(currentMonthDate())
  const [rows, setRows] = useState(initialRows)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isCurrentMonth) { setRows(initialRows); setError(null); return }
    let cancelled = false
    setLoading(true)
    fetch(`/api/deliverables?month=${toMonthParam(monthDate)}`, { cache: 'no-store' })
      .then(r => r.json())
      .then(json => {
        if (cancelled) return
        if (json.error) { setError(json.error); setRows([]); return }
        setError(null)
        setRows(json.rows ?? [])
      })
      .catch(() => { if (!cancelled) setError('Impossible de charger les livrables.') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthDate, isCurrentMonth])

  function shiftMonth(delta: number) {
    setMonthDate(d => new Date(d.getFullYear(), d.getMonth() + delta, 1))
  }

  const monthLabel = isCurrentMonth ? initialMonthLabel : monthLabelFr(monthDate)
  const isPastMonth = isMonthInPast(monthDate)

  return (
    <article className="md:col-span-8 bg-white rounded-[32px] p-6 flex flex-col gap-4">
      <div className="flex justify-between items-center gap-3">
        <div>
          <p className="text-[20px] font-extrabold text-[#0B0B0F]">Livrables du mois</p>
          <p className="text-[13px] text-gray-500 mt-0.5">Le retard se reporte automatiquement au mois suivant</p>
        </div>
        <div className="flex items-center gap-0.5 bg-[#F0F1F3] rounded-full px-1 py-1 flex-shrink-0">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Mois précédent"
            className="p-1.5 rounded-full text-gray-500 hover:text-[#0B0B0F] hover:bg-white transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-[13px] font-bold text-[#0B0B0F] px-1.5 whitespace-nowrap min-w-[92px] text-center">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Mois suivant"
            className="p-1.5 rounded-full text-gray-500 hover:text-[#0B0B0F] hover:bg-white transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {error ? (
        <p className="text-sm text-red-600 text-center py-6">{error}</p>
      ) : loading ? (
        <div className="flex flex-col gap-4 py-1">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 animate-pulse">
              <div className="w-11 h-11 rounded-full bg-gray-100 flex-shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-32 bg-gray-100 rounded" />
                <div className="h-2 w-full bg-gray-100 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-6">Aucun contact avec un objectif de livrables ce mois-ci.</p>
      ) : (
        <div className="flex flex-col">
          {rows.map(r => {
            const remaining = Math.max(0, r.totalDue - r.totalDelivered)
            const pct = r.totalDue > 0 ? Math.min(100, Math.round((r.totalDelivered / r.totalDue) * 100)) : 100
            const barColor = r.totalLate > 0 ? 'bg-amber-500' : r.totalDelivered >= r.totalDue ? 'bg-emerald-500' : 'bg-[#0B0B0F]'
            const suffix = isPastMonth ? 'non livrés' : "d'ici la fin du mois"
            return (
              <Link
                key={r.id}
                href={`/dashboard/clients/${r.id}`}
                className="flex items-center gap-4 py-3.5 border-t border-[#ECEEF1] first:border-t-0 hover:bg-gray-50/60 -mx-2 px-2 rounded-xl transition-colors"
              >
                {r.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.logo_url} alt="" className="w-11 h-11 rounded-full object-cover flex-shrink-0" />
                ) : (
                  <div className={cn('w-11 h-11 rounded-full flex items-center justify-center text-white font-extrabold text-[13px] flex-shrink-0', avatarSolidColorFromName(r.name))}>
                    {getInitials(r.name)}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between gap-3 items-baseline">
                    <span className="font-bold text-[15px] text-[#0B0B0F] truncate">{r.name}</span>
                    <span className="text-[13px] font-bold text-[#0B0B0F] flex-shrink-0">{r.totalDelivered} / {r.totalDue}</span>
                  </div>
                  <p className={cn('text-[12.5px] mt-0.5 mb-2', r.totalLate > 0 ? 'text-red-600 font-medium' : 'text-gray-500')}>
                    {remaining === 0 ? 'À jour ✓' : `${remaining} à livrer ${suffix}`}
                    {r.totalLate > 0 && ` · ${r.totalLate} en retard`}
                  </p>
                  <div className="h-2 rounded-full bg-[#ECEEF1] overflow-hidden">
                    <div className={cn('h-full rounded-full', barColor)} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </article>
  )
}

'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { cn, formatCurrency } from '@/lib/utils'

export interface RevenueChartMonth {
  label: string
  amount: number
  // Mois complet + année ("Janvier 2026"), pour l'affichage au survol/focus/
  // toucher — optionnel : le tableau de bord "Moi" (BentoGoal.tsx, fenêtre
  // glissante de 6 mois) ne le fournit pas, et retombe alors sur `label`.
  fullLabel?: string
}

// `className` : chaque appelant contrôle son propre placement dans sa grille
// (col-span-8 sur la grille 12 colonnes de l'agence ; aucune classe — donc
// span par défaut — sur la grille 3 colonnes du tableau de bord "Moi",
// BentoGoal.tsx, inchangée). `title`/`currentIndex` : optionnels, pour ne
// pas dupliquer ce composant entre les deux usages —
//   - Moi (BentoGoal.tsx) : fenêtre glissante de 6 mois, aucun des deux prop
//     fourni → titre par défaut "Revenus · 6 mois", mois courant = dernière
//     barre (comportement inchangé).
//   - Agence (dashboard/page.tsx) : année civile janvier→décembre, les deux
//     fournis explicitement → titre "Revenus · {année}", mois courant =
//     l'index réel du mois (pas forcément la dernière barre).
//
// Interaction (survol/focus clavier/toucher) : une seule barre à la fois
// est mise en avant (noire) — celle survolée/focalisée/touchée si présente,
// sinon le mois courant par défaut. Le montant/libellé en en-tête bascule
// en conséquence ; la ligne "meilleur mois" reste statique (toujours le
// vrai meilleur mois de la série) pour qu'aucune ligne n'apparaisse/
// disparaisse — zéro saut de mise en page, cf. tabular-nums/whitespace-
// nowrap sur le montant. Un toucher hors des barres (tapIndex) revient au
// total via l'écouteur pointerdown ci-dessous.
export function RevenueChartCard({
  data, className, title, currentIndex,
}: {
  data: RevenueChartMonth[]
  className?: string
  title?: string
  currentIndex?: number
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const max = Math.max(1, ...data.map(d => d.amount))
  const total = data.reduce((s, d) => s + d.amount, 0)
  const best = data.reduce((b, d) => (d.amount > b.amount ? d : b), data[0])
  const defaultIndex = currentIndex ?? data.length - 1
  const highlightIndex = activeIndex ?? defaultIndex
  const active = activeIndex !== null ? data[activeIndex] : null

  // Un clic/toucher en dehors des barres revient au total — nécessaire pour
  // le tactile (pas de "mouseleave" sur mobile, un tap reste sélectionné
  // tant qu'on ne touche pas ailleurs). Sans effet sur la souris, qui gère
  // déjà son propre retour au total via onMouseLeave.
  useEffect(() => {
    if (activeIndex === null) return
    function handlePointerDown(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActiveIndex(null)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [activeIndex])

  return (
    <article className={cn('bg-white rounded-[32px] p-6 flex flex-col gap-3.5', className)}>
      <div className="flex justify-between items-start gap-2">
        <div>
          <p className="text-[14px] font-semibold text-gray-500 truncate">
            {active ? (active.fullLabel ?? active.label) : (title ?? `Revenus · ${data.length} mois`)}
          </p>
          <p className="text-[28px] font-extrabold text-[#0B0B0F] tracking-tight mt-0.5 tabular-nums whitespace-nowrap">
            {formatCurrency(active ? active.amount : total)}
          </p>
          {best && best.amount > 0 && (
            <p className="text-[12.5px] font-bold text-emerald-700">{best.label} · meilleur mois</p>
          )}
        </div>
        <span className="w-10 h-10 rounded-full bg-[#0B0B0F] text-white flex items-center justify-center flex-shrink-0">
          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
        </span>
      </div>
      <div ref={containerRef} className="flex items-end justify-between gap-2 h-[180px] mt-auto">
        {data.map((d, i) => {
          const monthLabel = d.fullLabel ?? d.label
          return (
            <button
              key={d.label}
              type="button"
              aria-label={`${monthLabel} : ${formatCurrency(d.amount)}`}
              onMouseEnter={() => setActiveIndex(i)}
              onMouseLeave={() => setActiveIndex(null)}
              onFocus={() => setActiveIndex(i)}
              onBlur={() => setActiveIndex(null)}
              onClick={() => setActiveIndex(i)}
              className="flex-1 flex flex-col items-center gap-2 justify-end h-full outline-none"
            >
              <div
                className={cn(
                  'w-full max-w-[34px] rounded-full transition-colors duration-200',
                  i === highlightIndex ? 'bg-[#0B0B0F]' : 'bg-[#E1E4E9]'
                )}
                style={{ height: `${Math.max(4, Math.round((d.amount / max) * 100))}%` }}
              />
              <span className="text-[11px] font-semibold text-gray-500">{d.label}</span>
            </button>
          )
        })}
      </div>
    </article>
  )
}

'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { cn, getInitials } from '@/lib/utils'
import type { Workspace } from '@/lib/workspaces'
import { WORKSPACE_COOKIE } from '@/lib/workspaces'

// Pastilles d'espace cliquables — owner seulement (cf. Header.tsx, qui ne
// rend ce composant que si showSwitcher === true). Le cookie n'est qu'une
// préférence d'affichage, jamais une frontière de sécurité (RLS inchangée,
// cf. migrations 059/060) — pas besoin de passer par une route API.
//
// router.refresh() relit le cookie côté serveur (dashboard/layout.tsx,
// dashboard/page.tsx, etc.) et renvoie des props fraîches aux composants
// serveur — mais les composants CLIENT enfants (TachesBoard, GoalCard,
// NotesCard…) qui copient ces props dans un useState au montage ne se
// resynchronisent pas tout seuls : c'est le key={workspace.id} posé sur ces
// composants, côté serveur, qui force leur remontage (cf. BentoGoal.tsx,
// dashboard/taches/page.tsx, dashboard/calendrier/page.tsx).
export default function WorkspaceSwitcher({
  workspaces, currentId,
}: {
  workspaces: Workspace[]
  currentId: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [pendingId, setPendingId] = useState<string | null>(null)

  function pick(id: string) {
    if (id === currentId || isPending) return
    setPendingId(id)
    document.cookie = `${WORKSPACE_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`
    startTransition(() => {
      router.refresh()
    })
  }

  return (
    <div
      role="tablist"
      aria-label="Espaces de travail"
      aria-busy={isPending}
      className={cn('bg-white rounded-full p-1.5 flex gap-1 flex-wrap transition-opacity', isPending && 'opacity-60')}
    >
      {workspaces.map(w => {
        const active = w.id === currentId
        const loadingThisOne = isPending && pendingId === w.id
        return (
          <button
            key={w.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={isPending}
            onClick={() => pick(w.id)}
            className={cn(
              'rounded-full pl-2 pr-4 py-2 text-sm font-bold flex items-center gap-2 transition-colors disabled:cursor-wait',
              active ? 'bg-[#0B0B0F] text-white' : 'text-gray-500 hover:bg-gray-100'
            )}
          >
            {loadingThisOne ? (
              <Loader2 className="w-6 h-6 p-1 animate-spin flex-shrink-0" aria-hidden="true" />
            ) : w.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={w.logo_url} alt="" className="w-6 h-6 rounded-full object-cover flex-shrink-0" />
            ) : (
              <span className={cn(
                'w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-extrabold flex-shrink-0',
                active ? 'bg-white/20' : 'bg-gray-200 text-gray-600'
              )}>
                {getInitials(w.name)}
              </span>
            )}
            {w.name}
          </button>
        )
      })}
    </div>
  )
}

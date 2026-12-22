'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn, getInitials } from '@/lib/utils'
import { isAgencyWorkspace, type Workspace } from '@/lib/workspaces'

const ZONE_HREF = { agency: '/dashboard', personal: '/moi' } as const

// Pastilles d'espace cliquables — owner seulement (cf. Header.tsx, qui ne
// rend ce composant que si showSwitcher === true). Juste deux zones d'URL
// distinctes (/dashboard, /moi, cf. docs/workspaces-plan.md "Option A") :
// un <Link> Next normal suffit désormais, chaque zone résout son propre
// espace depuis l'URL elle-même côté serveur, plus aucun cookie à écrire ni
// de rechargement complet du document à forcer.
export default function WorkspaceSwitcher({ workspaces }: { workspaces: Workspace[] }) {
  const pathname = usePathname()
  const activeZone: 'agency' | 'personal' = pathname.startsWith('/moi') ? 'personal' : 'agency'

  return (
    <div
      role="tablist"
      aria-label="Espaces de travail"
      className="bg-white rounded-full p-1.5 flex gap-1 flex-wrap items-center"
    >
      {workspaces.map(w => {
        const zone = w.kind === 'personal' ? 'personal' : 'agency'
        const active = zone === activeZone
        const isAgency = isAgencyWorkspace(w)
        return (
          <Link
            key={w.id}
            href={ZONE_HREF[zone]}
            role="tab"
            aria-selected={active}
            className={cn(
              // min-h-[52px] : la pastille AuchuMedia (36px) est plus grande
              // que celle de Moi (24px) — une hauteur minimale commune garde
              // les deux pastilles alignées malgré l'écart de taille.
              'rounded-full pl-2 pr-4 py-2 min-h-[52px] text-sm font-bold flex items-center gap-2 transition-colors',
              active ? 'bg-[#0B0B0F] text-white' : 'text-gray-500 hover:bg-gray-100'
            )}
          >
            {isAgency ? (
              // Wordmark empilé "AUCHU / MEDIA" (logo_url si défini un jour,
              // sinon icon-192.png par défaut) — agrandi à 36px pour rester
              // lisible (illisible à la taille standard des autres
              // pastilles) ; liseré blanc quand la pastille active est
              // noire, pour qu'il ne s'y fonde pas.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={w.logo_url || '/icon-192.png'}
                alt=""
                className={cn(
                  'w-9 h-9 rounded-full object-cover flex-shrink-0',
                  active && 'ring-2 ring-white'
                )}
              />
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
          </Link>
        )
      })}
    </div>
  )
}

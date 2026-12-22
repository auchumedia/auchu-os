'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn, getInitials } from '@/lib/utils'
import { isAgencyWorkspace, type Workspace } from '@/lib/workspaces'

const ZONE_HREF = { agency: '/dashboard', personal: '/moi' } as const

// Taille des pastilles (logo ou lettre) — UNE seule source pour les deux
// espaces, pour qu'elles restent toujours identiques (demande explicite :
// même diamètre pour AuchuMedia et Moi). PASTILLE_PX sert au calcul de la
// hauteur minimale du sélecteur ci-dessous ; PASTILLE_CLASS doit rester la
// classe Tailwind correspondante.
const PASTILLE_PX = 36
const PASTILLE_CLASS = 'w-9 h-9'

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
            // min-h calculé depuis PASTILLE_PX (+ py-2, 8px haut/bas) : garde
            // le sélecteur proportionné autour d'une pastille unique, desktop
            // comme mobile (aucune classe spécifique à un breakpoint ici).
            style={{ minHeight: PASTILLE_PX + 16 }}
            className={cn(
              'rounded-full pl-2 pr-4 py-2 text-sm font-bold flex items-center gap-2 transition-colors',
              active ? 'bg-[#0B0B0F] text-white' : 'text-gray-500 hover:bg-gray-100'
            )}
          >
            {isAgency ? (
              // Wordmark empilé "AUCHU / MEDIA" (logo_url si défini un jour,
              // sinon icon-192.png par défaut, la lettre "A" ne sert plus que
              // de repli théorique) — liseré blanc quand la pastille active
              // est noire, pour qu'il ne s'y fonde pas.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={w.logo_url || '/icon-192.png'}
                alt=""
                className={cn(PASTILLE_CLASS, 'rounded-full object-cover flex-shrink-0', active && 'ring-2 ring-white')}
              />
            ) : w.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={w.logo_url} alt="" className={cn(PASTILLE_CLASS, 'rounded-full object-cover flex-shrink-0')} />
            ) : (
              <span className={cn(
                PASTILLE_CLASS, 'rounded-full flex items-center justify-center text-[11px] font-extrabold flex-shrink-0',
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

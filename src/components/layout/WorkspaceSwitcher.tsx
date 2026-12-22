'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { workspaceFromPath, type WorkspaceInfo } from '@/lib/workspaces'
import WorkspaceLogo from './WorkspaceLogo'

// Sélecteur d'espaces (Perso → Auchu Media → Betrics). Chaque onglet est un
// simple lien vers l'accueil de l'espace : Next.js le précharge, donc la
// bascule est quasi instantanée.
export default function WorkspaceSwitcher({ workspaces }: { workspaces: WorkspaceInfo[] }) {
  const pathname = usePathname()
  const active = workspaceFromPath(pathname)

  return (
    <nav aria-label="Espaces de travail" className="bg-white rounded-full p-1.5 flex gap-1 max-w-full overflow-x-auto">
      {workspaces.map(ws => {
        const isActive = ws.key === active
        return (
          <Link
            key={ws.key}
            href={ws.href}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'flex items-center gap-2 rounded-full pl-1.5 pr-4 py-1.5 text-sm font-bold whitespace-nowrap transition-colors',
              isActive ? 'bg-[#0B0B0F] text-white' : 'text-[#0B0B0F] hover:bg-gray-100'
            )}
          >
            <WorkspaceLogo workspace={ws} size={28} />
            {ws.label}
          </Link>
        )
      })}
    </nav>
  )
}

'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { LogOut } from 'lucide-react'
import { buildNavSections, isNavItemActive } from '@/lib/nav'
import { roleLabel } from '@/lib/roles'
import { workspaceFromPath, type WorkspaceInfo, type WorkspaceKey } from '@/lib/workspaces'
import WorkspaceLogo from './WorkspaceLogo'
import type { OrgRole } from '@/types'

export default function Sidebar({
  workspaces, userName, role = 'owner', guest = false,
}: {
  workspaces: Record<WorkspaceKey, WorkspaceInfo>
  userName?: string
  role?: OrgRole
  guest?: boolean
}) {
  const pathname = usePathname()
  const router   = useRouter()
  const workspace = workspaces[workspaceFromPath(pathname)]

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/auth/login')
  }

  const navSections = buildNavSections(role, workspace.key, guest).filter(s => s.items.length > 0)
  const allItems = navSections.flatMap(s => s.items)
  const badge = roleLabel(role)

  return (
    <aside
      className="hidden md:flex flex-col items-center gap-4 self-start sticky top-6 flex-shrink-0"
      style={{ width: 'var(--sidebar-width, 80px)' }}
    >
      {/* Logo de l'espace actif : logo de l'agence, logo de Betrics ou ta
          photo pour Perso — change dès qu'on bascule d'espace. */}
      <Link href={workspace.href} className="group relative" aria-label={workspace.label}>
        <WorkspaceLogo workspace={workspace} size={56} />
        <SidebarTooltip label={workspace.label} sub={userName} />
      </Link>

      {/* Nav — pastille blanche, icônes rondes, actif en noir plein */}
      <nav aria-label="Navigation" className="bg-white rounded-[40px] p-2.5 flex flex-col items-center gap-2 shadow-sm">
        {allItems.map((item) => {
          const Icon = item.icon
          const isActive = isNavItemActive(item.href, pathname)
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'group relative w-12 h-12 flex items-center justify-center rounded-full transition-colors flex-shrink-0',
                isActive ? 'bg-[#0B0B0F] text-white' : 'text-gray-500 hover:text-[#0B0B0F] hover:bg-gray-100'
              )}
            >
              <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
              <SidebarTooltip label={item.label} />
            </Link>
          )
        })}
      </nav>

      {/* Bas — rôle + déconnexion, même esprit (pastille blanche) */}
      <div className="bg-white rounded-[40px] p-2.5 flex flex-col items-center gap-1 shadow-sm">
        {role !== 'owner' && !guest && (
          <span className={cn('text-[8px] px-1.5 py-0.5 rounded-full font-semibold mb-0.5', badge.cls)}>
            {badge.label}
          </span>
        )}
        <button
          onClick={handleLogout}
          aria-label="Déconnexion"
          className="group relative w-12 h-12 flex items-center justify-center rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
        >
          <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
          <SidebarTooltip label="Déconnexion" />
        </button>
      </div>
    </aside>
  )
}

function SidebarTooltip({ label, sub }: { label: string; sub?: string }) {
  return (
    <div
      className="pointer-events-none absolute left-full ml-3 top-1/2 -translate-y-1/2 z-20
                 bg-[#0B0B0F] text-white text-xs font-medium whitespace-nowrap px-3 py-1.5 rounded-lg shadow-lg
                 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0
                 transition-all duration-150"
    >
      {label}
      {sub && <span className="block text-[10px] text-gray-400 font-normal">{sub}</span>}
    </div>
  )
}

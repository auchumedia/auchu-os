'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { LogOut } from 'lucide-react'
import { buildNavSections, WORKSPACE_DEPENDENT_HREFS } from '@/lib/nav'
import { roleLabel } from '@/lib/roles'
import type { OrgRole } from '@/types'
import type { WorkspaceKind } from '@/lib/workspaces'

export default function Sidebar({
  agencyName, userName, role = 'owner', workspaceKind = 'agency',
}: {
  agencyName?: string
  userName?: string
  role?: OrgRole
  workspaceKind?: WorkspaceKind
}) {
  const pathname = usePathname()
  const router   = useRouter()

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/auth/login')
  }

  const navSections = buildNavSections(role, workspaceKind).filter(s => s.items.length > 0)
  const allItems = navSections.flatMap(s => s.items)
  const badge = roleLabel(role)

  return (
    <aside
      className="hidden md:flex flex-col items-center gap-4 self-start sticky top-7 flex-shrink-0"
      style={{ width: 'var(--sidebar-width, 80px)' }}
    >
      {/* Logo — icon.png en petit cercle, jamais le logo horizontal (ratio
          ~7:1, n'y tiendrait pas). icon.png est blanc sur fond noir : cercle
          rempli (object-cover, pas de marge) plutôt qu'un carré blanc —
          bg-black comblant les bords si jamais l'image n'est pas
          parfaitement carrée, + ring blanc discret pour que le cercle
          ressorte sur le fond noir. */}
      <div className="group relative">
        <div className="w-14 h-14 bg-[#0B0B0F] rounded-full ring-1 ring-white/10 flex items-center justify-center flex-shrink-0 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {/* "/icon.png" est intercepté par la convention App Router
              (src/app/icon.png, favicon) et renvoie une 500 — l'asset pour
              l'UI vit sous un nom distinct, /icon-192.png, pour ne jamais
              entrer en collision avec cette route générée. */}
          <img src="/icon-192.png" alt="AuchuOS" className="w-full h-full object-cover" />
        </div>
        <SidebarTooltip label={agencyName || 'AuchuOS'} sub={userName} />
      </div>

      {/* Nav — pastille blanche, icônes rondes, actif en noir plein */}
      <nav aria-label="Navigation" className="bg-white rounded-[40px] p-2.5 flex flex-col items-center gap-2 shadow-sm">
        {allItems.map((item) => {
          const Icon = item.icon
          const isActive =
            item.href === '/dashboard'
              ? pathname === '/dashboard'
              : pathname.startsWith(item.href)
          // Rechargement complet (<a>, pas <Link>) pour les pages dont le
          // contenu dépend de l'espace actif — cf. WORKSPACE_DEPENDENT_HREFS
          // (src/lib/nav.ts). La navigation douce de Next.js peut réutiliser
          // le rendu d'un autre espace malgré prefetch={false}/staleTimes=0
          // (cache du routeur client, hors de notre contrôle) — incident du
          // 2026-12-22. Un <a> garantit un document entièrement neuf.
          const Tag: any = WORKSPACE_DEPENDENT_HREFS.has(item.href) ? 'a' : Link
          return (
            <Tag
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
            </Tag>
          )
        })}
      </nav>

      {/* Bas — rôle + déconnexion, même esprit (pastille blanche) */}
      <div className="bg-white rounded-[40px] p-2.5 flex flex-col items-center gap-1 shadow-sm">
        {role !== 'owner' && (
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

'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { MoreHorizontal, LogOut } from 'lucide-react'
import { cn } from '@/lib/utils'
import { buildNavSections, WORKSPACE_DEPENDENT_HREFS } from '@/lib/nav'
import type { OrgRole } from '@/types'
import type { WorkspaceKind } from '@/lib/workspaces'
import CloseButton from '@/components/ui/CloseButton'

interface Props {
  role?: OrgRole
  workspaceKind?: WorkspaceKind
}

// Bar visible : section "Principal". Le reste (Équipe, Compte),
// dans le même ordre, va dans le menu "Plus".
export default function BottomNav({ role = 'owner', workspaceKind = 'agency' }: Props) {
  const pathname = usePathname()
  const router   = useRouter()
  const [open, setOpen] = useState(false)

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/auth/login')
  }

  const sections  = buildNavSections(role, workspaceKind)
  const barItems  = sections.find(s => s.key === 'principal')?.items ?? []
  const menuItems = sections.filter(s => s.key !== 'principal').flatMap(s => s.items)

  const isActive = (href: string) =>
    href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(href)

  return (
    <>
      {/* Bottom bar — pilule noire flottante, même esprit que la sidebar desktop */}
      <nav className="fixed bottom-3 left-3 right-3 z-40 flex md:hidden bg-ink rounded-3xl shadow-xl px-1.5 py-1.5 safe-area-inset-bottom">
        {barItems.map(({ href, icon: Icon, label }) => {
          // Rechargement complet pour les pages dont le contenu dépend de
          // l'espace actif — cf. WORKSPACE_DEPENDENT_HREFS (src/lib/nav.ts)
          // et l'incident du 2026-12-22.
          const Tag: any = WORKSPACE_DEPENDENT_HREFS.has(href) ? 'a' : Link
          return (
            <Tag
              key={href}
              href={href}
              className={cn(
                'flex-1 flex flex-col items-center justify-center gap-0.5 py-2 min-h-[52px] rounded-2xl text-[10px] font-medium transition-colors',
                isActive(href) ? 'bg-auchu-500 text-white' : 'text-gray-400'
              )}
            >
              <Icon className="w-5 h-5" />
              <span className="text-center leading-tight px-0.5">{label}</span>
            </Tag>
          )
        })}

        {/* Menu button */}
        {menuItems.length > 0 && (
          <button
            onClick={() => setOpen(true)}
            className={cn(
              'flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors min-h-[52px] rounded-2xl',
              open ? 'bg-auchu-500 text-white' : 'text-gray-400'
            )}
          >
            <MoreHorizontal className="w-5 h-5" />
            <span className="text-center leading-tight px-0.5">Plus</span>
          </button>
        )}
      </nav>

      {/* Bottom sheet overlay */}
      {open && (
        <>
          <div
            className="fixed inset-0 bg-black/30 z-50 md:hidden"
            onClick={() => setOpen(false)}
          />
          <div className="fixed bottom-0 left-0 right-0 z-50 md:hidden bg-white rounded-t-2xl shadow-2xl pb-safe">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <p className="font-semibold text-gray-900 text-sm">Plus</p>
              <CloseButton onClick={() => setOpen(false)} iconClassName="w-4 h-4 text-gray-500" />
            </div>
            <div className="p-3 space-y-1">
              {menuItems.map(({ href, icon: Icon, label }) => {
                const Tag: any = WORKSPACE_DEPENDENT_HREFS.has(href) ? 'a' : Link
                return (
                  <Tag
                    key={href}
                    href={href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      'flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors',
                      isActive(href)
                        ? 'bg-auchu-50 text-auchu-700'
                        : 'text-gray-700 hover:bg-gray-50'
                    )}
                  >
                    <Icon className="w-4.5 h-4.5 w-[18px] h-[18px]" />
                    {label}
                  </Tag>
                )
              })}
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-red-500 hover:bg-red-50 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Déconnexion
              </button>
            </div>
            <div className="h-6" />
          </div>
        </>
      )}
    </>
  )
}

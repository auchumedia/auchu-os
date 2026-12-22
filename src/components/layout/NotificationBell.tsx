'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Bell, CheckCircle2, ListTodo, AlertTriangle, Clock, UserPlus, BadgeCheck, Rocket,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { AppNotification } from '@/app/api/notifications/route'

const SEEN_KEY = 'auchuos:notifications:lastSeen'
const REFRESH_MS = 60_000

const ICONS: Record<AppNotification['type'], { icon: React.ElementType; cls: string }> = {
  task_assigned:     { icon: ListTodo,      cls: 'bg-blue-50 text-blue-600' },
  task_to_approve:   { icon: CheckCircle2,  cls: 'bg-amber-50 text-amber-600' },
  task_approved:     { icon: BadgeCheck,    cls: 'bg-emerald-50 text-emerald-600' },
  late_deliverables: { icon: AlertTriangle, cls: 'bg-red-50 text-red-600' },
  due_soon:          { icon: Clock,         cls: 'bg-amber-50 text-amber-600' },
  overdue:           { icon: Clock,         cls: 'bg-red-50 text-red-600' },
  new_member:        { icon: UserPlus,      cls: 'bg-violet-50 text-violet-600' },
  betrics_task:      { icon: Rocket,        cls: 'bg-emerald-50 text-emerald-700' },
}

function readSeen(): string {
  try { return localStorage.getItem(SEEN_KEY) ?? '' } catch { return '' }
}
function writeSeen(v: string) {
  try { localStorage.setItem(SEEN_KEY, v) } catch { /* navigation privée */ }
}

function relative(dateISO: string) {
  const diff = Date.now() - new Date(dateISO).getTime()
  const min = Math.round(diff / 60000)
  if (min < 1) return "à l'instant"
  if (min < 60) return `il y a ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `il y a ${h} h`
  const d = Math.round(h / 24)
  return d === 1 ? 'hier' : `il y a ${d} j`
}

// Cloche de l'en-tête : charge /api/notifications au montage, toutes les
// minutes et à chaque changement de page ; pastille = nombre de non-lues
// depuis la dernière ouverture du panneau.
export default function NotificationBell() {
  const [items, setItems] = useState<AppNotification[] | null>(null)
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const pathname = usePathname()

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' })
      if (!res.ok) { setItems(prev => prev ?? []); return }
      const json = await res.json()
      setItems(json.items ?? [])
    } catch { /* réseau — on garde l'état précédent */ }
  }, [])

  useEffect(() => { setSeen(readSeen()) }, [])
  useEffect(() => { load() }, [load, pathname])
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') load() }, REFRESH_MS)
    return () => clearInterval(id)
  }, [load])

  // Fermer au clic extérieur / Échap
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onKey) }
  }, [open])

  const unread = open ? 0 : (items ?? []).filter(i => i.date > seen).length

  function toggle() {
    const next = !open
    setOpen(next)
    if (next) {
      // Marque tout comme lu à l'ouverture (les non-lues restent surlignées
      // pendant que le panneau est ouvert, grâce à `seen` figé jusqu'à fermeture).
      writeSeen(new Date().toISOString())
    } else {
      setSeen(readSeen())
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={unread > 0 ? `Notifications (${unread} non lues)` : 'Notifications'}
        aria-expanded={open}
        className="relative w-[52px] h-[52px] rounded-full bg-white flex items-center justify-center text-[#0B0B0F] hover:bg-gray-50 transition-colors"
      >
        <Bell className="w-5 h-5" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute top-2 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F95640] text-white text-[10px] font-extrabold flex items-center justify-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="font-manrope absolute left-0 md:left-auto md:right-0 mt-2 w-[min(380px,calc(100vw-24px))] bg-white rounded-[24px] shadow-[0_20px_60px_rgba(20,25,40,0.18)] z-50 overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-4 pb-3">
            <p className="text-[16px] font-extrabold text-[#0B0B0F]">Notifications</p>
            {items && items.length > 0 && <span className="text-xs text-gray-500">{items.length}</span>}
          </div>
          <div className="max-h-[420px] overflow-y-auto pb-2">
            {items === null ? (
              <div className="px-5 py-8 space-y-3">
                {[0, 1, 2].map(i => <div key={i} className="h-10 rounded-xl bg-gray-100 animate-pulse" />)}
              </div>
            ) : items.length === 0 ? (
              <p className="text-sm text-gray-400 text-center px-5 py-10">Rien de nouveau — tout est à jour 🎉</p>
            ) : (
              items.map(n => {
                const cfg = ICONS[n.type]
                const Icon = cfg.icon
                const isNew = n.date > seen
                const inner = (
                  <div className={cn('flex gap-3 px-5 py-3 transition-colors', isNew ? 'bg-[#F4F6FF]' : '', n.href && 'hover:bg-gray-50')}>
                    <span className={cn('w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0', cfg.cls)}>
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-[13.5px] font-bold text-[#0B0B0F] truncate">{n.title}</p>
                        <span className="text-[11px] text-gray-400 flex-shrink-0">{relative(n.date)}</span>
                      </div>
                      {n.body && <p className="text-[12.5px] text-gray-500 truncate">{n.body}</p>}
                    </div>
                  </div>
                )
                return n.href ? (
                  <Link key={n.id} href={n.href} onClick={() => { setOpen(false); setSeen(readSeen()) }} className="block">{inner}</Link>
                ) : (
                  <div key={n.id}>{inner}</div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}

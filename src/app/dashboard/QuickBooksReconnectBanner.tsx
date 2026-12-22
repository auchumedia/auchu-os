'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'

// Bannière d'alerte — owner seulement (le parent, dashboard/page.tsx, ne la
// rend que pour ctx.isOwner), en haut du dashboard AuchuMedia. Invisible par
// défaut : ne s'affiche que si la connexion QuickBooks est expirée/révoquée
// côté Intuit (status === 'reconnect_required'), via /api/quickbooks/status
// — même source que le menu ⋯ de ThisMonthCard.tsx, qui garde aussi son
// propre accès direct à la reconnexion pour qui ne lirait pas cette
// bannière.
export default function QuickBooksReconnectBanner() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/quickbooks/status', { cache: 'no-store' })
      .then(r => r.json())
      .then(json => { if (!cancelled) setVisible(json.status === 'reconnect_required') })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  if (!visible) return null

  return (
    <div className="font-manrope bg-amber-50 border border-amber-200 rounded-[32px] px-6 py-4 flex items-center gap-4 flex-wrap">
      <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
        <AlertTriangle className="w-5 h-5" aria-hidden="true" />
      </div>
      <p className="text-sm text-amber-800 flex-1 min-w-[220px]">
        QuickBooks doit être reconnecté — la connexion a expiré ou a été révoquée côté Intuit.
      </p>
      <a href="/api/quickbooks/connect" className="btn-primary text-xs py-2 px-4 flex-shrink-0">
        Reconnecter
      </a>
    </div>
  )
}

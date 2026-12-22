'use client'

import { useEffect, useRef, useState } from 'react'
import { MoreHorizontal, RefreshCw, Link2Off, Loader2, X } from 'lucide-react'
import { cn, formatCurrency, formatDatetime } from '@/lib/utils'

// Carte noire "Ce mois-ci" — owner uniquement (le parent, dashboard/page.tsx,
// ne rend ce composant que pour ctx.isOwner ; revenue/expenses/profit sont
// déjà calculés côté serveur, scopés owner, jamais recalculés ici). La
// synchro/déconnexion QuickBooks réutilise les mêmes endpoints que
// FinanceSection (aucun changement de logique métier), rangés dans un menu
// discret plutôt qu'affichés en permanence.
const AUTO_SYNC_AFTER_MS = 60 * 60 * 1000 // 1h

type QboStatus = 'loading' | 'disconnected' | 'reconnect_required' | 'connected'
interface QboState {
  status: QboStatus
  companyName: string | null
  lastSyncAt: string | null
}

export default function ThisMonthCard({
  revenue, expenses, profit,
}: {
  revenue: number
  expenses: number
  profit: number
}) {
  const [qbo, setQbo] = useState<QboState>({ status: 'loading', companyName: null, lastSyncAt: null })
  const [syncing, setSyncing] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const [showDisconnectModal, setShowDisconnectModal] = useState(false)
  const autoSyncTried = useRef(false)

  async function refreshStatus() {
    try {
      const res = await fetch('/api/quickbooks/status')
      const json = await res.json()
      if (!res.ok) { setQbo(s => ({ ...s, status: 'disconnected' })); return }
      setQbo({ status: json.status ?? 'disconnected', companyName: json.companyName ?? null, lastSyncAt: json.lastSyncAt ?? null })
    } catch {
      setQbo(s => ({ ...s, status: 'disconnected' }))
    }
  }

  async function runSync() {
    setSyncing(true)
    try {
      await fetch('/api/quickbooks/sync', { method: 'POST' })
    } finally {
      setSyncing(false)
      await refreshStatus()
    }
  }

  async function disconnect(deleteImportedData: boolean) {
    setShowDisconnectModal(false)
    setMenuOpen(false)
    setDisconnecting(true)
    try {
      await fetch('/api/quickbooks/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deleteImportedData }),
      })
    } finally {
      setDisconnecting(false)
      await refreshStatus()
    }
  }

  useEffect(() => { refreshStatus() }, [])

  useEffect(() => {
    if (autoSyncTried.current) return
    if (qbo.status !== 'connected') return
    const last = qbo.lastSyncAt ? new Date(qbo.lastSyncAt).getTime() : 0
    if (Date.now() - last < AUTO_SYNC_AFTER_MS) return
    autoSyncTried.current = true
    runSync()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qbo.status, qbo.lastSyncAt])

  const revenueShare = revenue + expenses > 0 ? Math.round((revenue / (revenue + expenses)) * 1000) : 0

  return (
    <article className="font-manrope bg-[#0B0B0F] text-white rounded-[32px] p-6 flex flex-col gap-4 relative">
      <div className="flex justify-between items-center gap-2">
        <span className="text-sm font-semibold text-gray-400">Ce mois-ci</span>
        <div className="flex items-center gap-2">
          <span className="text-xs bg-[#1E2230] rounded-full px-3 py-1.5 font-bold flex items-center gap-1.5">
            <span className={cn('w-[7px] h-[7px] rounded-full', qboDotColor(qbo.status))} aria-hidden="true" />
            QuickBooks
          </span>
          <button
            type="button"
            aria-label="Options QuickBooks"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(o => !o)}
            className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {menuOpen && (
          <div
            role="menu"
            className="absolute top-14 right-6 z-20 bg-white text-[#0B0B0F] rounded-2xl shadow-2xl p-1.5 w-56 text-sm"
          >
            {qbo.status === 'connected' && (
              <>
                <button
                  role="menuitem"
                  onClick={() => { setMenuOpen(false); runSync() }}
                  disabled={syncing}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-gray-100 disabled:opacity-50 text-left"
                >
                  <RefreshCw className={cn('w-4 h-4', syncing && 'animate-spin')} aria-hidden="true" />
                  Synchroniser
                </button>
                <button
                  role="menuitem"
                  onClick={() => setShowDisconnectModal(true)}
                  disabled={disconnecting}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-red-50 text-red-600 disabled:opacity-50 text-left"
                >
                  {disconnecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2Off className="w-4 h-4" aria-hidden="true" />}
                  Déconnecter
                </button>
              </>
            )}
            {qbo.status === 'reconnect_required' && (
              <a role="menuitem" href="/api/quickbooks/connect" className="block px-3 py-2.5 rounded-xl hover:bg-gray-100">
                Reconnecter QuickBooks
              </a>
            )}
            {qbo.status === 'disconnected' && (
              <a role="menuitem" href="/api/quickbooks/connect" className="block px-3 py-2.5 rounded-xl hover:bg-gray-100">
                Connecter QuickBooks
              </a>
            )}
            {qbo.status === 'loading' && (
              <p className="px-3 py-2.5 text-gray-400">Chargement…</p>
            )}
          </div>
        )}
      </div>

      <div>
        <p className="text-xs text-gray-400">Profit</p>
        <p className={cn('text-[32px] font-extrabold leading-tight tracking-tight', profit < 0 && 'text-red-400')}>
          {formatCurrency(profit)}
        </p>
      </div>

      <div className="flex h-2.5 rounded-full overflow-hidden gap-[3px]" aria-hidden="true">
        <div className="bg-white rounded-full" style={{ flex: Math.max(revenueShare, 1) }} />
        <div className="bg-[#5C6479] rounded-full" style={{ flex: Math.max(1000 - revenueShare, 1) }} />
      </div>

      <div className="flex justify-between gap-3 text-sm">
        <div>
          <p className="text-gray-400">Revenus</p>
          <p className="font-extrabold text-[17px] mt-0.5">{formatCurrency(revenue)}</p>
        </div>
        <div className="text-right">
          <p className="text-gray-400">Dépenses</p>
          <p className="font-extrabold text-[17px] mt-0.5">{formatCurrency(expenses)}</p>
        </div>
      </div>

      <p className="text-xs text-gray-400 border-t border-[#242838] pt-3">
        {qbo.status === 'connected'
          ? (qbo.lastSyncAt ? `Synchronisé ${formatDatetime(qbo.lastSyncAt)}` : 'Pas encore synchronisé')
          : qbo.status === 'reconnect_required'
            ? 'QuickBooks doit être reconnecté'
            : qbo.status === 'loading' ? ' ' : 'QuickBooks non connecté'}
        {qbo.companyName ? ` · ${qbo.companyName}` : ''}
      </p>

      {showDisconnectModal && (
        <DisconnectConfirmModal onCancel={() => setShowDisconnectModal(false)} onConfirm={disconnect} />
      )}
    </article>
  )
}

function qboDotColor(status: QboStatus) {
  if (status === 'connected') return 'bg-[#4ADE80]'
  if (status === 'reconnect_required') return 'bg-amber-400'
  return 'bg-gray-500'
}

function DisconnectConfirmModal({
  onCancel, onConfirm,
}: {
  onCancel: () => void
  onConfirm: (deleteImportedData: boolean) => void
}) {
  const [deleteImportedData, setDeleteImportedData] = useState(true)

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onCancel}>
      <div className="bg-white text-[#0B0B0F] rounded-2xl shadow-2xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold">Déconnecter QuickBooks ?</h3>
          <button onClick={onCancel} aria-label="Fermer" className="p-1 rounded-lg hover:bg-gray-100 text-gray-400">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          Le jeton sera révoqué chez Intuit. Les entrées saisies à la main ne sont jamais supprimées.
        </p>
        <label className="flex items-start gap-2.5 mb-5 cursor-pointer">
          <input
            type="checkbox"
            checked={deleteImportedData}
            onChange={e => setDeleteImportedData(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-gray-300 text-auchu-600 focus:ring-auchu-500"
          />
          <span className="text-sm text-gray-700">
            Supprimer aussi les données importées de QuickBooks (revenus et dépenses)
          </span>
        </label>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="btn-secondary flex-1">Annuler</button>
          <button
            type="button"
            onClick={() => onConfirm(deleteImportedData)}
            className="flex-1 justify-center inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white text-sm font-medium px-4 py-2 rounded-full transition-colors"
          >
            Déconnecter
          </button>
        </div>
      </div>
    </div>
  )
}

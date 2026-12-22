'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  MoreHorizontal, RefreshCw, Link2Off, Loader2, X, ChevronLeft, ChevronRight, Plus, Trash2,
} from 'lucide-react'
import { cn, formatCurrency, formatDate, formatDatetime } from '@/lib/utils'
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@/lib/finance'

// Carte noire "Ce mois-ci" — owner uniquement (le parent, dashboard/page.tsx,
// ne rend ce composant que pour ctx.isOwner). Reprend, depuis la suppression
// de l'ancien FinanceSection.tsx (refonte visuelle du dashboard AuchuMedia),
// trois fonctions qui n'existaient nulle part ailleurs : la navigation par
// mois, l'ajout de revenu/dépense, et — déjà présentes ici avant ce
// chantier — l'état + synchro + connexion/déconnexion QuickBooks.
//
// revenue/expenses/profit (props) correspondent au mois RÉEL, déjà calculés
// côté serveur (dashboard/page.tsx) — utilisés tels quels tant qu'on n'a pas
// navigué, pour un premier rendu sans flash de chargement. Naviguer vers un
// autre mois déclenche un fetch ciblé (mêmes routes que l'ajout d'entrée),
// jamais pour le mois courant.
const AUTO_SYNC_AFTER_MS = 60 * 60 * 1000 // 1h

type QboStatus = 'loading' | 'disconnected' | 'reconnect_required' | 'connected'
interface QboState {
  status: QboStatus
  companyName: string | null
  lastSyncAt: string | null
}

function currentMonthDate() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1)
}
function toMonthParam(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
function monthLabelFr(d: Date) {
  const label = d.toLocaleDateString('fr-CA', { month: 'long', year: 'numeric' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

async function fetchMonthTotals(monthParam: string) {
  const [rev, exp] = await Promise.all([
    fetch(`/api/finance/revenus?month=${monthParam}`, { cache: 'no-store' }).then(r => r.json()),
    fetch(`/api/finance/depenses?month=${monthParam}`, { cache: 'no-store' }).then(r => r.json()),
  ])
  const revenue  = ((rev.data ?? []) as { amount: number }[]).reduce((s, r) => s + Number(r.amount), 0)
  const expenses = ((exp.data ?? []) as { amount: number }[]).reduce((s, e) => s + Number(e.amount), 0)
  return { revenue, expenses, profit: revenue - expenses }
}

export default function ThisMonthCard({
  revenue: initialRevenue, expenses: initialExpenses, profit: initialProfit,
}: {
  revenue: number
  expenses: number
  profit: number
}) {
  const router = useRouter()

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
      router.refresh()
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
      router.refresh()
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

  // ── Navigation par mois ──────────────────────────────────────────────────
  const [monthDate, setMonthDate] = useState(currentMonthDate)
  const monthParam = toMonthParam(monthDate)
  const isCurrentMonth = monthParam === toMonthParam(currentMonthDate())
  const [override, setOverride] = useState<{ revenue: number; expenses: number; profit: number } | null>(null)
  const [monthLoading, setMonthLoading] = useState(false)

  useEffect(() => {
    if (isCurrentMonth) { setOverride(null); return }
    let cancelled = false
    setMonthLoading(true)
    fetchMonthTotals(monthParam)
      .then(totals => { if (!cancelled) setOverride(totals) })
      .finally(() => { if (!cancelled) setMonthLoading(false) })
    return () => { cancelled = true }
  }, [monthParam, isCurrentMonth])

  function shiftMonth(delta: number) {
    setMonthDate(d => new Date(d.getFullYear(), d.getMonth() + delta, 1))
  }

  const revenue  = override ? override.revenue  : initialRevenue
  const expenses = override ? override.expenses : initialExpenses
  const profit   = override ? override.profit   : initialProfit
  const revenueShare = revenue + expenses > 0 ? Math.round((revenue / (revenue + expenses)) * 1000) : 0

  // ── Ajout de revenu/dépense ──────────────────────────────────────────────
  const [formOpen, setFormOpen] = useState<'revenue' | 'expense' | null>(null)

  // ── Liste des entrées du mois consulté ───────────────────────────────────
  const [entriesOpen, setEntriesOpen] = useState(false)

  async function refreshAfterEntry() {
    if (isCurrentMonth) {
      router.refresh()
      return
    }
    // Le mois consulté ne change pas (monthParam identique) : un simple
    // router.refresh() ne suffirait pas à rafraîchir l'override local —
    // on refetch explicitement ce mois, puis on rafraîchit quand même les
    // props serveur (graphique 6 mois, livrables) en arrière-plan.
    setMonthLoading(true)
    try {
      setOverride(await fetchMonthTotals(monthParam))
    } finally {
      setMonthLoading(false)
    }
    router.refresh()
  }

  return (
    <article className="font-manrope bg-[#0B0B0F] text-white rounded-[32px] p-6 flex flex-col gap-4 relative">
      <div className="flex justify-between items-center gap-2 flex-wrap">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Mois précédent"
            className="p-1 rounded-full text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-sm font-semibold text-gray-400 min-w-[88px] text-center">
            {isCurrentMonth ? 'Ce mois-ci' : monthLabelFr(monthDate)}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Mois suivant"
            className="p-1 rounded-full text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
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

      <div className={cn('transition-opacity', monthLoading && 'opacity-50')}>
        <p className="text-xs text-gray-400">Profit</p>
        <p className={cn('text-[32px] font-extrabold leading-tight tracking-tight', profit < 0 && 'text-red-400')}>
          {formatCurrency(profit)}
        </p>
      </div>

      <div className="flex h-2.5 rounded-full overflow-hidden gap-[3px]" aria-hidden="true">
        <div className="bg-white rounded-full" style={{ flex: Math.max(revenueShare, 1) }} />
        <div className="bg-[#5C6479] rounded-full" style={{ flex: Math.max(1000 - revenueShare, 1) }} />
      </div>

      <div className={cn('flex justify-between gap-3 text-sm transition-opacity', monthLoading && 'opacity-50')}>
        <div>
          <p className="text-gray-400">Revenus</p>
          <p className="font-extrabold text-[17px] mt-0.5">{formatCurrency(revenue)}</p>
        </div>
        <div className="text-right">
          <p className="text-gray-400">Dépenses</p>
          <p className="font-extrabold text-[17px] mt-0.5">{formatCurrency(expenses)}</p>
        </div>
      </div>

      <div className="flex gap-2 text-xs">
        <button
          type="button"
          onClick={() => setFormOpen('revenue')}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-white/10 hover:bg-white/15 text-white py-2 font-medium transition-colors"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Revenu
        </button>
        <button
          type="button"
          onClick={() => setFormOpen('expense')}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-white/10 hover:bg-white/15 text-white py-2 font-medium transition-colors"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Dépense
        </button>
      </div>

      <button
        type="button"
        onClick={() => setEntriesOpen(true)}
        className="text-xs text-gray-400 hover:text-white underline text-left -mt-1"
      >
        Voir les entrées
      </button>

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

      {formOpen && (
        <EntryModal
          kind={formOpen}
          defaultDate={monthDate}
          onClose={() => setFormOpen(null)}
          onCreated={() => { setFormOpen(null); refreshAfterEntry() }}
        />
      )}

      {entriesOpen && (
        <EntriesModal
          monthParam={monthParam}
          monthLabel={isCurrentMonth ? 'Ce mois-ci' : monthLabelFr(monthDate)}
          onClose={() => setEntriesOpen(false)}
          onChanged={refreshAfterEntry}
        />
      )}
    </article>
  )
}

function qboDotColor(status: QboStatus) {
  if (status === 'connected') return 'bg-[#4ADE80]'
  if (status === 'reconnect_required') return 'bg-amber-400'
  return 'bg-gray-500'
}

// Ajout minimal — sans association à un contact (cf. WorkspaceFinanceCard,
// même esprit pour Betrics/Moi ; le lien revenu↔client reste disponible
// automatiquement via la synchro QuickBooks, qui le pose déjà). defaultDate
// retombe sur aujourd'hui si le mois consulté n'est pas le mois courant
// (éviter une date par défaut dans un mois différent de "aujourd'hui" sans
// que l'utilisateur l'ait choisi explicitement).
function EntryModal({
  kind, defaultDate, onClose, onCreated,
}: {
  kind: 'revenue' | 'expense'
  defaultDate: Date
  onClose: () => void
  onCreated: () => void
}) {
  const isCurrentMonth = toMonthParam(defaultDate) === toMonthParam(currentMonthDate())
  const [amount, setAmount]       = useState('')
  const [entryDate, setEntryDate] = useState(
    isCurrentMonth ? new Date().toISOString().split('T')[0] : defaultDate.toISOString().split('T')[0]
  )
  const [category, setCategory]   = useState<ExpenseCategory>(EXPENSE_CATEGORIES[0])
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const path = kind === 'revenue' ? 'revenus' : 'depenses'
    const body = kind === 'revenue'
      ? { amount, entry_date: entryDate, description }
      : { amount, entry_date: entryDate, category, description }

    const res = await fetch(`/api/finance/${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const json = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) { setError(json.error || 'Erreur'); return }
    onCreated()
  }

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white text-[#0B0B0F] rounded-2xl shadow-2xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold">{kind === 'revenue' ? 'Nouveau revenu' : 'Nouvelle dépense'}</h3>
          <button onClick={onClose} aria-label="Fermer" className="p-1 rounded-lg hover:bg-gray-100 text-gray-400">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label">Montant</label>
            <input type="number" step="0.01" min="0" required value={amount} onChange={e => setAmount(e.target.value)} className="input" placeholder="0.00" />
          </div>
          <div>
            <label className="label">Date</label>
            <input type="date" required value={entryDate} onChange={e => setEntryDate(e.target.value)} className="input" />
          </div>
          {kind === 'expense' && (
            <div>
              <label className="label">Catégorie</label>
              <select value={category} onChange={e => setCategory(e.target.value as ExpenseCategory)} className="select">
                {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="label">Description (optionnel)</label>
            <input type="text" value={description} onChange={e => setDescription(e.target.value)} className="input" />
          </div>
          {error && <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Annuler</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 justify-center disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Ajouter'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

interface RevenueEntry {
  id: string
  amount: number
  entry_date: string
  description: string | null
  source: string
  client?: { name: string } | { name: string }[] | null
}
interface ExpenseEntry {
  id: string
  category: string
  amount: number
  entry_date: string
  description: string | null
  source: string
}

// Panneau "Voir les entrées" — revenus + dépenses du mois consulté, dans
// l'ordre le plus récent d'abord. Seules les entrées source === 'manual'
// sont supprimables (bouton + confirmation) ; une entrée importée de
// QuickBooks ne peut être retirée que par une vraie synchro/déconnexion
// (sinon elle reviendrait au prochain sync), jamais depuis cette liste.
function EntriesModal({
  monthParam, monthLabel, onClose, onChanged,
}: {
  monthParam: string
  monthLabel: string
  onClose: () => void
  onChanged: () => void
}) {
  const [loading, setLoading] = useState(true)
  const [revenues, setRevenues] = useState<RevenueEntry[]>([])
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.all([
      fetch(`/api/finance/revenus?month=${monthParam}`, { cache: 'no-store' }).then(r => r.json()),
      fetch(`/api/finance/depenses?month=${monthParam}`, { cache: 'no-store' }).then(r => r.json()),
    ]).then(([rev, exp]) => {
      if (cancelled) return
      if (rev.error || exp.error) { setError(rev.error || exp.error); return }
      setRevenues(rev.data ?? [])
      setExpenses(exp.data ?? [])
    }).catch(() => { if (!cancelled) setError('Erreur de chargement') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [monthParam])

  const entries = useMemo(() => {
    const items = [
      ...revenues.map(r => ({
        kind: 'revenue' as const, id: r.id, amount: r.amount, date: r.entry_date, source: r.source,
        label: r.description || (Array.isArray(r.client) ? r.client[0]?.name : r.client?.name) || 'Revenu',
      })),
      ...expenses.map(e => ({
        kind: 'expense' as const, id: e.id, amount: e.amount, date: e.entry_date, source: e.source,
        label: e.description || e.category,
      })),
    ]
    return items.sort((a, b) => (a.date < b.date ? 1 : -1))
  }, [revenues, expenses])

  async function removeEntry(kind: 'revenue' | 'expense', id: string) {
    if (!confirm('Supprimer cette entrée ?')) return
    setDeletingId(id)
    const path = kind === 'revenue' ? 'revenus' : 'depenses'
    const res = await fetch(`/api/finance/${path}?id=${id}`, { method: 'DELETE' })
    setDeletingId(null)
    if (!res.ok) return
    if (kind === 'revenue') setRevenues(rs => rs.filter(r => r.id !== id))
    else setExpenses(es => es.filter(e => e.id !== id))
    onChanged()
  }

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white text-[#0B0B0F] rounded-2xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 flex-shrink-0">
          <h3 className="font-semibold">Entrées — {monthLabel}</h3>
          <button onClick={onClose} aria-label="Fermer" className="p-1 rounded-lg hover:bg-gray-100 text-gray-400">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto flex-1">
          {loading ? (
            <p className="text-sm text-gray-400 text-center py-10">Chargement…</p>
          ) : error ? (
            <p className="text-sm text-red-600 text-center py-10">{error}</p>
          ) : entries.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-10">Aucune entrée ce mois-ci.</p>
          ) : (
            <div className="divide-y divide-gray-50">
              {entries.map(item => {
                const isManual = item.source === 'manual'
                return (
                  <div key={`${item.kind}-${item.id}`} className="flex items-center gap-3 px-5 py-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm text-gray-800 truncate">{item.label}</p>
                        {!isManual && (
                          <span className="text-[9px] font-medium uppercase tracking-wide text-green-700 bg-green-50 rounded-full px-1.5 py-0.5 flex-shrink-0">
                            QuickBooks
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-400">{formatDate(item.date)}</p>
                    </div>
                    <span className={cn('text-sm font-medium flex-shrink-0', item.kind === 'revenue' ? 'text-green-600' : 'text-red-500')}>
                      {item.kind === 'revenue' ? '+' : '−'}{formatCurrency(item.amount)}
                    </span>
                    {isManual ? (
                      <button
                        onClick={() => removeEntry(item.kind, item.id)}
                        disabled={deletingId === item.id}
                        aria-label="Supprimer cette entrée"
                        className="p-1 rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50 transition-colors flex-shrink-0 disabled:opacity-50"
                      >
                        {deletingId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                      </button>
                    ) : (
                      <span className="w-[26px] flex-shrink-0" aria-hidden />
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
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

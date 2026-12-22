'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Loader2 } from 'lucide-react'
import { cn, formatCurrency } from '@/lib/utils'
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@/lib/finance'
import { isAgencyWorkspace, type Workspace } from '@/lib/workspaces'
import CloseButton from '@/components/ui/CloseButton'
import ModalShell from '@/components/ui/ModalShell'

// Carte "Ce mois-ci" des espaces non-agence (Betrics/Moi) — même esprit
// visuel que ThisMonthCard, mais SANS QuickBooks (service_role-only, lié à
// une seule entreprise réelle — n'a aucun sens hors d'AuchuMedia, cf.
// docs/workspaces-plan.md §2.3) et avec un ajout d'entrée minimal intégré
// (pas de contact/catégorie de client, ces espaces n'en ont pas). Écrit via
// /api/finance/revenus /depenses existants, avec `workspace_id: workspace.id`
// explicite dans le corps (résolu/validé côté serveur, cf.
// resolveTargetWorkspace(), src/lib/workspacesServer.ts) — permet d'afficher
// cette carte pour un espace différent de la zone courante (section
// "Betrics" sur le tableau de bord "Moi", qui l'a absorbé).
export default function WorkspaceFinanceCard({
  workspace, revenue, expenses, profit,
}: {
  workspace: Workspace
  revenue: number
  expenses: number
  profit: number
}) {
  const router = useRouter()
  const [formOpen, setFormOpen] = useState<'revenue' | 'expense' | null>(null)

  // Garde défensive explicite (bug du 2026-12-22) — jamais cette carte pour
  // l'espace agence, même si un appelant se trompait de workspace.
  if (isAgencyWorkspace(workspace)) {
    console.error('[WorkspaceFinanceCard] rendu refusé : workspace agency reçu par erreur', workspace.id)
    return null
  }

  const revenueShare = revenue + expenses > 0 ? Math.round((revenue / (revenue + expenses)) * 1000) : 0

  return (
    <article className="font-manrope bg-[#0B0B0F] text-white rounded-[32px] p-6 flex flex-col gap-4 relative">
      <div className="flex justify-between items-center gap-2">
        <span className="text-sm font-semibold text-gray-400">Ce mois-ci</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFormOpen('revenue')}
            className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Ajouter un revenu"
            title="Ajouter un revenu"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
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

      <button
        type="button"
        onClick={() => setFormOpen('expense')}
        className="text-xs text-gray-400 hover:text-white underline text-left -mt-1"
      >
        + Ajouter une dépense
      </button>

      {formOpen && (
        <EntryModal
          kind={formOpen}
          workspaceId={workspace.id}
          onClose={() => setFormOpen(null)}
          onCreated={() => { setFormOpen(null); router.refresh() }}
        />
      )}
    </article>
  )
}

function EntryModal({
  kind, workspaceId, onClose, onCreated,
}: {
  kind: 'revenue' | 'expense'
  workspaceId: string
  onClose: () => void
  onCreated: () => void
}) {
  const [amount, setAmount]       = useState('')
  const [entryDate, setEntryDate] = useState(new Date().toISOString().split('T')[0])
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
      ? { amount, entry_date: entryDate, description, workspace_id: workspaceId }
      : { amount, entry_date: entryDate, category, description, workspace_id: workspaceId }

    const res = await fetch(`/api/finance/${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const json = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) { setError(json.error || 'Erreur'); return }
    onCreated()
  }

  return (
    <ModalShell onClose={onClose} panelClassName="text-[#0B0B0F] p-5 md:max-w-sm md:rounded-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold">{kind === 'revenue' ? 'Nouveau revenu' : 'Nouvelle dépense'}</h3>
          <CloseButton onClick={onClose} className="md:p-1 md:rounded-lg md:hover:bg-gray-100 md:text-gray-400" iconClassName="w-4 h-4" />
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
    </ModalShell>
  )
}

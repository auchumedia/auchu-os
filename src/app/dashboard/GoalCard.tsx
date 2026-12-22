'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil, Loader2 } from 'lucide-react'
import { cn, formatCurrency } from '@/lib/utils'
import { isAgencyWorkspace, type Workspace } from '@/lib/workspaces'
import CloseButton from '@/components/ui/CloseButton'

interface Goal {
  id: string
  title: string
  target_amount: number
  period: 'month' | 'year'
}

// Carte objectif de revenu (Betrics/Moi) — modifiable par l'owner. Écrit
// via /api/workspaces/goal (RLS workspace_goals: owner-only, migration 060),
// jamais de logique de calcul ici au-delà de la barre de progression.
export default function GoalCard({
  workspace, goal, currentAmount,
}: {
  workspace: Workspace
  goal: Goal | null
  currentAmount: number
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [title, setTitle] = useState(goal?.title ?? 'Objectif de revenu')
  const [targetAmount, setTargetAmount] = useState(String(goal?.target_amount ?? ''))
  const [period, setPeriod] = useState<'month' | 'year'>(goal?.period ?? 'month')
  const [error, setError] = useState<string | null>(null)

  // Garde défensive explicite (bug du 2026-12-22) — jamais de carte
  // objectif pour l'espace agence, même si un appelant se trompait de
  // workspace. Après tous les hooks (règle des hooks React), avant tout
  // rendu ou effet de bord.
  if (isAgencyWorkspace(workspace)) {
    console.error('[GoalCard] rendu refusé : workspace agency reçu par erreur', workspace.id)
    return null
  }

  const pct = goal && goal.target_amount > 0 ? Math.min(100, Math.round((currentAmount / goal.target_amount) * 100)) : 0

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const res = await fetch('/api/workspaces/goal', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace_id: workspace.id, title, target_amount: targetAmount, period }),
    })
    const json = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) { setError(json.error || 'Erreur'); return }
    setEditing(false)
    router.refresh()
  }

  if (editing) {
    return (
      <article className="bg-white rounded-[32px] p-6 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <p className="text-[14px] font-semibold text-gray-500">Objectif de revenu</p>
          <CloseButton onClick={() => setEditing(false)} className="md:p-1 md:rounded-lg md:hover:bg-gray-100 md:text-gray-400" iconClassName="w-4 h-4" />
        </div>
        <form onSubmit={save} className="flex flex-col gap-2.5">
          <input
            value={title} onChange={e => setTitle(e.target.value)} placeholder="Titre de l'objectif"
            className="input text-sm" required
          />
          <div className="flex gap-2">
            <input
              value={targetAmount} onChange={e => setTargetAmount(e.target.value)} type="number" min="0" step="0.01"
              placeholder="Montant cible" className="input text-sm flex-1" required
            />
            <select value={period} onChange={e => setPeriod(e.target.value as 'month' | 'year')} className="select text-sm w-32">
              <option value="month">/ mois</option>
              <option value="year">/ an</option>
            </select>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <button type="submit" disabled={saving} className="btn-primary text-sm justify-center disabled:opacity-50">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Enregistrer'}
          </button>
        </form>
      </article>
    )
  }

  return (
    <article className="bg-[#0B0B0F] text-white rounded-[32px] p-6 flex flex-col gap-4 relative">
      <div className="flex justify-between items-start gap-2">
        <p className="text-sm font-semibold text-gray-400">{goal?.title ?? 'Objectif de revenu'}</p>
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label="Modifier l'objectif"
          className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0"
        >
          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {goal ? (
        <>
          <div>
            <p className="text-[32px] font-extrabold leading-tight tracking-tight">{formatCurrency(currentAmount)}</p>
            <p className="text-xs text-gray-400 mt-1">sur {formatCurrency(goal.target_amount)} {goal.period === 'year' ? 'par an' : 'par mois'}</p>
          </div>
          <div className="h-2.5 rounded-full bg-[#242838] overflow-hidden">
            <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs text-gray-400">{pct}% de l'objectif atteint</p>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-sm text-gray-300 hover:text-white underline text-left"
        >
          Définir un objectif de revenu…
        </button>
      )}
    </article>
  )
}

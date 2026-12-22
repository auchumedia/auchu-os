'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Trash2, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import BentoCard from '@/components/ui/BentoCard'

// ─── Onglet "Suppression" — owner UNIQUEMENT (cf. ClientDetail.tsx,
// canDeleteClient). Suppression définitive et irréversible d'un client :
// résumé des lignes touchées (cascade vs client_id vidé), confirmation
// forte par saisie du nom exact, bouton rouge désactivé tant que le client
// est actif. Même style que les autres onglets (InsightTab.tsx) : sélecteur
// de mois absent ici, mais mêmes classes "card"/"label"/btn-*.
// ══════════════════════════════════════════════════════════════════════════════

const CASCADE_LABELS: Record<string, string> = {
  calendar_events: 'Événements calendrier',
  team_clients: "Assignations d'équipe",
  client_platform_access: 'Accès plateformes',
  client_documents: 'Documents (+ fichiers Storage)',
  client_insights: 'Statistiques Insight',
  client_monthly_quotas: 'Overrides de quota mensuel',
}

const SET_NULL_LABELS: Record<string, string> = {
  projects: 'Projets',
  content_pieces: 'Contenus',
  invoices: 'Factures',
  tasks: 'Tâches',
  time_entries: 'Entrées de temps',
  finance_revenues: 'Entrées de revenus',
}

interface DeletionSummary {
  client: { id: string; name: string; status: string }
  cascade: Record<string, number>
  setNull: Record<string, number>
}

interface Props {
  clientId: string
  clientName: string
  clientStatus: string
}

export default function DeletionTab({ clientId, clientName, clientStatus }: Props) {
  const router = useRouter()
  const [summary, setSummary] = useState<DeletionSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [confirmText, setConfirmText] = useState('')
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    setLoading(true)
    setLoadError(null)
    fetch(`/api/clients/${clientId}/deletion-summary`)
      .then(r => r.json())
      .then(json => {
        if (json.error) { setLoadError(json.error); return }
        setSummary(json.data)
      })
      .catch(() => setLoadError('Impossible de charger le résumé.'))
      .finally(() => setLoading(false))
  }, [clientId])

  const isInactive = clientStatus === 'inactif'
  const canConfirm = isInactive && confirmText.trim().length > 0 && confirmText.trim() === clientName

  async function handleDelete() {
    if (!canConfirm) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const res = await fetch(`/api/clients/${clientId}`, { method: 'DELETE' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setDeleteError(json.error || 'Erreur lors de la suppression')
        setDeleting(false)
        return
      }
      router.push(`/dashboard/clients?deleted=${encodeURIComponent(clientName)}`)
    } catch {
      setDeleteError('Erreur réseau — la suppression a peut-être échoué.')
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-5 max-w-2xl">
      <BentoCard className="bg-red-50">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
          <div>
            <h2 className="font-extrabold text-red-800">Zone dangereuse</h2>
            <p className="text-sm text-red-700 mt-1">
              Cette action supprime <span className="font-semibold">définitivement</span> ce contact et les
              données listées ci-dessous. Elle est <span className="font-semibold">irréversible</span> — il
              n'y a aucune corbeille, aucune restauration possible.
            </p>
          </div>
        </div>
      </BentoCard>

      {!isInactive && (
        <BentoCard className="bg-amber-50 text-sm text-amber-800">
          Passe d'abord le client en inactif (onglet "Vue d'ensemble") avant de pouvoir le supprimer.
        </BentoCard>
      )}

      {loadError && <BentoCard className="bg-red-50 text-red-700 text-sm">{loadError}</BentoCard>}

      {loading ? (
        <BentoCard className="animate-pulse h-40" />
      ) : summary && (
        <>
          <BentoCard>
            <h3 className="text-[16px] font-extrabold text-[#0B0B0F] mb-1">Supprimé en cascade</h3>
            <p className="text-xs text-gray-400 mb-3">Ces lignes disparaissent avec le client.</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
              {Object.entries(summary.cascade).map(([key, count]) => (
                <div key={key} className={cn('flex items-center justify-between rounded-lg px-3 py-2', count > 0 ? 'bg-red-50' : 'bg-[#F0F1F3]')}>
                  <span className="text-gray-600 truncate pr-2">{CASCADE_LABELS[key] ?? key}</span>
                  <span className={cn('font-semibold flex-shrink-0', count > 0 ? 'text-red-700' : 'text-gray-400')}>{count}</span>
                </div>
              ))}
            </div>
          </BentoCard>

          <BentoCard>
            <h3 className="text-[16px] font-extrabold text-[#0B0B0F] mb-1">Conservé (client détaché)</h3>
            <p className="text-xs text-gray-400 mb-3">Ces lignes restent en base mais ne seront plus liées à aucun contact.</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
              {Object.entries(summary.setNull).map(([key, count]) => (
                <div key={key} className="flex items-center justify-between bg-[#F0F1F3] rounded-lg px-3 py-2">
                  <span className="text-gray-600 truncate pr-2">{SET_NULL_LABELS[key] ?? key}</span>
                  <span className="font-semibold text-gray-900 flex-shrink-0">{count}</span>
                </div>
              ))}
            </div>
          </BentoCard>
        </>
      )}

      <BentoCard>
        <label className="label">
          Pour confirmer, tape le nom exact du contact : <span className="font-semibold text-gray-900">{clientName}</span>
        </label>
        <input
          type="text"
          value={confirmText}
          onChange={e => setConfirmText(e.target.value)}
          disabled={!isInactive}
          className="input text-sm mt-1 disabled:opacity-50 disabled:cursor-not-allowed"
          placeholder={clientName}
          autoComplete="off"
        />
        {deleteError && <p className="text-xs text-red-600 mt-2">{deleteError}</p>}
        <button
          onClick={handleDelete}
          disabled={!canConfirm || deleting}
          title={!isInactive ? "Passe d'abord le client en inactif" : undefined}
          className="mt-4 inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white text-sm font-medium px-4 py-2 rounded-full transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
          Supprimer définitivement
        </button>
      </BentoCard>
    </div>
  )
}

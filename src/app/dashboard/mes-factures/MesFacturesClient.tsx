'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Plus, FileText, Send, Loader2, Trash2, AlertTriangle } from 'lucide-react'
import type { MemberInvoice } from '@/types'
import { cn, formatCurrency, formatDate, MEMBER_INVOICE_STATUS_LABELS, MEMBER_INVOICE_STATUS_COLORS } from '@/lib/utils'
import PageHeader from '@/components/ui/PageHeader'
import BentoCard from '@/components/ui/BentoCard'
import EmptyState from '@/components/ui/EmptyState'
import { PrimaryButton } from '@/components/ui/Button'

interface Props {
  initialInvoices: MemberInvoice[]
  hasBillingConfig: boolean
}

export default function MesFacturesClient({ initialInvoices, hasBillingConfig }: Props) {
  const [invoices, setInvoices]   = useState(initialInvoices)
  const [busyId, setBusyId]       = useState<string | null>(null)

  const sendInvoice = async (id: string) => {
    setBusyId(id)
    const res = await fetch(`/api/member-invoices/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'envoyee' }),
    })
    if (res.ok) {
      const { data } = await res.json()
      setInvoices(prev => prev.map(inv => inv.id === id ? data : inv))
    }
    setBusyId(null)
  }

  const deleteDraft = async (id: string) => {
    setBusyId(id)
    const res = await fetch(`/api/member-invoices/${id}`, { method: 'DELETE' })
    if (res.ok) setInvoices(prev => prev.filter(inv => inv.id !== id))
    setBusyId(null)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={<>Mes <b>factures</b></>}
        subtitle={invoices.length === 0 ? 'Aucune facture pour l\'instant' : `${invoices.length} facture${invoices.length !== 1 ? 's' : ''}`}
        actions={
          <PrimaryButton href="/dashboard/mes-factures/nouvelle">
            <Plus className="w-4 h-4" />
            Générer une facture
          </PrimaryButton>
        }
      />

      {!hasBillingConfig && (
        <BentoCard className="flex items-start gap-2.5 bg-amber-50 text-amber-700 text-sm">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <p>
            Configure ton profil de facturation avant de générer une facture —{' '}
            <Link href="/settings" className="font-semibold underline">va dans Paramètres</Link>.
          </p>
        </BentoCard>
      )}

      {invoices.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Aucune facture encore"
          description="Génère ta première facture à partir de ton temps chronométré ou de tes livrables complétés"
        />
      ) : (
        <BentoCard className="p-0 overflow-hidden">
          <div className="divide-y divide-[#ECEEF1]">
            {invoices.map(inv => (
              <div key={inv.id} className="flex flex-wrap items-center gap-3 px-4 sm:px-5 py-3.5">
                <Link href={`/dashboard/mes-factures/${inv.id}`} className="text-sm font-semibold text-[#0B0B0F] hover:underline flex-1 min-w-[160px]">
                  {formatDate(inv.period_start)} – {formatDate(inv.period_end)}
                </Link>
                <span className="text-xs text-gray-400 hidden sm:inline">
                  {inv.billing_mode === 'hourly' ? 'Taux horaire' : 'Montant fixe'}
                </span>
                <span className="text-sm font-semibold text-[#0B0B0F] tabular-nums">{formatCurrency(inv.total, inv.currency)}</span>
                <span className={cn('badge text-xs', MEMBER_INVOICE_STATUS_COLORS[inv.status])}>
                  {MEMBER_INVOICE_STATUS_LABELS[inv.status]}
                </span>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {busyId === inv.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-400" />
                  ) : inv.status === 'brouillon' && (
                    <>
                      <button onClick={() => sendInvoice(inv.id)} title="Envoyer" className="p-1.5 rounded-full text-gray-300 hover:text-blue-500 hover:bg-blue-50">
                        <Send className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => deleteDraft(inv.id)} title="Supprimer" className="p-1.5 rounded-full text-gray-300 hover:text-red-400 hover:bg-red-50">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </BentoCard>
      )}
    </div>
  )
}

'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Search, MoreHorizontal, ExternalLink, Copy, Check,
  Users, UserCheck, ListChecks, Film,
} from 'lucide-react'
import { cn, formatDate, getInitials, avatarSolidColorFromName } from '@/lib/utils'
import BentoCard from '@/components/ui/BentoCard'
import StatPill from '@/components/ui/StatPill'
import PillTabs from '@/components/ui/PillTabs'
import EmptyState from '@/components/ui/EmptyState'

export interface ContactRow {
  id: string
  name: string
  company: string | null
  email: string | null
  phone: string | null
  logo_url: string | null
  status: string
  target: number
  delivered: number
  lastContent: { title: string; date: string } | null
  createdAt: string
  portalUrl: string | null
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  actif:    { label: 'Actif',    cls: 'bg-green-50 text-green-700' },
  prospect: { label: 'Prospect', cls: 'bg-auchu-50 text-auchu-700' },
  inactif:  { label: 'Inactif',  cls: 'bg-gray-100 text-gray-500'  },
}

const STAT_ICONS   = [Users, UserCheck, ListChecks, Film]
const STAT_ICON_BG = ['bg-auchu-50 text-auchu-600', 'bg-green-50 text-green-600', 'bg-purple-50 text-purple-600', 'bg-amber-50 text-amber-600']

type Tab = 'tous' | 'actif' | 'inactif'

// Liste des contacts — cartes bento (une par contact), langage visuel du
// nouveau dashboard. Logique strictement identique à l'ancien ContactsTable
// (recherche, filtre par statut, copie du lien portail, menu "…") — seule
// la présentation change : plus de tableau desktop / cartes mobiles
// séparées, une seule grille de cartes pour tous les viewports.
export default function ContactsList({
  rows, stats,
}: {
  rows: ContactRow[]
  stats: { label: string; value: number }[]
}) {
  const [search, setSearch] = useState('')
  const [tab, setTab]       = useState<Tab>('tous')
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const counts = useMemo(() => ({
    tous:    rows.length,
    actif:   rows.filter(r => r.status === 'actif').length,
    inactif: rows.filter(r => r.status === 'inactif').length,
  }), [rows])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter(r => {
      if (tab !== 'tous' && r.status !== tab) return false
      if (!q) return true
      return (
        r.name.toLowerCase().includes(q) ||
        (r.company ?? '').toLowerCase().includes(q) ||
        (r.email ?? '').toLowerCase().includes(q)
      )
    })
  }, [rows, tab, search])

  async function copyPortal(id: string, url: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${url}`)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 1500)
    } catch {
      // Clipboard indisponible (contexte non sécurisé, permission refusée) —
      // pas bloquant, l'utilisateur peut toujours ouvrir le lien.
    }
    setOpenMenu(null)
  }

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {stats.map((s, i) => (
          <StatPill
            key={s.label}
            icon={STAT_ICONS[i] ?? Users}
            iconClass={STAT_ICON_BG[i]}
            value={s.value}
            label={s.label}
          />
        ))}
      </div>

      {/* Recherche + filtre pilules */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Rechercher un nom, une entreprise, un courriel…"
            className="input pl-9"
          />
        </div>
        <PillTabs
          aria-label="Filtrer les contacts"
          active={tab}
          onChange={key => setTab(key as Tab)}
          items={[
            { key: 'tous',    label: <>Tous <span className="opacity-50 ml-1">{counts.tous}</span></> },
            { key: 'actif',   label: <>Actifs <span className="opacity-50 ml-1">{counts.actif}</span></> },
            { key: 'inactif', label: <>Inactifs <span className="opacity-50 ml-1">{counts.inactif}</span></> },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState description="Aucun contact ne correspond à cette recherche." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map(r => (
            <ContactCard
              key={r.id}
              row={r}
              menuOpen={openMenu === r.id}
              onToggleMenu={() => setOpenMenu(m => (m === r.id ? null : r.id))}
              onCloseMenu={() => setOpenMenu(null)}
              copied={copiedId === r.id}
              onCopy={() => r.portalUrl && copyPortal(r.id, r.portalUrl)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function ContactCard({
  row: r, menuOpen, onToggleMenu, onCloseMenu, copied, onCopy,
}: {
  row: ContactRow
  menuOpen: boolean
  onToggleMenu: () => void
  onCloseMenu: () => void
  copied: boolean
  onCopy: () => void
}) {
  const badge = STATUS_BADGE[r.status] ?? STATUS_BADGE.inactif
  const pct = r.target > 0 ? Math.min(100, Math.round((r.delivered / r.target) * 100)) : 0
  const complete = r.target > 0 && r.delivered >= r.target

  return (
    <BentoCard className="relative flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <Link href={`/dashboard/clients/${r.id}`} className="flex items-center gap-3 min-w-0 group">
          {r.logo_url ? (
            <img src={r.logo_url} alt={r.name} className="w-11 h-11 rounded-full object-cover flex-shrink-0" />
          ) : (
            <div className={cn('w-11 h-11 rounded-full flex items-center justify-center text-white font-extrabold text-[13px] flex-shrink-0', avatarSolidColorFromName(r.name))}>
              {getInitials(r.name)}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-bold text-[15px] text-[#0B0B0F] truncate group-hover:underline">{r.name}</p>
            {r.company && <p className="text-xs text-gray-400 truncate">{r.company}</p>}
          </div>
        </Link>

        <div className="flex items-center gap-1 flex-shrink-0">
          <span className={cn('rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap', badge.cls)}>
            {badge.label}
          </span>
          <div className="relative">
            <button
              type="button"
              aria-label="Options du contact"
              onClick={onToggleMenu}
              className="p-1.5 rounded-full text-gray-400 hover:text-[#0B0B0F] hover:bg-gray-100 transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={onCloseMenu} />
                <div className="absolute right-0 top-full mt-1 z-20 bg-white shadow-lg rounded-2xl py-1.5 w-52 text-left">
                  <Link
                    href={`/dashboard/clients/${r.id}`}
                    className="flex items-center gap-2 px-3.5 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
                    onClick={onCloseMenu}
                  >
                    Voir la fiche
                  </Link>
                  {r.portalUrl && (
                    <>
                      <button
                        type="button"
                        onClick={onCopy}
                        className="w-full flex items-center gap-2 px-3.5 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                        Copier le lien portail
                      </button>
                      <a
                        href={r.portalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-2 px-3.5 py-2.5 text-sm text-gray-700 hover:bg-gray-50"
                        onClick={onCloseMenu}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Ouvrir le portail
                      </a>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {r.target > 0 ? (
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs text-gray-500">Livrables du mois</span>
            <span className="text-xs font-bold text-[#0B0B0F]">{r.delivered} / {r.target}</span>
          </div>
          <div className="h-2 rounded-full bg-[#ECEEF1] overflow-hidden">
            <div className={cn('h-full rounded-full', complete ? 'bg-emerald-500' : 'bg-[#0B0B0F]')} style={{ width: `${pct}%` }} />
          </div>
        </div>
      ) : (
        <p className="text-xs text-gray-400">Aucun objectif de livrables</p>
      )}

      <div className="border-t border-[#ECEEF1] pt-3">
        {r.lastContent ? (
          <>
            <p className="text-sm text-gray-700 truncate">{r.lastContent.title}</p>
            <p className="text-xs text-gray-400">{formatDate(r.lastContent.date)}</p>
          </>
        ) : (
          <p className="text-xs text-gray-400">Créé le {formatDate(r.createdAt)}</p>
        )}
      </div>
    </BentoCard>
  )
}

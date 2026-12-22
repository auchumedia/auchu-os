'use client'

import { useState, useEffect, useCallback } from 'react'
import { ChevronLeft, ChevronRight, Plus, X, Loader2, Users, Calendar } from 'lucide-react'
import type { OrgRole } from '@/types'
import { cn } from '@/lib/utils'
import PageHeader from '@/components/ui/PageHeader'
import BentoCard from '@/components/ui/BentoCard'
import PillTabs from '@/components/ui/PillTabs'
import { PrimaryButton, SecondaryButton } from '@/components/ui/Button'
import CloseButton from '@/components/ui/CloseButton'
import ModalShell from '@/components/ui/ModalShell'

// ─── Config ───────────────────────────────────────────────────────────────────

const MONTHS_FR = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre']
const DAYS_FR   = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim']

type ViewMode    = 'month' | 'week'
type CalEvtType  = 'tournage' | 'publication' | 'reunion' | 'deadline' | 'contenu'

const TYPE_CFG: Record<CalEvtType, { label: string; bg: string; text: string; dot: string }> = {
  tournage:    { label: 'Tournage',    bg: 'bg-blue-100',   text: 'text-blue-700',   dot: 'bg-blue-500'   },
  publication: { label: 'Publication', bg: 'bg-orange-100', text: 'text-orange-700', dot: 'bg-orange-500' },
  reunion:     { label: 'Réunion',     bg: 'bg-amber-100',  text: 'text-amber-700',  dot: 'bg-amber-500'  },
  deadline:    { label: 'Deadline',    bg: 'bg-red-100',    text: 'text-red-700',    dot: 'bg-red-500'    },
  contenu:     { label: 'Contenu',     bg: 'bg-purple-100', text: 'text-purple-700', dot: 'bg-purple-500' },
}

interface CalEvent {
  id: string
  title: string
  date: string
  type: CalEvtType
  clientName?: string | null
  userName?: string | null
  workspaceId?: string | null
  source: 'calendar' | 'content'
}

interface Member { userId: string; name: string }
export interface CalWorkspaceOption { id: string; name: string; kind: string }

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toISO(d: Date) { return d.toISOString().slice(0, 10) }

function getWeekStart(d: Date): Date {
  const date = new Date(d)
  const dow  = date.getDay()
  date.setDate(date.getDate() - (dow === 0 ? 6 : dow - 1))
  date.setHours(0, 0, 0, 0)
  return date
}

// ── Vue agenda (mobile, < md) ─────────────────────────────────────────────
// Remplace la grille 7 colonnes, illisible sous ~400px — liste groupée par
// jour, ne retient que les jours avec au moins un événement + aujourd'hui
// (toujours visible, même vide, pour pouvoir y ajouter un événement).
function agendaDayLabel(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00')
  const dow = (d.getDay() + 6) % 7
  return `${DAYS_FR[dow]} ${d.getDate()} ${MONTHS_FR[d.getMonth()].slice(0, 3)}`
}

function buildAgendaDays(dateStrs: (string | null)[], eventsMap: Record<string, CalEvent[]>, todayISO: string) {
  return dateStrs
    .filter((d): d is string => !!d)
    .map(dateStr => ({ dateStr, events: eventsMap[dateStr] ?? [], isToday: dateStr === todayISO }))
    .filter(d => d.events.length > 0 || d.isToday)
}

function getMonthCells(year: number, month: number): (string | null)[] {
  const firstDow    = (new Date(year, month, 1).getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells: (string | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) =>
      toISO(new Date(year, month, i + 1))
    ),
  ]
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface Props {
  userId:        string
  role:          OrgRole
  dataOwnerId:   string
  canManageTeam: boolean
  initialClients: { id: string; name: string }[]
  // Espace(s) de la zone courante (/dashboard = [AuchuMedia], /moi =
  // [Moi, Betrics] si absorbé) — remplace l'ancien filtrage par cookie côté
  // serveur : chaque GET les envoie explicitement, validés côté route API
  // (cf. resolveTargetWorkspaces, src/lib/workspacesServer.ts).
  workspaceIds: string[]
  // Espace par défaut à la création — toujours envoyé explicitement dans le
  // corps du POST (plus de cookie), cf. resolveTargetWorkspace().
  defaultWorkspaceId: string
  // Présent uniquement dans "Moi" (qui a absorbé Betrics, cf.
  // src/lib/workspaces.ts) : affiche une pastille d'espace par événement et
  // un sélecteur d'espace à la création.
  workspaces?: CalWorkspaceOption[]
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function CalendrierClient({ userId, canManageTeam, initialClients, workspaces, workspaceIds, defaultWorkspaceId }: Props) {
  const workspaceById = workspaces ? new Map(workspaces.map(w => [w.id, w])) : null
  const [view,           setView]           = useState<ViewMode>('month')

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) setView('week')
  }, [])
  const [curDate,        setCurDate]        = useState(new Date())
  const [teamView,       setTeamView]       = useState(false)
  const [selectedMember, setSelectedMember] = useState<string>('')
  const [members,        setMembers]        = useState<Member[]>([])
  const [events,         setEvents]         = useState<CalEvent[]>([])
  const [loading,        setLoading]        = useState(true)

  // Modal
  const [modal,        setModal]        = useState<string | null>(null) // date clicked
  const [formTitle,    setFormTitle]    = useState('')
  const [formType,     setFormType]     = useState<CalEvtType>('tournage')
  const [formClientId, setFormClientId] = useState('')
  const [formNotes,    setFormNotes]    = useState('')
  const [formWorkspaceId, setFormWorkspaceId] = useState(defaultWorkspaceId)
  const [saving,       setSaving]       = useState(false)

  // ── Computed date range ──────────────────────────────────────────────────

  const getRangeForView = useCallback((): [string, string] => {
    if (view === 'month') {
      const y = curDate.getFullYear(), m = curDate.getMonth()
      return [toISO(new Date(y, m, 1)), toISO(new Date(y, m + 1, 0))]
    }
    const mon = getWeekStart(curDate)
    const sun = new Date(mon); sun.setDate(sun.getDate() + 6)
    return [toISO(mon), toISO(sun)]
  }, [view, curDate])

  // ── Fetch events ─────────────────────────────────────────────────────────

  const fetchEvents = useCallback(async () => {
    setLoading(true)
    const [start, end] = getRangeForView()
    const params = new URLSearchParams({ start, end, workspace_ids: workspaceIds.join(',') })
    if (teamView) params.set('team', '1')
    if (selectedMember) params.set('member', selectedMember)
    const res  = await fetch(`/api/calendrier?${params}`, { cache: 'no-store' })
    const json = await res.json()
    setEvents(json.events ?? [])
    setLoading(false)
  }, [getRangeForView, teamView, selectedMember, workspaceIds])

  useEffect(() => { fetchEvents() }, [fetchEvents])

  // ── Fetch team members ───────────────────────────────────────────────────

  useEffect(() => {
    if (!canManageTeam) return
    fetch('/api/equipe')
      .then(r => r.json())
      .then(json => {
        setMembers((json.members ?? []).map((m: any) => ({
          userId: m.user_id,
          name:   m.profile?.full_name ?? m.profile?.email ?? 'Membre',
        })))
      })
      .catch(() => {})
  }, [canManageTeam])

  // ── Navigation ───────────────────────────────────────────────────────────

  function navigate(dir: 1 | -1) {
    setCurDate(prev => {
      const d = new Date(prev)
      if (view === 'month') d.setMonth(d.getMonth() + dir)
      else                  d.setDate(d.getDate() + 7 * dir)
      return d
    })
  }

  // ── Events map (date → events[]) ─────────────────────────────────────────

  const eventsMap = events.reduce<Record<string, CalEvent[]>>((acc, e) => {
    ;(acc[e.date] ??= []).push(e)
    return acc
  }, {})

  // ── Event creation ───────────────────────────────────────────────────────

  function openModal(date: string) {
    setModal(date)
    setFormTitle(''); setFormType('tournage'); setFormClientId(''); setFormNotes('')
    setFormWorkspaceId(defaultWorkspaceId)
  }

  async function handleCreate() {
    if (!formTitle.trim() || !modal) return
    setSaving(true)
    const res = await fetch('/api/calendrier', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({
        title: formTitle, type: formType, date: modal, client_id: formClientId || null, notes: formNotes,
        workspace_id: formWorkspaceId || defaultWorkspaceId,
      }),
    })
    if (res.ok) { await fetchEvents(); setModal(null) }
    setSaving(false)
  }

  async function handleDelete(id: string) {
    await fetch(`/api/calendrier?id=${id}`, { method: 'DELETE' })
    setEvents(prev => prev.filter(e => e.id !== id))
  }

  // ── Period label ──────────────────────────────────────────────────────────

  const periodLabel = view === 'month'
    ? `${MONTHS_FR[curDate.getMonth()]} ${curDate.getFullYear()}`
    : (() => {
        const mon = getWeekStart(curDate)
        const sun = new Date(mon); sun.setDate(sun.getDate() + 6)
        return `${mon.getDate()} – ${sun.getDate()} ${MONTHS_FR[sun.getMonth()]} ${sun.getFullYear()}`
      })()

  const todayISO = toISO(new Date())

  // ── Month grid ────────────────────────────────────────────────────────────

  const monthCells = view === 'month'
    ? getMonthCells(curDate.getFullYear(), curDate.getMonth())
    : []

  // ── Week days ─────────────────────────────────────────────────────────────

  const weekDays = view === 'week'
    ? Array.from({ length: 7 }, (_, i) => {
        const d = new Date(getWeekStart(curDate))
        d.setDate(d.getDate() + i)
        return toISO(d)
      })
    : []

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">

      {/* ── Header ────────────────────────────────────────────────────────── */}
      <PageHeader
        title={<><b>Calendrier</b></>}
        subtitle={`${events.length} événement${events.length !== 1 ? 's' : ''}`}
      />

      <div className="flex items-center gap-2 flex-wrap">
        {/* Vue équipe */}
        {canManageTeam && (
          <PillTabs
            aria-label="Vue personnelle ou équipe"
            active={teamView ? 'team' : 'perso'}
            onChange={key => setTeamView(key === 'team')}
            items={[
              { key: 'perso', label: <span className="inline-flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> Personnel</span> },
              { key: 'team',  label: <span className="inline-flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Équipe</span> },
            ]}
          />
        )}

        {/* Filtre membre */}
        {teamView && members.length > 0 && (
          <select
            value={selectedMember}
            onChange={e => setSelectedMember(e.target.value)}
            className="text-sm border border-[#ECEEF1] bg-white rounded-full px-3 py-1.5 text-gray-700"
          >
            <option value="">Tous les membres</option>
            {members.map(m => (
              <option key={m.userId} value={m.userId}>{m.name}</option>
            ))}
          </select>
        )}

        {/* Mois / Semaine toggle */}
        <PillTabs
          aria-label="Vue mois ou semaine"
          active={view}
          onChange={key => setView(key as ViewMode)}
          items={[
            { key: 'month', label: 'Mois' },
            { key: 'week',  label: 'Semaine' },
          ]}
        />

        {/* Navigation */}
        <div className="flex items-center gap-0.5 bg-white rounded-full px-1 py-1">
          <button onClick={() => navigate(-1)} aria-label="Période précédente" className="p-1.5 rounded-full text-gray-500 hover:text-[#0B0B0F] hover:bg-gray-100 transition-colors">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-bold text-[#0B0B0F] min-w-[160px] text-center">{periodLabel}</span>
          <button onClick={() => navigate(1)} aria-label="Période suivante" className="p-1.5 rounded-full text-gray-500 hover:text-[#0B0B0F] hover:bg-gray-100 transition-colors">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ── Légende ───────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 flex-wrap">
        {(Object.entries(TYPE_CFG) as [CalEvtType, typeof TYPE_CFG[CalEvtType]][]).map(([type, cfg]) => (
          <div key={type} className="flex items-center gap-1.5">
            <div className={cn('w-2.5 h-2.5 rounded-full', cfg.dot)} />
            <span className="text-xs text-gray-500">{cfg.label}</span>
          </div>
        ))}
      </div>

      {/* ── Calendar grid ─────────────────────────────────────────────────── */}
      {loading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-6 h-6 text-gray-300 animate-spin" />
        </div>
      ) : view === 'month' ? (

        /* ── Month view ─────────────────────────────────────────────────── */
        <>
        <div className="md:hidden space-y-3">
          {buildAgendaDays(monthCells, eventsMap, todayISO).map(d => (
            <AgendaDayCard key={d.dateStr} dateStr={d.dateStr} events={d.events} isToday={d.isToday} onAdd={openModal} onDeleteEvent={handleDelete} workspaceById={workspaceById} />
          ))}
        </div>
        <BentoCard className="hidden md:block p-0 overflow-hidden">
          {/* Day headers */}
          <div className="grid grid-cols-7 border-b border-[#ECEEF1]">
            {DAYS_FR.map(d => (
              <div key={d} className="py-2 text-center text-xs font-medium text-gray-400 uppercase tracking-wide">
                {d}
              </div>
            ))}
          </div>
          {/* Cells */}
          <div className="grid grid-cols-7">
            {monthCells.map((dateStr, i) => {
              const dayEvents = dateStr ? (eventsMap[dateStr] ?? []) : []
              const isToday   = dateStr === todayISO
              const isWeekend = i % 7 >= 5
              return (
                <div
                  key={i}
                  onClick={() => dateStr && openModal(dateStr)}
                  className={cn(
                    'min-h-[90px] border-b border-r border-[#ECEEF1] p-1.5 transition-colors',
                    dateStr ? 'cursor-pointer hover:bg-[#F7F8FA]' : 'bg-gray-50/50',
                    isWeekend && dateStr && 'bg-gray-50/30',
                    (i + 1) % 7 === 0 && 'border-r-0',
                    i >= monthCells.length - 7 && 'border-b-0',
                  )}
                >
                  {dateStr && (
                    <>
                      <div className={cn(
                        'w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium mb-1 ml-auto',
                        isToday ? 'bg-[#0B0B0F] text-white' : 'text-gray-700'
                      )}>
                        {parseInt(dateStr.slice(8))}
                      </div>
                      <div className="space-y-0.5">
                        {dayEvents.slice(0, 3).map(e => {
                          const cfg = TYPE_CFG[e.type]
                          return (
                            <div
                              key={e.id}
                              onClick={ev => { ev.stopPropagation(); e.source === 'calendar' && handleDelete(e.id) }}
                              className={cn('flex items-center gap-1 px-1 py-0.5 rounded text-[10px] leading-tight truncate group', cfg.bg, cfg.text)}
                              title={`${e.title}${workspaceById ? ` [${workspaceById.get(e.workspaceId ?? '')?.name ?? '—'}]` : ''}${e.clientName ? ` — ${e.clientName}` : ''}${e.userName ? ` (${e.userName})` : ''}\nCliquer pour supprimer`}
                            >
                              <div className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', cfg.dot)} />
                              <span className="truncate">{e.title}</span>
                            </div>
                          )
                        })}
                        {dayEvents.length > 3 && (
                          <p className="text-[10px] text-gray-400 pl-1">+{dayEvents.length - 3} autre{dayEvents.length - 3 > 1 ? 's' : ''}</p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </BentoCard>
        </>

      ) : (

        /* ── Week view ──────────────────────────────────────────────────── */
        <>
        <div className="md:hidden space-y-3">
          {buildAgendaDays(weekDays, eventsMap, todayISO).map(d => (
            <AgendaDayCard key={d.dateStr} dateStr={d.dateStr} events={d.events} isToday={d.isToday} onAdd={openModal} onDeleteEvent={handleDelete} workspaceById={workspaceById} />
          ))}
        </div>
        <div className="hidden md:grid grid-cols-7 gap-2">
          {weekDays.map((dateStr, i) => {
            const dayEvents = eventsMap[dateStr] ?? []
            const isToday   = dateStr === todayISO
            const day       = new Date(dateStr + 'T12:00:00')
            return (
              <BentoCard key={dateStr} className="p-2 min-h-[220px] flex flex-col">
                {/* Day header */}
                <div className="text-center mb-2">
                  <p className="text-[10px] text-gray-400 uppercase tracking-wide">{DAYS_FR[i]}</p>
                  <div className={cn(
                    'w-7 h-7 rounded-full flex items-center justify-center text-sm font-semibold mx-auto mt-0.5',
                    isToday ? 'bg-[#0B0B0F] text-white' : 'text-gray-800'
                  )}>
                    {day.getDate()}
                  </div>
                </div>
                {/* Events */}
                <div className="flex-1 space-y-1">
                  {dayEvents.map(e => {
                    const cfg = TYPE_CFG[e.type]
                    return (
                      <div
                        key={e.id}
                        className={cn('px-2 py-1 rounded-lg text-[11px] leading-snug group relative', cfg.bg)}
                      >
                        <p className={cn('font-medium truncate', cfg.text)}>{e.title}</p>
                        {workspaceById && (
                          <p className="text-gray-400 truncate text-[10px] font-medium">{workspaceById.get(e.workspaceId ?? '')?.name ?? '—'}</p>
                        )}
                        {e.clientName && <p className="text-gray-500 truncate text-[10px]">{e.clientName}</p>}
                        {e.userName   && <p className="text-gray-400 truncate text-[10px]">{e.userName}</p>}
                        {e.source === 'calendar' && (
                          <button
                            onClick={() => handleDelete(e.id)}
                            className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <X className="w-3 h-3 text-gray-400 hover:text-red-500" />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
                {/* Add button */}
                <button
                  onClick={() => openModal(dateStr)}
                  className="mt-2 w-full flex items-center justify-center gap-1 py-1 text-[10px] text-gray-400 hover:text-[#0B0B0F] hover:bg-[#F0F1F3] rounded-full transition-colors"
                >
                  <Plus className="w-3 h-3" /> Ajouter
                </button>
              </BentoCard>
            )
          })}
        </div>
        </>
      )}

      {/* ── Modal création ────────────────────────────────────────────────── */}
      {modal && (
        <ModalShell onClose={() => setModal(null)} closeOnBackdrop={false} panelClassName="md:max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#ECEEF1]">
              <h3 className="font-extrabold text-[#0B0B0F]">
                Nouvel événement — {new Date(modal + 'T12:00:00').toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' })}
              </h3>
              <CloseButton
                onClick={() => setModal(null)}
                className="md:p-1 md:-m-1 md:text-gray-400 md:hover:bg-[#F0F1F3] md:hover:text-gray-600"
                iconClassName="w-5 h-5"
              />
            </div>

            <div className="p-5 space-y-4">
              {/* Titre */}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Titre *</label>
                <input
                  autoFocus
                  type="text"
                  value={formTitle}
                  onChange={e => setFormTitle(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleCreate()}
                  placeholder="Ex : Tournage contact X"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-auchu-400"
                />
              </div>

              {/* Espace (Moi/Betrics uniquement) */}
              {workspaces && workspaces.length > 1 && (
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Espace</label>
                  <select
                    value={formWorkspaceId}
                    onChange={e => setFormWorkspaceId(e.target.value)}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-auchu-400"
                  >
                    {workspaces.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </div>
              )}

              {/* Type */}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Type</label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.entries(TYPE_CFG) as [CalEvtType, typeof TYPE_CFG[CalEvtType]][])
                    .filter(([t]) => t !== 'contenu')
                    .map(([type, cfg]) => (
                      <button
                        key={type}
                        onClick={() => setFormType(type)}
                        className={cn(
                          'px-3 py-2 rounded-xl border-2 text-sm font-medium transition-all text-left flex items-center gap-2',
                          formType === type
                            ? `${cfg.bg} ${cfg.text} border-current`
                            : 'border-gray-200 text-gray-600 hover:border-gray-300'
                        )}
                      >
                        <div className={cn('w-2 h-2 rounded-full', cfg.dot)} />
                        {cfg.label}
                      </button>
                    ))}
                </div>
              </div>

              {/* Client */}
              {initialClients.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Contact (optionnel)</label>
                  <select
                    value={formClientId}
                    onChange={e => setFormClientId(e.target.value)}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-auchu-400"
                  >
                    <option value="">Aucun contact</option>
                    {initialClients.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Notes */}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Notes (optionnel)</label>
                <textarea
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  rows={2}
                  placeholder="Détails, lieu, participants…"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-auchu-400 resize-none"
                />
              </div>
            </div>

            <div className="flex gap-2 px-5 pb-5">
              <SecondaryButton onClick={() => setModal(null)} className="flex-1 justify-center">
                Annuler
              </SecondaryButton>
              <PrimaryButton onClick={handleCreate} disabled={!formTitle.trim() || saving} className="flex-1 justify-center">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Créer'}
              </PrimaryButton>
            </div>
        </ModalShell>
      )}
    </div>
  )
}

// ─── Carte agenda (mobile, < md) ──────────────────────────────────────────

function AgendaDayCard({
  dateStr, events, isToday, onAdd, onDeleteEvent, workspaceById,
}: {
  dateStr: string
  events: CalEvent[]
  isToday: boolean
  onAdd: (dateStr: string) => void
  onDeleteEvent: (id: string) => void
  workspaceById: Map<string, CalWorkspaceOption> | null
}) {
  return (
    <BentoCard className="p-0 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#ECEEF1]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={cn(
            'w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0',
            isToday ? 'bg-[#0B0B0F] text-white' : 'bg-[#F0F1F3] text-[#0B0B0F]'
          )}>
            {parseInt(dateStr.slice(8))}
          </span>
          <p className="text-sm font-bold text-[#0B0B0F] truncate">
            {agendaDayLabel(dateStr)}
            {isToday && <span className="ml-1.5 text-[11px] font-medium text-gray-400">Aujourd'hui</span>}
          </p>
        </div>
        <button
          onClick={() => onAdd(dateStr)}
          aria-label="Ajouter un événement"
          className="w-11 h-11 flex items-center justify-center rounded-full text-gray-400 hover:text-[#0B0B0F] hover:bg-[#F0F1F3] transition-colors flex-shrink-0"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
      {events.length === 0 ? (
        <p className="text-xs text-gray-400 px-4 py-3">Aucun événement</p>
      ) : (
        <div className="divide-y divide-[#ECEEF1]">
          {events.map(e => {
            const cfg = TYPE_CFG[e.type]
            return (
              <div key={e.id} className="flex items-center gap-2.5 px-4 py-2.5">
                <div className={cn('w-2 h-2 rounded-full flex-shrink-0', cfg.dot)} />
                <div className="flex-1 min-w-0">
                  <p className={cn('text-sm font-medium truncate', cfg.text)}>{e.title}</p>
                  {(workspaceById || e.clientName || e.userName) && (
                    <p className="text-xs text-gray-400 truncate">
                      {[workspaceById?.get(e.workspaceId ?? '')?.name, e.clientName, e.userName].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                {e.source === 'calendar' && (
                  <button
                    onClick={() => onDeleteEvent(e.id)}
                    aria-label="Supprimer cet événement"
                    className="w-9 h-9 flex items-center justify-center rounded-full text-gray-300 hover:text-red-400 hover:bg-red-50 transition-colors flex-shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </BentoCard>
  )
}

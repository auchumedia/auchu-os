'use client'

import { useMemo, useState } from 'react'
import { Clock, Users, Briefcase, ListTodo, Download } from 'lucide-react'
import { cn, formatDuration, secondsToHours } from '@/lib/utils'
import BentoCard from '@/components/ui/BentoCard'
import PillTabs from '@/components/ui/PillTabs'
import StatPill from '@/components/ui/StatPill'
import { SecondaryButton } from '@/components/ui/Button'

// ─── Types ────────────────────────────────────────────────────────────────────

interface TimeEntry {
  id: string
  member_id: string; member_name: string
  client_id: string | null; client_name: string | null
  task_id: string; task_title: string
  started_at: string; duration_seconds: number
}

interface Props {
  entries: TimeEntry[]
  members: { id: string; name: string }[]
  clients: { id: string; name: string }[]
}

const PERIODS = [
  { id: 'semaine', label: 'Cette semaine' },
  { id: 'mois',    label: 'Ce mois' },
  { id: 'dernier', label: 'Mois dernier' },
] as const
type Period = typeof PERIODS[number]['id']

// ─── Date range helpers ─────────────────────────────────────────────────────

function startOfWeek(d: Date) {
  const day = d.getDay()
  const diff = (day === 0 ? -6 : 1) - day
  const monday = new Date(d)
  monday.setDate(d.getDate() + diff)
  monday.setHours(0, 0, 0, 0)
  return monday
}

function getRange(period: Period): { start: Date; end: Date } {
  const n = new Date()
  if (period === 'semaine') {
    const start = startOfWeek(n)
    const end = new Date(start)
    end.setDate(start.getDate() + 6)
    end.setHours(23, 59, 59, 999)
    return { start, end }
  }
  if (period === 'dernier') {
    return {
      start: new Date(n.getFullYear(), n.getMonth() - 1, 1),
      end:   new Date(n.getFullYear(), n.getMonth(), 0, 23, 59, 59),
    }
  }
  return {
    start: new Date(n.getFullYear(), n.getMonth(), 1),
    end:   new Date(n.getFullYear(), n.getMonth() + 1, 0, 23, 59, 59),
  }
}

function csvCell(v: string | number) {
  return `"${String(v).replace(/"/g, '""')}"`
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows.map(r => r.map(csvCell).join(',')).join('\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function RapportsTempsClient({ entries, members, clients }: Props) {
  const [period, setPeriod] = useState<Period>('mois')
  const [memberFilter, setMemberFilter] = useState('tous')
  const [clientFilter, setClientFilter] = useState('tous')

  const range = useMemo(() => getRange(period), [period])

  const filtered = useMemo(() => entries.filter(e => {
    const d = new Date(e.started_at)
    if (d < range.start || d > range.end) return false
    if (memberFilter !== 'tous' && e.member_id !== memberFilter) return false
    if (clientFilter !== 'tous' && e.client_id !== clientFilter) return false
    return true
  }), [entries, range, memberFilter, clientFilter])

  const totalSeconds = filtered.reduce((s, e) => s + e.duration_seconds, 0)

  const byMember = useMemo(() => {
    const groups = new Map<string, { name: string; seconds: number }>()
    for (const e of filtered) {
      const existing = groups.get(e.member_id)
      groups.set(e.member_id, { name: e.member_name, seconds: (existing?.seconds ?? 0) + e.duration_seconds })
    }
    return Array.from(groups.values()).sort((a, b) => b.seconds - a.seconds)
  }, [filtered])

  const byClient = useMemo(() => {
    const groups = new Map<string, { name: string; seconds: number }>()
    for (const e of filtered) {
      const key = e.client_id ?? 'none'
      const existing = groups.get(key)
      groups.set(key, { name: e.client_name ?? 'Sans client', seconds: (existing?.seconds ?? 0) + e.duration_seconds })
    }
    return Array.from(groups.values()).sort((a, b) => b.seconds - a.seconds)
  }, [filtered])

  const byTask = useMemo(() => {
    const groups = new Map<string, { title: string; client_name: string; members: Set<string>; seconds: number }>()
    for (const e of filtered) {
      const existing = groups.get(e.task_id)
      const members = existing?.members ?? new Set<string>()
      members.add(e.member_name)
      groups.set(e.task_id, {
        title: e.task_title,
        client_name: e.client_name ?? 'Sans client',
        members,
        seconds: (existing?.seconds ?? 0) + e.duration_seconds,
      })
    }
    return Array.from(groups.values())
      .map(t => ({ ...t, members: Array.from(t.members).join(', ') }))
      .sort((a, b) => b.seconds - a.seconds)
  }, [filtered])

  const exportCsv = () => {
    const periodLabel = PERIODS.find(p => p.id === period)!.label
    const rows: (string | number)[][] = [
      [`Rapport temps — ${periodLabel}`],
      [],
      ['Temps par membre'],
      ['Membre', 'Heures'],
      ...byMember.map(r => [r.name, secondsToHours(r.seconds)]),
      [],
      ['Temps par contact'],
      ['Contact', 'Heures'],
      ...byClient.map(r => [r.name, secondsToHours(r.seconds)]),
      [],
      ['Temps par tâche'],
      ['Tâche', 'Contact', 'Membre(s)', 'Heures'],
      ...byTask.map(r => [r.title, r.client_name, r.members, secondsToHours(r.seconds)]),
    ]
    downloadCsv(`rapport-temps-${period}.csv`, rows)
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <BentoCard className="space-y-4">
        <div className="flex items-center gap-2 flex-wrap justify-between">
          <PillTabs
            aria-label="Période du rapport"
            active={period}
            onChange={key => setPeriod(key as Period)}
            items={PERIODS.map(p => ({ key: p.id, label: p.label }))}
          />
          <SecondaryButton onClick={exportCsv}>
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </SecondaryButton>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Membre</label>
            <select value={memberFilter} onChange={e => setMemberFilter(e.target.value)} className="select text-sm py-1.5">
              <option value="tous">Tous les membres</option>
              {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Contact</label>
            <select value={clientFilter} onChange={e => setClientFilter(e.target.value)} className="select text-sm py-1.5">
              <option value="tous">Tous les contacts</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>
      </BentoCard>

      {/* Total */}
      <StatPill
        icon={Clock}
        value={formatDuration(totalSeconds)}
        label="Temps total (période + filtres sélectionnés)"
      />

      {/* Par membre */}
      <ReportTable
        title="Temps par membre"
        icon={Users}
        rows={byMember.map(r => [r.name, formatDuration(r.seconds)])}
        headers={['Membre', 'Heures']}
        empty="Aucun temps enregistré pour cette sélection"
      />

      {/* Par contact */}
      <ReportTable
        title="Temps par contact"
        icon={Briefcase}
        rows={byClient.map(r => [r.name, formatDuration(r.seconds)])}
        headers={['Contact', 'Heures']}
        empty="Aucun temps enregistré pour cette sélection"
      />

      {/* Par tâche */}
      <ReportTable
        title="Temps par tâche"
        icon={ListTodo}
        rows={byTask.map(r => [r.title, r.client_name, r.members, formatDuration(r.seconds)])}
        headers={['Tâche', 'Contact', 'Membre(s)', 'Heures']}
        empty="Aucun temps enregistré pour cette sélection"
      />
    </div>
  )
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function ReportTable({
  title, icon: Icon, headers, rows, empty,
}: {
  title: string; icon: React.ElementType; headers: string[]; rows: (string | number)[][]; empty: string
}) {
  return (
    <BentoCard className="p-0 overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-4 border-b border-[#ECEEF1]">
        <Icon className="w-4 h-4 text-gray-400" />
        <h3 className="text-sm font-extrabold text-[#0B0B0F]">{title}</h3>
      </div>
      {rows.length === 0 ? (
        <div className="text-center py-10">
          <p className="text-sm text-gray-400">{empty}</p>
        </div>
      ) : (
        <>
        {/* Cartes empilées sous md — un <table> reste illisible/étroit en
            dessous de ~400px même avec défilement horizontal. */}
        <div className="md:hidden divide-y divide-[#ECEEF1]">
          {rows.map((row, i) => (
            <div key={i} className="px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-gray-900 min-w-0 truncate">{row[0]}</p>
                <p className="text-sm font-bold text-[#0B0B0F] tabular-nums flex-shrink-0">{row[row.length - 1]}</p>
              </div>
              {row.length > 2 && (
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                  {row.slice(1, -1).map((cell, j) => (
                    <p key={j} className="text-xs text-gray-400 truncate">
                      <span className="text-gray-300">{headers[j + 1]} : </span>{cell}
                    </p>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                {headers.map((h, i) => (
                  <th key={h} className={i === headers.length - 1 ? 'text-right' : ''}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td
                      key={j}
                      className={cn(
                        j === row.length - 1
                          ? 'text-right text-sm font-medium text-gray-900 tabular-nums'
                          : j === 0
                            ? 'text-sm text-gray-700'
                            : 'text-sm text-gray-500'
                      )}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </BentoCard>
  )
}

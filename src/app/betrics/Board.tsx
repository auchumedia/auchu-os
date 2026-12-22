'use client'

import { useMemo, useState } from 'react'
import { Plus, X, Loader2, Trash2, Calendar } from 'lucide-react'
import { cn, getInitials } from '@/lib/utils'
import { BOARD_CONFIGS, type FieldDef, type Option } from './boardConfigs'

export interface Person { id: string; name: string; avatarUrl: string | null }
export interface PhaseRef { id: string; title: string }
type Item = Record<string, any> & { id: string }

// Tableau générique Betrics (tâches, idées, contenu, objectifs, phases) :
// colonnes par statut, ajout rapide, édition dans une fenêtre, changement de
// colonne en un clic. Les écritures passent par /api/betrics/[resource].
export default function Board({
  kind, initialItems, people = [], phases = [],
}: {
  kind: keyof typeof BOARD_CONFIGS
  initialItems: Item[]
  people?: Person[]
  phases?: PhaseRef[]
}) {
  const cfg = BOARD_CONFIGS[kind]
  const [items, setItems] = useState<Item[]>(initialItems)
  const [editing, setEditing] = useState<Item | 'new' | null>(null)
  const [newDefaults, setNewDefaults] = useState<Record<string, unknown>>(cfg.defaults)
  const [error, setError] = useState<string | null>(null)

  const api = `/api/betrics/${cfg.resource}`

  async function create(values: Record<string, unknown>) {
    const res = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error ?? 'Erreur')
    setItems(prev => [json.item, ...prev])
  }

  async function update(id: string, patch: Record<string, unknown>) {
    const before = items
    setItems(prev => prev.map(i => (i.id === id ? { ...i, ...patch } : i))) // optimiste
    const res = await fetch(`${api}/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) })
    if (!res.ok) {
      setItems(before)
      const json = await res.json().catch(() => ({}))
      setError(json.error ?? 'Modification impossible')
      throw new Error(json.error ?? 'Erreur')
    }
  }

  async function remove(id: string) {
    const before = items
    setItems(prev => prev.filter(i => i.id !== id))
    const res = await fetch(`${api}/${id}`, { method: 'DELETE' })
    if (!res.ok) { setItems(before); setError('Suppression impossible') }
  }

  const sorted = useMemo(() => {
    const k = cfg.sortKey
    if (!k) return items
    return [...items].sort((a, b) => {
      const av = a[k], bv = b[k]
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      return typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv))
    })
  }, [items, cfg.sortKey])

  const columns = cfg.groupBy
    ? cfg.groupBy.options.map(opt => ({ opt, items: sorted.filter(i => i[cfg.groupBy!.key] === opt.value) }))
    : [{ opt: null as Option | null, items: sorted }]

  function openNew(extra: Record<string, unknown> = {}) {
    setNewDefaults({ ...cfg.defaults, ...extra })
    setEditing('new')
  }

  return (
    <div className="font-manrope flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-[32px] md:text-[40px] leading-[1.1] font-extrabold text-[#0B0B0F] tracking-tight">{cfg.title}</h1>
          <p className="mt-2 text-sm text-gray-500">{cfg.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => openNew()}
          className="inline-flex items-center gap-2 rounded-full bg-[#0B0B0F] text-white px-5 py-3 text-sm font-bold hover:bg-black/85 transition-colors"
        >
          <Plus className="w-4 h-4" /> {cfg.newLabel}
        </button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-2xl px-4 py-3 flex justify-between">
          {error}
          <button type="button" onClick={() => setError(null)} aria-label="Fermer"><X className="w-4 h-4" /></button>
        </p>
      )}

      <div className={cn('grid gap-5', cfg.groupBy ? (columns.length > 3 ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-5' : 'grid-cols-1 md:grid-cols-3') : 'grid-cols-1')}>
        {columns.map(({ opt, items: colItems }) => (
          <section key={opt?.value ?? 'all'} className={cn('flex flex-col gap-3', cfg.groupBy && 'bg-white/60 rounded-[28px] p-3')}>
            {opt && (
              <div className="flex items-center justify-between px-2 pt-1">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: opt.color }} />
                  <h2 className="text-[14px] font-extrabold text-[#0B0B0F]">{opt.label}</h2>
                  <span className="text-[12px] font-semibold text-gray-400">{colItems.length}</span>
                </div>
                <button
                  type="button"
                  aria-label={`Ajouter dans ${opt.label}`}
                  onClick={() => openNew({ [cfg.groupBy!.key]: opt.value })}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-gray-500 hover:bg-white hover:text-[#0B0B0F]"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            )}

            {colItems.length === 0 ? (
              <p className={cn('text-[13px] text-gray-400 text-center', cfg.groupBy ? 'py-6' : 'bg-white rounded-[28px] py-12')}>
                {cfg.groupBy ? '—' : cfg.emptyLabel}
              </p>
            ) : (
              colItems.map(item => (
                <Card
                  key={item.id}
                  item={item}
                  kind={kind}
                  people={people}
                  phases={phases}
                  onOpen={() => setEditing(item)}
                  onMove={cfg.groupBy ? (v => update(item.id, { [cfg.groupBy!.key]: v }).catch(() => {})) : undefined}
                />
              ))
            )}
          </section>
        ))}
      </div>

      {editing && (
        <EditDialog
          fields={cfg.fields}
          title={editing === 'new' ? cfg.newLabel : 'Modifier'}
          initial={editing === 'new' ? newDefaults : editing}
          people={people}
          phases={phases}
          onClose={() => setEditing(null)}
          onSave={async values => {
            if (editing === 'new') await create(values)
            else await update(editing.id, values)
            setEditing(null)
          }}
          onDelete={editing === 'new' ? undefined : async () => { await remove(editing.id); setEditing(null) }}
        />
      )}
    </div>
  )
}

function fmtDate(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' })
}

function Card({
  item, kind, people, phases, onOpen, onMove,
}: {
  item: Item
  kind: keyof typeof BOARD_CONFIGS
  people: Person[]
  phases: PhaseRef[]
  onOpen: () => void
  onMove?: (value: string) => void
}) {
  const cfg = BOARD_CONFIGS[kind]
  const badges = cfg.fields.filter(f => f.type === 'select' && f.key !== cfg.groupBy?.key) as Extract<FieldDef, { type: 'select' }>[]
  const dateField = cfg.fields.find(f => f.type === 'date' && f.key !== 'start_date')
  const person = people.find(p => p.id === item.assigned_to)
  const phase = phases.find(p => p.id === item.phase_id)
  const today = new Date().toISOString().slice(0, 10)
  const due = dateField ? (item[dateField.key] as string | null) : null
  const isDone = item.status === 'termine' || item.status === 'publie' || item.status === 'livree' || item.done === true
  const isLate = !!due && due < today && !isDone

  return (
    <article className="bg-white rounded-[22px] p-4 flex flex-col gap-2.5 shadow-[0_1px_0_rgba(0,0,0,0.03)]">
      <button type="button" onClick={onOpen} className="text-left flex flex-col gap-1.5">
        <p className={cn('font-bold text-[14.5px] text-[#0B0B0F] leading-snug', isDone && kind !== 'phases' && 'line-through text-gray-400')}>{item.title}</p>
        {item.description && <p className="text-[12.5px] text-gray-500 line-clamp-2 whitespace-pre-line">{item.description}</p>}
      </button>

      {kind === 'goals' && item.target_value != null && Number(item.target_value) > 0 && (
        <div>
          <div className="flex justify-between text-[12px] font-semibold text-gray-500 mb-1">
            <span>{Number(item.current_value ?? 0).toLocaleString('fr-CA')} / {Number(item.target_value).toLocaleString('fr-CA')} {item.unit ?? ''}</span>
            <span>{Math.min(100, Math.round((Number(item.current_value ?? 0) / Number(item.target_value)) * 100))} %</span>
          </div>
          <div className="h-2 rounded-full bg-[#ECEEF1] overflow-hidden">
            <div className={cn('h-full rounded-full', item.done ? 'bg-emerald-500' : 'bg-[#0B0B0F]')}
              style={{ width: `${Math.min(100, Math.round((Number(item.current_value ?? 0) / Number(item.target_value)) * 100))}%` }} />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {badges.map(f => {
          const opt = f.options.find(o => o.value === item[f.key])
          if (!opt) return null
          return (
            <span key={f.key} className="rounded-full px-2.5 py-0.5 text-[11px] font-bold" style={{ background: `${opt.color}18`, color: opt.color }}>
              {opt.label}
            </span>
          )
        })}
        {phase && <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[#F0F1F3] text-gray-600">{phase.title}</span>}
        {item.done === true && <span className="rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-emerald-50 text-emerald-700">Atteint ✓</span>}
        {kind === 'phases' && item.start_date && (
          <span className="text-[11.5px] text-gray-500 inline-flex items-center gap-1"><Calendar className="w-3 h-3" />{fmtDate(item.start_date)}{item.end_date ? ` → ${fmtDate(item.end_date)}` : ''}</span>
        )}
        {kind !== 'phases' && due && (
          <span className={cn('text-[11.5px] inline-flex items-center gap-1', isLate ? 'text-red-600 font-bold' : 'text-gray-500')}>
            <Calendar className="w-3 h-3" />{fmtDate(due)}
          </span>
        )}
        <span className="flex-1" />
        {person && (
          <span title={person.name} className="w-6 h-6 rounded-full bg-[#2342C9] text-white text-[10px] font-extrabold flex items-center justify-center overflow-hidden">
            {person.avatarUrl
              ? // eslint-disable-next-line @next/next/no-img-element
                <img src={person.avatarUrl} alt="" className="w-full h-full object-cover" />
              : getInitials(person.name)}
          </span>
        )}
      </div>

      {onMove && cfg.groupBy && (
        <select
          aria-label="Déplacer"
          value={item[cfg.groupBy.key]}
          onChange={e => onMove(e.target.value)}
          className="text-[12px] font-semibold text-gray-500 bg-[#F6F7F9] rounded-full px-3 py-1.5 border-0 focus:ring-2 focus:ring-[#0B0B0F]/10"
        >
          {cfg.groupBy.options.map(o => <option key={o.value} value={o.value}>→ {o.label}</option>)}
        </select>
      )}
    </article>
  )
}

function EditDialog({
  fields, title, initial, people, phases, onClose, onSave, onDelete,
}: {
  fields: FieldDef[]
  title: string
  initial: Record<string, any>
  people: Person[]
  phases: PhaseRef[]
  onClose: () => void
  onSave: (values: Record<string, unknown>) => Promise<void>
  onDelete?: () => Promise<void>
}) {
  const [values, setValues] = useState<Record<string, any>>(() =>
    Object.fromEntries(fields.map(f => [f.key, initial[f.key] ?? (f.type === 'checkbox' ? false : '')])))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = (k: string, v: unknown) => setValues(prev => ({ ...prev, [k]: v }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr(null)
    try {
      const out: Record<string, unknown> = {}
      for (const f of fields) {
        const v = values[f.key]
        out[f.key] = f.type === 'number' ? (v === '' || v == null ? null : Number(v)) : v
      }
      await onSave(out)
    } catch (e: any) {
      setErr(e?.message ?? 'Erreur')
    } finally {
      setBusy(false)
    }
  }

  const input = 'w-full rounded-xl bg-[#F6F7F9] px-3.5 py-2.5 text-[14px] text-[#0B0B0F] border-0 focus:outline-none focus:ring-2 focus:ring-[#0B0B0F]/15'

  return (
    <div className="fixed inset-0 z-[60] bg-black/30 flex items-end md:items-center justify-center p-0 md:p-6" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={title}
        className="font-manrope bg-white w-full md:max-w-lg rounded-t-[28px] md:rounded-[28px] p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-[20px] font-extrabold text-[#0B0B0F]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-gray-100"><X className="w-4 h-4" /></button>
        </div>

        {fields.map((f, idx) => (
          <label key={f.key} className={cn('flex flex-col gap-1.5', f.type === 'checkbox' && 'flex-row items-center gap-2')}>
            {f.type !== 'checkbox' && <span className="text-[12.5px] font-bold text-gray-600">{f.label}</span>}
            {f.type === 'text' && <input className={input} value={values[f.key] ?? ''} placeholder={f.placeholder} onChange={e => set(f.key, e.target.value)} autoFocus={idx === 0} required={f.key === 'title'} />}
            {f.type === 'textarea' && <textarea className={cn(input, 'min-h-[110px] resize-y')} value={values[f.key] ?? ''} placeholder={f.placeholder} onChange={e => set(f.key, e.target.value)} />}
            {f.type === 'date' && <input type="date" className={input} value={values[f.key] ?? ''} onChange={e => set(f.key, e.target.value)} />}
            {f.type === 'number' && <input type="number" step="any" inputMode="decimal" className={input} value={values[f.key] ?? ''} onChange={e => set(f.key, e.target.value)} />}
            {f.type === 'select' && (
              <select className={input} value={values[f.key] ?? ''} onChange={e => set(f.key, e.target.value)}>
                {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            )}
            {f.type === 'person' && (
              <select className={input} value={values[f.key] ?? ''} onChange={e => set(f.key, e.target.value)}>
                <option value="">Personne</option>
                {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
            {f.type === 'phase' && (
              <select className={input} value={values[f.key] ?? ''} onChange={e => set(f.key, e.target.value)}>
                <option value="">Aucune</option>
                {phases.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            )}
            {f.type === 'checkbox' && (
              <>
                <input type="checkbox" className="w-4 h-4 rounded" checked={!!values[f.key]} onChange={e => set(f.key, e.target.checked)} />
                <span className="text-[13.5px] font-semibold text-[#0B0B0F]">{f.label}</span>
              </>
            )}
          </label>
        ))}

        {err && <p className="text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</p>}

        <div className="flex items-center gap-2 pt-1">
          {onDelete && (
            <button type="button" disabled={busy}
              onClick={async () => { if (confirm('Supprimer cet élément ?')) { setBusy(true); await onDelete() } }}
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-bold text-red-600 hover:bg-red-50">
              <Trash2 className="w-4 h-4" /> Supprimer
            </button>
          )}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="rounded-full px-4 py-2.5 text-sm font-bold text-gray-600 hover:bg-gray-100">Annuler</button>
          <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-full bg-[#0B0B0F] text-white px-5 py-2.5 text-sm font-bold disabled:opacity-50">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Enregistrer
          </button>
        </div>
      </form>
    </div>
  )
}

'use client'

import { useMemo, useState } from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface Metric {
  id: string
  entry_date: string
  followers: number | null
  reach: number | null
  views: number | null
  waitlist: number | null
  notes: string | null
}

const SERIES = [
  { key: 'followers', label: 'Abonnés Instagram' },
  { key: 'reach', label: 'Portée (comptes atteints)' },
  { key: 'views', label: 'Vues' },
  { key: 'waitlist', label: "Inscrits liste d'attente" },
] as const
type SeriesKey = typeof SERIES[number]['key']

const nf = (n: number) => n.toLocaleString('fr-CA')

// Stats Instagram + liste d'attente, saisies à la main (une ligne par date).
// Petits graphiques séparés (une mesure chacun, une seule échelle) + tableau.
export default function StatsClient({ initial, today }: { initial: Metric[]; today: string }) {
  const [rows, setRows] = useState<Metric[]>(initial)
  const [form, setForm] = useState({ entry_date: today, followers: '', reach: '', views: '', waitlist: '', notes: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const sorted = useMemo(() => [...rows].sort((a, b) => a.entry_date.localeCompare(b.entry_date)), [rows])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr(null)
    const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/\s/g, '')))
    const payload = {
      entry_date: form.entry_date, followers: num(form.followers), reach: num(form.reach),
      views: num(form.views), waitlist: num(form.waitlist), notes: form.notes || null,
    }
    try {
      const res = await fetch('/api/betrics/metrics', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error ?? 'Erreur')
      setRows(prev => [...prev.filter(r => r.entry_date !== json.item.entry_date), json.item])
      setForm(f => ({ ...f, followers: '', reach: '', views: '', waitlist: '', notes: '' }))
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    if (!confirm('Supprimer cette entrée ?')) return
    const before = rows
    setRows(prev => prev.filter(r => r.id !== id))
    const res = await fetch(`/api/betrics/metrics/${id}`, { method: 'DELETE' })
    if (!res.ok) setRows(before)
  }

  const input = 'w-full rounded-xl bg-[#F6F7F9] px-3.5 py-2.5 text-[14px] text-[#0B0B0F] border-0 focus:outline-none focus:ring-2 focus:ring-[#0B0B0F]/15'

  return (
    <div className="font-manrope flex flex-col gap-6">
      <div>
        <h1 className="m-0 text-[32px] md:text-[40px] leading-[1.1] font-extrabold text-[#0B0B0F] tracking-tight">Stats Instagram</h1>
        <p className="mt-2 text-sm text-gray-500">
          Entre tes chiffres une fois par semaine (Instagram → Tableau de bord professionnel → Statistiques) pour voir la tendance.
        </p>
      </div>

      <form onSubmit={submit} className="bg-white rounded-[32px] p-6 grid grid-cols-2 md:grid-cols-6 gap-3 items-end">
        <label className="flex flex-col gap-1.5 col-span-2 md:col-span-1">
          <span className="text-[12.5px] font-bold text-gray-600">Date</span>
          <input type="date" required className={input} value={form.entry_date} onChange={e => setForm(f => ({ ...f, entry_date: e.target.value }))} />
        </label>
        {SERIES.map(s => (
          <label key={s.key} className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-bold text-gray-600 truncate">{s.label}</span>
            <input inputMode="numeric" className={input} value={form[s.key]} onChange={e => setForm(f => ({ ...f, [s.key]: e.target.value }))} placeholder="—" />
          </label>
        ))}
        <button type="submit" disabled={busy} className="inline-flex justify-center items-center gap-2 rounded-full bg-[#0B0B0F] text-white px-5 py-3 text-sm font-bold disabled:opacity-50 col-span-2 md:col-span-1">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Enregistrer
        </button>
        <input className={cn(input, 'col-span-2 md:col-span-6')} placeholder="Note (ex. Reel « jour 1 » a explosé)" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
        {err && <p className="col-span-2 md:col-span-6 text-sm text-red-700">{err}</p>}
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {SERIES.map(s => <Sparkline key={s.key} label={s.label} rows={sorted} k={s.key} />)}
      </div>

      <article className="bg-white rounded-[32px] p-6 overflow-x-auto">
        <p className="text-[20px] font-extrabold text-[#0B0B0F] mb-3">Historique</p>
        {sorted.length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center">Aucune entrée pour l’instant.</p>
        ) : (
          <table className="w-full text-[13.5px]">
            <thead>
              <tr className="text-left text-gray-500 text-[12px]">
                <th className="py-2 font-bold">Date</th>
                {SERIES.map(s => <th key={s.key} className="py-2 font-bold text-right">{s.label}</th>)}
                <th className="py-2 font-bold pl-4">Note</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {[...sorted].reverse().map(r => (
                <tr key={r.id} className="border-t border-[#ECEEF1]">
                  <td className="py-2.5 font-semibold">{r.entry_date}</td>
                  {SERIES.map(s => <td key={s.key} className="py-2.5 text-right tabular-nums">{r[s.key] != null ? nf(r[s.key]!) : '—'}</td>)}
                  <td className="py-2.5 pl-4 text-gray-500 max-w-[260px] truncate">{r.notes}</td>
                  <td className="py-2.5 text-right">
                    <button type="button" aria-label="Supprimer" onClick={() => remove(r.id)} className="w-7 h-7 rounded-full inline-flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-3.5 h-3.5" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </div>
  )
}

// Une mesure par graphique (jamais deux échelles sur le même) ; survol =
// valeur et date du point le plus proche.
function Sparkline({ label, rows, k }: { label: string; rows: Metric[]; k: SeriesKey }) {
  const pts = rows.filter(r => r[k] != null).map(r => ({ date: r.entry_date, v: r[k] as number }))
  const [hover, setHover] = useState<number | null>(null)
  const W = 520, H = 150, PX = 8, PY = 14
  const last = pts[pts.length - 1]
  const prev = pts[pts.length - 2]
  const delta = last && prev ? last.v - prev.v : null

  const min = Math.min(...pts.map(p => p.v)), max = Math.max(...pts.map(p => p.v))
  const span = max - min || 1
  const x = (i: number) => (pts.length === 1 ? W / 2 : PX + (i * (W - 2 * PX)) / (pts.length - 1))
  const y = (v: number) => H - PY - ((v - min) / span) * (H - 2 * PY)
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')
  const shown = hover != null ? pts[hover] : last

  function onMove(e: React.MouseEvent<SVGSVGElement>) {
    if (pts.length === 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const rel = ((e.clientX - rect.left) / rect.width) * W
    let best = 0
    pts.forEach((_, i) => { if (Math.abs(x(i) - rel) < Math.abs(x(best) - rel)) best = i })
    setHover(best)
  }

  return (
    <article className="bg-white rounded-[32px] p-6 flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[14px] font-semibold text-gray-500">{label}</p>
          <p className="text-[28px] font-extrabold text-[#0B0B0F] tracking-tight tabular-nums">{shown ? nf(shown.v) : '—'}</p>
          <p className="text-[12px] text-gray-500">{shown ? shown.date : 'Aucune donnée'}</p>
        </div>
        {delta != null && hover == null && (
          <span className={cn('rounded-full px-3 py-1 text-[12.5px] font-bold', delta >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700')}>
            {delta >= 0 ? '▲' : '▼'} {nf(Math.abs(delta))}
          </span>
        )}
      </div>
      {pts.length > 0 && (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[150px] touch-none" onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label={`${label} dans le temps`}>
          <line x1={0} x2={W} y1={H - PY} y2={H - PY} stroke="#ECEEF1" strokeWidth={1} />
          {pts.length > 1 && <path d={path} fill="none" stroke="#0F7A43" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={PY / 2} y2={H - PY} stroke="#C7CBD1" strokeWidth={1} />}
          {pts.map((p, i) => (
            <circle key={p.date} cx={x(i)} cy={y(p.v)} r={hover === i || i === pts.length - 1 ? 5 : 3} fill="#0F7A43" stroke="#fff" strokeWidth={2} />
          ))}
        </svg>
      )}
    </article>
  )
}

'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Copy, Loader2, Trash2, UserPlus } from 'lucide-react'
import { getInitials } from '@/lib/utils'
import type { WorkspacePerson } from '@/lib/betrics'

interface Invite { id: string; code: string; invited_email: string | null; invited_name: string | null; expires_at: string }

export default function PartnersClient({
  isOwner, people, initialInvites,
}: {
  isOwner: boolean
  people: WorkspacePerson[]
  initialInvites: Invite[]
}) {
  const router = useRouter()
  const [invites, setInvites] = useState(initialInvites)
  const [form, setForm] = useState({ name: '', email: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const linkFor = (code: string) => `${typeof window !== 'undefined' ? window.location.origin : ''}/invite/betrics/${code}`

  async function copy(code: string) {
    try { await navigator.clipboard.writeText(linkFor(code)); setCopied(code); setTimeout(() => setCopied(null), 2000) } catch { /* ignoré */ }
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr(null)
    try {
      const res = await fetch('/api/betrics/invites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error ?? 'Erreur')
      setInvites(prev => [json.invite, ...prev])
      setForm({ name: '', email: '' })
      copy(json.invite.code)
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }

  async function revoke(id: string) {
    setInvites(prev => prev.filter(i => i.id !== id))
    await fetch(`/api/betrics/invites/${id}`, { method: 'DELETE' })
  }

  async function removeMember(p: WorkspacePerson) {
    if (!confirm(`Retirer ${p.name} de Betrics ? Il perdra l’accès immédiatement.`)) return
    const res = await fetch(`/api/betrics/members/${p.id}`, { method: 'DELETE' })
    if (res.ok) router.refresh()
  }

  const input = 'w-full rounded-xl bg-[#F6F7F9] px-3.5 py-2.5 text-[14px] text-[#0B0B0F] border-0 focus:outline-none focus:ring-2 focus:ring-[#0B0B0F]/15'

  return (
    <div className="font-manrope flex flex-col gap-6 max-w-3xl">
      <div>
        <h1 className="m-0 text-[32px] md:text-[40px] leading-[1.1] font-extrabold text-[#0B0B0F] tracking-tight">Partenaires</h1>
        <p className="mt-2 text-sm text-gray-500">Les personnes invitées ont accès à Betrics seulement, jamais à Auchu Media ni à ton espace perso.</p>
      </div>

      <article className="bg-white rounded-[32px] p-6 flex flex-col gap-1">
        <p className="text-[20px] font-extrabold text-[#0B0B0F] mb-2">Dans le projet</p>
        {people.map(p => (
          <div key={p.id} className="flex items-center gap-3 py-2.5 border-t border-[#ECEEF1] first:border-t-0">
            <div className="w-10 h-10 rounded-full bg-[#2342C9] text-white flex items-center justify-center text-[13px] font-extrabold overflow-hidden flex-shrink-0">
              {p.avatarUrl
                ? // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.avatarUrl} alt="" className="w-full h-full object-cover" />
                : getInitials(p.name)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-[14px] text-[#0B0B0F] truncate">{p.name}</p>
              <p className="text-[12.5px] text-gray-500 truncate">{p.isOwner ? 'Propriétaire' : 'Partenaire'}{p.email ? ` · ${p.email}` : ''}</p>
            </div>
            {isOwner && !p.isOwner && (
              <button type="button" onClick={() => removeMember(p)} aria-label={`Retirer ${p.name}`} className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50">
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
      </article>

      {isOwner && (
        <article className="bg-white rounded-[32px] p-6 flex flex-col gap-4">
          <p className="text-[20px] font-extrabold text-[#0B0B0F]">Inviter un partenaire</p>
          <form onSubmit={invite} className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3">
            <input className={input} placeholder="Nom (optionnel)" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            <input className={input} type="email" placeholder="Courriel (optionnel)" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
            <button type="submit" disabled={busy} className="inline-flex justify-center items-center gap-2 rounded-full bg-[#0B0B0F] text-white px-5 py-3 text-sm font-bold disabled:opacity-50">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />} Créer le lien
            </button>
          </form>
          <p className="text-[12.5px] text-gray-500">Le lien est copié automatiquement : envoie-le par texto ou courriel. Il est valide 14 jours et ne sert qu’une fois. Si tu entres un courriel, seul ce courriel pourra l’utiliser.</p>
          {err && <p className="text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</p>}

          {invites.length > 0 && (
            <div className="flex flex-col">
              <p className="text-[13px] font-bold text-gray-600 mb-1">Invitations en attente</p>
              {invites.map(i => (
                <div key={i.id} className="flex items-center gap-3 py-2.5 border-t border-[#ECEEF1] first:border-t-0">
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-[13.5px] text-[#0B0B0F] truncate">{i.invited_name || i.invited_email || 'Lien ouvert'}</p>
                    <p className="text-[12px] text-gray-500 truncate">Expire le {new Date(i.expires_at).toLocaleDateString('fr-CA')}</p>
                  </div>
                  <button type="button" onClick={() => copy(i.code)} className="inline-flex items-center gap-1.5 rounded-full bg-[#F0F1F3] px-3 py-1.5 text-[12.5px] font-bold text-[#0B0B0F]">
                    {copied === i.code ? <><Check className="w-3.5 h-3.5" /> Copié</> : <><Copy className="w-3.5 h-3.5" /> Copier le lien</>}
                  </button>
                  <button type="button" onClick={() => revoke(i.id)} aria-label="Annuler l’invitation" className="w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </article>
      )}
    </div>
  )
}

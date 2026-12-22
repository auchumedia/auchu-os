'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Loader2, Rocket, CheckCircle2, LogOut } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

export default function BetricsInviteClient({
  code, workspaceName, invitedName, invitedEmail, userEmail,
}: {
  code: string
  workspaceName: string
  invitedName: string | null
  invitedEmail: string | null
  userEmail: string | null
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({ full_name: invitedName ?? '', email: invitedEmail ?? '', password: '' })
  const mismatch = !!userEmail && !!invitedEmail && userEmail.toLowerCase() !== invitedEmail.toLowerCase()

  async function call(url: string, body: unknown) {
    setBusy(true); setError(null)
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) { setError(json.error ?? 'Erreur'); return }
      if (json.requiresManualLogin) { router.push(`/auth/login?next=/betrics`); return }
      router.push('/betrics')
      router.refresh()
    } catch {
      setError('Erreur réseau — réessaie')
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    await createClient().auth.signOut()
    window.location.reload()
  }

  return (
    <div className="w-full max-w-sm space-y-4">
      <div className="card flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-[#0F7A43] text-white flex items-center justify-center flex-shrink-0"><Rocket className="w-5 h-5" /></div>
        <div>
          <p className="text-xs text-gray-400 font-medium uppercase tracking-wider">Invitation</p>
          <h1 className="text-base font-semibold text-gray-900 leading-snug">
            {invitedName ? `Salut ${invitedName.split(' ')[0]}, ` : ''}rejoins le projet {workspaceName}
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">Tu auras accès à cet espace seulement.</p>
        </div>
      </div>

      {userEmail ? (
        <div className="card space-y-4">
          <p className="text-sm text-gray-600">Connecté en tant que <b>{userEmail}</b></p>
          {mismatch && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">Cette invitation est destinée à <b>{invitedEmail}</b>.</p>}
          {error && <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
          {!mismatch && (
            <button onClick={() => call('/api/invitations/betrics/join', { code })} disabled={busy} className="btn-primary w-full justify-center disabled:opacity-50">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CheckCircle2 className="w-4 h-4" /> Rejoindre {workspaceName}</>}
            </button>
          )}
          <button onClick={logout} className="text-xs text-gray-500 hover:text-gray-800 inline-flex items-center gap-1"><LogOut className="w-3.5 h-3.5" /> Utiliser un autre compte</button>
        </div>
      ) : (
        <form className="card space-y-4" onSubmit={e => { e.preventDefault(); call('/api/invitations/betrics/accept', { code, ...form }) }}>
          <h2 className="text-lg font-semibold text-gray-900">Créer mon compte</h2>
          <div><label className="label">Nom complet</label><input className="input" required value={form.full_name} onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))} /></div>
          <div><label className="label">Courriel</label><input className="input" type="email" required value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} /></div>
          <div><label className="label">Mot de passe</label><input className="input" type="password" minLength={8} required placeholder="Minimum 8 caractères" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} /></div>
          {error && <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary w-full justify-center disabled:opacity-50">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Créer mon compte et rejoindre'}
          </button>
          <p className="text-xs text-gray-400 text-center border-t border-gray-100 pt-4">
            Déjà un compte ? <Link href={`/auth/login?next=/invite/betrics/${code}`} className="text-auchu-600 hover:underline font-medium">Se connecter</Link>
          </p>
        </form>
      )}
    </div>
  )
}

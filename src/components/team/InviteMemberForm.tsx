'use client'

import { useState } from 'react'
import { Mail, Loader2 } from 'lucide-react'
import { PrimaryButton, SecondaryButton } from '@/components/ui/Button'
import { roleLabel } from '@/lib/roles'
import type { OrgRole } from '@/types'

export interface InvitationResult {
  id: string
  code: string
  role: OrgRole
  team_id: string | null
  expires_at: string
  created_at: string
  invited_name: string | null
  invited_email: string | null
}

interface InviteForm { first_name: string; last_name: string; email: string; role: OrgRole }

// Formulaire d'invitation — extrait de src/app/dashboard/equipe/EquipeClient.tsx
// pour être réutilisé tel quel par la carte Équipe du tableau de bord
// (Bento.tsx/InviteMemberButton.tsx). Même route API (/api/equipe POST),
// mêmes champs, mêmes validations (aucune nouvelle logique d'invitation) —
// seule la mise en forme du résultat (fermeture immédiate + liste
// persistante sur /dashboard/equipe, vs. panneau de succès dans une modale
// sur le tableau de bord) diffère, et reste à la charge de l'appelant via
// `onInvited`.
export default function InviteMemberForm({
  manageableRoles, onCancel, onInvited,
}: {
  manageableRoles: OrgRole[]
  onCancel: () => void
  onInvited: (invitation: InvitationResult, emailSent: boolean) => void
}) {
  const [form, setForm] = useState<InviteForm>({
    first_name: '', last_name: '', email: '',
    role: manageableRoles[manageableRoles.length - 1] ?? 'monteur',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const setField = (k: keyof InviteForm) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm(f => ({ ...f, [k]: e.target.value }))

  async function submit() {
    setSaving(true)
    setError(null)
    const res = await fetch('/api/equipe', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({
        role:       form.role,
        first_name: form.first_name.trim(),
        last_name:  form.last_name.trim(),
        email:      form.email.trim(),
      }),
    })
    const json = await res.json()
    setSaving(false)
    if (!res.ok) { setError(json.error || 'Erreur'); return }
    onInvited(json.data, !!json.email_sent)
  }

  return (
    <div className="space-y-5">
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Prénom</label>
            <input type="text" className="input" placeholder="Samuel" value={form.first_name} onChange={setField('first_name')} autoFocus />
          </div>
          <div>
            <label className="label">Nom</label>
            <input type="text" className="input" placeholder="Martin" value={form.last_name} onChange={setField('last_name')} />
          </div>
        </div>

        <div>
          <label className="label">Email</label>
          <input type="email" className="input" placeholder="samuel@exemple.com" value={form.email} onChange={setField('email')} />
        </div>

        <div>
          <label className="label">Rôle</label>
          <select value={form.role} onChange={setField('role')} className="input">
            {manageableRoles.map(r => (
              <option key={r} value={r}>{roleLabel(r).label} — {roleLabel(r).desc}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-2 bg-blue-50 border border-blue-100 rounded-xl px-3 py-2.5 text-xs text-blue-700">
        <Mail className="w-3.5 h-3.5 flex-shrink-0" />
        Un email d'invitation sera envoyé avec un lien valide 7 jours
      </div>

      {error && <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>}

      <div className="flex gap-3">
        <SecondaryButton onClick={onCancel} className="flex-1 justify-center">Annuler</SecondaryButton>
        <PrimaryButton
          onClick={submit}
          disabled={saving || !form.first_name || !form.last_name || !form.email}
          className="flex-1 justify-center"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Mail className="w-3.5 h-3.5" /> Envoyer l'invitation</>}
        </PrimaryButton>
      </div>
    </div>
  )
}

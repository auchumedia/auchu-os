'use client'

import { useState } from 'react'
import { Loader2, Check } from 'lucide-react'
import { cn } from '@/lib/utils'

// Bloc-notes personnel — une seule ligne par utilisateur (user_notes,
// migration 020), volontairement PAS scopée par espace (cf. migration 060 :
// workspace_id y est purement informatif, jamais un filtre). Même contenu
// visible quel que soit l'espace actif ; seul /api/notes (PATCH) écrit.
export default function NotesCard({ initialContent }: { initialContent: string }) {
  const [content, setContent] = useState(initialContent)
  // Dernier contenu réellement enregistré — PAS initialContent (figé au
  // montage) : sans cet état séparé, le bouton "Enregistrer" redevenait
  // cliquable juste après un enregistrement réussi (content, mis à jour,
  // ne correspondait plus jamais à la prop initiale), au lieu de se
  // désactiver tant que rien de nouveau n'a été tapé.
  const [lastSaved, setLastSaved] = useState(initialContent)
  const [saving, setSaving]   = useState(false)
  const [saved, setSaved]     = useState(false)
  const [error, setError]     = useState<string | null>(null)

  async function save() {
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const res = await fetch('/api/notes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) { setError(json.error || 'Erreur'); return }
      setLastSaved(content)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className="bg-white rounded-[32px] p-6 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-[20px] font-extrabold text-[#0B0B0F]">Notes</p>
        <button
          type="button"
          onClick={save}
          disabled={saving || content === lastSaved}
          className="text-xs font-bold text-gray-500 hover:text-[#0B0B0F] disabled:opacity-40 disabled:hover:text-gray-500 flex items-center gap-1.5 transition-colors"
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : saved ? (
            <Check className="w-3.5 h-3.5 text-emerald-600" />
          ) : null}
          {saved ? 'Enregistré' : 'Enregistrer'}
        </button>
      </div>
      <textarea
        value={content}
        onChange={e => setContent(e.target.value)}
        placeholder="Écrire une note…"
        rows={6}
        className={cn(
          'w-full resize-none rounded-2xl border border-[#ECEEF1] bg-[#FAFAFB] px-4 py-3 text-sm text-[#0B0B0F]',
          'placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0B0B0F]/10 focus:border-[#0B0B0F]/20'
        )}
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
    </article>
  )
}

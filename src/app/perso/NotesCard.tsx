'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Check, Loader2, Maximize2 } from 'lucide-react'

// Notes perso — sauvegarde automatique (1 s après la dernière frappe) dans
// user_notes via PATCH /api/notes. `expanded` = page /perso/notes plein écran.
export default function NotesCard({ initialContent, expanded = false }: { initialContent: string; expanded?: boolean }) {
  const [content, setContent] = useState(initialContent)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef(initialContent)

  async function save(value: string) {
    setState('saving')
    try {
      const res = await fetch('/api/notes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: value }),
      })
      setState(res.ok ? 'saved' : 'error')
    } catch {
      setState('error')
    }
  }

  function onChange(value: string) {
    setContent(value)
    latest.current = value
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => save(value), 1000)
  }

  // Sauvegarde immédiate si on quitte la page avec une frappe en attente.
  useEffect(() => () => {
    if (timer.current) {
      clearTimeout(timer.current)
      navigator.sendBeacon?.('/api/notes', new Blob([JSON.stringify({ content: latest.current })], { type: 'application/json' }))
    }
  }, [])

  return (
    <article className="bg-white rounded-[32px] p-6 flex flex-col gap-3">
      <div className="flex justify-between items-center">
        <p className="text-[20px] font-extrabold text-[#0B0B0F]">Notes perso</p>
        <div className="flex items-center gap-3">
          <span className="text-[12px] text-gray-400 flex items-center gap-1" aria-live="polite">
            {state === 'saving' && <><Loader2 className="w-3 h-3 animate-spin" /> Enregistrement…</>}
            {state === 'saved' && <><Check className="w-3 h-3" /> Enregistré</>}
            {state === 'error' && <span className="text-red-600">Erreur — réessaie</span>}
          </span>
          {!expanded && (
            <Link href="/perso/notes" aria-label="Ouvrir en grand" className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-gray-100">
              <Maximize2 className="w-4 h-4" />
            </Link>
          )}
        </div>
      </div>
      <textarea
        value={content}
        onChange={e => onChange(e.target.value)}
        placeholder="Idées, rappels, to-do perso… tout est sauvegardé automatiquement."
        className={`w-full resize-y rounded-2xl bg-[#F6F7F9] p-4 text-[14.5px] leading-relaxed text-[#0B0B0F] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0B0B0F]/10 ${expanded ? 'min-h-[65vh]' : 'min-h-[200px]'}`}
      />
    </article>
  )
}

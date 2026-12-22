'use client'

import { useEffect, useState } from 'react'

// Salutation selon l'heure LOCALE de l'utilisateur — calculée dans le
// navigateur : côté serveur (Vercel, UTC), 21 h à Montréal devenait 2 h du
// matin et affichait « Bonne nuit ! » en pleine soirée.
export default function Greeting() {
  const [hour, setHour] = useState<number | null>(null)
  useEffect(() => { setHour(new Date().getHours()) }, [])
  return <p className="text-xs text-gray-500 min-h-[1rem]">{hour === null ? '\u00a0' : greetingForHour(hour)}</p>
}

function greetingForHour(hour: number): string {
  if (hour < 5) return 'Bonne nuit !'
  if (hour < 12) return 'Bonjour !'
  if (hour < 18) return 'Bon après-midi !'
  return 'Bonne soirée !'
}

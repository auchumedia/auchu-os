import { Bell } from 'lucide-react'
import { getInitials } from '@/lib/utils'

// En-tête de la coquille (barre latérale + en-tête) — visuel seulement,
// aucune logique métier. Une seule pastille d'espace pour l'instant
// (AuchuMedia), non cliquable : pas de bascule Betrics/Perso tant que le
// multi-espace n'existe pas réellement côté données.
export default function Header({
  orgName, userName, avatarUrl,
}: {
  orgName: string
  userName: string
  avatarUrl?: string | null
}) {
  const firstName = userName.split(' ')[0].split('@')[0]
  const greeting = greetingForHour(new Date().getHours())

  return (
    <header className="font-manrope flex flex-wrap items-center justify-between gap-4">
      <div role="tablist" aria-label="Espaces de travail" className="bg-white rounded-full p-1.5 flex gap-1">
        <span
          role="tab"
          aria-selected="true"
          className="rounded-full px-5 py-2.5 text-sm font-bold bg-[#0B0B0F] text-white"
        >
          {orgName}
        </span>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Notifications"
          className="w-[52px] h-[52px] rounded-full bg-white text-[#0B0B0F] flex items-center justify-center hover:bg-gray-50 transition-colors"
        >
          <Bell className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="bg-white rounded-full pl-1.5 pr-5 py-1.5 flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-[#2342C9] text-white flex items-center justify-center text-sm font-extrabold flex-shrink-0 overflow-hidden">
            {avatarUrl
              ? // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
              : getInitials(userName)}
          </div>
          <div className="leading-tight">
            <p className="text-xs text-gray-500">{greeting}</p>
            <p className="text-sm font-bold text-[#0B0B0F]">{firstName}</p>
          </div>
        </div>
      </div>
    </header>
  )
}

function greetingForHour(hour: number): string {
  if (hour < 5) return 'Bonne nuit !'
  if (hour < 12) return 'Bonjour !'
  if (hour < 18) return 'Bon après-midi !'
  return 'Bonne soirée !'
}

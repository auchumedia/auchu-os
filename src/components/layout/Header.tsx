import { Bell } from 'lucide-react'
import { getInitials } from '@/lib/utils'
import WorkspaceSwitcher from './WorkspaceSwitcher'
import type { Workspace } from '@/lib/workspaces'

// En-tête de la coquille (barre latérale + en-tête) — visuel seulement,
// aucune logique métier propre. Pastille(s) d'espace : un sélecteur
// cliquable pour l'owner dès qu'il a plus d'un espace (migrations 059/060
// appliquées) ; sinon, la même pastille unique et non cliquable qu'avant
// (comportement identique pour les autres rôles et tant que les migrations
// ne sont pas appliquées — cf. src/lib/workspaces.ts, ctx.ready).
export default function Header({
  orgName, userName, avatarUrl, workspaces, currentWorkspaceId, showSwitcher,
}: {
  orgName: string
  userName: string
  avatarUrl?: string | null
  workspaces?: Workspace[]
  currentWorkspaceId?: string
  showSwitcher?: boolean
}) {
  const firstName = userName.split(' ')[0].split('@')[0]
  const greeting = greetingForHour(torontoHour(new Date()))

  return (
    <header className="font-manrope flex flex-wrap items-center justify-between gap-4">
      {showSwitcher && workspaces && currentWorkspaceId ? (
        <WorkspaceSwitcher workspaces={workspaces} currentId={currentWorkspaceId} />
      ) : (
        <div role="tablist" aria-label="Espaces de travail" className="bg-white rounded-full p-1.5 flex gap-1">
          <span
            role="tab"
            aria-selected="true"
            className="rounded-full px-5 py-2.5 text-sm font-bold bg-[#0B0B0F] text-white"
          >
            {orgName}
          </span>
        </div>
      )}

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

// Heure locale à Toronto — jamais new Date().getHours(), qui lit l'heure du
// SERVEUR (UTC sur Vercel, donc un "Bonne nuit !" affiché en plein
// après-midi). hour12: false peut renvoyer "24" pour minuit selon
// l'implémentation ICU — %24 ramène toujours dans 0-23.
function torontoHour(date: Date): number {
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Toronto',
    hour: 'numeric',
    hour12: false,
  }).format(date)
  return Number(hourStr) % 24
}

function greetingForHour(hour: number): string {
  if (hour < 5) return 'Bonne nuit !'
  if (hour < 12) return 'Bonjour !'
  if (hour < 18) return 'Bon après-midi !'
  return 'Bonne soirée !'
}

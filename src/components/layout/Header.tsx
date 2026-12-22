import { getInitials } from '@/lib/utils'
import type { WorkspaceInfo } from '@/lib/workspaces'
import WorkspaceSwitcher from './WorkspaceSwitcher'
import NotificationBell from './NotificationBell'
import Greeting from './Greeting'

// En-tête de la coquille : sélecteur d'espaces (Perso, l'agence, Betrics —
// le propriétaire seulement ; un membre de l'équipe ne voit que l'agence),
// cloche de notifications et carte de profil.
export default function Header({
  workspaces, userName, avatarUrl, showNotifications = true,
}: {
  workspaces: WorkspaceInfo[]
  userName: string
  avatarUrl?: string | null
  // false pour un partenaire Betrics (les notifications portent sur l'agence)
  showNotifications?: boolean
}) {
  const firstName = userName.split(' ')[0].split('@')[0]

  return (
    <header className="font-manrope flex flex-wrap items-center justify-between gap-4">
      <WorkspaceSwitcher workspaces={workspaces} />

      <div className="flex items-center gap-3">
        {showNotifications && <NotificationBell />}

        <div className="bg-white rounded-full pl-1.5 pr-5 py-1.5 flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-[#2342C9] text-white flex items-center justify-center text-sm font-extrabold flex-shrink-0 overflow-hidden">
            {avatarUrl
              ? // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
              : getInitials(userName)}
          </div>
          <div className="leading-tight">
            <Greeting />
            <p className="text-sm font-bold text-[#0B0B0F]">{firstName}</p>
          </div>
        </div>
      </div>
    </header>
  )
}

import { Manrope } from 'next/font/google'
import Sidebar from '@/components/layout/Sidebar'
import Header from '@/components/layout/Header'
import BottomNav from '@/components/layout/BottomNav'
import { TimerProvider } from '@/lib/timer/TimerContext'
import type { ActiveTimerEntry } from '@/lib/timer/TimerContext'
import ActiveTimerBanner from '@/components/timer/ActiveTimerBanner'
import type { OrgRole } from '@/types'
import type { Workspace, WorkspaceKind } from '@/lib/workspaces'

// Police dédiée à la refonte visuelle de la coquille (barre latérale,
// en-tête) et du tableau de bord — jamais appliquée globalement : seuls les
// éléments avec la classe `font-manrope` l'utilisent (cf. tailwind.config.ts).
const manrope = Manrope({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700', '800'],
  variable: '--font-manrope',
  display: 'swap',
})

// Coquille partagée des deux zones (/dashboard = AuchuMedia, /moi = Moi +
// Betrics absorbé, cf. docs/workspaces-plan.md "Option A") — chaque layout
// de zone résout son propre espace puis délègue tout le visuel ici, pour ne
// jamais dupliquer le fond en dégradé / panneau arrondi / Sidebar+Header+
// BottomNav+TimerProvider.
export default function DashboardShell({
  children, agencyName, userName, role, workspaceKind, headerWorkspaces, showWorkspaceSwitcher,
  initialActiveEntry, agencyWorkspaceId,
}: {
  children: React.ReactNode
  agencyName: string
  userName: string
  role: OrgRole
  workspaceKind: WorkspaceKind
  headerWorkspaces: Workspace[]
  showWorkspaceSwitcher: boolean
  initialActiveEntry: ActiveTimerEntry | null
  agencyWorkspaceId: string
}) {
  return (
    <TimerProvider initialActiveEntry={initialActiveEntry}>
      {/* Fond de page en dégradé très doux (bleu-gris pâle → rose pâle) —
          marges extérieures réduites à partir de md (12-16px) pour que la
          coque occupe toute la fenêtre ; mobile inchangé. */}
      <div
        className="min-h-screen p-3 md:p-4"
        style={{ background: 'linear-gradient(135deg, #DCE9EE 0%, #EEF0F3 45%, #F3DDE5 100%)' }}
      >
        {/* Panneau principal — très arrondi, grosse ombre douce. Plus de
            max-w : occupe toute la largeur restante à partir de md, et
            toute la hauteur de la fenêtre (moins les marges ci-dessus). */}
        <div
          className={`${manrope.variable} md:min-h-[calc(100vh-2rem)] bg-[#F0F1F3] rounded-[28px] md:rounded-[40px] p-3 md:p-7 flex flex-col md:flex-row gap-5 md:gap-7`}
          style={{ boxShadow: '0 30px 80px rgba(30,40,70,0.14)' }}
        >
          <Sidebar
            agencyName={agencyName}
            userName={userName}
            role={role}
            workspaceKind={workspaceKind}
          />
          <main className="flex-1 min-w-0 flex flex-col gap-6">
            <Header
              orgName={agencyName}
              userName={userName}
              workspaces={headerWorkspaces}
              showSwitcher={showWorkspaceSwitcher}
            />
            {/* Plus de max-w-6xl : les pages (et leurs grilles bento)
                s'étirent sur toute la largeur disponible. */}
            <div className="w-full pb-24 md:pb-8">
              <ActiveTimerBanner agencyWorkspaceId={agencyWorkspaceId} />
              {children}
            </div>
          </main>
        </div>
        <BottomNav role={role} workspaceKind={workspaceKind} />
      </div>
    </TimerProvider>
  )
}

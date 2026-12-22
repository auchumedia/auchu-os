import { Manrope } from 'next/font/google'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { getOrgContext } from '@/lib/org'
import { isAgencyWorkspace } from '@/lib/workspaces'
import { getWorkspaceContextFromCookies } from '@/lib/workspacesServer'
import Sidebar from '@/components/layout/Sidebar'
import Header from '@/components/layout/Header'
import BottomNav from '@/components/layout/BottomNav'
import { TimerProvider } from '@/lib/timer/TimerContext'
import ActiveTimerBanner from '@/components/timer/ActiveTimerBanner'

// Police dédiée à la refonte visuelle de la coquille (barre latérale,
// en-tête) et du tableau de bord — jamais appliquée globalement : seuls les
// éléments avec la classe `font-manrope` l'utilisent (cf. tailwind.config.ts).
// Le reste du dashboard (Tâches, Contacts, etc.) garde font-sans (DM Sans)
// tant que sa propre refonte visuelle n'est pas faite.
const manrope = Manrope({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700', '800'],
  variable: '--font-manrope',
  display: 'swap',
})

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/auth/login')

  const ctx = await getOrgContext()

  // Compte authentifié mais sans organisation ni membership (cas 3 de
  // getOrgContext, src/lib/org.ts) — outil interne, accès strictement par
  // invitation : aucun accès par défaut. ?error=no_access est lu par
  // /auth/login pour déconnecter le compte côté navigateur et afficher un
  // message clair ; middleware.ts laisse passer cette URL précise pour
  // éviter la boucle de redirection (un utilisateur authentifié est
  // normalement renvoyé loin de /auth/login).
  if (!ctx) redirect('/auth/login?error=no_access')

  // Espaces de travail (Phase 2, étape 1) — ctx.ready === false tant que les
  // migrations 059/060 ne sont pas appliquées ou pour un rôle non-owner ;
  // dans ce cas workspaceCtx.current est un repli AuchuMedia inerte et rien
  // ci-dessous ne change de comportement (cf. src/lib/workspaces.ts).
  const workspaceCtx = await getWorkspaceContextFromCookies({ isOwner: ctx.isOwner, userId: ctx.userId })
  const showWorkspaceSwitcher = workspaceCtx.ready && workspaceCtx.workspaces.length > 1

  // Chrono actif de l'utilisateur — chargé ici (une fois, côté serveur) pour
  // que la bannière s'affiche sans flash dès le premier rendu de n'importe
  // quelle page du dashboard, pas seulement /dashboard/taches.
  let initialActiveEntry = null
  if (ctx) {
    const { data } = await supabase
      .from('time_entries')
      .select('id, task_id, accumulated_seconds, segment_started_at, task:tasks(title)')
      .eq('user_id', ctx.userId)
      .is('ended_at', null)
      .maybeSingle()

    if (data) {
      const task = data.task as unknown as { title: string } | { title: string }[] | null
      initialActiveEntry = {
        id: data.id,
        task_id: data.task_id,
        task_title: Array.isArray(task) ? (task[0]?.title ?? null) : (task?.title ?? null),
        accumulated_seconds: data.accumulated_seconds,
        segment_started_at: data.segment_started_at,
      }
    }
  }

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
            agencyName={ctx?.org?.name || user.user_metadata?.agency_name || 'Mon agence'}
            userName={ctx?.userName || user.email || ''}
            role={ctx?.role || 'owner'}
            isAgencyWorkspace={isAgencyWorkspace(workspaceCtx.current)}
          />
          <main className="flex-1 min-w-0 flex flex-col gap-6">
            <Header
              orgName={ctx?.org?.name || user.user_metadata?.agency_name || 'AuchuOS'}
              userName={ctx?.userName || user.email || ''}
              workspaces={workspaceCtx.workspaces}
              currentWorkspaceId={workspaceCtx.current.id}
              showSwitcher={showWorkspaceSwitcher}
            />
            {/* Plus de max-w-6xl : les pages (et leurs grilles bento)
                s'étirent sur toute la largeur disponible. */}
            <div className="w-full pb-24 md:pb-8">
              <ActiveTimerBanner />
              {children}
            </div>
          </main>
        </div>
        <BottomNav role={ctx?.role || 'owner'} isAgencyWorkspace={isAgencyWorkspace(workspaceCtx.current)} />
      </div>
    </TimerProvider>
  )
}

import { Manrope } from 'next/font/google'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAuthUser, getOrgContext } from '@/lib/org'
import { getBetricsAccess } from '@/lib/betrics'
import { buildWorkspaces, WORKSPACE_ORDER } from '@/lib/workspaces'
import Sidebar from '@/components/layout/Sidebar'
import Header from '@/components/layout/Header'
import BottomNav from '@/components/layout/BottomNav'
import { TimerProvider } from '@/lib/timer/TimerContext'
import ActiveTimerBanner from '@/components/timer/ActiveTimerBanner'

// Police de la coquille et des tableaux de bord — appliquée seulement aux
// éléments avec la classe `font-manrope` (cf. tailwind.config.ts).
const manrope = Manrope({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700', '800'],
  variable: '--font-manrope',
  display: 'swap',
})

// ══════════════════════════════════════════════════════════════════════════════
// Coquille partagée par les 3 espaces (/perso, /dashboard, /betrics).
//
// Plein écran : plus de marge colorée autour ni de panneau centré à largeur
// max — le fond gris occupe toute la fenêtre et le contenu s'étire avec
// elle. L'utilisateur, le contexte d'organisation, le chrono actif et la
// photo de profil sont chargés EN PARALLÈLE (avant : en série).
// ══════════════════════════════════════════════════════════════════════════════
export default async function AppShell({
  children, access = 'org',
}: {
  children: React.ReactNode
  // org     : espace de l'agence (membres de l'organisation)
  // owner   : Perso — propriétaire du compte seulement
  // betrics : propriétaire + partenaires invités sur Betrics
  access?: 'org' | 'owner' | 'betrics'
}) {
  const user = await getAuthUser()
  if (!user) redirect('/auth/login')

  const supabase = await createClient()
  const [ctx, betrics, timerRes, profileRes] = await Promise.all([
    getOrgContext(),
    getBetricsAccess(),
    supabase
      .from('time_entries')
      .select('id, task_id, accumulated_seconds, segment_started_at, task:tasks(title)')
      .eq('user_id', user.id)
      .is('ended_at', null)
      .maybeSingle(),
    supabase.from('profiles').select('avatar_url').eq('id', user.id).maybeSingle(),
  ])

  // Compte authentifié mais sans organisation ni membership (cas 3 de
  // getOrgContext) — accès strictement par invitation. ?error=no_access est
  // lu par /auth/login pour déconnecter le compte côté navigateur ;
  // middleware.ts laisse passer cette URL précise (pas de boucle).
  //
  // Partenaire Betrics (aucune organisation, seulement l'espace Betrics) :
  // renvoyé vers /betrics depuis n'importe quel autre espace.
  const isBetricsGuest = !ctx?.isOwner && !!betrics && !betrics.isOwner
  if (access === 'betrics') {
    if (!ctx?.isOwner && !betrics) redirect(ctx ? '/dashboard' : '/auth/login?error=no_access')
  } else {
    if (!ctx) redirect(betrics ? '/betrics' : '/auth/login?error=no_access')
    if (access === 'owner' && !ctx.isOwner) redirect('/dashboard')
  }

  let initialActiveEntry = null
  const entry = timerRes.data
  if (entry) {
    const task = entry.task as unknown as { title: string } | { title: string }[] | null
    initialActiveEntry = {
      id: entry.id,
      task_id: entry.task_id,
      task_title: Array.isArray(task) ? (task[0]?.title ?? null) : (task?.title ?? null),
      accumulated_seconds: entry.accumulated_seconds,
      segment_started_at: entry.segment_started_at,
    }
  }

  const avatarUrl: string | null =
    (profileRes.data?.avatar_url as string | null | undefined) ||
    (user.user_metadata?.avatar_url as string | undefined) ||
    null
  const userName = ctx?.userName || user.user_metadata?.full_name || user.email || ''
  const agencyName = ctx?.org?.name || user.user_metadata?.agency_name || 'Mon agence'
  const role = ctx?.role || 'owner'

  const workspaces = buildWorkspaces({ agencyName, userName, avatarUrl })
  // Propriétaire : les 3 espaces. Membre de l'équipe : l'agence (+ Betrics
  // s'il y a aussi été invité). Partenaire Betrics : Betrics seulement.
  const visible = ctx?.isOwner
    ? WORKSPACE_ORDER.map(k => workspaces[k])
    : [...(ctx ? [workspaces.auchu] : []), ...(betrics ? [workspaces.betrics] : [])]

  return (
    <TimerProvider initialActiveEntry={initialActiveEntry}>
      <div className={`${manrope.variable} min-h-screen w-full bg-[#F0F1F3] p-3 md:p-6 flex flex-col md:flex-row gap-5 md:gap-6`}>
        <Sidebar workspaces={workspaces} userName={userName} role={role} guest={isBetricsGuest} />
        <main className="flex-1 min-w-0 flex flex-col gap-6">
          <Header workspaces={visible} userName={userName} avatarUrl={avatarUrl} />
          <div className="w-full pb-24 md:pb-8">
            <ActiveTimerBanner />
            {children}
          </div>
        </main>
        <BottomNav role={role} guest={isBetricsGuest} />
      </div>
    </TimerProvider>
  )
}

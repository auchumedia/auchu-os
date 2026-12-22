import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { getOrgContext } from '@/lib/org'
import { resolveWorkspaceZones, resolveHeaderWorkspaces } from '@/lib/workspacesServer'
import { fetchInitialActiveEntry } from '@/lib/timer/fetchInitialActiveEntry'
import DashboardShell from '@/components/layout/DashboardShell'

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

  // Zone /dashboard = toujours AuchuMedia (cf. docs/workspaces-plan.md
  // "Option A") — zones.agency replie sur AUCHUMEDIA_FALLBACK (inerte) pour
  // un non-owner ou tant que les migrations 059/060 n'ont pas tourné pour
  // ce compte ; rien ci-dessous ne change alors de comportement.
  const zones = await resolveWorkspaceZones(ctx.userId)
  const showWorkspaceSwitcher = ctx.isOwner && !!zones.personal
  const headerWorkspaces = await resolveHeaderWorkspaces(ctx.userId)

  // Chrono actif de l'utilisateur — chargé ici (une fois, côté serveur) pour
  // que la bannière s'affiche sans flash dès le premier rendu de n'importe
  // quelle page de cette zone.
  const initialActiveEntry = await fetchInitialActiveEntry(supabase, ctx.userId)

  return (
    <DashboardShell
      agencyName={ctx.org?.name || user.user_metadata?.agency_name || 'Mon agence'}
      userName={ctx.userName || user.email || ''}
      role={ctx.role || 'owner'}
      workspaceKind={zones.agency.kind}
      headerWorkspaces={headerWorkspaces}
      showWorkspaceSwitcher={showWorkspaceSwitcher}
      initialActiveEntry={initialActiveEntry}
      agencyWorkspaceId={zones.agency.id}
    >
      {children}
    </DashboardShell>
  )
}

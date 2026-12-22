import type { SupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { getWorkspaceContext, WORKSPACE_COOKIE, type WorkspaceContext, type MinimalOrgCtx } from './workspaces'

// ══════════════════════════════════════════════════════════════════════════════
// Séparé de src/lib/workspaces.ts volontairement : c'est le seul endroit du
// module "workspaces" qui importe next/headers (cookies()), donc le seul
// qui ne peut être importé que depuis un composant/route SERVEUR. Tout ce
// qui est aussi utile côté client (types, WORKSPACE_COOKIE, isAgencyWorkspace,
// workspaceOrFilter, workspaceWriteField) reste dans workspaces.ts.
// ══════════════════════════════════════════════════════════════════════════════

// Pratique dans les route handlers / pages serveur (dashboard, tâches,
// calendrier, finances, notes) : lit le cookie courant et résout le
// contexte en un seul appel, sans jamais planter si les migrations ne sont
// pas encore appliquées (cf. getWorkspaceContext, src/lib/workspaces.ts).
export async function getWorkspaceContextFromCookies(
  supabase: SupabaseClient,
  ctx: MinimalOrgCtx,
): Promise<WorkspaceContext> {
  const cookieValue = cookies().get(WORKSPACE_COOKIE)?.value
  return getWorkspaceContext(supabase, ctx, cookieValue)
}

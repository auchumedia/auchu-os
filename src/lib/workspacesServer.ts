import { cache } from 'react'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { getWorkspaceContext, WORKSPACE_COOKIE, type WorkspaceContext, type MinimalOrgCtx } from './workspaces'

// ══════════════════════════════════════════════════════════════════════════════
// Séparé de src/lib/workspaces.ts volontairement : c'est le seul endroit du
// module "workspaces" qui importe next/headers (cookies()), donc le seul
// qui ne peut être importé que depuis un composant/route SERVEUR. Tout ce
// qui est aussi utile côté client (types, WORKSPACE_COOKIE, isAgencyWorkspace,
// workspaceOrFilter, workspaceWriteField) reste dans workspaces.ts.
//
// ── Pourquoi React.cache() ici (correctif bug "cartes Betrics dans
//    AuchuMedia") ──────────────────────────────────────────────────────────
// dashboard/layout.tsx ET dashboard/page.tsx (et chaque route API) résolvaient
// CHACUN leur propre contexte d'espace : deux lectures indépendantes de
// cookies() + deux requêtes Supabase indépendantes sur `workspaces`, sans
// aucune garantie qu'elles restent en phase à travers les navigations
// client (soft nav / prefetch / router.refresh()) de Next.js — qui met en
// cache les payloads RSC par URL, pas par cookie. Rien n'empêchait, dans
// certaines conditions de navigation, qu'une résolution tombe sur un
// workspace alors qu'une autre (ou une précédente, non invalidée) en
// affiche encore un autre dans le même arbre rendu.
//
// resolveWorkspaceContext() est mémoïsée par React PAR REQUÊTE (cache() ne
// fonctionne qu'avec des arguments primitifs — userId/isOwner — jamais un
// objet recréé à chaque appel, qui ne dédoublonnerait rien). Résultat :
// peu importe combien de fois elle est invoquée pendant le rendu d'une même
// requête (layout + page, ou plusieurs composants), le cookie n'est lu
// qu'une fois et la requête Supabase n'est exécutée qu'une fois — layout et
// page reçoivent alors LITTÉRALEMENT le même objet, jamais deux résolutions
// qui auraient pu diverger.
// ══════════════════════════════════════════════════════════════════════════════
export const resolveWorkspaceContext = cache(
  async (userId: string, isOwner: boolean): Promise<WorkspaceContext> => {
    const cookieValue = cookies().get(WORKSPACE_COOKIE)?.value
    const supabase = await createClient()
    return getWorkspaceContext(supabase, { isOwner, userId }, cookieValue)
  }
)

// Pratique dans les route handlers / pages serveur (dashboard, tâches,
// calendrier, finances, notes) : délègue au résolveur mis en cache
// ci-dessus — ne prend plus de client Supabase en paramètre (il en crée un
// lui-même, UNE fois par requête, cf. resolveWorkspaceContext).
export async function getWorkspaceContextFromCookies(ctx: MinimalOrgCtx): Promise<WorkspaceContext> {
  return resolveWorkspaceContext(ctx.userId, ctx.isOwner)
}

import type { SupabaseClient } from '@supabase/supabase-js'

// ══════════════════════════════════════════════════════════════════════════════
// Espaces de travail (workspaces) — Phase 2, étape 1. Lecture/écriture
// purement applicatives : AUCUNE policy RLS ne dépend de ce module, l'accès
// reste basé sur user_id/dataOwnerId comme avant (cf. migrations 059/060).
//
// `ready` distingue "les migrations 059+060 sont appliquées" de "pas
// encore" — tant que ready === false (table absente, erreur réseau, ou
// simplement un rôle non-owner), AUCUN filtre ni écriture workspace_id ne
// doit être tenté nulle part : le comportement reste alors 100% identique
// à avant l'introduction de ce module. C'est le seul fallback nécessaire ;
// aucun appelant ne doit planter si les migrations n'ont pas encore tourné.
//
// ⚠️ Ce module ne doit JAMAIS importer next/headers (cookies()) : il est
// importé tel quel par des composants CLIENT (WorkspaceSwitcher.tsx, pour le
// type Workspace et WORKSPACE_COOKIE) — un seul import runtime de
// next/headers ici ferait échouer leur build ("You're importing a component
// that needs next/headers"). La variante qui lit le cookie côté serveur vit
// séparément : src/lib/workspacesServer.ts.
// ══════════════════════════════════════════════════════════════════════════════

export type WorkspaceKind = 'agency' | 'product' | 'personal'

export interface Workspace {
  id: string
  slug: string
  name: string
  kind: WorkspaceKind
  logo_url: string | null
}

// Utilisé tant que `ready` est false — slug 'auchumedia' pour que
// workspaceOrFilter() et isAgencyWorkspace() se comportent correctement
// même sans la vraie ligne (id bidon, ne matchera jamais aucune ligne réelle,
// seul le volet "workspace_id is null" du filtre OR compte alors).
export const AUCHUMEDIA_FALLBACK: Workspace = {
  id: '00000000-0000-0000-0000-000000000000',
  slug: 'auchumedia',
  name: 'AuchuMedia',
  kind: 'agency',
  logo_url: null,
}

export const WORKSPACE_COOKIE = 'workspace_id'

export interface WorkspaceContext {
  ready: boolean
  workspaces: Workspace[]
  current: Workspace
}

export interface MinimalOrgCtx {
  isOwner: boolean
  userId: string
}

// Ordre d'affichage du sélecteur — Moi, AuchuMedia, Betrics — par type
// d'espace, jamais par date de création (qui dépend de l'ordre du backfill
// 059 et n'a aucune signification produit).
const KIND_SORT_ORDER: Record<WorkspaceKind, number> = {
  personal: 0,
  agency: 1,
  product: 2,
}

// Jamais appelée pour un non-owner (voir getWorkspaceContext) — évite une
// requête inutile et garantit qu'un rôle non-owner ne voit jamais rien
// d'autre qu'AuchuMedia, quel que soit le cookie présent.
export async function getWorkspaceContext(
  supabase: SupabaseClient,
  ctx: MinimalOrgCtx,
  cookieValue: string | undefined,
): Promise<WorkspaceContext> {
  if (!ctx.isOwner) {
    return { ready: false, workspaces: [AUCHUMEDIA_FALLBACK], current: AUCHUMEDIA_FALLBACK }
  }

  const { data, error } = await supabase
    .from('workspaces')
    .select('id, slug, name, kind, logo_url')
    .eq('owner_id', ctx.userId)
    .order('created_at', { ascending: true })

  // 42P01 = relation absente (059 pas encore appliquée) ; tout autre souci
  // (réseau, permission) tombe dans le même repli — jamais de 500 ici.
  if (error || !data || data.length === 0) {
    return { ready: false, workspaces: [AUCHUMEDIA_FALLBACK], current: AUCHUMEDIA_FALLBACK }
  }

  // created_at (tri SQL ci-dessus) ne sert plus que de repère stable entre
  // espaces de même kind — l'ordre affiché est entièrement déterminé par
  // KIND_SORT_ORDER.
  const workspaces = (data as Workspace[])
    .slice()
    .sort((a, b) => KIND_SORT_ORDER[a.kind] - KIND_SORT_ORDER[b.kind])

  const current =
    workspaces.find(w => w.id === cookieValue) ??
    workspaces.find(w => w.slug === 'auchumedia') ??
    workspaces[0]

  return { ready: true, workspaces, current }
}

// getWorkspaceContextFromCookies (lit next/headers) vit dans
// src/lib/workspacesServer.ts — jamais ici, voir l'avertissement en tête de
// fichier.

export function isAgencyWorkspace(workspace: Workspace): boolean {
  return workspace.slug === 'auchumedia'
}

// Filtre de LECTURE — à utiliser uniquement si ctx.ready === true. AuchuMedia
// inclut aussi les lignes historiques sans workspace_id (créées avant 060) ;
// tout autre espace est strict (rien d'ancien à y rattacher).
export function workspaceOrFilter(workspace: Workspace): string {
  return isAgencyWorkspace(workspace)
    ? `workspace_id.eq.${workspace.id},workspace_id.is.null`
    : `workspace_id.eq.${workspace.id}`
}

// Champ à fusionner dans un insert — {} si ctx.ready === false (ne touche
// alors jamais à une colonne qui peut ne pas exister).
export function workspaceWriteField(ctx: WorkspaceContext): { workspace_id?: string } {
  return ctx.ready ? { workspace_id: ctx.current.id } : {}
}

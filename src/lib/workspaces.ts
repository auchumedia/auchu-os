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

// Espaces masqués du sélecteur (barre du haut) et de toute navigation —
// Betrics est désormais regroupé dans "Moi" (cf. hiddenSiblingWorkspace()).
// Rien n'est supprimé en base ni par migration : juste non proposés. Pour
// faire réapparaître un espace, retire son slug d'ici.
export const HIDDEN_WORKSPACE_SLUGS: string[] = ['betrics']

export interface WorkspaceContext {
  ready: boolean
  // Espaces proposés dans le sélecteur — jamais ceux de HIDDEN_WORKSPACE_SLUGS.
  workspaces: Workspace[]
  // Tous les espaces du owner, y compris masqués — à utiliser uniquement
  // pour résoudre un espace masqué déjà référencé par une ligne existante
  // (pastille, filtre de lecture élargi), jamais pour peupler un sélecteur.
  all: Workspace[]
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
    return { ready: false, workspaces: [AUCHUMEDIA_FALLBACK], all: [AUCHUMEDIA_FALLBACK], current: AUCHUMEDIA_FALLBACK }
  }

  const { data, error } = await supabase
    .from('workspaces')
    .select('id, slug, name, kind, logo_url')
    .eq('owner_id', ctx.userId)
    .order('created_at', { ascending: true })

  // 42P01 = relation absente (059 pas encore appliquée) ; tout autre souci
  // (réseau, permission) tombe dans le même repli — jamais de 500 ici.
  if (error || !data || data.length === 0) {
    return { ready: false, workspaces: [AUCHUMEDIA_FALLBACK], all: [AUCHUMEDIA_FALLBACK], current: AUCHUMEDIA_FALLBACK }
  }

  // created_at (tri SQL ci-dessus) ne sert plus que de repère stable entre
  // espaces de même kind — l'ordre affiché est entièrement déterminé par
  // KIND_SORT_ORDER.
  const all = (data as Workspace[])
    .slice()
    .sort((a, b) => KIND_SORT_ORDER[a.kind] - KIND_SORT_ORDER[b.kind])

  const workspaces = all.filter(w => !HIDDEN_WORKSPACE_SLUGS.includes(w.slug))

  // Si le cookie pointait vers un espace masqué (Betrics), on retombe sur
  // "Moi" plutôt que sur AuchuMedia — c'est l'espace qui l'a absorbé.
  const cookieTargetsHidden = all.some(w => w.id === cookieValue && HIDDEN_WORKSPACE_SLUGS.includes(w.slug))

  const current =
    (cookieTargetsHidden
      ? workspaces.find(w => w.kind === 'personal')
      : workspaces.find(w => w.id === cookieValue)
    ) ??
    workspaces.find(w => w.slug === 'auchumedia') ??
    workspaces[0]

  return { ready: true, workspaces, all, current }
}

// Espace masqué (Betrics) "absorbé" par l'espace personnel — null si
// `ctx.current` n'est pas "Moi", ou si aucun espace masqué n'existe pour ce
// owner. Utilisé pour élargir les lectures (tâches/calendrier) et peupler le
// sélecteur d'espace des formulaires de création lorsqu'on est dans "Moi".
export function hiddenSiblingWorkspace(ctx: WorkspaceContext): Workspace | null {
  if (ctx.current.kind !== 'personal') return null
  return ctx.all.find(w => HIDDEN_WORKSPACE_SLUGS.includes(w.slug)) ?? null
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

// Variante élargie : quand l'espace actif est "Moi", inclut aussi les lignes
// de l'espace masqué qu'il a absorbé (Betrics) — cf. hiddenSiblingWorkspace().
// Identique à workspaceOrFilter() pour tout autre espace (AuchuMedia,
// produit non masqué). À utiliser pour les lectures qui doivent fusionner
// Moi+Betrics (tâches assignées, calendrier) — jamais pour l'écriture, qui
// reste posée sur un seul workspace_id (cf. workspaceWriteField()).
export function workspaceOrFilterWithHiddenSibling(ctx: WorkspaceContext): string {
  const sibling = hiddenSiblingWorkspace(ctx)
  if (!sibling) return workspaceOrFilter(ctx.current)
  return `workspace_id.eq.${ctx.current.id},workspace_id.eq.${sibling.id}`
}

// Champ à fusionner dans un insert — {} si ctx.ready === false (ne touche
// alors jamais à une colonne qui peut ne pas exister).
export function workspaceWriteField(ctx: WorkspaceContext): { workspace_id?: string } {
  return ctx.ready ? { workspace_id: ctx.current.id } : {}
}

// Choix explicite d'espace à l'écriture (ex. créer dans Betrics depuis
// "Moi", ou choisir l'espace depuis /dashboard/mes-taches) — owner
// uniquement (seul rôle pouvant avoir plusieurs espaces), validé contre
// TOUS ses espaces réels (y compris masqués, cf. `ctx.all`) pour que
// Betrics reste une cible valide même absent du sélecteur. Sans
// `requestedId`, replie sur workspaceWriteField(ctx) — comportement
// inchangé (espace actif/cookie).
export function resolveWorkspaceWrite(
  ctx: WorkspaceContext, isOwner: boolean, requestedId?: string | null
): { field: { workspace_id?: string }; error?: string } {
  if (requestedId && isOwner && ctx.ready) {
    const target = ctx.all.find(w => w.id === requestedId)
    if (!target) return { field: {}, error: 'Espace introuvable' }
    return { field: { workspace_id: target.id } }
  }
  return { field: workspaceWriteField(ctx) }
}

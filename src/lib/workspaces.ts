// ══════════════════════════════════════════════════════════════════════════════
// Espaces de travail (workspaces) — Phase 2. Lecture/écriture purement
// applicatives : AUCUNE policy RLS ne dépend de ce module, l'accès reste basé
// sur user_id/dataOwnerId comme avant (cf. migrations 059/060).
//
// Depuis le passage en zones d'URL dédiées (/dashboard = AuchuMedia, /moi =
// Moi+Betrics absorbé — plus de cookie d'espace actif, cf.
// src/lib/workspacesServer.ts), ce module ne manipule plus que des
// `Workspace` individuels, jamais un "contexte" global résolu par cookie.
//
// ⚠️ Ce module ne doit JAMAIS importer next/headers : il est importé tel
// quel par des composants CLIENT (WorkspaceSwitcher.tsx, pour le type
// Workspace) — un seul import runtime de next/headers ici ferait échouer
// leur build. La variante qui lit la base de données côté serveur vit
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

// Utilisé tant qu'aucune ligne `workspaces` réelle n'existe pour ce owner
// (migrations 059/060 pas encore appliquées, ou rôle non-owner, qui n'a
// jamais de ligne `workspaces` à lui) — slug 'auchumedia' pour que
// workspaceOrFilter()/isAgencyWorkspace() se comportent correctement même
// sans la vraie ligne (id bidon, ne matchera jamais aucune ligne réelle,
// seul le volet "workspace_id is null" du filtre OR compte alors).
export const AUCHUMEDIA_FALLBACK: Workspace = {
  id: '00000000-0000-0000-0000-000000000000',
  slug: 'auchumedia',
  name: 'AuchuMedia',
  kind: 'agency',
  logo_url: null,
}

// Espaces masqués du sélecteur (barre du haut) et de toute navigation —
// Betrics est désormais regroupé dans "Moi" (cf. resolveWorkspaceZones(),
// src/lib/workspacesServer.ts). Rien n'est supprimé en base ni par
// migration : juste non proposés. Pour faire réapparaître un espace, retire
// son slug d'ici.
export const HIDDEN_WORKSPACE_SLUGS: string[] = ['betrics']

export function isAgencyWorkspace(workspace: Workspace): boolean {
  return workspace.slug === 'auchumedia'
}

// true sauf pour AUCHUMEDIA_FALLBACK (aucune ligne réelle en base pour ce
// owner — migrations pas encore appliquées, ou rôle non-owner).
export function isRealWorkspace(workspace: Workspace): boolean {
  return workspace.id !== AUCHUMEDIA_FALLBACK.id
}

// Filtre de LECTURE pour un ou plusieurs espaces. AuchuMedia inclut aussi
// les lignes historiques sans workspace_id (créées avant 060) ; tout autre
// espace est strict (rien d'ancien à y rattacher). Couvre à la fois
// l'ancien cas à un seul espace et la fusion Moi+Betrics (deux espaces).
export function workspaceOrFilterMulti(workspaces: Workspace[]): string {
  const parts = workspaces.map(w => `workspace_id.eq.${w.id}`)
  if (workspaces.some(isAgencyWorkspace)) parts.push('workspace_id.is.null')
  return parts.join(',')
}

export function workspaceOrFilter(workspace: Workspace): string {
  return workspaceOrFilterMulti([workspace])
}

// Champ à fusionner dans un insert — {} pour AUCHUMEDIA_FALLBACK (ne touche
// alors jamais à une colonne qui peut ne pas exister / n'a pas de ligne
// réelle derrière).
export function workspaceWriteField(workspace: Workspace): { workspace_id?: string } {
  return isRealWorkspace(workspace) ? { workspace_id: workspace.id } : {}
}

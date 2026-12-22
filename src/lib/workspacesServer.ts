import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { AUCHUMEDIA_FALLBACK, HIDDEN_WORKSPACE_SLUGS, type Workspace } from './workspaces'

// ══════════════════════════════════════════════════════════════════════════════
// Résolution des espaces de travail — zones d'URL (/dashboard = AuchuMedia,
// /moi = Moi+Betrics absorbé, cf. docs/workspaces-plan.md "Option A"), plus
// aucun cookie : chaque zone résout son propre espace depuis l'URL/le rôle
// lui-même, jamais depuis une préférence stockée côté client. Ceci élimine
// par construction le bug "cartes Betrics visibles dans AuchuMedia" (le
// Router Cache de Next met en cache les payloads RSC PAR URL, jamais par
// cookie — deux URLs distinctes ne peuvent plus jamais partager un rendu).
//
// ── React.cache() ici (même raison que l'ancien correctif cookie) ─────────
// resolveOwnerWorkspaces() est mémoïsée PAR REQUÊTE (cache() ne fonctionne
// qu'avec des arguments primitifs — userId — jamais un objet recréé à
// chaque appel). Résultat : peu importe combien de fois layout + page (et
// les routes API appelées pendant le même rendu) la invoquent, une seule
// requête Supabase par requête HTTP.
// ══════════════════════════════════════════════════════════════════════════════

const KIND_SORT_ORDER: Record<Workspace['kind'], number> = {
  personal: 0,
  agency: 1,
  product: 2,
}

// Toutes les lignes `workspaces` dont owner_id = userId — [] si la table
// n'existe pas encore (migrations 059/060 non appliquées), en cas d'erreur,
// ou pour un non-owner (qui ne possède jamais de ligne `workspaces` à lui :
// owner_id y est toujours l'id du propriétaire de l'org, jamais celui d'un
// membre). Jamais d'exception levée.
export const resolveOwnerWorkspaces = cache(async (userId: string): Promise<Workspace[]> => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('workspaces')
    .select('id, slug, name, kind, logo_url')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })

  if (error || !data) return []
  return (data as Workspace[]).slice().sort((a, b) => KIND_SORT_ORDER[a.kind] - KIND_SORT_ORDER[b.kind])
})

export interface WorkspaceZones {
  // Zone /dashboard — toujours résolu (AUCHUMEDIA_FALLBACK si pas de ligne
  // réelle, ex. non-owner ou migrations pas encore appliquées).
  agency: Workspace
  // Zone /moi — null si ce owner n'a pas (encore) d'espace personnel, ou
  // pour un non-owner (seul le owner peut avoir plusieurs espaces). Les
  // pages /moi/** redirigent vers /dashboard dans ce cas.
  personal: Workspace | null
  // Betrics, absorbé par "Moi" — n'existe que si `personal` existe.
  sibling: Workspace | null
  // Tous les espaces réels de ce owner (y compris masqués) — pour peupler
  // un sélecteur de création (ex. TachesBoard sur /moi/mes-taches) ou
  // valider un workspace_id explicite reçu d'une route API.
  all: Workspace[]
}

export async function resolveWorkspaceZones(userId: string): Promise<WorkspaceZones> {
  const all = await resolveOwnerWorkspaces(userId)
  const agency = all.find(w => w.slug === 'auchumedia') ?? AUCHUMEDIA_FALLBACK
  const personal = all.find(w => w.kind === 'personal') ?? null
  const sibling = personal ? (all.find(w => HIDDEN_WORKSPACE_SLUGS.includes(w.slug)) ?? null) : null
  return { agency, personal, sibling, all }
}

// Espaces à afficher dans le sélecteur du haut (Header/WorkspaceSwitcher) —
// Moi d'abord, puis AuchuMedia (ordre voulu du sélecteur) s'il existe.
// Jamais Betrics (masqué, absorbé).
export async function resolveHeaderWorkspaces(userId: string): Promise<Workspace[]> {
  const zones = await resolveWorkspaceZones(userId)
  return zones.personal ? [zones.personal, zones.agency] : [zones.agency]
}

// Validation d'un workspace_id explicite reçu d'une route API — un espace
// n'est valide que s'il appartient bien à CET utilisateur authentifié
// (owner_id = userId). Un non-owner n'a jamais de ligne `workspaces` à lui :
// cette validation échoue donc systématiquement pour lui, quel que soit
// l'id fourni — exactement le comportement voulu (jamais d'accès à un autre
// espace via ce paramètre).
export async function resolveWorkspaceForUser(userId: string, requestedId: string): Promise<Workspace | null> {
  const all = await resolveOwnerWorkspaces(userId)
  return all.find(w => w.id === requestedId) ?? null
}

export interface ResolveTargetResult {
  workspace?: Workspace
  error?: string
  status?: number
}

// Résout l'espace cible d'une lecture/écriture à partir d'un workspace_id
// explicite (query param ou corps de requête) — remplace l'ancien
// resolveWorkspaceWrite() basé sur le cookie. Sans id fourni, replie sur
// l'espace agence (comportement par défaut historique, avant l'introduction
// des espaces). Avec un id fourni qui n'appartient pas à ctx.userId : 403,
// qu'il s'agisse d'un owner ciblant un espace qui n'est pas le sien ou d'un
// non-owner tentant d'en cibler un quelconque (il n'en possède jamais).
export async function resolveTargetWorkspace(
  userId: string, requestedId?: string | null,
): Promise<ResolveTargetResult> {
  if (!requestedId) {
    const zones = await resolveWorkspaceZones(userId)
    return { workspace: zones.agency }
  }
  const workspace = await resolveWorkspaceForUser(userId, requestedId)
  if (!workspace) return { error: 'Espace introuvable ou non autorisé', status: 403 }
  return { workspace }
}

export interface ResolveTargetMultiResult {
  workspaces?: Workspace[]
  error?: string
  status?: number
}

// Variante multi-espaces pour les lectures qui fusionnent Moi+Betrics
// (workspace_ids=csv). Sans id fourni, replie sur [espace agence] seul.
export async function resolveTargetWorkspaces(
  userId: string, requestedIds?: string[] | null,
): Promise<ResolveTargetMultiResult> {
  if (!requestedIds || requestedIds.length === 0) {
    const zones = await resolveWorkspaceZones(userId)
    return { workspaces: [zones.agency] }
  }
  const resolved: Workspace[] = []
  for (const id of requestedIds) {
    const workspace = await resolveWorkspaceForUser(userId, id)
    if (!workspace) return { error: 'Espace introuvable ou non autorisé', status: 403 }
    resolved.push(workspace)
  }
  return { workspaces: resolved }
}

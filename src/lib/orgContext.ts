// ══════════════════════════════════════════════════════════════════════════════
// Résolution PURE du contexte d'organisation — AUCUNE dépendance (pas de
// Supabase, pas de Next.js, pas de réseau) pour rester testable directement
// avec node (scripts/test-org.mts), contrairement à src/lib/org.ts dont
// getOrgContext() dépend de plusieurs requêtes Supabase.
// ══════════════════════════════════════════════════════════════════════════════

import type { OrgRole } from '@/types'

export type { OrgRole }

export interface OrgContext {
  userId:      string
  userName:    string
  userEmail:   string
  org:         { id: string; name: string; owner_id: string; created_at?: string; updated_at?: string } | null
  role:        OrgRole
  isOwner:     boolean
  isDirector:  boolean
  canManageTeamRoles:    boolean
  canManageOrgStructure: boolean
  dataOwnerId: string
  teamId:      string | null
  memberCount: number
}

// Un seul endroit où les 4 issues possibles de getOrgContext() se
// distinguent — jamais dupliqué/réimplémenté ailleurs.
export type OrgResolution =
  | { kind: 'member'; role: OrgRole; isDirector: boolean; org: OrgContext['org']; dataOwnerId: string; teamId: string | null }
  | { kind: 'owner_org'; org: OrgContext['org']; memberCount: number }
  // Compte sans organisation ni membership, mais avec des données
  // historiques sous son propre user_id (cf. userHasOwnedData dans org.ts)
  // — ex. le fondateur, dont le compte précède l'introduction des
  // organisations.
  | { kind: 'owner_legacy' }
  // Ni membership, ni organisation possédée, ni aucune donnée historique —
  // compte orphelin (créé via l'API publique Supabase en contournant
  // l'app, ou abandonné avant la moindre action) : AUCUN accès.
  | { kind: 'none' }

export function buildOrgContext(
  userId: string, userName: string, userEmail: string, resolution: OrgResolution,
): OrgContext | null {
  switch (resolution.kind) {
    case 'member':
      return {
        userId, userName, userEmail,
        org: resolution.org, role: resolution.role, isOwner: false, isDirector: resolution.isDirector,
        canManageTeamRoles:    resolution.isDirector,
        canManageOrgStructure: resolution.isDirector,
        dataOwnerId: resolution.dataOwnerId,
        teamId: resolution.teamId,
        memberCount: 0,
      }
    case 'owner_org':
      return {
        userId, userName, userEmail,
        org: resolution.org,
        role: 'owner', isOwner: true, isDirector: false,
        canManageTeamRoles: true, canManageOrgStructure: true,
        dataOwnerId: userId,
        teamId: null,
        memberCount: resolution.memberCount,
      }
    case 'owner_legacy':
      return {
        userId, userName, userEmail,
        org: null, role: 'owner', isOwner: true, isDirector: false,
        canManageTeamRoles: true, canManageOrgStructure: true,
        dataOwnerId: userId, teamId: null, memberCount: 1,
      }
    case 'none':
      return null
  }
}

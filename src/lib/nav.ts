import {
  LayoutDashboard, Users, Settings, UsersRound, ListTodo, Clock,
  Calendar, FolderKanban, Receipt,
} from 'lucide-react'
import type { OrgRole } from '@/types'
import type { WorkspaceKind } from '@/lib/workspaces'

export type NavItem = { href: string; icon: React.ElementType; label: string }
export type NavSection = { key: 'principal' | 'equipe' | 'compte'; label: string; items: NavItem[] }

// Menu par type d'espace (Moi/AuchuMedia/Betrics), toujours filtré par rôle
// ensuite. N'inclut que des pages qui existent réellement — pas de lien mort :
//
//   Moi (personal)   : Tableau de bord, Mes tâches, Calendrier, Paramètres —
//                       tout sous /moi/** (zone dédiée, cf.
//                       docs/workspaces-plan.md "Option A"). Pas d'Équipe
//                       (espace personnel, aucune notion d'équipe) — réservé
//                       de toute façon au owner, seul rôle pouvant avoir un
//                       espace "Moi" (cf. resolveWorkspaceZones,
//                       src/lib/workspacesServer.ts).
//   AuchuMedia (agency) : Tableau de bord, Clients, Tâches, Calendrier,
//                       Projets, Équipe, Temps (owner/director), Factures
//                       (director/stratège/monteur — jamais owner, qui ne
//                       s'auto-facture pas), Paramètres — tout sous
//                       /dashboard/**, inchangé.
//   Betrics (product)  : Tableau de bord, Tâches, Calendrier, Équipe,
//                       Paramètres — menu mort pour l'instant (Betrics n'a
//                       plus d'onglet propre, absorbé par "Moi"), gardé tel
//                       quel au cas où un espace produit redevienne visible.
//
// Connu et accepté tel quel (pages pré-existantes, non corrigées ici) :
// /dashboard/projets filtre par user_id brut (pas dataOwnerId/espace) et
// /dashboard/rapports-temps n'a aucun filtre d'espace — les lier au menu
// AuchuMedia ne change rien à ces limites, juste à leur découvrabilité.
export function buildNavSections(role: OrgRole, kind: WorkspaceKind = 'agency'): NavSection[] {
  const isOwner    = role === 'owner'
  const isDirector = role === 'director'
  const isBillable = role === 'director' || role === 'stratege' || role === 'monteur'
  const isPersonal = kind === 'personal'
  const base = isPersonal ? '/moi' : '/dashboard'

  const principal: NavItem[] = [
    { href: base, icon: LayoutDashboard, label: 'Tableau de bord' },
  ]

  if (isPersonal) {
    principal.push(
      { href: `${base}/mes-taches`, icon: ListTodo, label: 'Mes tâches' },
      { href: `${base}/calendrier`, icon: Calendar, label: 'Calendrier' },
    )
  } else {
    if (kind === 'agency') {
      principal.push({ href: '/dashboard/clients', icon: Users, label: 'Clients' })
    }
    principal.push(
      { href: '/dashboard/taches',     icon: ListTodo, label: 'Tâches'     },
      { href: '/dashboard/calendrier', icon: Calendar, label: 'Calendrier' },
    )
  }

  const equipe: NavItem[] = []

  if (!isPersonal) {
    // Projets : hors de "principal" pour que la barre mobile (≤5 cases)
    // reste courte — toujours disponible via "Plus"/la sidebar desktop.
    if (kind === 'agency') {
      equipe.push({ href: '/dashboard/projets', icon: FolderKanban, label: 'Projets' })
    }
    equipe.push({ href: '/dashboard/equipe', icon: UsersRound, label: 'Équipe' })

    if (kind === 'agency') {
      // Rapports temps : owner + director — vue agrégée du temps de toute l'équipe.
      if (isOwner || isDirector) {
        equipe.push({ href: '/dashboard/rapports-temps', icon: Clock, label: 'Temps' })
      }
      // Mes factures : membres facturables uniquement, jamais owner (lien mort sinon).
      if (isBillable) {
        equipe.push({ href: '/dashboard/mes-factures', icon: Receipt, label: 'Factures' })
      }
    }
  }

  const compte: NavItem[] = [
    { href: isPersonal ? '/moi/parametres' : '/settings', icon: Settings, label: 'Paramètres' },
  ]

  return [
    { key: 'principal', label: 'Principal', items: principal },
    { key: 'equipe',    label: 'Équipe',    items: equipe    },
    { key: 'compte',    label: 'Compte',    items: compte    },
  ]
}

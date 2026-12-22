import {
  LayoutDashboard, Users, Settings, UsersRound, ListTodo, Clock,
  Calendar, FolderKanban, Receipt,
} from 'lucide-react'
import type { OrgRole } from '@/types'
import type { WorkspaceKind } from '@/lib/workspaces'

export type NavItem = { href: string; icon: React.ElementType; label: string }
export type NavSection = { key: 'principal' | 'equipe' | 'compte'; label: string; items: NavItem[] }

// Routes dont le contenu dépend de l'espace actif (workspace_id) — leurs
// liens doivent être de simples <a href> (rechargement complet du
// document), jamais un <Link> Next.js, cf. Sidebar.tsx/BottomNav.tsx/
// ActiveTimerBanner.tsx/Bento.tsx. La navigation douce de Next.js (cache du
// routeur client) peut réutiliser le rendu d'un autre espace malgré
// prefetch={false} et staleTimes=0 — essayé, insuffisant (incident du
// 2026-12-22). Un <a> classique garantit un document entièrement neuf à
// chaque clic, sans traverser aucun cache client. /dashboard/mes-taches n'en
// fait pas partie : cette page montre volontairement TOUS les espaces à la
// fois, son contenu ne dépend donc d'aucun cookie d'espace actif.
export const WORKSPACE_DEPENDENT_HREFS = new Set(['/dashboard', '/dashboard/taches', '/dashboard/calendrier'])

// Menu par type d'espace (Moi/AuchuMedia/Betrics), toujours filtré par rôle
// ensuite. N'inclut que des pages qui existent réellement — pas de lien mort :
//
//   Moi (personal)   : Tableau de bord, Mes tâches, Calendrier, Paramètres.
//                       Pas d'Équipe (espace personnel, aucune notion
//                       d'équipe) — réservé de toute façon au owner, seul
//                       rôle pouvant avoir un espace "Moi" (cf.
//                       getWorkspaceContext, src/lib/workspaces.ts).
//   AuchuMedia (agency) : Tableau de bord, Clients, Tâches, Calendrier,
//                       Projets, Équipe, Temps (owner/director), Factures
//                       (director/stratège/monteur — jamais owner, qui ne
//                       s'auto-facture pas : BILLABLE_ROLES exclut owner
//                       dans /dashboard/mes-factures, l'afficher pour lui
//                       serait un lien mort), Paramètres.
//   Betrics (product)  : Tableau de bord, Tâches, Calendrier, Équipe,
//                       Paramètres.
//
// Connu et accepté tel quel (pages pré-existantes, non corrigées ici) :
// /dashboard/projets filtre par user_id brut (pas dataOwnerId/espace) et
// /dashboard/rapports-temps n'a aucun filtre d'espace — les lier au menu
// AuchuMedia ne change rien à ces limites, juste à leur découvrabilité.
export function buildNavSections(role: OrgRole, kind: WorkspaceKind = 'agency'): NavSection[] {
  const isOwner    = role === 'owner'
  const isDirector = role === 'director'
  const isBillable = role === 'director' || role === 'stratege' || role === 'monteur'

  const principal: NavItem[] = [
    { href: '/dashboard', icon: LayoutDashboard, label: 'Tableau de bord' },
  ]

  if (kind === 'personal') {
    principal.push(
      { href: '/dashboard/mes-taches', icon: ListTodo, label: 'Mes tâches' },
      { href: '/dashboard/calendrier', icon: Calendar, label: 'Calendrier' },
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

  if (kind !== 'personal') {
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
    { href: '/settings', icon: Settings, label: 'Paramètres' },
  ]

  return [
    { key: 'principal', label: 'Principal', items: principal },
    { key: 'equipe',    label: 'Équipe',    items: equipe    },
    { key: 'compte',    label: 'Compte',    items: compte    },
  ]
}

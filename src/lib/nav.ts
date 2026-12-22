import {
  LayoutDashboard, Users, Settings, UsersRound, ListTodo, Clock,
} from 'lucide-react'
import type { OrgRole } from '@/types'

export type NavItem = { href: string; icon: React.ElementType; label: string }
export type NavSection = { key: 'principal' | 'equipe' | 'compte'; label: string; items: NavItem[] }

// Routes dont le contenu dépend de l'espace actif (workspace_id) — leurs
// <Link> ne doivent jamais être prefetchées automatiquement (prefetch=false
// côté appelant, cf. Sidebar.tsx/BottomNav.tsx). Un <Link> persistant
// (jamais démonté entre deux pages du dashboard, comme ceux de la nav) ne
// se prefetch qu'UNE fois pour toute la session cliente — une garde
// interne à Next.js (module-level dans next/dist/client/link.js) que
// router.refresh() ne réinitialise jamais. Un changement d'espace ultérieur
// ne redéclenche donc aucun nouveau prefetch, et le payload mis en cache
// peut mélanger le rendu d'un autre espace à l'écran — cause racine de
// l'incident du 2026-12-22.
export const WORKSPACE_DEPENDENT_HREFS = new Set(['/dashboard', '/dashboard/taches', '/dashboard/calendrier'])

// Structure exacte requise partout (sidebar desktop + bottom nav mobile) :
//   Principal : Tableau de bord, Tâches, Contacts (route /dashboard/clients —
//               renommé "Contacts" à l'affichage seulement, table "clients" inchangée)
//   ("Mon espace" a été fusionné dans le Tableau de bord — plus d'entrée dédiée.)
//   Équipe    : Équipe (les 4 rôles — owner/director en gestion complète,
//               stratege/monteur en lecture seule),
//               Rapports temps (owner/director uniquement)
//   Compte    : Paramètres
//
// isAgencyWorkspace (owner seulement, cf. src/lib/workspaces.ts) : "Contacts"
// n'a aucun sens hors d'AuchuMedia — clients/content_pieces restent
// délibérément agency-only (migration 060). Défaut à true pour ne rien
// changer aux appelants qui ne connaissent pas encore la notion d'espace.
export function buildNavSections(role: OrgRole, isAgencyWorkspace: boolean = true): NavSection[] {
  const isOwner    = role === 'owner'
  const isDirector = role === 'director'

  const principal: NavItem[] = [
    { href: '/dashboard',         icon: LayoutDashboard, label: 'Tableau de bord' },
    { href: '/dashboard/taches',  icon: ListTodo,         label: 'Tâches'          },
    ...(isAgencyWorkspace ? [{ href: '/dashboard/clients', icon: Users, label: 'Contacts' }] : []),
  ]

  const equipe: NavItem[] = [
    { href: '/dashboard/equipe', icon: UsersRound, label: 'Équipe' },
  ]

  // Rapports temps : owner + director — vue agrégée du temps de toute l'équipe.
  if (isOwner || isDirector) {
    equipe.push({ href: '/dashboard/rapports-temps', icon: Clock, label: 'Rapports temps' })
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

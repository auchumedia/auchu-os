import {
  LayoutDashboard, Users, Settings, UsersRound, ListTodo, Clock, NotebookPen,
  Map as MapIcon, Lightbulb, Clapperboard, Target, BarChart3, UserPlus,
} from 'lucide-react'
import type { OrgRole } from '@/types'
import type { WorkspaceKey } from '@/lib/workspaces'

export type NavItem = { href: string; icon: React.ElementType; label: string }
export type NavSection = { key: 'principal' | 'equipe' | 'compte'; label: string; items: NavItem[] }

// Structure exacte requise partout (sidebar desktop + bottom nav mobile) :
//   Principal : Tableau de bord, Tâches, Contacts (route /dashboard/clients —
//               renommé "Contacts" à l'affichage seulement, table "clients" inchangée)
//   ("Mon espace" a été fusionné dans le Tableau de bord — plus d'entrée dédiée.)
//   Équipe    : Équipe (les 4 rôles — owner/director en gestion complète,
//               stratege/monteur en lecture seule),
//               Rapports temps (owner/director uniquement)
//   Compte    : Paramètres
//
// Chaque espace de travail a son propre menu (cf. src/lib/workspaces.ts) :
//   Perso   : Tableau de bord perso, Notes, Paramètres
//   Betrics : Vue d'ensemble, Feuille de route, Tâches, Idées, Contenu,
//             Objectifs, Stats Instagram, Partenaires
//   Agence  : la structure ci-dessus, inchangée
// guest = partenaire Betrics sans organisation : pas d'accès aux Paramètres
// (page liée à l'organisation).
export function buildNavSections(role: OrgRole, workspace: WorkspaceKey = 'auchu', guest = false): NavSection[] {
  const compteItems: NavItem[] = guest ? [] : [
    { href: '/settings', icon: Settings, label: 'Paramètres' },
  ]

  if (workspace === 'perso') {
    return [
      { key: 'principal', label: 'Principal', items: [
        { href: '/perso',       icon: LayoutDashboard, label: 'Tableau de bord' },
        { href: '/perso/notes', icon: NotebookPen,     label: 'Notes'           },
      ] },
      { key: 'equipe', label: 'Équipe', items: [] },
      { key: 'compte', label: 'Compte', items: compteItems },
    ]
  }

  if (workspace === 'betrics') {
    return [
      { key: 'principal', label: 'Principal', items: [
        { href: '/betrics',             icon: LayoutDashboard, label: "Vue d'ensemble"   },
        { href: '/betrics/feuille-de-route', icon: MapIcon,        label: 'Feuille de route' },
        { href: '/betrics/taches',      icon: ListTodo,        label: 'Tâches'           },
      ] },
      { key: 'equipe', label: 'Croissance', items: [
        { href: '/betrics/idees',       icon: Lightbulb,       label: "Idées pour l'app" },
        { href: '/betrics/contenu',     icon: Clapperboard,    label: 'Contenu'          },
        { href: '/betrics/objectifs',   icon: Target,          label: 'Objectifs'        },
        { href: '/betrics/stats',       icon: BarChart3,       label: 'Stats Instagram'  },
        { href: '/betrics/partenaires', icon: UserPlus,        label: 'Partenaires'      },
      ] },
      { key: 'compte', label: 'Compte', items: compteItems },
    ]
  }

  const isOwner    = role === 'owner'
  const isDirector = role === 'director'

  const principal: NavItem[] = [
    { href: '/dashboard',         icon: LayoutDashboard, label: 'Tableau de bord' },
    { href: '/dashboard/taches',  icon: ListTodo,         label: 'Tâches'          },
    { href: '/dashboard/clients', icon: Users,            label: 'Contacts'        },
  ]

  const equipe: NavItem[] = [
    { href: '/dashboard/equipe', icon: UsersRound, label: 'Équipe' },
  ]

  // Rapports temps : owner + director — vue agrégée du temps de toute l'équipe.
  if (isOwner || isDirector) {
    equipe.push({ href: '/dashboard/rapports-temps', icon: Clock, label: 'Rapports temps' })
  }

  const compte: NavItem[] = compteItems

  return [
    { key: 'principal', label: 'Principal', items: principal },
    { key: 'equipe',    label: 'Équipe',    items: equipe    },
    { key: 'compte',    label: 'Compte',    items: compte    },
  ]
}

// Les accueils d'espace (/dashboard, /perso, /betrics) ne sont actifs que sur
// leur URL exacte — sinon "Tableau de bord" resterait allumé sur toutes les
// sous-pages de l'espace.
const EXACT_MATCH_HREFS = new Set(['/dashboard', '/perso', '/betrics'])

export function isNavItemActive(href: string, pathname: string): boolean {
  return EXACT_MATCH_HREFS.has(href) ? pathname === href : pathname.startsWith(href)
}

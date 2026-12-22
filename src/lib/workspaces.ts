// ══════════════════════════════════════════════════════════════════════════════
// Espaces de travail — Perso, l'agence (Auchu Media) et Betrics.
//
// L'espace actif se déduit UNIQUEMENT de l'URL (aucun cookie, aucune
// requête) : /perso… → Perso, /betrics… → Betrics, tout le reste → l'agence.
// Basculer d'espace = changer de page, donc chaque espace garde son propre
// menu et son propre logo sans état global à synchroniser.
//
// Perso et Betrics sont réservés au propriétaire du compte : un membre de
// l'équipe (directeur, stratège, monteur) ne voit que l'espace de l'agence
// (cf. AppShell et les layouts /perso et /betrics).
// ══════════════════════════════════════════════════════════════════════════════

export type WorkspaceKey = 'perso' | 'auchu' | 'betrics'

export const WORKSPACE_HOME: Record<WorkspaceKey, string> = {
  perso:   '/perso',
  auchu:   '/dashboard',
  betrics: '/betrics',
}

// Ordre d'affichage du sélecteur : Perso d'abord, puis les deux entreprises.
export const WORKSPACE_ORDER: WorkspaceKey[] = ['perso', 'auchu', 'betrics']

export function workspaceFromPath(pathname: string): WorkspaceKey {
  if (pathname === '/perso' || pathname.startsWith('/perso/')) return 'perso'
  if (pathname === '/betrics' || pathname.startsWith('/betrics/')) return 'betrics'
  return 'auchu'
}

export interface WorkspaceInfo {
  key: WorkspaceKey
  label: string
  href: string
  // Logo affiché en haut à gauche quand l'espace est actif. null = monogramme.
  logoUrl: string | null
  // Monogramme de secours (initiales) si aucune image n'est disponible.
  monogram: string
  // Couleur du cercle du monogramme.
  monogramBg: string
}

export function buildWorkspaces({
  agencyName, userName, avatarUrl,
}: {
  agencyName: string
  userName: string
  avatarUrl: string | null
}): Record<WorkspaceKey, WorkspaceInfo> {
  return {
    perso: {
      key: 'perso',
      label: 'Perso',
      href: WORKSPACE_HOME.perso,
      logoUrl: avatarUrl,
      monogram: initials(userName) || 'P',
      monogramBg: '#2342C9',
    },
    auchu: {
      key: 'auchu',
      label: agencyName,
      href: WORKSPACE_HOME.auchu,
      // "/icon.png" est intercepté par la convention App Router (favicon) —
      // l'asset pour l'UI vit sous un nom distinct, /icon-192.png.
      logoUrl: '/icon-192.png',
      monogram: initials(agencyName) || 'A',
      monogramBg: '#0B0B0F',
    },
    betrics: {
      key: 'betrics',
      label: 'Betrics',
      href: WORKSPACE_HOME.betrics,
      // Pas encore de logo fourni — monogramme en attendant. Pour l'ajouter :
      // déposer le fichier dans public/betrics-logo.png et mettre
      // '/betrics-logo.png' ici.
      logoUrl: null,
      monogram: 'B',
      monogramBg: '#0F7A43',
    },
  }
}

function initials(name: string): string {
  return name
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() ?? '')
    .join('')
}

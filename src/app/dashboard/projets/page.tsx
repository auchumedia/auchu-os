import { redirect } from 'next/navigation'

// Projets d'agence interne retiré (kanban + /api/projets* supprimés) — la
// table `projects` et portal_get_projects restent intacts (portail client,
// traité séparément). Cette route reste en place pour ne jamais casser un
// signet/lien existant vers /dashboard/projets.
export default function ProjetsRedirect() {
  redirect('/dashboard')
}

import { redirect } from 'next/navigation'

// "Mes tâches" vit désormais dans la zone /moi (cf. docs/workspaces-plan.md
// "Option A") — cette route reste en place pour ne jamais casser un
// signet/lien existant vers /dashboard/mes-taches.
export default function MesTachesRedirect() {
  redirect('/moi/mes-taches')
}

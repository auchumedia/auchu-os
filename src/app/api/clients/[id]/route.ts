import { createClient } from '@/lib/supabase/server'
import { getOrgContext } from '@/lib/org'
import { canDeleteClient } from '@/lib/roles'
import { NextResponse } from 'next/server'

export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const ctx = await getOrgContext()
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const supabase = await createClient()
  // maybeSingle() plutôt que single() : si le filtre user_id/id ne matche
  // aucune ligne (mauvais rôle, client d'une autre org…), on veut un 404
  // propre — single() lève PGRST116 ("Cannot coerce the result to a single
  // JSON object") dans ce cas, un message cryptique côté client.
  const { data, error } = await supabase
    .from('clients')
    .select('*')
    .eq('id', params.id)
    .eq('user_id', ctx.dataOwnerId)
    .maybeSingle()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Contact introuvable' }, { status: 404 })
  return NextResponse.json({ data })
}

export async function PATCH(
  req: Request,
  { params }: { params: { id: string } }
) {
  const ctx = await getOrgContext()
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const supabase = await createClient()
  const body = await req.json()

  // clients.user_id est l'ID du owner de l'org, pas celui de la personne qui
  // édite — même bug que content_pieces (cf. historique de cette route),
  // corrigé ici de la même façon.
  //
  // maybeSingle() plutôt que single() : si le WHERE (id + user_id) ne matche
  // aucune ligne — mauvais dataOwnerId, RLS qui bloque silencieusement,
  // client d'une autre org — l'UPDATE affecte 0 ligne et single() lève
  // PGRST116 ("Cannot coerce the result to a single JSON object"), qui est
  // exactement l'erreur cryptique remontée par l'UI. On distingue ici
  // explicitement "0 ligne affectée" (403/404, message clair) d'une vraie
  // erreur Postgres.
  const { data, error } = await supabase
    .from('clients')
    .update(body)
    .eq('id', params.id)
    .eq('user_id', ctx.dataOwnerId)
    .select('*')
    .maybeSingle()

  if (error) {
    console.error(
      '[api/clients PATCH] échec —',
      'client_id:', params.id,
      '| fields:', Object.keys(body),
      '| user:', ctx.userId, '| role:', ctx.role, '| dataOwnerId:', ctx.dataOwnerId,
      '| supabase error code:', error.code,
      '| message:', error.message,
      '| details:', error.details,
      '| hint:', error.hint,
    )
    return NextResponse.json(
      { error: error.message, code: error.code, details: error.details, hint: error.hint },
      { status: 500 }
    )
  }
  if (!data) {
    console.error(
      '[api/clients PATCH] 0 ligne affectée —',
      'client_id:', params.id, '| user:', ctx.userId, '| role:', ctx.role, '| dataOwnerId:', ctx.dataOwnerId,
    )
    return NextResponse.json({ error: 'Contact introuvable ou accès refusé' }, { status: 404 })
  }
  return NextResponse.json({ data })
}

// Suppression DÉFINITIVE d'un client — irréversible, réservée à owner
// (canDeleteClient). Le client doit être inactif ('status' != 'actif'/
// 'prospect') pour éviter une suppression accidentelle d'un client encore
// actif (Cardinal Asphalte, entre autres, est donc protégé tant qu'il reste
// actif — cf. src/app/dashboard/clients/[id]/DeletionTab.tsx).
//
// Ordre : 1) vérifs (rôle, propriété, statut) ; 2) suppression des objets
// Storage du bucket "client-documents" (non couverts par le "on delete
// cascade" SQL — une cascade ne supprime jamais des objets Storage) ;
// 3) suppression de la ligne clients, qui entraîne en cascade
// calendar_events/team_clients/client_platform_access/client_documents/
// client_insights/client_monthly_quotas, et met client_id à null sur
// projects/content_pieces/invoices/tasks/time_entries/finance_revenues
// (cf. migrations 001/004/021/030/031/034/038/047/054/055).
//
// Client authentifié standard (pas le client admin/service_role) : la
// policy RLS "clients: owner all" (auth.uid() = user_id) et
// "owner manage client-documents storage" (migration 032) couvrent déjà
// toutes ces opérations pour le owner — le service_role n'apporte ici
// aucun privilège supplémentaire nécessaire.
export async function DELETE(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const ctx = await getOrgContext()
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canDeleteClient(ctx.role)) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })

  const supabase = await createClient()

  const { data: client, error: clientError } = await supabase
    .from('clients')
    .select('id, name, status')
    .eq('id', params.id)
    .eq('user_id', ctx.dataOwnerId)
    .maybeSingle()

  if (clientError) return NextResponse.json({ error: clientError.message }, { status: 500 })
  if (!client) return NextResponse.json({ error: 'Contact introuvable' }, { status: 404 })
  if (client.status !== 'inactif') {
    return NextResponse.json({ error: "Passe d'abord le client en inactif avant de pouvoir le supprimer" }, { status: 400 })
  }

  const { data: documents, error: documentsError } = await supabase
    .from('client_documents')
    .select('storage_path')
    .eq('client_id', params.id)
    .eq('user_id', ctx.dataOwnerId)

  if (documentsError) return NextResponse.json({ error: documentsError.message }, { status: 500 })

  const storagePaths = (documents ?? []).map(d => d.storage_path)
  if (storagePaths.length > 0) {
    const { error: storageError } = await supabase.storage.from('client-documents').remove(storagePaths)
    if (storageError) {
      console.error(
        '[api/clients DELETE] suppression Storage échouée, client NON supprimé —',
        'client_id:', params.id, '| fichiers:', storagePaths.length,
        '| user:', ctx.userId, '| message:', storageError.message,
      )
      return NextResponse.json({ error: 'Suppression des fichiers Storage échouée — client non supprimé' }, { status: 500 })
    }
  }

  const { error } = await supabase
    .from('clients')
    .delete()
    .eq('id', params.id)
    .eq('user_id', ctx.dataOwnerId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Log d'audit — qui a supprimé quel client et quand. Jamais de secret ni
  // de donnée client sensible, seulement id/nom + acteur + horodatage.
  console.log(
    '[api/clients DELETE] client supprimé définitivement —',
    'client_id:', client.id, '| name:', client.name,
    '| by user:', ctx.userId, '| role:', ctx.role,
    '| fichiers Storage supprimés:', storagePaths.length,
    '| at:', new Date().toISOString(),
  )

  return NextResponse.json({ success: true, name: client.name })
}

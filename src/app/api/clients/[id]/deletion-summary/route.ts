import { createClient } from '@/lib/supabase/server'
import { getOrgContext } from '@/lib/org'
import { canDeleteClient } from '@/lib/roles'
import { NextResponse } from 'next/server'

// Résumé en lecture seule pour l'onglet "Suppression" de la fiche client —
// owner uniquement (même gate que le DELETE réel, cf. ../route.ts). Compte
// les lignes qui seraient touchées dans chaque table liée à clients(id),
// sans rien supprimer ni modifier.
//
// CASCADE = supprimées avec le client (on delete cascade, cf. migrations
// 004/021/030/031/054/055). SET_NULL = conservées mais client_id vidé
// (migrations 001/034/038/047).
const CASCADE_TABLES = [
  'calendar_events', 'team_clients', 'client_platform_access',
  'client_documents', 'client_insights', 'client_monthly_quotas',
] as const

const SET_NULL_TABLES = [
  'projects', 'content_pieces', 'invoices', 'tasks', 'time_entries', 'finance_revenues',
] as const

export async function GET(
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

  const [cascadeResults, setNullResults] = await Promise.all([
    Promise.all(CASCADE_TABLES.map(table =>
      supabase.from(table).select('id', { count: 'exact', head: true }).eq('client_id', params.id)
    )),
    Promise.all(SET_NULL_TABLES.map(table =>
      supabase.from(table).select('id', { count: 'exact', head: true }).eq('client_id', params.id)
    )),
  ])

  const cascade: Record<string, number> = {}
  CASCADE_TABLES.forEach((table, i) => { cascade[table] = cascadeResults[i].count ?? 0 })

  const setNull: Record<string, number> = {}
  SET_NULL_TABLES.forEach((table, i) => { setNull[table] = setNullResults[i].count ?? 0 })

  return NextResponse.json({
    data: {
      client: { id: client.id, name: client.name, status: client.status },
      cascade,
      setNull,
    },
  })
}

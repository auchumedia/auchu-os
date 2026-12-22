import { createAnonClient } from '@/lib/supabase/anon'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const NO_CACHE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' }

export async function GET(
  _req: Request,
  { params }: { params: { token: string } }
) {
  const supabase = createAnonClient()

  // portal_get_content (migration 057) revalide portal_token/portal_enabled
  // EN BASE et ne renvoie que les content_pieces du client correspondant —
  // un jeton invalide/désactivé renvoie simplement un tableau vide, jamais
  // les données d'un autre client (anon n'a plus aucun accès direct à la
  // table content_pieces depuis la migration 058).
  const { data, error } = await supabase.rpc('portal_get_content', { p_token: params.token })

  if (error) {
    console.error('[portail/contenu] portal_get_content error:', error.code, error.message)
    return NextResponse.json(
      { error: error.message, code: error.code, hint: error.hint, details: error.details },
      { status: 500, headers: NO_CACHE }
    )
  }

  if (!data || data.length === 0) {
    // Ambigu par construction (jeton invalide OU client sans aucun contenu)
    // — on ne peut distinguer les deux sans une lecture séparée, ce qui
    // réintroduirait un oracle. On vérifie le jeton explicitement pour
    // renvoyer le bon statut, sans jamais réintroduire une lecture large.
    const { data: clientRows } = await supabase.rpc('portal_get_client', { p_token: params.token })
    if (!clientRows || clientRows.length === 0) {
      return NextResponse.json({ error: 'Portail invalide' }, { status: 403, headers: NO_CACHE })
    }
  }

  return NextResponse.json({ data: data ?? [], count: data?.length ?? 0 }, { headers: NO_CACHE })
}

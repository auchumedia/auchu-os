import { createAnonClient } from '@/lib/supabase/anon'
import { NextResponse } from 'next/server'

export async function PATCH(
  req: Request,
  { params }: { params: { token: string; id: string } }
) {
  const supabase = createAnonClient()
  const body = await req.json()

  // Seuls client_notes et un statut parmi ('approuve', 'refuse') sont
  // acceptés ici (ce que l'UI du portail permet réellement — boutons
  // Approuver/Refuser et le champ notes, cf. PortalContent.tsx). Le
  // whitelist est revérifié À L'INTÉRIEUR de portal_update_content
  // (migration 057) : ce contrôle applicatif n'est qu'une première barrière,
  // pas la seule.
  const setNotes = 'client_notes' in body
  const setStatus = 'status' in body && ['approuve', 'refuse'].includes(body.status)

  if (!setNotes && !setStatus) {
    return NextResponse.json({ error: 'Aucun champ valide' }, { status: 400 })
  }

  // portal_update_content valide le jeton, le rattachement du contenu au
  // client de CE jeton, et le statut autorisé — tout en une seule fonction
  // SECURITY DEFINER. Un jeton invalide ou un contenu d'un autre client
  // renvoie un ensemble vide, jamais une erreur qui distinguerait les deux.
  const { data, error } = await supabase.rpc('portal_update_content', {
    p_token: params.token,
    p_content_id: params.id,
    p_set_notes: setNotes,
    p_client_notes: setNotes ? body.client_notes : null,
    p_set_status: setStatus,
    p_status: setStatus ? body.status : null,
  })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const updated = data?.[0] ?? null
  if (!updated) return NextResponse.json({ error: 'Portail invalide ou contenu introuvable' }, { status: 403 })

  return NextResponse.json({ data: updated })
}

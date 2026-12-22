import { createClient } from '@/lib/supabase/server'
import { workspaceWriteField } from '@/lib/workspaces'
import { getWorkspaceContextFromCookies } from '@/lib/workspacesServer'
import { NextResponse } from 'next/server'

export async function PATCH(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { content } = await req.json()
  if (typeof content !== 'string') {
    return NextResponse.json({ error: 'content requis' }, { status: 400 })
  }

  // workspace_id ici est purement informatif (quel espace était actif à la
  // dernière sauvegarde) — user_notes reste UNE seule ligne par personne,
  // jamais filtrée par espace (cf. migration 060, note dédiée). Cette route
  // n'appelle pas getOrgContext() (notes = personnel, pas besoin du rôle) ;
  // isOwner: true ici ne fait que tenter la requête workspaces — un
  // non-owner n'en possède aucune, donc getWorkspaceContext retombe
  // naturellement sur ready: false, exactement comme avant ce chantier.
  const workspaceCtx = await getWorkspaceContextFromCookies(supabase, { isOwner: true, userId: user.id })

  const { error } = await supabase
    .from('user_notes')
    .upsert({ user_id: user.id, content, ...workspaceWriteField(workspaceCtx) }, { onConflict: 'user_id' })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

import { createClient } from '@/lib/supabase/server'
import { workspaceWriteField } from '@/lib/workspaces'
import { resolveWorkspaceZones } from '@/lib/workspacesServer'
import { NextResponse } from 'next/server'

export async function PATCH(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { content } = await req.json()
  if (typeof content !== 'string') {
    return NextResponse.json({ error: 'content requis' }, { status: 400 })
  }

  // workspace_id ici est purement informatif — user_notes reste UNE seule
  // ligne par personne, jamais filtrée par espace (cf. migration 060, note
  // dédiée). NotesCard ne s'affiche que dans la zone /moi (espace
  // personnel) : on y écrit l'espace personnel s'il existe, sinon on omet
  // la colonne — jamais d'exception pour un compte sans espace personnel.
  const zones = await resolveWorkspaceZones(user.id)
  const workspaceField = zones.personal ? workspaceWriteField(zones.personal) : {}

  const { error } = await supabase
    .from('user_notes')
    .upsert({ user_id: user.id, content, ...workspaceField }, { onConflict: 'user_id' })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

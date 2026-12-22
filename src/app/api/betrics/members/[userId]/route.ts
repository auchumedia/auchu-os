import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getBetricsAccess } from '@/lib/betrics'

// Retirer un partenaire de l'espace (propriétaire seulement — RLS aussi).
export async function DELETE(_req: Request, { params }: { params: { userId: string } }) {
  const access = await getBetricsAccess()
  if (!access?.isOwner) return NextResponse.json({ error: 'Réservé au propriétaire' }, { status: 403 })
  const supabase = await createClient()
  const { error } = await supabase.from('workspace_members').delete().eq('workspace_id', access.workspaceId).eq('user_id', params.userId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

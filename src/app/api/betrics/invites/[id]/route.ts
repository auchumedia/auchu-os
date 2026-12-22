import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getBetricsAccess } from '@/lib/betrics'

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const access = await getBetricsAccess()
  if (!access?.isOwner) return NextResponse.json({ error: 'Réservé au propriétaire' }, { status: 403 })
  const supabase = await createClient()
  const { error } = await supabase.from('workspace_invites').delete().eq('id', params.id).eq('workspace_id', access.workspaceId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

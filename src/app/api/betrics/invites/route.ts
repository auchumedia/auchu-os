import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/org'
import { getBetricsAccess } from '@/lib/betrics'
import { newInviteCode } from '@/lib/betricsInvites'

export const dynamic = 'force-dynamic'

// Le propriétaire crée un lien d'invitation (valide 14 jours, usage unique)
// à envoyer à son partenaire.
export async function POST(req: Request) {
  const [access, user] = await Promise.all([getBetricsAccess(), getAuthUser()])
  if (!access?.isOwner || !user) return NextResponse.json({ error: 'Réservé au propriétaire' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const email = String(body?.email ?? '').trim().toLowerCase() || null
  const name = String(body?.name ?? '').trim() || null
  if (email && !email.includes('@')) return NextResponse.json({ error: 'Courriel invalide' }, { status: 400 })

  const supabase = await createClient()
  const { data, error } = await supabase.from('workspace_invites')
    .insert({ workspace_id: access.workspaceId, code: newInviteCode(), invited_email: email, invited_name: name, created_by: user.id })
    .select('id, code, invited_email, invited_name, expires_at, created_at').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ invite: data })
}

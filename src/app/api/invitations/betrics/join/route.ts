import { NextResponse } from 'next/server'
import { getAuthUser } from '@/lib/org'
import { findValidInvite, consumeInvite } from '@/lib/betricsInvites'

// Invité DÉJÀ connecté : rejoint l'espace Betrics.
export async function POST(req: Request) {
  const user = await getAuthUser()
  if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  const { code } = await req.json().catch(() => ({}))
  const inv = code ? await findValidInvite(String(code)) : null
  if (!inv) return NextResponse.json({ error: 'Invitation invalide ou expirée' }, { status: 400 })
  if (inv.invitedEmail && inv.invitedEmail !== user.email?.toLowerCase()) {
    return NextResponse.json({ error: `Cette invitation est réservée à ${inv.invitedEmail}` }, { status: 400 })
  }
  if (inv.ownerId === user.id) return NextResponse.json({ success: true })
  const err = await consumeInvite(inv.id, inv.workspaceId, user.id)
  if (err) return NextResponse.json({ error: err }, { status: 500 })
  return NextResponse.json({ success: true })
}

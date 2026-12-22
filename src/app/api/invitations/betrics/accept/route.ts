import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { findValidInvite, consumeInvite } from '@/lib/betricsInvites'

// Invité SANS compte : crée le compte (API admin, comme
// /api/invitations/accept), l'ajoute comme partenaire Betrics — et rien
// d'autre : aucune ligne org_members, l'agence lui reste invisible.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  const code = String(body?.code ?? '')
  const email = String(body?.email ?? '').trim().toLowerCase()
  const password = String(body?.password ?? '')
  const full_name = String(body?.full_name ?? '').trim()

  if (!email.includes('@')) return NextResponse.json({ error: 'Courriel invalide' }, { status: 400 })
  if (password.length < 8) return NextResponse.json({ error: 'Mot de passe trop court (8 caractères minimum)' }, { status: 400 })
  if (!full_name) return NextResponse.json({ error: 'Nom requis' }, { status: 400 })

  const inv = code ? await findValidInvite(code) : null
  if (!inv) return NextResponse.json({ error: 'Invitation invalide ou expirée' }, { status: 400 })
  if (inv.invitedEmail && inv.invitedEmail !== email) {
    return NextResponse.json({ error: `Cette invitation est réservée à ${inv.invitedEmail}` }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name },
  })
  if (createErr || !created?.user) {
    const exists = createErr?.message?.toLowerCase().includes('already') ?? false
    return NextResponse.json(
      { error: exists ? 'Un compte existe déjà avec ce courriel — connecte-toi pour accepter' : (createErr?.message ?? 'Création du compte impossible') },
      { status: exists ? 409 : 500 },
    )
  }

  const err = await consumeInvite(inv.id, inv.workspaceId, created.user.id)
  if (err) return NextResponse.json({ error: 'Compte créé, mais l’accès à Betrics a échoué — contacte le propriétaire' }, { status: 500 })

  const supabase = await createClient()
  const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password })
  return NextResponse.json({ success: true, requiresManualLogin: !!signInErr })
}

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'

// ══════════════════════════════════════════════════════════════════════════════
// Acceptation d'invitation pour un invité SANS compte existant — crée le
// compte via l'API admin (service_role), jamais via le signUp public.
// ══════════════════════════════════════════════════════════════════════════════
// Remplace l'ancien `supabase.auth.signUp()` appelé directement depuis
// InviteClient.tsx : cette route fonctionne même si "Allow new signups" est
// désactivé côté Supabase (Authentication → Providers/Settings — réglage
// recommandé pour un outil interne, cf. audit inscriptions) puisque l'API
// admin.createUser n'est jamais soumise à ce réglage, contrairement au
// endpoint public /auth/v1/signup.
//
// Le code d'invitation reste la SEULE porte d'entrée : sans code valide,
// non expiré et non utilisé, aucun compte n'est créé. Si l'invitation cible
// un email précis (invited_email), l'email saisi doit correspondre — sinon
// n'importe qui en possession du code pourrait créer un compte avec une
// AUTRE adresse que celle invitée par le owner (faille absente de cette
// vérification dans l'ancien flux signUp direct).
//
// "Déjà connecté" (l'invité a déjà un compte) continue de passer par
// /api/invitations/join, inchangé — cette route ne gère que la création.
// ══════════════════════════════════════════════════════════════════════════════

export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Corps de requête invalide' }, { status: 400 })
  }

  const code      = String((body as Record<string, unknown>).code ?? '').toUpperCase().trim()
  const email     = String((body as Record<string, unknown>).email ?? '').trim().toLowerCase()
  const password  = String((body as Record<string, unknown>).password ?? '')
  const full_name = String((body as Record<string, unknown>).full_name ?? '').trim()

  if (!code) return NextResponse.json({ error: 'Code requis' }, { status: 400 })
  if (!email.includes('@')) return NextResponse.json({ error: 'Email invalide' }, { status: 400 })
  if (password.length < 8) return NextResponse.json({ error: 'Mot de passe trop court (8 caractères minimum)' }, { status: 400 })
  if (!full_name) return NextResponse.json({ error: 'Nom requis' }, { status: 400 })

  const admin = createAdminClient()

  // ── 1. Invitation valide ? (aucune session encore — lecture via admin) ───
  const { data: inv, error: invErr } = await admin
    .from('invitations')
    .select('id, org_id, role, team_id, expires_at, invited_email')
    .eq('code', code)
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()

  if (invErr) return NextResponse.json({ error: invErr.message }, { status: 500 })
  if (!inv) return NextResponse.json({ error: 'Code invalide ou expiré' }, { status: 400 })

  if (inv.invited_email && inv.invited_email.toLowerCase() !== email) {
    return NextResponse.json({ error: `Cette invitation est réservée à ${inv.invited_email}` }, { status: 400 })
  }

  // ── 2. Créer le compte (admin — jamais le signUp public) ─────────────────
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name },
  })

  if (createErr || !created?.user) {
    const alreadyExists = createErr?.message?.toLowerCase().includes('already') ?? false
    console.error(
      '[invitations/accept] création de compte échouée —',
      'email domain:', email.split('@')[1], '| code:', code, '| supabase message:', createErr?.message,
    )
    return NextResponse.json(
      {
        error: alreadyExists
          ? 'Un compte existe déjà avec cet email — connecte-toi puis accepte l\'invitation'
          : (createErr?.message ?? 'Erreur lors de la création du compte'),
      },
      { status: alreadyExists ? 409 : 500 },
    )
  }

  const userId = created.user.id

  // ── 3. Rejoindre l'org + l'équipe (admin — tout déjà validé ci-dessus) ────
  const { error: joinErr } = await admin.from('org_members').insert({
    org_id: inv.org_id, user_id: userId, role: inv.role, status: 'actif',
  })
  if (joinErr) {
    console.error('[invitations/accept] org_members insert échoué —', 'user:', userId, '| message:', joinErr.message)
    return NextResponse.json(
      { error: "Compte créé mais l'adhésion à l'organisation a échoué — contacte le propriétaire" },
      { status: 500 },
    )
  }

  if (inv.team_id) {
    const { error: teamErr } = await admin.from('team_memberships').insert({
      team_id: inv.team_id, user_id: userId, role: inv.role,
    })
    if (teamErr) console.error('[invitations/accept] team_memberships insert échoué —', 'user:', userId, '| message:', teamErr.message)
  }

  await admin.from('invitations').update({ used_at: new Date().toISOString(), used_by: userId }).eq('id', inv.id)

  // ── 4. Connecter l'utilisateur — client lié aux cookies de CETTE requête ─
  const supabase = await createClient()
  const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password })
  if (signInErr) {
    console.error('[invitations/accept] signInWithPassword échoué après création —', 'user:', userId, '| message:', signInErr.message)
    // Compte + adhésion créés avec succès, mais pas de session établie ici —
    // le client doit rediriger vers /auth/login plutôt que /dashboard.
    return NextResponse.json({ success: true, requiresManualLogin: true })
  }

  console.log(
    '[invitations/accept] compte créé et organisation rejointe —',
    'user:', userId, '| org:', inv.org_id, '| role:', inv.role, '| at:', new Date().toISOString(),
  )

  return NextResponse.json({ success: true })
}

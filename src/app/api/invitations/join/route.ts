import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  console.log('[join] user:', user?.id ?? 'null', '| email:', user?.email ?? 'null')

  if (!user) return NextResponse.json({ error: 'Non authentifié — confirme ton email puis réessaie' }, { status: 401 })

  const { code } = await req.json()
  if (!code) return NextResponse.json({ error: 'Code requis' }, { status: 400 })

  const normalizedCode = code.toUpperCase().trim()
  console.log('[join] code:', normalizedCode)

  // ── 1. Lire l'invitation + le nom de l'org via get_invitation_by_code
  //       (migration 057) — l'invité n'est pas encore membre de cette org,
  //       donc "invitations: owner manages"/"organizations: member read"
  //       ne matcheraient pas pour lui. SECURITY DEFINER, ne renvoie que
  //       l'invitation du code fourni. ────────────────────────────────────
  const { data: invRows, error: invErr } = await supabase.rpc('get_invitation_by_code', { p_code: normalizedCode })
  const inv = invRows?.[0] ?? null

  console.log('[join] inv:', JSON.stringify(inv), '| invErr:', JSON.stringify(invErr))

  if (invErr) return NextResponse.json({ error: invErr.message }, { status: 500 })
  if (!inv)   return NextResponse.json({ error: 'Code invalide ou expiré' }, { status: 400 })

  // ── 2. Déjà membre ? ──────────────────────────────────────────────────────────────────
  const { data: alreadyMember } = await supabase
    .from('org_members')
    .select('id')
    .eq('org_id', inv.org_id)
    .eq('user_id', user.id)
    .maybeSingle()

  console.log('[join] alreadyMember:', JSON.stringify(alreadyMember))

  if (alreadyMember) {
    console.log('[join] déjà membre → succès direct')
    return NextResponse.json({ success: true, org_name: inv.org_name })
  }

  // ── 3. Rejoindre l'org ────────────────────────────────────────────────────────────────
  const { error: joinErr } = await supabase.from('org_members').insert({
    org_id: inv.org_id, user_id: user.id, role: inv.role, status: 'actif',
  })

  console.log('[join] insert org_members:', joinErr ? joinErr.message : 'OK')

  if (joinErr) return NextResponse.json({ error: joinErr.message }, { status: 500 })

  // ── 3b. Rejoindre l'équipe si l'invitation en ciblait une ────────────────────
  if (inv.team_id) {
    const { error: teamJoinErr } = await supabase.from('team_memberships').insert({
      team_id: inv.team_id, user_id: user.id, role: inv.role,
    })
    console.log('[join] insert team_memberships:', teamJoinErr ? teamJoinErr.message : 'OK')
  }

  // ── 4. Marquer l'invitation utilisée ──────────────────────────────────────────────────
  await supabase.from('invitations')
    .update({ used_at: new Date().toISOString(), used_by: user.id })
    .eq('id', inv.id)

  console.log('[join] invitation marquée utilisée → succès')
  return NextResponse.json({ success: true, org_name: inv.org_name })
}

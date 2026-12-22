import { createAnonClient } from '@/lib/supabase/anon'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get('code')?.toUpperCase().trim()
  if (!code) return NextResponse.json({ error: 'Code requis' }, { status: 400 })

  const supabase = createAnonClient()

  // get_invitation_by_code (migration 057) — ne renvoie que l'invitation du
  // code fourni, jamais le roster complet des invitations actives.
  const { data, error } = await supabase.rpc('get_invitation_by_code', { p_code: code })

  const inv = data?.[0]
  if (error || !inv) {
    return NextResponse.json({ error: 'Code invalide ou expiré' }, { status: 404 })
  }

  return NextResponse.json({
    valid:      true,
    code:       inv.code,
    role:       inv.role,
    org_name:   inv.org_name ?? '',
    expires_at: inv.expires_at,
  })
}

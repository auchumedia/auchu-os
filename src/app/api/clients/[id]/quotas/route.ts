import { createClient } from '@/lib/supabase/server'
import { getOrgContext } from '@/lib/org'
import { canManageMonthlyQuotas } from '@/lib/roles'
import { NextResponse } from 'next/server'

// Toute la table est protégée par RLS (migration 055) : owner/director/
// stratège (scopé équipe) en lecture+écriture, monteur refusé par défaut.
// canManageMonthlyQuotas() ici n'est qu'un filtre applicatif rapide (évite
// une requête pour un rôle qui n'y a de toute façon jamais accès) —
// l'autorité réelle reste la RLS, jamais dupliquée ici.
export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const ctx = await getOrgContext()
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageMonthlyQuotas(ctx.role)) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('client_monthly_quotas')
    .select('id, user_id, client_id, month, short_quota, long_quota, note, created_at, updated_at')
    .eq('client_id', params.id)
    .eq('user_id', ctx.dataOwnerId)
    .order('month', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ data: data ?? [] })
}

function isNonNegativeIntOrNull(v: unknown): v is number | null {
  if (v === null) return true
  return typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v) && v >= 0
}

export async function POST(
  req: Request,
  { params }: { params: { id: string } }
) {
  const ctx = await getOrgContext()
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageMonthlyQuotas(ctx.role)) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Corps de requête invalide' }, { status: 400 })
  }

  const { month, note } = body as { month?: string; note?: string | null }
  if (!month || !/^\d{4}-\d{2}-\d{2}$/.test(month)) {
    return NextResponse.json({ error: 'Mois invalide (attendu YYYY-MM-DD)' }, { status: 400 })
  }

  const short_quota = 'short_quota' in body ? (body as Record<string, unknown>).short_quota : null
  const long_quota  = 'long_quota'  in body ? (body as Record<string, unknown>).long_quota  : null
  if (!isNonNegativeIntOrNull(short_quota)) {
    return NextResponse.json({ error: 'short_quota doit être un nombre entier positif ou vide' }, { status: 400 })
  }
  if (!isNonNegativeIntOrNull(long_quota)) {
    return NextResponse.json({ error: 'long_quota doit être un nombre entier positif ou vide' }, { status: 400 })
  }

  const row = {
    client_id: params.id,
    user_id: ctx.dataOwnerId,
    month,
    short_quota,
    long_quota,
    note: typeof note === 'string' && note.trim() !== '' ? note : null,
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('client_monthly_quotas')
    .upsert(row, { onConflict: 'client_id,month' })
    .select('id, user_id, client_id, month, short_quota, long_quota, note, created_at, updated_at')
    .single()

  if (error) {
    console.error(
      '[api/clients/quotas POST] échec —',
      'client_id:', params.id, '| month:', month,
      '| user:', ctx.userId, '| role:', ctx.role, '| dataOwnerId:', ctx.dataOwnerId,
      '| supabase error code:', error.code, '| message:', error.message,
    )
    return NextResponse.json(
      { error: error.message, code: error.code, details: error.details, hint: error.hint },
      { status: 500 }
    )
  }
  return NextResponse.json({ data })
}

export async function DELETE(
  req: Request,
  { params }: { params: { id: string } }
) {
  const ctx = await getOrgContext()
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageMonthlyQuotas(ctx.role)) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })

  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id requis' }, { status: 400 })

  const supabase = await createClient()
  const { error } = await supabase
    .from('client_monthly_quotas')
    .delete()
    .eq('id', id)
    .eq('client_id', params.id)
    .eq('user_id', ctx.dataOwnerId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

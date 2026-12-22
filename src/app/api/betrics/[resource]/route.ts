import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/org'
import { getBetricsAccess } from '@/lib/betrics'
import { BETRICS_RESOURCES, pickFields, type BetricsResource } from '@/lib/betricsResources'

export const dynamic = 'force-dynamic'

function resolve(resource: string) {
  return resource in BETRICS_RESOURCES ? (resource as BetricsResource) : null
}

export async function GET(_req: Request, { params }: { params: { resource: string } }) {
  const resource = resolve(params.resource)
  if (!resource) return NextResponse.json({ error: 'Ressource inconnue' }, { status: 404 })
  const access = await getBetricsAccess()
  if (!access) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })

  const cfg = BETRICS_RESOURCES[resource]
  const supabase = await createClient()
  const { data, error } = await supabase.from(cfg.table).select('*')
    .eq('workspace_id', access.workspaceId)
    .order(cfg.order, { ascending: cfg.order !== 'created_at' })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ items: data })
}

export async function POST(req: Request, { params }: { params: { resource: string } }) {
  const resource = resolve(params.resource)
  if (!resource) return NextResponse.json({ error: 'Ressource inconnue' }, { status: 404 })
  const [access, user] = await Promise.all([getBetricsAccess(), getAuthUser()])
  if (!access || !user) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const row = pickFields(resource, body ?? {})
  if (resource !== 'metrics' && !String(row.title ?? '').trim()) {
    return NextResponse.json({ error: 'Titre requis' }, { status: 400 })
  }
  if (resource === 'metrics' && !row.entry_date) {
    return NextResponse.json({ error: 'Date requise' }, { status: 400 })
  }

  const supabase = await createClient()
  const table = BETRICS_RESOURCES[resource].table
  const payload = { ...row, workspace_id: access.workspaceId, created_by: user.id }
  // Stats : une ligne par date — saisir deux fois la même date met à jour.
  const query = resource === 'metrics'
    ? supabase.from(table).upsert(payload, { onConflict: 'workspace_id,entry_date' })
    : supabase.from(table).insert(payload)
  const { data, error } = await query.select('*').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ item: data })
}

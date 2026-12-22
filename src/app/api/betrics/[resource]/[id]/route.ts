import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getBetricsAccess } from '@/lib/betrics'
import { BETRICS_RESOURCES, pickFields, type BetricsResource } from '@/lib/betricsResources'

export const dynamic = 'force-dynamic'

type Params = { params: { resource: string; id: string } }

function resolve(resource: string) {
  return resource in BETRICS_RESOURCES ? (resource as BetricsResource) : null
}

export async function PATCH(req: Request, { params }: Params) {
  const resource = resolve(params.resource)
  if (!resource) return NextResponse.json({ error: 'Ressource inconnue' }, { status: 404 })
  const access = await getBetricsAccess()
  if (!access) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const patch = pickFields(resource, body ?? {})
  if (Object.keys(patch).length === 0) return NextResponse.json({ error: 'Rien à modifier' }, { status: 400 })

  const supabase = await createClient()
  const { data, error } = await supabase.from(BETRICS_RESOURCES[resource].table)
    .update(patch).eq('id', params.id).eq('workspace_id', access.workspaceId)
    .select('*').maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Introuvable' }, { status: 404 })
  return NextResponse.json({ item: data })
}

export async function DELETE(_req: Request, { params }: Params) {
  const resource = resolve(params.resource)
  if (!resource) return NextResponse.json({ error: 'Ressource inconnue' }, { status: 404 })
  const access = await getBetricsAccess()
  if (!access) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })

  const supabase = await createClient()
  const { error } = await supabase.from(BETRICS_RESOURCES[resource].table)
    .delete().eq('id', params.id).eq('workspace_id', access.workspaceId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

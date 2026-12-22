import { createClient }   from '@/lib/supabase/server'
import { getOrgContext }  from '@/lib/org'
import { canCreateTasks } from '@/lib/roles'
import { workspaceOrFilter, workspaceWriteField, isRealWorkspace } from '@/lib/workspaces'
import { resolveTargetWorkspace } from '@/lib/workspacesServer'
import { NextResponse }   from 'next/server'

const TASK_SELECT = '*, client:clients(id, name, company)'

export async function GET(req: Request) {
  const ctx = await getOrgContext()
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const requestedWorkspaceId = searchParams.get('workspace_id')

  // Espace explicite (zone courante, cf. src/lib/workspacesServer.ts) —
  // validé contre les espaces appartenant à CET utilisateur authentifié ;
  // sans id fourni, replie sur l'espace agence. Un id qui n'appartient pas
  // à ctx.userId (jamais le cas pour un non-owner, qui n'en possède aucun)
  // → 403, jamais d'accès à un autre espace via ce paramètre.
  const { workspace, error: workspaceError, status } = await resolveTargetWorkspace(ctx.userId, requestedWorkspaceId)
  if (workspaceError) return NextResponse.json({ error: workspaceError }, { status: status ?? 403 })

  const supabase = await createClient()

  let query = supabase
    .from('tasks')
    .select(TASK_SELECT)
    .eq('user_id', ctx.dataOwnerId)
    .order('created_at', { ascending: false })
  if (isRealWorkspace(workspace!)) query = query.or(workspaceOrFilter(workspace!))

  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ data })
}

export async function POST(req: Request) {
  const ctx = await getOrgContext()
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canCreateTasks(ctx.role)) {
    return NextResponse.json(
      { error: 'Accès refusé — seuls owner et director peuvent créer une tâche' },
      { status: 403 }
    )
  }

  const body = await req.json()
  const { title, description, assigned_to, client_id, priority, deadline, workspace_id: requestedWorkspaceId } = body

  if (!title?.trim()) {
    return NextResponse.json({ error: 'Le titre est requis' }, { status: 400 })
  }

  // Espace explicite (ex. page /moi/mes-taches, owner uniquement — seul le
  // owner a plusieurs espaces) — validé contre les espaces appartenant à
  // ctx.userId ; sans id fourni, replie sur l'espace agence.
  const { workspace, error: workspaceError, status } = await resolveTargetWorkspace(ctx.userId, requestedWorkspaceId)
  if (workspaceError) return NextResponse.json({ error: workspaceError }, { status: status ?? 403 })

  const supabase = await createClient()

  // ── Validation de la cible d'assignation selon le rôle ────────────────────
  // owner/director : n'importe quel membre actif de l'org (ou eux-mêmes).
  if (assigned_to) {
    if (ctx.org && assigned_to !== ctx.org.owner_id) {
      const { data: member } = await supabase
        .from('org_members')
        .select('user_id')
        .eq('org_id', ctx.org.id)
        .eq('status', 'actif')
        .eq('user_id', assigned_to)
        .maybeSingle()
      if (!member) {
        return NextResponse.json({ error: 'Membre introuvable dans l\'organisation' }, { status: 403 })
      }
    } else if (!ctx.org && assigned_to !== ctx.userId) {
      return NextResponse.json({ error: 'Membre introuvable' }, { status: 403 })
    }
  }

  const { data, error } = await supabase
    .from('tasks')
    .insert({
      user_id:      ctx.dataOwnerId,
      assigned_by:  ctx.userId,
      title:        title.trim(),
      description:  description?.trim() || null,
      assigned_to:  assigned_to || null,
      client_id:    client_id || null,
      priority:     priority || 'normale',
      deadline:     deadline || null,
      ...workspaceWriteField(workspace!),
    })
    .select(TASK_SELECT)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ data }, { status: 201 })
}

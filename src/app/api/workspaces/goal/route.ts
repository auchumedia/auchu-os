import { createClient } from '@/lib/supabase/server'
import { getOrgContext } from '@/lib/org'
import { NextResponse } from 'next/server'

// Objectif de revenu d'un espace non-agence (Betrics/Perso) — owner
// uniquement, même périmètre que la RLS "workspace_goals: owner all"
// (migration 060, using/with check sur user_id = auth.uid()). Une seule
// ligne "active" par espace : on retrouve la plus récente (workspace_id +
// user_id) et on la met à jour, sinon on en crée une — cf. GoalCard.tsx qui
// n'envoie jamais d'id, seulement workspace_id + les champs du formulaire.
export async function PUT(req: Request) {
  const ctx = await getOrgContext()
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!ctx.isOwner) {
    return NextResponse.json({ error: 'Accès refusé — réservé au propriétaire' }, { status: 403 })
  }

  const body = await req.json().catch(() => ({}))
  const workspace_id = typeof body.workspace_id === 'string' ? body.workspace_id : ''
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  const target_amount = Number(body.target_amount)
  const period = body.period === 'year' ? 'year' : 'month'

  if (!workspace_id) return NextResponse.json({ error: 'workspace_id requis' }, { status: 400 })
  if (!title) return NextResponse.json({ error: 'Titre requis' }, { status: 400 })
  if (!Number.isFinite(target_amount) || target_amount < 0) {
    return NextResponse.json({ error: 'Montant cible invalide' }, { status: 400 })
  }

  const supabase = await createClient()

  // Défense en profondeur : même si la RLS n'autorise déjà que les lignes
  // du propriétaire, on vérifie aussi que l'espace lui appartient bien avant
  // d'écrire quoi que ce soit (workspace_goals n'est pas liée à workspaces
  // par une contrainte vérifiant owner_id).
  const { data: workspace } = await supabase
    .from('workspaces')
    .select('id')
    .eq('id', workspace_id)
    .eq('owner_id', ctx.userId)
    .maybeSingle()
  if (!workspace) return NextResponse.json({ error: 'Espace introuvable' }, { status: 404 })

  const { data: existing } = await supabase
    .from('workspace_goals')
    .select('id')
    .eq('workspace_id', workspace_id)
    .eq('user_id', ctx.userId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const payload = { workspace_id, user_id: ctx.userId, title, target_amount, period }

  const { data, error } = existing
    ? await supabase.from('workspace_goals').update(payload).eq('id', existing.id).select().single()
    : await supabase.from('workspace_goals').insert(payload).select().single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ data })
}

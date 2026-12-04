import { createClient } from '@/lib/supabase/server'
import { getOrgContext } from '@/lib/org'
import { NextResponse } from 'next/server'

// AuchuOS est un outil interne mono-organisation à accès par invitation
// (plus d'auto-inscription "créer mon agence", cf. suppression de
// /auth/signup) — cette route n'a donc plus aucun appelant légitime côté UI.
// On la restreint à owner uniquement (idempotent pour lui : il a déjà son
// organisation, cf. getOrgContext cas 2) plutôt que de la supprimer, pour ne
// rien casser si quelque chose en dépendait encore côté infra. N'importe
// quel autre appelant — y compris un compte authentifié sans organisation
// (getOrgContext cas 3 → ctx null) — reçoit un 403 : il ne peut plus se
// créer sa propre organisation en contournant les invitations.
export async function POST(req: Request) {
  const ctx = await getOrgContext()
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!ctx.isOwner) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })

  const supabase = await createClient()
  const user = { id: ctx.userId }

  const { name } = await req.json()
  if (!name?.trim()) return NextResponse.json({ error: 'Nom requis' }, { status: 400 })

  // Idempotent — si l'org existe déjà, retourner la même
  const { data: existing } = await supabase
    .from('organizations')
    .select('*')
    .eq('owner_id', user.id)
    .single()

  if (existing) return NextResponse.json({ data: existing })

  const { data: org, error } = await supabase
    .from('organizations')
    .insert({ name: name.trim(), owner_id: user.id })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Ajouter le propriétaire comme membre
  await supabase.from('org_members').insert({
    org_id: org.id, user_id: user.id, role: 'owner', status: 'actif',
  })

  return NextResponse.json({ data: org })
}

import { randomBytes } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'

// Code d'invitation Betrics : 10 caractères sans ambiguïté (pas de 0/O/1/I).
export function newInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = randomBytes(10)
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join('')
}

// Lecture d'une invitation encore valide — client admin : l'invité n'a pas
// (encore) de session ni de droit de lecture sur workspace_invites.
export async function findValidInvite(code: string) {
  const admin = createAdminClient()
  const { data } = await admin
    .from('workspace_invites')
    .select('id, workspace_id, code, invited_email, invited_name, expires_at, workspace:workspaces(name, owner_id)')
    .eq('code', code.toUpperCase().trim())
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()
  if (!data) return null
  const ws = data.workspace as unknown as { name: string; owner_id: string } | null
  return {
    id: data.id as string,
    workspaceId: data.workspace_id as string,
    code: data.code as string,
    invitedEmail: (data.invited_email as string | null) ?? null,
    invitedName: (data.invited_name as string | null) ?? null,
    workspaceName: ws?.name ?? 'Betrics',
    ownerId: ws?.owner_id ?? null,
  }
}

// Ajoute l'utilisateur comme partenaire et marque l'invitation utilisée.
export async function consumeInvite(inviteId: string, workspaceId: string, userId: string) {
  const admin = createAdminClient()
  const { error } = await admin.from('workspace_members')
    .upsert({ workspace_id: workspaceId, user_id: userId, role: 'partner' }, { onConflict: 'workspace_id,user_id', ignoreDuplicates: true })
  if (error) return error.message
  await admin.from('workspace_invites').update({ used_at: new Date().toISOString(), used_by: userId }).eq('id', inviteId)
  return null
}

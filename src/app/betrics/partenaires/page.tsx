import { createClient } from '@/lib/supabase/server'
import { fetchWorkspacePeople } from '@/lib/betrics'
import SetupNeeded from '../SetupNeeded'
import { loadBetrics } from '../data'
import PartnersClient from './PartnersClient'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Betrics · Partenaires' }

export default async function Page() {
  const b = await loadBetrics()
  if (b.status !== 'ok') return <SetupNeeded />
  const supabase = await createClient()
  const [people, invitesRes] = await Promise.all([
    fetchWorkspacePeople(b.workspaceId),
    b.isOwner
      ? supabase.from('workspace_invites').select('id, code, invited_email, invited_name, expires_at, created_at')
          .eq('workspace_id', b.workspaceId).is('used_at', null).gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] }),
  ])
  return <PartnersClient isOwner={b.isOwner} people={people} initialInvites={(invitesRes.data ?? []) as any[]} />
}

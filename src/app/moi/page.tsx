import { createClient }  from '@/lib/supabase/server'
import { getOrgContext } from '@/lib/org'
import { redirect }      from 'next/navigation'
import BentoGoal from './BentoGoal'
import { resolveWorkspaceZones } from '@/lib/workspacesServer'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Tableau de bord' }

// Zone /moi — layout.tsx (src/app/moi/layout.tsx) a déjà garanti ctx.isOwner
// et zones.personal non-null avant de rendre cette page.
export default async function MoiPage() {
  const ctx = await getOrgContext()
  if (!ctx) redirect('/auth/login')

  const supabase = await createClient()
  const zones = await resolveWorkspaceZones(ctx.userId)
  if (!zones.personal) redirect('/dashboard')

  return (
    <BentoGoal
      supabase={supabase}
      ownerId={ctx.dataOwnerId}
      workspace={zones.personal}
      now={new Date()}
      siblingWorkspace={zones.sibling}
    />
  )
}

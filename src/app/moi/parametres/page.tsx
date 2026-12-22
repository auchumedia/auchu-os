import { createClient }   from '@/lib/supabase/server'
import { getOrgContext }  from '@/lib/org'
import { redirect }       from 'next/navigation'
import SettingsClient     from '@/app/settings/SettingsClient'
import PageHeader         from '@/components/ui/PageHeader'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Paramètres' }

// Mêmes réglages que /settings (compte + organisation — jamais scopés par
// espace), accessibles depuis la zone /moi pour ne jamais en sortir — cf.
// docs/workspaces-plan.md "Option A". Owner uniquement (layout.tsx,
// src/app/moi/layout.tsx, l'a déjà garanti), donc jamais de billingConfig
// (réservé aux membres facturables non-owner, cf. /settings).
export default async function MoiParametresPage() {
  const ctx = await getOrgContext()
  if (!ctx) redirect('/auth/login')
  if (!ctx.isOwner) redirect('/dashboard')

  const supabase = await createClient()

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, email, avatar_url, title')
    .eq('id', ctx.userId)
    .single()

  let orgData = null
  if (ctx.org) {
    const { data: org } = await supabase
      .from('organizations')
      .select([
        'id', 'name', 'logo_url',
        'primary_color', 'secondary_color',
        'email', 'phone', 'website',
        'address_street', 'address_city', 'address_province',
        'address_postal', 'address_country',
      ].join(', '))
      .eq('owner_id', ctx.userId)
      .single()
    orgData = org as any
  }

  return (
    <div className="space-y-8 max-w-2xl mx-auto">
      <PageHeader title={<><b>Paramètres</b></>} subtitle="Gérez votre profil et votre organisation" />

      <SettingsClient
        userId={ctx.userId}
        isOwner={ctx.isOwner}
        org={orgData}
        profile={{
          full_name:  profile?.full_name  ?? ctx.userName,
          email:      profile?.email      ?? ctx.userEmail,
          avatar_url: profile?.avatar_url ?? null,
          title:      (profile as any)?.title ?? null,
        }}
        billingConfig={null}
      />
    </div>
  )
}

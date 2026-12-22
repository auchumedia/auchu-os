import { createAnonClient } from '@/lib/supabase/anon'
import { createClient }     from '@/lib/supabase/server'
import InviteClient         from './InviteClient'
import { XCircle }          from 'lucide-react'
import Link                 from 'next/link'

export const dynamic = 'force-dynamic'

interface InviteInfo {
  id:             string
  code:           string
  role:           string
  expires_at:     string
  org_id:         string
  org_name:       string
  invited_name:   string | null
  invited_email:  string | null
}

async function getInvite(code: string): Promise<InviteInfo | null> {
  const anon           = createAnonClient()
  const normalizedCode = code.toUpperCase().trim()

  // get_invitation_by_code (migration 057) — SECURITY DEFINER, ne renvoie
  // que l'invitation correspondant à CE code (jamais tout le roster actif :
  // anon n'a plus aucun accès direct à "invitations"/"organizations"
  // depuis la migration 058).
  const { data, error } = await anon.rpc('get_invitation_by_code', { p_code: normalizedCode })

  if (error) {
    console.error('[invite] get_invitation_by_code error:', error.code, error.message)
    return null
  }

  const inv = data?.[0]
  if (!inv) return null

  return {
    id:            inv.id,
    code:          inv.code,
    role:          inv.role,
    expires_at:    inv.expires_at,
    org_id:        inv.org_id,
    org_name:      inv.org_name ?? 'Cette agence',
    invited_name:  inv.invited_name  ?? null,
    invited_email: inv.invited_email ?? null,
  }
}

export default async function InvitePage({ params }: { params: { code: string } }) {
  const invite = await getInvite(params.code)

  if (!invite) {
    return (
      <div className="w-full max-w-sm">
        <div className="card text-center space-y-4 py-10">
          <XCircle className="w-12 h-12 text-red-300 mx-auto" />
          <div>
            <h1 className="font-display uppercase text-xl text-ink">Lien invalide</h1>
            <p className="text-sm text-gray-500 mt-1">
              Ce lien d'invitation est expiré, déjà utilisé ou n'existe pas.
            </p>
          </div>
          <Link href="/auth/login" className="btn-secondary inline-flex">
            Retour à la connexion
          </Link>
        </div>
      </div>
    )
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  // Détecter un email différent entre l'invité et l'utilisateur connecté
  const emailMismatch =
    !!user &&
    !!invite.invited_email &&
    user.email?.toLowerCase() !== invite.invited_email.toLowerCase()

  return (
    <InviteClient
      invite={invite}
      isLoggedIn={!!user}
      userEmail={user?.email ?? null}
      emailMismatch={emailMismatch}
    />
  )
}

import Link from 'next/link'
import { XCircle } from 'lucide-react'
import { getAuthUser } from '@/lib/org'
import { findValidInvite } from '@/lib/betricsInvites'
import BetricsInviteClient from './BetricsInviteClient'

export const dynamic = 'force-dynamic'

export default async function BetricsInvitePage({ params }: { params: { code: string } }) {
  const [invite, user] = await Promise.all([findValidInvite(params.code).catch(() => null), getAuthUser()])

  if (!invite) {
    return (
      <div className="w-full max-w-sm">
        <div className="card text-center space-y-4 py-10">
          <XCircle className="w-12 h-12 text-red-300 mx-auto" />
          <div>
            <h1 className="font-display uppercase text-xl text-ink">Lien invalide</h1>
            <p className="text-sm text-gray-500 mt-1">Cette invitation est expirée, déjà utilisée ou n’existe pas.</p>
          </div>
          <Link href="/auth/login" className="btn-secondary inline-flex">Retour à la connexion</Link>
        </div>
      </div>
    )
  }

  return (
    <BetricsInviteClient
      code={invite.code}
      workspaceName={invite.workspaceName}
      invitedName={invite.invitedName}
      invitedEmail={invite.invitedEmail}
      userEmail={user?.email ?? null}
    />
  )
}

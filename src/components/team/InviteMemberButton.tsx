'use client'

import { useState } from 'react'
import { UserPlus, Copy, Check, Link2, CheckCircle2 } from 'lucide-react'
import ModalShell from '@/components/ui/ModalShell'
import CloseButton from '@/components/ui/CloseButton'
import { PrimaryButton } from '@/components/ui/Button'
import InviteMemberForm, { type InvitationResult } from './InviteMemberForm'
import type { OrgRole } from '@/types'

// Bouton "Inviter" de la carte Équipe du tableau de bord — ouvre une modale
// (bottom sheet sur mobile, cf. ModalShell) avec le même formulaire que
// /dashboard/equipe (InviteMemberForm, même route API /api/equipe, mêmes
// validations). Contrairement à la page Équipe (qui ferme la modale et
// affiche l'invitation dans sa liste persistante "Invitations en attente"),
// le tableau de bord n'a pas de liste équivalente : après succès, cette
// modale affiche elle-même le code/lien (copiables) avant de se fermer —
// jamais journalisés, seulement copiés dans le presse-papier au clic.
export default function InviteMemberButton({ manageableRoles }: { manageableRoles: OrgRole[] }) {
  const [open, setOpen] = useState(false)
  const [created, setCreated] = useState<{ invitation: InvitationResult; emailSent: boolean } | null>(null)
  const [copied, setCopied] = useState<'code' | 'link' | null>(null)

  function close() {
    setOpen(false)
    setCreated(null)
  }

  function copy(text: string, key: 'code' | 'link') {
    navigator.clipboard.writeText(text)
    setCopied(key)
    setTimeout(() => setCopied(null), 2000)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 text-xs font-bold bg-[#F0F1F3] hover:bg-gray-200 text-[#0B0B0F] rounded-full px-3 py-1.5 transition-colors flex-shrink-0"
      >
        <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
        Inviter
      </button>

      {open && (
        <ModalShell onClose={close} panelClassName="p-4 sm:p-6 space-y-5 md:max-w-md">
          {created ? (
            <>
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-[#0B0B0F]">Invitation envoyée</h3>
                <CloseButton onClick={close} className="md:p-2 md:-m-2 md:hover:bg-[#F0F1F3]" iconClassName="w-4 h-4 text-gray-500" />
              </div>

              {created.emailSent && (
                <p className="flex items-center gap-1.5 text-xs text-green-600">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Email envoyé
                </p>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => copy(created.invitation.code, 'code')}
                  className="w-full flex items-center justify-between gap-2 text-sm px-3 py-2.5 rounded-xl border border-[#ECEEF1] bg-white hover:border-gray-300 transition-colors"
                >
                  <span className="font-mono truncate">{created.invitation.code}</span>
                  {copied === 'code' ? <Check className="w-3.5 h-3.5 text-green-500 flex-shrink-0" /> : <Copy className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />}
                </button>
                <button
                  type="button"
                  onClick={() => copy(`${window.location.origin}/invite/${created.invitation.code}`, 'link')}
                  className="w-full flex items-center justify-between gap-2 text-sm px-3 py-2.5 rounded-xl border border-[#ECEEF1] bg-white hover:border-gray-300 transition-colors"
                >
                  <span className="truncate text-gray-600">{typeof window !== 'undefined' ? `${window.location.origin}/invite/${created.invitation.code}` : `/invite/${created.invitation.code}`}</span>
                  {copied === 'link' ? <Check className="w-3.5 h-3.5 text-green-500 flex-shrink-0" /> : <Link2 className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />}
                </button>
              </div>

              <PrimaryButton onClick={close} className="w-full justify-center">Fermer</PrimaryButton>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-[#0B0B0F]">Inviter un membre</h3>
                <CloseButton onClick={() => setOpen(false)} className="md:p-2 md:-m-2 md:hover:bg-[#F0F1F3]" iconClassName="w-4 h-4 text-gray-500" />
              </div>
              <InviteMemberForm
                manageableRoles={manageableRoles}
                onCancel={() => setOpen(false)}
                onInvited={(invitation, emailSent) => setCreated({ invitation, emailSent })}
              />
            </>
          )}
        </ModalShell>
      )}
    </>
  )
}

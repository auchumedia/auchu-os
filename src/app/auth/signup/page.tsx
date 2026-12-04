import { redirect } from 'next/navigation'

// AuchuOS est un outil interne à accès strictement par invitation — il n'y a
// plus d'auto-inscription libre ("créer mon agence" / "rejoindre une
// équipe" avec saisie manuelle du code ici). La vraie page d'acceptation
// d'invitation est /invite/[code] (lien envoyé par email, cf.
// src/lib/email.ts + src/app/api/equipe/route.ts) — un ancien lien
// /auth/signup?invite=CODE y redirige directement ; sinon, retour simple à
// la connexion.
export default function SignupPage({
  searchParams,
}: {
  searchParams: { invite?: string }
}) {
  if (searchParams.invite) {
    redirect(`/invite/${searchParams.invite.toUpperCase().trim()}`)
  }
  redirect('/auth/login')
}

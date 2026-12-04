'use client'

import { useState, useEffect, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Loader2 } from 'lucide-react'

// Messages pour ?error=... (auth/callback/route.ts, dashboard/layout.tsx).
// "no_access" = compte authentifié mais sans organisation ni membership
// (getOrgContext cas 3, src/lib/org.ts — outil interne, invitation requise)
// : on le déconnecte immédiatement côté navigateur (même mécanisme que
// handleLogout dans InviteClient.tsx) pour qu'aucune session "coincée" ne
// subsiste et que le formulaire de connexion redevienne utilisable.
const ERROR_MESSAGES: Record<string, string> = {
  no_access: "Ce compte n'a accès à aucune organisation AuchuOS. Contacte le propriétaire pour recevoir une invitation.",
  confirmation_failed: 'Le lien de confirmation est invalide ou a expiré.',
}

function LoginForm() {
  const router       = useRouter()
  const searchParams = useSearchParams()
  const nextUrl       = searchParams.get('next') || '/dashboard'
  const errorCode     = searchParams.get('error')

  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState<string | null>(errorCode ? ERROR_MESSAGES[errorCode] ?? null : null)

  useEffect(() => {
    if (errorCode !== 'no_access') return
    createClient().auth.signOut()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      setError('Email ou mot de passe incorrect.')
      setLoading(false)
      return
    }

    router.push(nextUrl)
    router.refresh()
  }

  return (
    <div className="w-full max-w-sm">
      <div className="card">
        <div className="mb-6">
          <h1 className="font-display uppercase text-2xl text-ink mb-1">Connexion</h1>
          <p className="text-sm text-gray-500">Accède à ton espace AuchuOS</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="label">Email</label>
            <input
              type="email"
              className="input"
              placeholder="toi@auchumedia.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />
          </div>

          <div>
            <label className="label">Mot de passe</label>
            <input
              type="password"
              className="input"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {error && (
            <div className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <button type="submit" className="btn-primary w-full justify-center" disabled={loading}>
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Se connecter'}
          </button>
        </form>
      </div>

      <p className="text-xs text-gray-400 text-center mt-5">
        <Link href="/confidentialite" className="hover:text-auchu-600 hover:underline">Confidentialité</Link>
        {' · '}
        <Link href="/conditions" className="hover:text-auchu-600 hover:underline">Conditions</Link>
      </p>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}

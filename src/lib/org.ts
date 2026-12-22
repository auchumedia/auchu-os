import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { buildOrgContext, type OrgContext, type OrgResolution, type OrgRole } from '@/lib/orgContext'

export type { OrgRole, OrgContext, OrgResolution }
export { buildOrgContext }

type SupabaseClient = Awaited<ReturnType<typeof createClient>>

// Un compte sans organisation possédée ni membership est-il un compte
// historique légitime (ex. le fondateur, créé avant l'introduction des
// organisations) ? On le déduit de la présence d'AU MOINS une ligne lui
// appartenant (user_id = son id) dans l'une des tables de données
// principales — plusieurs tables vérifiées en parallèle, pas seulement
// "clients", pour ne jamais bloquer un historique qui aurait commencé par
// autre chose. Lecture seule : ne crée ni ne modifie jamais rien, même pour
// un compte qui s'avère orphelin.
async function userHasOwnedData(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const tables = ['clients', 'content_pieces', 'tasks', 'invoices', 'finance_revenues'] as const
  const results = await Promise.all(
    tables.map(table => supabase.from(table).select('id', { count: 'exact', head: true }).eq('user_id', userId))
  )
  return results.some(r => (r.count ?? 0) > 0)
}

// Mémoïsé par requête (React cache) : le layout, la page et les composants
// serveur d'un même rendu partagent UN SEUL calcul au lieu de refaire
// chacun getUser + membership + rpc. Aucun partage entre requêtes ni entre
// utilisateurs : cache() est vidé à chaque nouvelle requête.
export const getOrgContext = cache(resolveOrgContext)

// Utilisateur authentifié, mémoïsé par requête : getUser() fait un aller-
// retour réseau vers Supabase Auth, inutile de le répéter entre le layout,
// getOrgContext et la page.
export const getAuthUser = cache(async () => {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user
})

async function resolveOrgContext(): Promise<OrgContext | null> {
  const supabase = await createClient()
  const user = await getAuthUser()
  if (!user) return null

  const userName  = user.user_metadata?.full_name  || user.email?.split('@')[0] || ''
  const userEmail = user.email || ''

  // ── 1. Membre non-owner (priorité sur la propriété) ────────────────────────
  // Si l'utilisateur a été invité dans une org tierce (role != 'owner'),
  // on utilise ce contexte même s'il possède aussi sa propre org.
  const { data: membership, error: memberErr } = await supabase
    .from('org_members')
    .select('role, status, org_id, org:organizations(id, name, owner_id)')
    .eq('user_id', user.id)
    .eq('status', 'actif')
    .neq('role', 'owner')
    .limit(1)
    .maybeSingle()

  if (memberErr) {
    console.error('[getOrgContext] erreur membership:', memberErr.code, memberErr.message)
  }
  if (process.env.NODE_ENV !== 'production') console.log('[getOrgContext] membership query —', 'user:', user.id, '| found:', !!membership, '| role:', membership?.role, '| org_id:', membership?.org_id, '| org embed:', membership?.org ? 'ok' : 'null')

  // Ignore une ligne org_members non-owner si elle pointe vers l'org que
  // l'utilisateur possède lui-même (artefact de données — ex: une invitation
  // acceptée par erreur avec son propre compte). Sinon il serait traité comme
  // simple membre de sa propre agence : isOwner=false, facturation masquée,
  // etc. La priorité "membership" ne doit s'appliquer qu'à une AUTRE org.
  const isSelfOwnedAnomaly = !!membership && (membership.org as unknown as OrgContext['org'])?.owner_id === user.id
  if (isSelfOwnedAnomaly) {
    console.error('[getOrgContext] org_members anomaly ignorée — user_id:', user.id, '| role:', membership!.role, '| org_id:', (membership!.org as any)?.id, '(cet utilisateur possède cette org mais a aussi une ligne org_members non-owner dessus)')
  }

  if (membership && !isSelfOwnedAnomaly) {
    const role    = membership.role as OrgRole
    let orgData = membership.org as unknown as OrgContext['org']
    const isDirector = role === 'director'

    // L'embed PostgREST org:organizations(...) ci-dessus dépend de la policy
    // RLS "org: member read" (id in my_org_ids()) pour résoudre la relation.
    // S'il échoue à matcher pour une raison quelconque (cache de schéma,
    // policy pas encore appliquée sur ce projet Supabase, etc.), l'embed
    // renvoie silencieusement `org: null` sans erreur PostgREST — et
    // `orgData?.owner_id ?? user.id` retombait alors sur l'ID du membre
    // lui-même. Comme content_pieces.user_id (et toutes les autres tables
    // de data) contient TOUJOURS l'ID du owner, jamais celui du membre, un
    // dataOwnerId erroné casse silencieusement tout PATCH pour ce membre
    // (0 ligne ne matche jamais .eq('user_id', dataOwnerId)).
    // my_org_owner_ids() est SECURITY DEFINER : il lit org_members/organizations
    // sans passer par RLS et sert donc de filet de sécurité indépendant de
    // l'embed, pour n'importe quel rôle et n'importe quelle organisation.
    const { data: ownerIdsRpc, error: ownerIdsErr } = await supabase.rpc('my_org_owner_ids')
    const rpcOwnerId: string | undefined = Array.isArray(ownerIdsRpc) ? ownerIdsRpc[0] : undefined

    if (ownerIdsErr) {
      console.error('[getOrgContext] erreur rpc my_org_owner_ids —', 'user:', user.id, '| role:', role, '| code:', ownerIdsErr.code, '| message:', ownerIdsErr.message)
    }

    // Si l'embed a échoué mais que le RPC a résolu owner_id, retente une
    // lecture directe (non imbriquée) de organizations — un échec d'embed
    // PostgREST (cache de schéma / FK ambiguë) n'implique pas forcément un
    // échec de la policy RLS elle-même sur une requête simple.
    if (!orgData && rpcOwnerId) {
      const { data: directOrg } = await supabase
        .from('organizations')
        .select('id, name, owner_id')
        .eq('id', membership.org_id)
        .maybeSingle()
      if (directOrg) orgData = directOrg as OrgContext['org']
    }

    const dataOwnerId = orgData?.owner_id ?? rpcOwnerId ?? user.id

    if (dataOwnerId === user.id) {
      console.error('[getOrgContext] ⚠️ dataOwnerId retombe sur user.id pour un membre non-owner —', 'user:', user.id, '| role:', role, '| org_id:', membership.org_id, '| embed owner_id:', orgData?.owner_id, '| rpc owner_id:', rpcOwnerId, '→ tout PATCH/DELETE filtré sur dataOwnerId va échouer silencieusement pour ce membre')
    } else if (!orgData?.owner_id) {
      console.warn('[getOrgContext] embed organizations vide, owner_id résolu via rpc fallback —', 'user:', user.id, '| role:', role, '| org_id:', membership.org_id, '| owner_id (rpc):', rpcOwnerId)
    }

    // team_memberships n'a pas de FK directe vers org_members (les deux ne
    // référencent que auth.users) — PostgREST ne peut pas l'embarquer dans
    // la requête ci-dessus, d'où ce second aller-retour ciblé.
    let teamId: string | null = null
    if (role === 'stratege' || role === 'monteur') {
      const { data: teamMembership } = await supabase
        .from('team_memberships')
        .select('team_id')
        .eq('user_id', user.id)
        .maybeSingle()
      teamId = teamMembership?.team_id ?? null
    }

    return buildOrgContext(user.id, userName, userEmail, {
      kind: 'member', role, isDirector, org: orgData, dataOwnerId, teamId,
    })
  }

  // ── 2. Propriétaire ────────────────────────────────────────────────────────
  // Seulement si pas de membership non-owner trouvé.
  const { data: ownedOrg, error: orgErr } = await supabase
    .from('organizations')
    .select('id, name, owner_id')
    .eq('owner_id', user.id)
    .maybeSingle()   // était .single() — PGRST116 si 0 ou 2+ orgs

  if (orgErr) {
    console.error('[getOrgContext] erreur org owner:', orgErr.code, orgErr.message)
  }

  if (ownedOrg) {
    const { count } = await supabase
      .from('org_members')
      .select('*', { count: 'exact', head: true })
      .eq('org_id', ownedOrg.id)
      .eq('status', 'actif')

    return buildOrgContext(user.id, userName, userEmail, {
      kind: 'owner_org', org: ownedOrg as OrgContext['org'], memberCount: count ?? 1,
    })
  }

  // ── 3. Ni organisation possédée, ni membership ────────────────────────────
  // AuchuOS est un outil interne à accès strictement par invitation (plus
  // d'auto-inscription libre, cf. suppression de /auth/signup et verrou sur
  // /api/org/create) — mais certains comptes légitimes et historiques
  // (notamment le fondateur) ont toujours fonctionné sans jamais avoir de
  // ligne dans "organizations" : toutes leurs données vivent sous leur
  // propre user_id (dataOwnerId = user.id), exactement comme un owner
  // "normal". CORRECTIF (régression du commit qui a introduit ce cas 3) :
  // distinguer ce compte historique d'un compte réellement neuf/orphelin en
  // vérifiant s'il possède déjà des données (userHasOwnedData) — seul un
  // compte SANS AUCUNE donnée (créé via l'API publique Supabase en
  // contournant l'app, ou abandonné avant la moindre action) reçoit null.
  // Ne crée jamais d'organisation ni de donnée ici, dans les deux cas —
  // lecture seule.
  //
  // dashboard/layout.tsx redirige vers /auth/login?error=no_access quand
  // getOrgContext() renvoie null (middleware.ts laisse passer cette URL
  // précise sans boucler vers /dashboard) ; la page de connexion détecte ce
  // paramètre et déconnecte le compte côté navigateur. Les routes API
  // renvoient déjà 401 sur ctx === null, sans changement nécessaire ici.
  const hasOwnedData = await userHasOwnedData(supabase, user.id)

  if (!hasOwnedData) {
    console.warn('[getOrgContext] compte orphelin (aucune org, aucun membership, aucune donnée) — accès refusé —', 'user:', user.id, '| email:', userEmail)
    return buildOrgContext(user.id, userName, userEmail, { kind: 'none' })
  }

  console.warn('[getOrgContext] compte historique sans organisation mais avec données existantes — owner (legacy) accordé —', 'user:', user.id, '| email:', userEmail)
  return buildOrgContext(user.id, userName, userEmail, { kind: 'owner_legacy' })
}

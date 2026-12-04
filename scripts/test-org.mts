// ══════════════════════════════════════════════════════════════════════════════
// Test local de src/lib/org.ts — buildOrgContext (fonction PURE, pas de
// réseau, pas de base de données). Lancer : node scripts/test-org.mts
// (ou npm run test:org)
// ══════════════════════════════════════════════════════════════════════════════
//
// Couvre le correctif d'une régression de production : getOrgContext()
// avait commencé à renvoyer `null` pour TOUT compte sans organisation ni
// membership — y compris le fondateur, dont le compte n'a jamais eu de
// ligne dans "organizations" (toutes ses données vivent sous son propre
// user_id depuis toujours). Le correctif distingue ce compte historique
// ("owner_legacy", via userHasOwnedData — non testé ici, dépend de la DB)
// d'un compte réellement neuf/orphelin ("none"). getOrgContext() lui-même
// n'est pas testable sans mock Supabase ; buildOrgContext() contient toute
// la logique de décision qui compte et EST la fonction utilisée en
// production (jamais une copie qui pourrait diverger).

import { buildOrgContext, type OrgResolution } from '../src/lib/orgContext.ts'

let failures = 0

function assertEqual(actual: unknown, expected: unknown, label: string) {
  if (actual === expected) {
    console.log(`  ✓ ${label}`)
  } else {
    console.log(`  ✗ ${label} — attendu ${JSON.stringify(expected)}, obtenu ${JSON.stringify(actual)}`)
    failures++
  }
}

const USER_ID    = '11111111-1111-1111-1111-111111111111'
const USER_NAME  = 'Raphael Auchu'
const USER_EMAIL = 'raphael@auchumedia.com'

console.log('Test 1 — owner historique avec données existantes (ex. le fondateur) → owner, accès complet')
{
  const resolution: OrgResolution = { kind: 'owner_legacy' }
  const ctx = buildOrgContext(USER_ID, USER_NAME, USER_EMAIL, resolution)
  if (!ctx) {
    console.log('  ✗ owner historique : buildOrgContext a renvoyé null — régression !')
    failures++
  } else {
    assertEqual(ctx.isOwner, true, 'owner historique : isOwner === true')
    assertEqual(ctx.role, 'owner', "owner historique : role === 'owner'")
    assertEqual(ctx.org, null, 'owner historique : org === null (jamais créée automatiquement)')
    assertEqual(ctx.dataOwnerId, USER_ID, 'owner historique : dataOwnerId === son propre user_id')
    assertEqual(ctx.canManageTeamRoles, true, 'owner historique : peut gérer les rôles')
  }
}

console.log("\nTest 2 — compte neuf sans aucune donnée (ex. créé via l'API publique Supabase) → null, aucun accès")
{
  const resolution: OrgResolution = { kind: 'none' }
  const ctx = buildOrgContext(USER_ID, USER_NAME, USER_EMAIL, resolution)
  assertEqual(ctx, null, 'compte neuf sans données : buildOrgContext === null (la faille reste fermée)')
}

console.log('\nTest 3 — membre d\'équipe normal (stratège invité dans une autre org) → son rôle, jamais owner')
{
  const orgOwnerId = '22222222-2222-2222-2222-222222222222'
  const resolution: OrgResolution = {
    kind: 'member',
    role: 'stratege',
    isDirector: false,
    org: { id: 'org-1', name: 'AuchuMedia', owner_id: orgOwnerId },
    dataOwnerId: orgOwnerId,
    teamId: 'team-1',
  }
  const ctx = buildOrgContext(USER_ID, USER_NAME, USER_EMAIL, resolution)
  if (!ctx) {
    console.log('  ✗ membre d\'équipe : buildOrgContext a renvoyé null — ne devrait jamais arriver pour un membership valide')
    failures++
  } else {
    assertEqual(ctx.role, 'stratege', "membre d'équipe : role === 'stratege' (jamais écrasé par la logique orpheline)")
    assertEqual(ctx.isOwner, false, "membre d'équipe : isOwner === false")
    assertEqual(ctx.dataOwnerId, orgOwnerId, "membre d'équipe : dataOwnerId === l'id du owner de SON org, jamais le sien")
    assertEqual(ctx.teamId, 'team-1', "membre d'équipe : teamId préservé")
    assertEqual(ctx.canManageTeamRoles, false, 'stratège : ne peut pas gérer les rôles (réservé à director/owner)')
  }
}

console.log("\nTest 4 — director (membre non-owner, peut gérer les rôles en dessous)")
{
  const orgOwnerId = '33333333-3333-3333-3333-333333333333'
  const resolution: OrgResolution = {
    kind: 'member',
    role: 'director',
    isDirector: true,
    org: { id: 'org-2', name: 'AuchuMedia', owner_id: orgOwnerId },
    dataOwnerId: orgOwnerId,
    teamId: null,
  }
  const ctx = buildOrgContext(USER_ID, USER_NAME, USER_EMAIL, resolution)
  if (!ctx) {
    console.log('  ✗ director : buildOrgContext a renvoyé null')
    failures++
  } else {
    assertEqual(ctx.isOwner, false, 'director : isOwner === false (jamais confondu avec owner)')
    assertEqual(ctx.isDirector, true, 'director : isDirector === true')
    assertEqual(ctx.canManageTeamRoles, true, 'director : peut gérer les rôles en dessous')
  }
}

console.log('\nTest 5 — owner avec organisation déjà créée (cas normal, non orphelin)')
{
  const resolution: OrgResolution = {
    kind: 'owner_org',
    org: { id: 'org-3', name: 'AuchuMedia', owner_id: USER_ID },
    memberCount: 4,
  }
  const ctx = buildOrgContext(USER_ID, USER_NAME, USER_EMAIL, resolution)
  if (!ctx) {
    console.log('  ✗ owner avec org : buildOrgContext a renvoyé null')
    failures++
  } else {
    assertEqual(ctx.isOwner, true, 'owner avec org : isOwner === true')
    assertEqual(ctx.org?.id, 'org-3', 'owner avec org : org préservée')
    assertEqual(ctx.memberCount, 4, 'owner avec org : memberCount préservé')
  }
}

console.log(failures === 0 ? '\n✅ Tous les tests passent.' : `\n❌ ${failures} test(s) en échec.`)
process.exitCode = failures === 0 ? 0 : 1

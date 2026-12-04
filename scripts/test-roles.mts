// ══════════════════════════════════════════════════════════════════════════════
// Test local de src/lib/roles.ts (fonctions pures — pas de réseau,
// pas de base de données). Lancer : node scripts/test-roles.mts
// (ou npm run test:roles)
// ══════════════════════════════════════════════════════════════════════════════
//
// Vérifie en particulier la migration 056 : les finances (revenus/dépenses/
// QuickBooks) ne doivent être visibles que par le rôle owner — director,
// stratege et monteur reçoivent tous un 403 (canViewFinance false).

import {
  canViewFinance, canManageQuickBooksConnection, canAccessInsight,
  canManageMonthlyQuotas, canCreateClients, canCreateTasks, canDeleteClient,
} from '../src/lib/roles.ts'

let failures = 0

function assertEqual(actual: unknown, expected: unknown, label: string) {
  if (actual === expected) {
    console.log(`  ✓ ${label}`)
  } else {
    console.log(`  ✗ ${label} — attendu ${JSON.stringify(expected)}, obtenu ${JSON.stringify(actual)}`)
    failures++
  }
}

const ROLES = ['owner', 'director', 'stratege', 'monteur'] as const

console.log('Test 1 — canViewFinance : owner uniquement (migration 056)')
{
  assertEqual(canViewFinance('owner'), true, "owner voit les finances")
  assertEqual(canViewFinance('director'), false, "director NE voit PLUS les finances (retiré par la migration 056)")
  assertEqual(canViewFinance('stratege'), false, "stratege ne voit jamais les finances")
  assertEqual(canViewFinance('monteur'), false, "monteur ne voit jamais les finances")
}

console.log('\nTest 2 — canManageQuickBooksConnection : owner uniquement (inchangé)')
{
  for (const role of ROLES) {
    assertEqual(canManageQuickBooksConnection(role), role === 'owner', `canManageQuickBooksConnection('${role}') === ${role === 'owner'}`)
  }
}

console.log('\nTest 3 — canViewFinance ⊆ canManageQuickBooksConnection (aucun rôle ne peut gérer QuickBooks sans voir les finances)')
{
  for (const role of ROLES) {
    const viewFinance = canViewFinance(role)
    const manageQbo = canManageQuickBooksConnection(role)
    if (manageQbo && !viewFinance) {
      failures++
      console.log(`  ✗ ${role} peut gérer QuickBooks sans canViewFinance — incohérent`)
    } else {
      console.log(`  ✓ ${role} : canManageQuickBooksConnection (${manageQbo}) implique canViewFinance (${viewFinance}) si true`)
    }
  }
}

console.log('\nTest 4 — canAccessInsight / canManageMonthlyQuotas : owner/director/stratège, jamais monteur (inchangé par la migration 056 — hors scope finance)')
{
  for (const role of ['owner', 'director', 'stratege'] as const) {
    assertEqual(canAccessInsight(role), true, `canAccessInsight('${role}') === true`)
    assertEqual(canManageMonthlyQuotas(role), true, `canManageMonthlyQuotas('${role}') === true`)
  }
  assertEqual(canAccessInsight('monteur'), false, "canAccessInsight('monteur') === false")
  assertEqual(canManageMonthlyQuotas('monteur'), false, "canManageMonthlyQuotas('monteur') === false")
}

console.log('\nTest 5 — canCreateClients / canCreateTasks : owner/director uniquement (non concerné par la migration 056, vérifié pour non-régression)')
{
  for (const role of ROLES) {
    assertEqual(canCreateClients(role), role === 'owner' || role === 'director', `canCreateClients('${role}')`)
    assertEqual(canCreateTasks(role), role === 'owner' || role === 'director', `canCreateTasks('${role}')`)
  }
}

console.log('\nTest 6 — rôle inconnu/legacy : toutes les capacités refusent par défaut (jamais de crash, jamais d\'accès accordé par erreur)')
{
  assertEqual(canViewFinance('chef_equipe'), false, "rôle legacy 'chef_equipe' : canViewFinance refuse")
  assertEqual(canManageQuickBooksConnection('chef_equipe'), false, "rôle legacy 'chef_equipe' : canManageQuickBooksConnection refuse")
  assertEqual(canAccessInsight(''), false, "rôle vide : canAccessInsight refuse")
  assertEqual(canManageMonthlyQuotas('n_importe_quoi'), false, "rôle arbitraire : canManageMonthlyQuotas refuse")
}

console.log('\nTest 7 — canDeleteClient : owner uniquement (suppression définitive d\'un client)')
{
  for (const role of ROLES) {
    assertEqual(canDeleteClient(role), role === 'owner', `canDeleteClient('${role}') === ${role === 'owner'}`)
  }
  assertEqual(canDeleteClient('chef_equipe'), false, "rôle legacy 'chef_equipe' : canDeleteClient refuse")
}

console.log(failures === 0 ? '\n✅ Tous les tests passent.' : `\n❌ ${failures} test(s) en échec.`)
process.exitCode = failures === 0 ? 0 : 1

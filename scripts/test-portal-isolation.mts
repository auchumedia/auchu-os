// ══════════════════════════════════════════════════════════════════════════════
// Test d'intégration LIVE contre la vraie base Supabase — preuve que le
// portail client (migrations 057 + 058) cloisonne réellement par jeton.
//
// Contrairement aux autres scripts test:* (fonctions pures, aucun réseau),
// celui-ci a besoin :
//   - NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY (déjà dans
//     .env.local pour l'app) ;
//   - SUPABASE_SERVICE_ROLE_KEY, UNIQUEMENT pour créer/supprimer deux
//     contacts de test jetables (jamais pour les assertions elles-mêmes,
//     qui passent exclusivement par la clé anon publique — c'est bien ce
//     qu'un visiteur réel du portail peut faire).
//
// À lancer SEULEMENT après avoir appliqué 057_portal_security_definer_
// functions.sql ET 058_portal_revoke_anon_grants.sql — avant 058, les
// policies/grants anon larges existent encore et les assertions (a)/(b)/(d)
// échoueront by design (c'est exactement ce qu'elles sont censées détecter).
//
// Lancer : npm run test:portal-isolation
// (Node 24 — type stripping natif, pas de dépendance ajoutée.)
//
// Ne jamais imprimer de jeton réel : les jetons utilisés ici sont générés
// pour ce test et supprimés à la fin (bloc finally), mais restent masqués
// dans les logs par principe — cf. maskToken().
// ══════════════════════════════════════════════════════════════════════════════

import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'

// ── Environnement ────────────────────────────────────────────────────────────
function loadEnvLocal(): Record<string, string> {
  if (!existsSync('.env.local')) return {}
  return Object.fromEntries(
    readFileSync('.env.local', 'utf8')
      .split('\n')
      .filter(l => l.includes('=') && !l.startsWith('#'))
      .map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)] })
  )
}

const envFile = loadEnvLocal()
const SUPABASE_URL      = process.env.NEXT_PUBLIC_SUPABASE_URL      ?? envFile.NEXT_PUBLIC_SUPABASE_URL
const ANON_KEY           = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? envFile.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SERVICE_ROLE_KEY   = process.env.SUPABASE_SERVICE_ROLE_KEY     ?? envFile.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !ANON_KEY) {
  console.error('✗ NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY manquants — impossible de lancer ce test.')
  process.exit(1)
}

if (!SERVICE_ROLE_KEY) {
  console.log('⚠️  SUPABASE_SERVICE_ROLE_KEY absent — ce test a besoin de ce rôle UNIQUEMENT pour')
  console.log('   créer/supprimer deux contacts de test jetables (jamais pour les assertions,')
  console.log('   qui utilisent exclusivement la clé anon). Ajoute-le temporairement à .env.local')
  console.log('   (jamais commité) pour exécuter ce test contre la base réelle, après 057+058.')
  console.log('\nSKIPPED — 0 assertion exécutée.')
  process.exit(0)
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const anon  = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } })

let failures = 0
function assert(cond: boolean, label: string) {
  if (cond) console.log(`  ✓ ${label}`)
  else { console.log(`  ✗ ${label}`); failures++ }
}

function maskToken(t: string) { return t.slice(0, 4) + '…' + t.slice(-4) }

// ── Fixtures : deux contacts jetables, clairement nommés, jamais de vraie donnée ──
async function main() {
  // Un user_id existant est requis (FK not null) — peu importe lequel, ce
  // test ne porte que sur le cloisonnement PAR JETON, pas par propriétaire.
  const { data: anyClient, error: anyClientErr } = await admin.from('clients').select('user_id').limit(1).maybeSingle()
  if (anyClientErr || !anyClient) {
    console.error('✗ Impossible de trouver un user_id existant pour créer les contacts de test:', anyClientErr?.message)
    process.exit(1)
  }
  const ownerId = anyClient.user_id as string

  const tokenA = randomUUID()
  const tokenB = randomUUID()

  console.log(`Fixtures : jeton A = ${maskToken(tokenA)}, jeton B = ${maskToken(tokenB)}\n`)

  const { data: clientA, error: errA } = await admin.from('clients').insert({
    user_id: ownerId, name: '__portal_isolation_test_A__', portal_token: tokenA, portal_enabled: true,
  }).select('id').single()

  const { data: clientB, error: errB } = await admin.from('clients').insert({
    user_id: ownerId, name: '__portal_isolation_test_B__', portal_token: tokenB, portal_enabled: true,
  }).select('id').single()

  if (errA || errB || !clientA || !clientB) {
    console.error('✗ Création des fixtures échouée:', errA?.message, errB?.message)
    process.exit(1)
  }

  // type doit être 'short_form' ou 'long_form' — content_pieces_type_check
  // (migration 044) a remplacé l'ancienne liste de 027 ('post', 'reel', …),
  // qui n'est plus acceptée. status='pret' et platform='instagram' restent
  // valides (044 ne touche que type/status, pas platform/027).
  const { data: contentA, error: errContentA } = await admin.from('content_pieces').insert({
    user_id: ownerId, client_id: clientA.id, title: '__test_content_A__',
    type: 'short_form', platform: 'instagram', status: 'pret', client_notes: 'note originale A',
  }).select('id').single()

  const { data: contentB, error: errContentB } = await admin.from('content_pieces').insert({
    user_id: ownerId, client_id: clientB.id, title: '__test_content_B__',
    type: 'short_form', platform: 'instagram', status: 'pret', client_notes: 'note originale B',
  }).select('id').single()

  if (errContentA || errContentB || !contentA || !contentB) {
    console.error('✗ Création des fixtures content_pieces échouée:')
    if (errContentA) console.error('  contentA:', errContentA.message)
    if (errContentB) console.error('  contentB:', errContentB.message)
    // Les deux contacts de test ont déjà été créés — on les nettoie avant
    // de sortir, plutôt que de laisser des fixtures orphelines en base.
    await admin.from('clients').delete().in('id', [clientA.id, clientB.id])
    process.exit(1)
  }

  try {
    console.log('── (a) Sans jeton, rien ne se lit sur aucune table ni fonction ────────────')

    for (const table of ['clients', 'projects', 'invoices', 'content_pieces', 'calendar_events', 'organizations', 'invitations']) {
      const { data, error } = await anon.from(table).select('*').limit(5)
      const blocked = !!error || (data?.length ?? 0) === 0
      assert(blocked, `anon.from('${table}').select('*') sans filtre → bloqué ou vide (status: ${error ? error.code : `${data?.length ?? 0} ligne(s)`})`)
    }

    const { data: noTokenClient } = await anon.rpc('portal_get_client', { p_token: '' })
    assert((noTokenClient?.length ?? 0) === 0, "portal_get_client('') → aucune ligne")

    const { data: noTokenContent } = await anon.rpc('portal_get_content', { p_token: '' })
    assert((noTokenContent?.length ?? 0) === 0, "portal_get_content('') → aucune ligne")

    console.log('\n── (b) Le jeton A ne lit rien du client B ──────────────────────────────────')

    const { data: viaA } = await anon.rpc('portal_get_client', { p_token: tokenA })
    assert(viaA?.[0]?.id === clientA.id, 'portal_get_client(tokenA) → renvoie bien le client A')
    assert(viaA?.[0]?.id !== clientB.id, 'portal_get_client(tokenA) → ne renvoie jamais le client B')

    const { data: contentViaA } = await anon.rpc('portal_get_content', { p_token: tokenA })
    const leaksB = (contentViaA ?? []).some((c: { client_id: string }) => c.client_id === clientB.id)
    assert(!leaksB, 'portal_get_content(tokenA) → ne contient aucune ligne du client B')
    const onlyA = (contentViaA ?? []).every((c: { client_id: string }) => c.client_id === clientA.id)
    assert(onlyA, 'portal_get_content(tokenA) → toutes les lignes appartiennent au client A')

    const { data: viaB } = await anon.rpc('portal_get_client', { p_token: tokenB })
    assert(viaB?.[0]?.id === clientB.id, 'portal_get_client(tokenB) → renvoie bien le client B (symétrique)')

    console.log('\n── (c) Un jeton invalide ne renvoie rien ───────────────────────────────────')

    const bogusToken = randomUUID() // syntaxiquement plausible, jamais attribué
    for (const fn of ['portal_get_client', 'portal_get_projects', 'portal_get_invoices', 'portal_get_content', 'portal_get_events', 'portal_get_branding']) {
      const { data } = await anon.rpc(fn, { p_token: bogusToken })
      assert((data?.length ?? 0) === 0, `${fn}(jeton inconnu) → aucune ligne`)
    }

    console.log('\n── (d) L\'écriture ne marche que sur les contenus du client du jeton ───────')

    // Jeton A tente d'écrire sur le contenu de B → doit échouer silencieusement (0 ligne)
    const { data: crossWrite } = await anon.rpc('portal_update_content', {
      p_token: tokenA, p_content_id: contentB.id,
      p_set_notes: true, p_client_notes: 'tentative illégitime depuis A', p_set_status: false, p_status: null,
    })
    assert((crossWrite?.length ?? 0) === 0, 'portal_update_content(tokenA, contenu de B) → aucune ligne mise à jour')

    const { data: bUnchanged } = await admin.from('content_pieces').select('client_notes').eq('id', contentB.id).single()
    assert(bUnchanged?.client_notes === 'note originale B', 'le contenu de B est resté inchangé après la tentative illégitime')

    // Jeton A écrit sur SON propre contenu → doit réussir
    const { data: ownWrite } = await anon.rpc('portal_update_content', {
      p_token: tokenA, p_content_id: contentA.id,
      p_set_notes: true, p_client_notes: 'note mise à jour par A', p_set_status: false, p_status: null,
    })
    assert(ownWrite?.[0]?.client_notes === 'note mise à jour par A', 'portal_update_content(tokenA, son propre contenu) → mise à jour réussie')

    // Statut hors whitelist → doit échouer (erreur, pas une mise à jour silencieuse)
    const { error: badStatusErr } = await anon.rpc('portal_update_content', {
      p_token: tokenA, p_content_id: contentA.id,
      p_set_notes: false, p_client_notes: null, p_set_status: true, p_status: 'publie',
    })
    assert(!!badStatusErr, "portal_update_content(statut='publie', hors whitelist) → rejeté")

    // Jeton A tente d'APPROUVER le contenu de B → doit échouer (0 ligne, statut de B inchangé)
    const { data: crossApprove } = await anon.rpc('portal_update_content', {
      p_token: tokenA, p_content_id: contentB.id,
      p_set_notes: false, p_client_notes: null, p_set_status: true, p_status: 'approuve',
    })
    assert((crossApprove?.length ?? 0) === 0, 'portal_update_content(tokenA, approuver le contenu de B) → aucune ligne mise à jour')

    const { data: bStatusUnchanged } = await admin.from('content_pieces').select('status').eq('id', contentB.id).single()
    assert(bStatusUnchanged?.status === 'pret', 'le statut du contenu de B est resté inchangé après la tentative illégitime')

    // Jeton B approuve SON PROPRE contenu → doit réussir
    const { data: ownApprove } = await anon.rpc('portal_update_content', {
      p_token: tokenB, p_content_id: contentB.id,
      p_set_notes: false, p_client_notes: null, p_set_status: true, p_status: 'approuve',
    })
    assert(ownApprove?.[0]?.status === 'approuve', 'portal_update_content(tokenB, approuver son propre contenu) → mise à jour réussie')

    // Jeton B refuse SON PROPRE contenu → doit réussir (statut repassé à refuse)
    const { data: ownRefuse } = await anon.rpc('portal_update_content', {
      p_token: tokenB, p_content_id: contentB.id,
      p_set_notes: false, p_client_notes: null, p_set_status: true, p_status: 'refuse',
    })
    assert(ownRefuse?.[0]?.status === 'refuse', 'portal_update_content(tokenB, refuser son propre contenu) → mise à jour réussie')

  } finally {
    console.log('\n── Nettoyage des fixtures ───────────────────────────────────────────────')
    await admin.from('content_pieces').delete().in('id', [contentA?.id, contentB?.id].filter(Boolean))
    await admin.from('clients').delete().in('id', [clientA.id, clientB.id])
    console.log('  fixtures supprimées')
  }

  console.log(failures === 0 ? '\n✅ Tous les tests passent.' : `\n❌ ${failures} échec(s).`)
  process.exit(failures === 0 ? 0 : 1)
}

main()

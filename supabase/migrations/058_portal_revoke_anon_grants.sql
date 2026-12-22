-- ══════════════════════════════════════════════════════════════════════════════
-- Migration 058 (ÉTAPE B — à coller SEULEMENT après avoir vérifié que le
-- code applicatif appelle bien les fonctions de 057 et que le portail
-- fonctionne à l'identique avec ce nouveau code) : retire les policies et
-- grants anon larges remplacés par ces fonctions.
-- ══════════════════════════════════════════════════════════════════════════════
-- Après cette migration, anon n'a plus AUCUN privilège de table sur
-- clients/projects/invoices/content_pieces/calendar_events/organizations/
-- invitations — seules les fonctions SECURITY DEFINER de la migration 057
-- (portal_get_*, portal_update_content, get_invitation_by_code) restent
-- exécutables par anon, chacune filtrant déjà par jeton/code exact.
--
-- Trouvaille additionnelle (au-delà du périmètre anon) : la policy
-- "invitations: public read active" (migration 009) n'a JAMAIS eu de
-- clause "to" — en Postgres, une policy sans "to" s'applique à TOUS les
-- rôles, y compris "authenticated". Un membre authentifié de N'IMPORTE
-- QUELLE organisation pouvait donc déjà lister le "code" de n'importe
-- quelle invitation active d'une AUTRE organisation (pas seulement anon).
-- Cette migration retire aussi cette policy — plus aucun accès aux
-- invitations d'une autre org, ni pour anon ni pour authenticated ; l'accès
-- légitime continue de passer par "invitations: owner manages" (scopé à sa
-- propre org) ou par get_invitation_by_code() (scopé au code demandé).
-- ══════════════════════════════════════════════════════════════════════════════

begin;

-- ── clients ──────────────────────────────────────────────────────────────────
drop policy if exists "portal public read clients" on public.clients;
revoke all on public.clients from anon;

-- ── projects ─────────────────────────────────────────────────────────────────
drop policy if exists "portal public read projects" on public.projects;
revoke all on public.projects from anon;

-- ── invoices ─────────────────────────────────────────────────────────────────
drop policy if exists "portal public read invoices" on public.invoices;
revoke all on public.invoices from anon;

-- ── content_pieces ───────────────────────────────────────────────────────────
drop policy if exists "portal public read content"  on public.content_pieces;
drop policy if exists "portal client update notes"   on public.content_pieces;
revoke all on public.content_pieces from anon;

-- ── calendar_events ──────────────────────────────────────────────────────────
drop policy if exists "portal public read calendar events" on public.calendar_events;
revoke all on public.calendar_events from anon;

-- ── organizations ────────────────────────────────────────────────────────────
drop policy if exists "org: anon read via portal"     on public.organizations;
drop policy if exists "org: anon read via invitation" on public.organizations;
revoke all on public.organizations from anon;

-- ── invitations ──────────────────────────────────────────────────────────────
drop policy if exists "invitations: public read by code" on public.invitations;
drop policy if exists "invitations: public read active"  on public.invitations; -- universelle (009) — retirée aussi pour authenticated, cf. en-tête
revoke all on public.invitations from anon;

-- ── Fonctions devenues mortes (plus aucune policy ne les appelle) ───────────
drop function if exists public.org_owner_ids_for_portal();
drop function if exists public.org_ids_for_active_invitations();

commit;

-- ── Vérification ──────────────────────────────────────────────────────────────
-- Ne doit plus rien lister pour grantee = 'anon' sur ces 7 tables.
select table_name, grantee, privilege_type
from information_schema.table_privileges
where table_schema = 'public'
  and table_name in ('clients', 'projects', 'invoices', 'content_pieces', 'calendar_events', 'organizations', 'invitations')
  and grantee = 'anon';

-- Ne doit plus lister aucune policy "to {anon}" ni de policy universelle
-- (roles = '{public}') sur ces tables.
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('clients', 'projects', 'invoices', 'content_pieces', 'calendar_events', 'organizations', 'invitations')
order by tablename, policyname;

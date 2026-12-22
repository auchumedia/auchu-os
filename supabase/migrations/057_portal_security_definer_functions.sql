-- ══════════════════════════════════════════════════════════════════════════════
-- Migration 057 (ÉTAPE A — additive) : fonctions SECURITY DEFINER pour le
-- portail client et les invitations, paramétrées par jeton/code.
-- ══════════════════════════════════════════════════════════════════════════════
-- Constat (audit portail, décembre 2026) : les policies RLS "to anon"
-- posées par les migrations 003/004/010/014/015/016 autorisent la lecture
-- de N'IMPORTE QUEL client portail-activé (ou org ayant une invitation
-- active), pas seulement celui dont on possède le jeton/code précis — le
-- cloisonnement réel reposait entièrement sur le `.eq('portal_token', ...)`
-- ajouté par le code applicatif, jamais vérifié par Postgres lui-même.
-- Preuve empirique : avec la seule clé anon publique et SANS jeton, on peut
-- aujourd'hui lister les clients, organizations, content_pieces et
-- calendar_events de TOUS les clients portail actifs en une seule requête
-- REST, y compris leurs portal_token respectifs (grant table-level complet
-- sur clients, migration 010).
--
-- Cette migration ne retire RIEN — elle ajoute seulement les fonctions
-- ci-dessous, toutes SECURITY DEFINER, qui vérifient le jeton/code
-- EXACT à l'intérieur de la fonction avant de renvoyer quoi que ce soit, et
-- ne renvoient jamais que les colonnes réellement affichées au client
-- (jamais internal_notes, jamais le portal_token d'un autre client, jamais
-- les coordonnées personnelles du propriétaire de l'agence).
--
-- Déploiement en 2 temps (voir 058_portal_revoke_anon_grants.sql) :
--   A. Cette migration — les anciennes policies/grants anon restent actives,
--      donc AUCUN changement de comportement pour le portail en prod tant
--      que le code applicatif n'a pas été basculé sur ces fonctions.
--   B. Une fois le code déployé et vérifié, 058 retire les anciennes
--      policies/grants anon larges — le portail ne passe alors plus QUE par
--      ces fonctions.
-- ══════════════════════════════════════════════════════════════════════════════

begin;

-- ── 1. portal_get_client — résout un jeton → les champs affichés en-tête
--      du portail. Jamais : email, phone, internal_notes, portal_token,
--      user_id, industry, monthly_budget, brand_tone/notes, platforms,
--      liens sociaux, ajustements de livrables (aucun de ces champs n'est
--      rendu par src/app/portail/[token]/page.tsx). ───────────────────────
create or replace function public.portal_get_client(p_token text)
returns table (
  id                       uuid,
  name                     text,
  company                  text,
  logo_url                 text,
  brand_primary            text,
  brand_secondary          text,
  deliverables_short_form  integer,
  deliverables_long_form   integer
)
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select c.id, c.name, c.company, c.logo_url, c.brand_primary, c.brand_secondary,
         c.deliverables_short_form, c.deliverables_long_form
  from public.clients c
  where c.portal_token = p_token and c.portal_enabled = true
$$;

-- ── 2. portal_get_projects ──────────────────────────────────────────────────
create or replace function public.portal_get_projects(p_token text)
returns table (
  id       uuid,
  title    text,
  status   text,
  priority text,
  deadline date
)
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select p.id, p.title, p.status, p.priority, p.deadline
  from public.projects p
  where p.client_id = (
    select c.id from public.clients c
    where c.portal_token = p_token and c.portal_enabled = true
  )
  and p.status <> 'annule'
  order by p.created_at desc
$$;

-- ── 3. portal_get_invoices ──────────────────────────────────────────────────
create or replace function public.portal_get_invoices(p_token text)
returns table (
  id             uuid,
  invoice_number text,
  status         text,
  subtotal       numeric,
  total          numeric,
  due_date       date,
  paid_at        timestamptz,
  created_at     timestamptz
)
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select i.id, i.invoice_number, i.status, i.subtotal, i.total, i.due_date, i.paid_at, i.created_at
  from public.invoices i
  where i.client_id = (
    select c.id from public.clients c
    where c.portal_token = p_token and c.portal_enabled = true
  )
  order by i.created_at desc
  limit 10
$$;

-- ── 4. portal_get_content — mêmes colonnes qu'avant (046), jamais
--      internal_notes/assigned_to. ──────────────────────────────────────────
create or replace function public.portal_get_content(p_token text)
returns table (
  id             uuid,
  client_id      uuid,
  user_id        uuid,
  project_id     uuid,
  title          text,
  type           text,
  platform       text,
  status         text,
  body           text,
  description    text,
  script         text,
  client_notes   text,
  reference_links jsonb,
  position       integer,
  scheduled_at   timestamptz,
  month_target   date,
  published_at   timestamptz,
  ai_generated   boolean,
  created_at     timestamptz,
  updated_at     timestamptz
)
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select cp.id, cp.client_id, cp.user_id, cp.project_id, cp.title, cp.type, cp.platform, cp.status,
         cp.body, cp.description, cp.script, cp.client_notes, cp.reference_links, cp.position,
         cp.scheduled_at, cp.month_target, cp.published_at, cp.ai_generated, cp.created_at, cp.updated_at
  from public.content_pieces cp
  where cp.client_id = (
    select c.id from public.clients c
    where c.portal_token = p_token and c.portal_enabled = true
  )
  order by cp.position asc, cp.created_at desc
$$;

-- ── 5. portal_get_events — seules id/type/title/date sont affichées par
--      PortalContent.tsx (jamais location/participants/notes/user_id). ─────
create or replace function public.portal_get_events(p_token text)
returns table (
  id    uuid,
  type  text,
  title text,
  date  date
)
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select e.id, e.type, e.title, e.date
  from public.calendar_events e
  where e.client_id = (
    select c.id from public.clients c
    where c.portal_token = p_token and c.portal_enabled = true
  )
  order by e.date asc
$$;

-- ── 6. portal_get_branding — seuls les champs de marque affichés dans le
--      hero/footer du portail. Jamais email/phone/adresse du propriétaire
--      (présents sur organizations mais jamais rendus par page.tsx — email
--      était sélectionné par l'ancienne requête sans jamais être affiché). ──
create or replace function public.portal_get_branding(p_token text)
returns table (
  name            text,
  logo_url        text,
  primary_color   text,
  secondary_color text,
  website         text
)
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select o.name, o.logo_url, o.primary_color, o.secondary_color, o.website
  from public.organizations o
  where o.owner_id = (
    select c.user_id from public.clients c
    where c.portal_token = p_token and c.portal_enabled = true
  )
$$;

-- ── 7. portal_update_content — seule écriture permise au portail : notes
--      du client et/ou statut approuve/refuse, sur UN contenu qui
--      appartient bien au client du jeton. La vérification du statut
--      autorisé est faite ICI, pas seulement côté route API. ──────────────
create or replace function public.portal_update_content(
  p_token         text,
  p_content_id    uuid,
  p_set_notes     boolean default false,
  p_client_notes  text    default null,
  p_set_status    boolean default false,
  p_status        text    default null
)
returns table (
  id             uuid,
  client_id      uuid,
  user_id        uuid,
  project_id     uuid,
  title          text,
  type           text,
  platform       text,
  status         text,
  body           text,
  description    text,
  script         text,
  client_notes   text,
  reference_links jsonb,
  position       integer,
  scheduled_at   timestamptz,
  month_target   date,
  published_at   timestamptz,
  ai_generated   boolean,
  created_at     timestamptz,
  updated_at     timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_client_id uuid;
begin
  select c.id into v_client_id
  from public.clients c
  where c.portal_token = p_token and c.portal_enabled = true;

  -- Jeton invalide/désactivé — ensemble vide, jamais d'erreur qui
  -- distinguerait "jeton inconnu" de "contenu inconnu" (pas d'oracle).
  if v_client_id is null then
    return;
  end if;

  if not p_set_notes and not p_set_status then
    return query
    select cp.id, cp.client_id, cp.user_id, cp.project_id, cp.title, cp.type, cp.platform, cp.status,
           cp.body, cp.description, cp.script, cp.client_notes, cp.reference_links, cp.position,
           cp.scheduled_at, cp.month_target, cp.published_at, cp.ai_generated, cp.created_at, cp.updated_at
    from public.content_pieces cp
    where cp.id = p_content_id and cp.client_id = v_client_id;
    return;
  end if;

  -- Seuls ces deux statuts sont accessibles au client du portail — mêmes
  -- valeurs que le whitelist actuel de /api/portail/[token]/contenu/[id]
  -- (PortalContent.tsx n'offre que "Approuver"/"Refuser" comme actions).
  if p_set_status and (p_status is null or p_status not in ('approuve', 'refuse')) then
    raise exception 'statut non autorisé pour le portail client' using errcode = '22023';
  end if;

  update public.content_pieces cp
  set
    client_notes = case when p_set_notes  then p_client_notes else cp.client_notes end,
    status       = case when p_set_status then p_status       else cp.status       end
  where cp.id = p_content_id and cp.client_id = v_client_id;

  return query
  select cp.id, cp.client_id, cp.user_id, cp.project_id, cp.title, cp.type, cp.platform, cp.status,
         cp.body, cp.description, cp.script, cp.client_notes, cp.reference_links, cp.position,
         cp.scheduled_at, cp.month_target, cp.published_at, cp.ai_generated, cp.created_at, cp.updated_at
  from public.content_pieces cp
  where cp.id = p_content_id and cp.client_id = v_client_id;
end;
$$;

-- ── 8. get_invitation_by_code — remplace la lecture anon directe
--      d'"invitations" (015) + la lecture anon d'"organizations" via
--      "org: anon read via invitation" (016). Ne renvoie jamais que le code
--      demandé, jamais le roster d'invitations actives au complet. ────────
create or replace function public.get_invitation_by_code(p_code text)
returns table (
  id            uuid,
  code          text,
  role          text,
  expires_at    timestamptz,
  org_id        uuid,
  team_id       uuid,
  invited_name  text,
  invited_email text,
  org_name      text
)
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select i.id, i.code, i.role, i.expires_at, i.org_id, i.team_id, i.invited_name, i.invited_email, o.name
  from public.invitations i
  join public.organizations o on o.id = i.org_id
  where i.code = upper(trim(p_code))
    and i.used_at is null
    and i.expires_at > now()
$$;

-- ── 9. Verrouillage des privilèges d'exécution ──────────────────────────────
-- REVOKE PUBLIC d'abord (comportement par défaut Postgres à la création
-- d'une fonction : EXECUTE est accordé à PUBLIC, donc à anon ET authenticated
-- sans distinction si on ne le retire pas explicitement), puis GRANT ciblé.

revoke execute on function public.portal_get_client(text)                                  from public;
revoke execute on function public.portal_get_projects(text)                                 from public;
revoke execute on function public.portal_get_invoices(text)                                 from public;
revoke execute on function public.portal_get_content(text)                                  from public;
revoke execute on function public.portal_get_events(text)                                    from public;
revoke execute on function public.portal_get_branding(text)                                  from public;
revoke execute on function public.portal_update_content(text, uuid, boolean, text, boolean, text) from public;
revoke execute on function public.get_invitation_by_code(text)                               from public;

-- Portail client : exécuté exclusivement en tant qu'anon (pages/routes sous
-- src/app/portail/, src/lib/supabase/anon.ts — jamais de session).
grant execute on function public.portal_get_client(text)                                  to anon;
grant execute on function public.portal_get_projects(text)                                 to anon;
grant execute on function public.portal_get_invoices(text)                                 to anon;
grant execute on function public.portal_get_content(text)                                  to anon;
grant execute on function public.portal_get_events(text)                                    to anon;
grant execute on function public.portal_get_branding(text)                                  to anon;
grant execute on function public.portal_update_content(text, uuid, boolean, text, boolean, text) to anon;

-- Invitations : lu par /invite/[code] (anon, pas encore de session) ET par
-- /api/invitations/join (authenticated, pas encore membre de l'org cible —
-- "org: member read" ne matcherait pas encore pour lui).
grant execute on function public.get_invitation_by_code(text) to anon, authenticated;

commit;

-- ── Vérification ──────────────────────────────────────────────────────────────
select routine_name, security_type
from information_schema.routines
where routine_schema = 'public'
  and routine_name in (
    'portal_get_client', 'portal_get_projects', 'portal_get_invoices',
    'portal_get_content', 'portal_get_events', 'portal_get_branding',
    'portal_update_content', 'get_invitation_by_code'
  )
order by routine_name;

select routine_name, grantee, privilege_type
from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name in (
    'portal_get_client', 'portal_get_projects', 'portal_get_invoices',
    'portal_get_content', 'portal_get_events', 'portal_get_branding',
    'portal_update_content', 'get_invitation_by_code'
  )
order by routine_name, grantee;

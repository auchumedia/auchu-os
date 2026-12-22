-- ══════════════════════════════════════════════════════════════════════════════
-- Migration 059 (additive, réversible) : base des espaces de travail
-- (workspaces) — AuchuMedia / Betrics / Perso pour le fondateur.
-- ══════════════════════════════════════════════════════════════════════════════
-- Ne touche AUCUNE table ni policy existante. N'affecte en rien le
-- fonctionnement actuel d'AuchuMedia : tout le reste de l'app continue de
-- lire/écrire exactement comme avant (user_id = dataOwnerId), workspaces/
-- workspace_members sont un nouveau système purement additif, pas encore
-- lu ni écrit par aucune route existante.
--
-- Modèle : un "workspace" appartient à un owner (owner_id, même convention
-- que organizations.owner_id) ; workspace_members donne accès à d'autres
-- personnes plus tard (pas utilisé pour l'instant — seul le fondateur a des
-- lignes ici). Suit le même pattern anti-récursion RLS que organizations/
-- org_members (migrations 009/021) : deux fonctions SECURITY DEFINER,
-- my_workspace_ids() et my_owned_workspace_ids(), pour qu'aucune policy ne
-- déclenche une évaluation circulaire entre les deux tables.
-- ══════════════════════════════════════════════════════════════════════════════

begin;

-- ── 1. Tables ──────────────────────────────────────────────────────────────

create table if not exists public.workspaces (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid references auth.users(id) on delete cascade not null,
  name       text not null,
  slug       text not null unique,
  logo_url   text,
  kind       text not null check (kind in ('agency', 'product', 'personal')),
  created_at timestamptz not null default now()
);

create index if not exists workspaces_owner_id_idx on public.workspaces(owner_id);

create table if not exists public.workspace_members (
  workspace_id uuid references public.workspaces(id) on delete cascade not null,
  user_id      uuid references auth.users(id) on delete cascade not null,
  role_preset  text not null default 'owner',
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index if not exists workspace_members_user_id_idx on public.workspace_members(user_id);

alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;

-- ── 2. Fonctions SECURITY DEFINER (même pattern que my_org_ids()/
--      my_org_owner_ids(), migration 009) — évite toute récursion RLS entre
--      workspaces et workspace_members. ────────────────────────────────────

create or replace function public.my_workspace_ids()
returns setof uuid
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select workspace_id from public.workspace_members where user_id = auth.uid()
$$;

create or replace function public.my_owned_workspace_ids()
returns setof uuid
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select id from public.workspaces where owner_id = auth.uid()
$$;

revoke execute on function public.my_workspace_ids()       from public;
revoke execute on function public.my_owned_workspace_ids() from public;
grant  execute on function public.my_workspace_ids()       to authenticated;
grant  execute on function public.my_owned_workspace_ids() to authenticated;

-- ── 3. Policies — aucun accès anon. ──────────────────────────────────────────

-- workspaces : le owner voit/modifie tout ce qu'il possède (colonne directe,
-- aucune sous-requête — zéro risque de récursion) ; un membre lit les
-- espaces où il a une ligne workspace_members (via la fonction, donc sans
-- jamais réévaluer les policies de workspace_members).
create policy "workspaces: owner all"
  on public.workspaces for all to authenticated
  using      (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy "workspaces: member read"
  on public.workspaces for select to authenticated
  using (id in (select public.my_workspace_ids()));

-- workspace_members : chacun lit sa propre ligne (colonne directe) ; le
-- owner gère les lignes des espaces qu'il possède (via la fonction, donc
-- sans jamais réévaluer les policies de workspaces).
create policy "workspace_members: own row read"
  on public.workspace_members for select to authenticated
  using (user_id = auth.uid());

create policy "workspace_members: owner manages"
  on public.workspace_members for all to authenticated
  using      (workspace_id in (select public.my_owned_workspace_ids()))
  with check (workspace_id in (select public.my_owned_workspace_ids()));

-- ── 4. Backfill idempotent — AuchuMedia / Betrics / Perso pour le fondateur ──
-- on conflict (slug) do nothing : relancer cette migration ne duplique rien.
-- Si le compte n'existe pas (ex. base de test vierge), ce bloc ne fait rien
-- plutôt que d'échouer — jamais d'erreur bloquante sur un backfill de donnée.

do $$
declare
  v_founder_id uuid;
  v_auchumedia_id uuid;
  v_betrics_id    uuid;
  v_perso_id      uuid;
begin
  select id into v_founder_id from auth.users where email = 'raphael@auchumedia.com';

  if v_founder_id is null then
    raise notice '059_workspaces_base: raphael@auchumedia.com introuvable — backfill ignoré (pas une erreur)';
  else
    insert into public.workspaces (owner_id, name, slug, logo_url, kind)
    values (v_founder_id, 'AuchuMedia', 'auchumedia', null, 'agency')
    on conflict (slug) do nothing;

    insert into public.workspaces (owner_id, name, slug, logo_url, kind)
    values (v_founder_id, 'Betrics', 'betrics', '/workspaces/betrics.png', 'product')
    on conflict (slug) do nothing;

    insert into public.workspaces (owner_id, name, slug, logo_url, kind)
    values (v_founder_id, 'Perso', 'perso', null, 'personal')
    on conflict (slug) do nothing;

    select id into v_auchumedia_id from public.workspaces where slug = 'auchumedia';
    select id into v_betrics_id    from public.workspaces where slug = 'betrics';
    select id into v_perso_id      from public.workspaces where slug = 'perso';

    insert into public.workspace_members (workspace_id, user_id, role_preset)
    values
      (v_auchumedia_id, v_founder_id, 'owner'),
      (v_betrics_id,    v_founder_id, 'owner'),
      (v_perso_id,      v_founder_id, 'owner')
    on conflict (workspace_id, user_id) do nothing;

    raise notice '059_workspaces_base: backfill ok — auchumedia=%, betrics=%, perso=%', v_auchumedia_id, v_betrics_id, v_perso_id;
  end if;
end $$;

commit;

-- ── Vérification ──────────────────────────────────────────────────────────────
select id, slug, name, kind, owner_id from public.workspaces order by created_at;
select workspace_id, user_id, role_preset from public.workspace_members order by created_at;

-- ══════════════════════════════════════════════════════════════════════════════
-- ROLLBACK (à coller séparément si besoin de revenir en arrière — n'affecte
-- aucune autre table, puisque rien d'existant ne référence encore workspaces) :
--
-- begin;
-- drop policy if exists "workspace_members: owner manages"  on public.workspace_members;
-- drop policy if exists "workspace_members: own row read"   on public.workspace_members;
-- drop policy if exists "workspaces: member read"            on public.workspaces;
-- drop policy if exists "workspaces: owner all"              on public.workspaces;
-- drop function if exists public.my_owned_workspace_ids();
-- drop function if exists public.my_workspace_ids();
-- drop table if exists public.workspace_members;
-- drop table if exists public.workspaces;
-- commit;
-- ══════════════════════════════════════════════════════════════════════════════

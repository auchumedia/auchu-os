-- ══════════════════════════════════════════════════════════════════════════════
-- Migration 057 : Espaces de travail partagés — Betrics
--
-- Un « espace » (workspaces) appartient au propriétaire du compte. Il peut y
-- inviter des partenaires (workspace_members) qui n'ont accès QU'À cet espace :
-- aucune ligne org_members n'est créée pour eux, donc l'agence (clients,
-- finances, tâches de l'agence…) leur reste totalement invisible.
--
-- Toutes les données de l'espace portent workspace_id et sont protégées par
-- une seule règle RLS : public.is_workspace_member(workspace_id).
-- ══════════════════════════════════════════════════════════════════════════════

create table if not exists public.workspaces (
  id          uuid        primary key default gen_random_uuid(),
  owner_id    uuid        not null references auth.users(id) on delete cascade,
  slug        text        not null check (slug in ('betrics')),
  name        text        not null,
  logo_url    text,
  created_at  timestamptz not null default now(),
  unique (owner_id, slug)
);

create table if not exists public.workspace_members (
  workspace_id uuid        not null references public.workspaces(id) on delete cascade,
  user_id      uuid        not null references auth.users(id) on delete cascade,
  role         text        not null default 'partner' check (role in ('partner')),
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.workspace_invites (
  id            uuid        primary key default gen_random_uuid(),
  workspace_id  uuid        not null references public.workspaces(id) on delete cascade,
  code          text        not null unique,
  invited_email text,
  invited_name  text,
  created_by    uuid        not null references auth.users(id) on delete cascade,
  expires_at    timestamptz not null default (now() + interval '14 days'),
  used_at       timestamptz,
  used_by       uuid        references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);

-- Membre = propriétaire de l'espace OU partenaire invité.
-- SECURITY DEFINER : évite la récursion RLS entre workspaces et members.
create or replace function public.is_workspace_member(ws uuid)
returns boolean
language sql security definer stable set search_path = public
as $$
  select exists (select 1 from public.workspaces w where w.id = ws and w.owner_id = auth.uid())
      or exists (select 1 from public.workspace_members m where m.workspace_id = ws and m.user_id = auth.uid())
$$;

create or replace function public.is_workspace_owner(ws uuid)
returns boolean
language sql security definer stable set search_path = public
as $$
  select exists (select 1 from public.workspaces w where w.id = ws and w.owner_id = auth.uid())
$$;

alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;

drop policy if exists "workspaces: members read" on public.workspaces;
create policy "workspaces: members read" on public.workspaces
  for select to authenticated using (public.is_workspace_member(id));

drop policy if exists "workspaces: owner write" on public.workspaces;
create policy "workspaces: owner write" on public.workspaces
  for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "workspace_members: members read" on public.workspace_members;
create policy "workspace_members: members read" on public.workspace_members
  for select to authenticated using (public.is_workspace_member(workspace_id));

-- Seul le propriétaire retire un partenaire ; l'ajout passe par l'API
-- d'invitation (client service_role, après validation du code).
drop policy if exists "workspace_members: owner delete" on public.workspace_members;
create policy "workspace_members: owner delete" on public.workspace_members
  for delete to authenticated using (public.is_workspace_owner(workspace_id));

drop policy if exists "workspace_invites: owner manage" on public.workspace_invites;
create policy "workspace_invites: owner manage" on public.workspace_invites
  for all to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));

-- ── Données de l'espace ───────────────────────────────────────────────────────

-- Feuille de route : phases jusqu'au lancement (Dev, Bêta, Lancement…)
create table if not exists public.ws_phases (
  id           uuid        primary key default gen_random_uuid(),
  workspace_id uuid        not null references public.workspaces(id) on delete cascade,
  title        text        not null,
  description  text,
  status       text        not null default 'a_venir' check (status in ('a_venir', 'en_cours', 'termine')),
  start_date   date,
  end_date     date,
  position     int         not null default 0,
  created_by   uuid        references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

-- Idées de fonctionnalités pour l'app
create table if not exists public.ws_ideas (
  id           uuid        primary key default gen_random_uuid(),
  workspace_id uuid        not null references public.workspaces(id) on delete cascade,
  title        text        not null,
  description  text,
  status       text        not null default 'idee' check (status in ('idee', 'retenue', 'en_dev', 'livree', 'rejetee')),
  priority     text        not null default 'moyenne' check (priority in ('basse', 'moyenne', 'haute')),
  phase_id     uuid        references public.ws_phases(id) on delete set null,
  created_by   uuid        references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

-- Idées de contenu pour promouvoir l'app
create table if not exists public.ws_content (
  id           uuid        primary key default gen_random_uuid(),
  workspace_id uuid        not null references public.workspaces(id) on delete cascade,
  title        text        not null,
  description  text,
  format       text        not null default 'reel' check (format in ('reel', 'story', 'carrousel', 'vlog', 'post')),
  status       text        not null default 'idee' check (status in ('idee', 'planifie', 'tourne', 'monte', 'publie')),
  planned_date date,
  created_by   uuid        references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

-- Tâches partagées entre le propriétaire et ses partenaires
create table if not exists public.ws_tasks (
  id           uuid        primary key default gen_random_uuid(),
  workspace_id uuid        not null references public.workspaces(id) on delete cascade,
  title        text        not null,
  status       text        not null default 'a_faire' check (status in ('a_faire', 'en_cours', 'termine')),
  assigned_to  uuid        references auth.users(id) on delete set null,
  due_date     date,
  phase_id     uuid        references public.ws_phases(id) on delete set null,
  created_by   uuid        references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

-- Objectifs court / moyen / long terme
create table if not exists public.ws_goals (
  id            uuid        primary key default gen_random_uuid(),
  workspace_id  uuid        not null references public.workspaces(id) on delete cascade,
  title         text        not null,
  horizon       text        not null default 'court' check (horizon in ('court', 'moyen', 'long')),
  target_value  numeric,
  current_value numeric     not null default 0,
  unit          text,
  due_date      date,
  done          boolean     not null default false,
  created_by    uuid        references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);

-- Statistiques Instagram / liste d'attente, saisies à la main (une ligne par date)
create table if not exists public.ws_metrics (
  id           uuid        primary key default gen_random_uuid(),
  workspace_id uuid        not null references public.workspaces(id) on delete cascade,
  entry_date   date        not null,
  followers    int,
  reach        int,
  views        int,
  waitlist     int,
  notes        text,
  created_by   uuid        references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (workspace_id, entry_date)
);

do $$
declare t text;
begin
  foreach t in array array['ws_phases', 'ws_ideas', 'ws_content', 'ws_tasks', 'ws_goals', 'ws_metrics'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: workspace members" on public.%I', t, t);
    execute format(
      'create policy "%s: workspace members" on public.%I for all to authenticated
         using (public.is_workspace_member(workspace_id))
         with check (public.is_workspace_member(workspace_id))', t, t);
    execute format('create index if not exists %I on public.%I (workspace_id)', t || '_workspace_idx', t);
  end loop;
end $$;

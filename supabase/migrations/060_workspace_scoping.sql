-- ══════════════════════════════════════════════════════════════════════════════
-- Migration 060 (additive, réversible) : workspace_id sur les tables
-- "modulaires" (tâches, calendrier, finances, notes) + table workspace_goals.
-- ══════════════════════════════════════════════════════════════════════════════
-- AUCUNE policy RLS existante n'est modifiée ou supprimée dans cette
-- migration — l'accès reste entièrement basé sur user_id/dataOwnerId comme
-- aujourd'hui. workspace_id est un simple filtre applicatif (UI), jamais une
-- frontière de sécurité : toutes les lignes d'une même agence restent
-- lisibles/écrivables par les mêmes personnes qu'avant, juste regroupées
-- différemment dans l'interface.
--
-- Tables concernées (sur inspection du schéma réel) :
--   - tasks             (034_tasks_schema.sql)
--   - calendar_events   (004_content_calendar.sql)
--   - finance_revenues  (047_finance_entries.sql, renommée depuis "revenues")
--   - finance_expenses  (047_finance_entries.sql, renommée depuis "expenses")
--   - user_notes        (020_user_notes.sql)
--
-- Tables délibérément PAS touchées (agency-only, jamais utilisées par
-- Betrics/Perso) : clients, projects, content_pieces, invoices,
-- client_insights, client_monthly_quotas, client_documents,
-- client_platform_access, quickbooks_connections — toutes rattachées à un
-- "client" (contact agence) ou à la facturation QuickBooks, concepts qui
-- n'existent pas hors d'AuchuMedia.
--
-- ⚠️ Cas particulier user_notes : sa clé primaire est "user_id" SEUL (une
-- ligne par personne, cf. 020_user_notes.sql — bloc-notes perso, pas par
-- espace). Ajouter une colonne workspace_id NULLABLE ici (comme demandé)
-- n'en fait PAS un bloc-notes distinct par espace : il n'y aura toujours
-- qu'UNE seule ligne par utilisateur, cette colonne ne fait qu'indiquer à
-- quel espace cette ligne unique est actuellement associée. Donner une
-- vraie note indépendante par espace demanderait d'élargir la clé primaire
-- à (user_id, workspace_id) — un changement structurel plus risqué,
-- délibérément PAS fait ici (hors du périmètre "ajoute une colonne
-- nullable" de cette étape). Voir la note de livraison associée.
-- ══════════════════════════════════════════════════════════════════════════════

begin;

-- ── 1. Colonnes workspace_id (nullable, sans défaut — aucun changement de
--      comportement tant que rien ne les lit/écrit) ─────────────────────────

alter table public.tasks
  add column if not exists workspace_id uuid references public.workspaces(id) on delete set null;

alter table public.calendar_events
  add column if not exists workspace_id uuid references public.workspaces(id) on delete set null;

alter table public.finance_revenues
  add column if not exists workspace_id uuid references public.workspaces(id) on delete set null;

alter table public.finance_expenses
  add column if not exists workspace_id uuid references public.workspaces(id) on delete set null;

alter table public.user_notes
  add column if not exists workspace_id uuid references public.workspaces(id) on delete set null;

create index if not exists tasks_workspace_id_idx            on public.tasks(workspace_id);
create index if not exists calendar_events_workspace_id_idx  on public.calendar_events(workspace_id);
create index if not exists finance_revenues_workspace_id_idx on public.finance_revenues(workspace_id);
create index if not exists finance_expenses_workspace_id_idx on public.finance_expenses(workspace_id);
create index if not exists user_notes_workspace_id_idx       on public.user_notes(workspace_id);

-- ── 2. Backfill — toutes les lignes existantes → workspace AuchuMedia ───────
-- (créé par 059 ; si absent — ex. 059 pas encore appliquée ou base de test
-- sans le fondateur — ce bloc ne fait rien, jamais d'erreur bloquante).

do $$
declare
  v_auchumedia_id uuid;
begin
  select id into v_auchumedia_id from public.workspaces where slug = 'auchumedia';

  if v_auchumedia_id is null then
    raise notice '060_workspace_scoping: workspace "auchumedia" introuvable — backfill ignoré (appliquer 059 d''abord)';
  else
    update public.tasks            set workspace_id = v_auchumedia_id where workspace_id is null;
    update public.calendar_events  set workspace_id = v_auchumedia_id where workspace_id is null;
    update public.finance_revenues set workspace_id = v_auchumedia_id where workspace_id is null;
    update public.finance_expenses set workspace_id = v_auchumedia_id where workspace_id is null;
    update public.user_notes       set workspace_id = v_auchumedia_id where workspace_id is null;

    raise notice '060_workspace_scoping: backfill terminé vers le workspace %', v_auchumedia_id;
  end if;
end $$;

-- ── 3. workspace_goals — objectif de revenu par espace (Betrics/Perso) ──────
-- Nouvelle table, owner-only (même pattern que client_insights/quotas :
-- using/with check sur une colonne directe, aucune sous-requête croisée).

create table if not exists public.workspace_goals (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid references public.workspaces(id) on delete cascade not null,
  user_id       uuid references auth.users(id) on delete cascade not null,
  title         text not null,
  target_amount numeric(10,2) not null check (target_amount >= 0),
  period        text not null default 'month' check (period in ('month', 'year')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists workspace_goals_workspace_id_idx on public.workspace_goals(workspace_id);

alter table public.workspace_goals enable row level security;

drop trigger if exists workspace_goals_updated_at on public.workspace_goals;
create trigger workspace_goals_updated_at
  before update on public.workspace_goals
  for each row execute procedure public.handle_updated_at();

create policy "workspace_goals: owner all"
  on public.workspace_goals for all to authenticated
  using      (user_id = auth.uid())
  with check (user_id = auth.uid());

commit;

-- ── Vérification ──────────────────────────────────────────────────────────────
select 'tasks' as table_name, count(*) filter (where workspace_id is null) as sans_workspace, count(*) as total from public.tasks
union all
select 'calendar_events', count(*) filter (where workspace_id is null), count(*) from public.calendar_events
union all
select 'finance_revenues', count(*) filter (where workspace_id is null), count(*) from public.finance_revenues
union all
select 'finance_expenses', count(*) filter (where workspace_id is null), count(*) from public.finance_expenses
union all
select 'user_notes', count(*) filter (where workspace_id is null), count(*) from public.user_notes;

select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public' and tablename = 'workspace_goals'
order by policyname;

-- ══════════════════════════════════════════════════════════════════════════════
-- ROLLBACK (à coller séparément si besoin de revenir en arrière) :
--
-- begin;
-- drop policy if exists "workspace_goals: owner all" on public.workspace_goals;
-- drop table if exists public.workspace_goals;
-- alter table public.user_notes       drop column if exists workspace_id;
-- alter table public.finance_expenses drop column if exists workspace_id;
-- alter table public.finance_revenues drop column if exists workspace_id;
-- alter table public.calendar_events  drop column if exists workspace_id;
-- alter table public.tasks            drop column if exists workspace_id;
-- commit;
-- ══════════════════════════════════════════════════════════════════════════════

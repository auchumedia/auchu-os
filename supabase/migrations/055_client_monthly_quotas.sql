-- ══════════════════════════════════════════════════════════════════════════════
-- Migration 055 : Quota mensuel par client (override / pause) — table dédiée
-- ══════════════════════════════════════════════════════════════════════════════
-- Permet de fixer, pour UN mois précis d'un client, un quota short/long
-- différent du défaut (clients.deliverables_short_form/long_form). Un
-- override à 0 = pause (ex. client en pause en décembre) : le mois ne
-- génère aucun nouveau dû, mais le retard déjà accumulé reste dû (cf.
-- src/lib/deliverables.ts). L'absence de ligne pour un mois = pas
-- d'override, le défaut du client s'applique.
--
-- short_quota/long_quota sont NULLABLES et indépendants : null = pas
-- d'override pour CE type ce mois-là (hérite du défaut), une valeur
-- (y compris 0) = override explicite. Même convention "null = non saisi"
-- que client_insights (migration 054) — on ne force jamais une valeur par
-- défaut qui fausserait le calcul.
--
-- Accès : copie exacte du pattern client_insights (migration 054) — owner,
-- director et stratège (scopé à son équipe via team_clients) en lecture ET
-- écriture ; monteur n'a NI lecture NI écriture (aucune policy ne le
-- mentionne, refus par défaut) ; aucun grant anon (donnée strictement
-- interne à l'agence).
--
-- user_id = toujours l'id du propriétaire de l'org (= dataOwnerId côté
-- application), jamais l'id du membre qui saisit — même convention que
-- toutes les autres tables de données.
-- ══════════════════════════════════════════════════════════════════════════════

begin;

create table public.client_monthly_quotas (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users(id) on delete cascade not null,
  client_id   uuid references public.clients(id) on delete cascade not null,
  month       date not null, -- toujours le 1er du mois

  short_quota integer check (short_quota is null or short_quota >= 0),
  long_quota  integer check (long_quota  is null or long_quota  >= 0),
  note        text,

  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint client_monthly_quotas_unique_month unique (client_id, month)
);

create index client_monthly_quotas_user_month_idx on public.client_monthly_quotas (user_id, month);
create index client_monthly_quotas_client_idx     on public.client_monthly_quotas (client_id);

alter table public.client_monthly_quotas enable row level security;

drop trigger if exists client_monthly_quotas_updated_at on public.client_monthly_quotas;
create trigger client_monthly_quotas_updated_at
  before update on public.client_monthly_quotas
  for each row execute procedure public.handle_updated_at();

-- ── RLS ──────────────────────────────────────────────────────────────────────

create policy "client_monthly_quotas: owner all"
  on public.client_monthly_quotas for all to authenticated
  using  (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "client_monthly_quotas: director all"
  on public.client_monthly_quotas for all to authenticated
  using (
    public.my_org_role() = 'director'
    and user_id in (select public.my_org_owner_ids())
  )
  with check (
    public.my_org_role() = 'director'
    and user_id in (select public.my_org_owner_ids())
  );

create policy "client_monthly_quotas: stratege team all"
  on public.client_monthly_quotas for all to authenticated
  using (
    public.my_org_role() = 'stratege'
    and user_id in (select public.my_org_owner_ids())
    and client_id in (select client_id from public.team_clients where team_id = public.my_team_id())
  )
  with check (
    public.my_org_role() = 'stratege'
    and user_id in (select public.my_org_owner_ids())
    and client_id in (select client_id from public.team_clients where team_id = public.my_team_id())
  );

-- Aucune policy pour "monteur" (ni lecture, ni écriture — refus par défaut)
-- et aucun "grant ... to anon" — volontairement, cf. en-tête.

commit;

-- ── Vérification ──────────────────────────────────────────────────────────────
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public' and tablename = 'client_monthly_quotas'
order by policyname;

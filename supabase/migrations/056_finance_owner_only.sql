-- ══════════════════════════════════════════════════════════════════════════════
-- Migration 056 : Finances (revenus/dépenses) — restreint à owner uniquement
-- ══════════════════════════════════════════════════════════════════════════════
-- Décision produit : les données financières de l'agence (revenus,
-- dépenses, et par extension le statut/la synchro QuickBooks) ne doivent
-- être visibles que par le fondateur (rôle owner), jamais par director,
-- stratege ou monteur.
--
-- La migration 047 avait donné à director un accès complet (select/insert/
-- update/delete) sur finance_revenues et finance_expenses via
-- my_org_role() = 'director'. Cette migration retire ces 8 policies (4 par
-- table) et ne laisse que "... : owner all" (déjà posée en 047,
-- auth.uid() = user_id) — stratege et monteur n'avaient déjà aucune policy
-- ici, donc aucun changement pour eux.
--
-- quickbooks_connections n'a plus AUCUNE policy authenticated depuis la
-- migration 049 (service_role uniquement, accédée depuis le serveur après
-- vérification du rôle côté application) — rien à changer sur cette table.
--
-- Côté application, le gate unique est canViewFinance() (src/lib/roles.ts),
-- déjà mis à jour pour ne plus inclure 'director' — cette migration aligne
-- la RLS sur ce même périmètre (défense en profondeur : même un bug
-- applicatif ne pourrait pas exposer ces tables à director).
-- ══════════════════════════════════════════════════════════════════════════════

begin;

-- ── finance_revenues ─────────────────────────────────────────────────────────

drop policy if exists "finance_revenues: director read"   on public.finance_revenues;
drop policy if exists "finance_revenues: director insert" on public.finance_revenues;
drop policy if exists "finance_revenues: director update" on public.finance_revenues;
drop policy if exists "finance_revenues: director delete" on public.finance_revenues;

-- ── finance_expenses ─────────────────────────────────────────────────────────

drop policy if exists "finance_expenses: director read"   on public.finance_expenses;
drop policy if exists "finance_expenses: director insert" on public.finance_expenses;
drop policy if exists "finance_expenses: director update" on public.finance_expenses;
drop policy if exists "finance_expenses: director delete" on public.finance_expenses;

commit;

-- ── Vérification ──────────────────────────────────────────────────────────────
-- Ne doit lister QUE "finance_revenues: owner all" et "finance_expenses: owner all".
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public' and tablename in ('finance_revenues', 'finance_expenses')
order by tablename, policyname;

-- ══════════════════════════════════════════════════════════════════════════════
-- Audit — clients inactifs (LECTURE SEULE, aucun DELETE/UPDATE exécuté ici
-- sans confirmation explicite). À coller dans le SQL Editor Supabase.
-- ══════════════════════════════════════════════════════════════════════════════
-- "Inactif" = clients.status = 'inactif' (check constraint, migration
-- 001_initial_schema.sql). Cardinal Asphalte (d8425d0d-5b13-444b-a225-
-- 1b1b20b810a0) est TOUJOURS exclu de la liste de nettoyage ci-dessous, même
-- s'il est marqué inactif — dans ce cas la requête 2 le signale séparément
-- avec un UPDATE prêt à l'emploi (non exécuté automatiquement).
-- ══════════════════════════════════════════════════════════════════════════════

-- ── 1. Clients inactifs (hors Cardinal Asphalte) + comptage des lignes liées ───
-- Un compteur par table référençant clients(id), pour connaître l'impact
-- exact avant toute suppression. CASCADE = la ligne disparaît avec le
-- client ; SET NULL = la ligne reste mais client_id devient null.

select
  c.id,
  c.name,
  c.status,
  c.created_at,
  (select count(*) from public.content_pieces        cp where cp.client_id = c.id) as content_pieces_count,        -- SET NULL
  (select count(*) from public.calendar_events       ce where ce.client_id = c.id) as calendar_events_count,       -- CASCADE
  (select count(*) from public.team_clients          tc where tc.client_id = c.id) as team_clients_count,          -- CASCADE
  (select count(*) from public.client_platform_access pa where pa.client_id = c.id) as platform_access_count,      -- CASCADE
  (select count(*) from public.client_documents      cd where cd.client_id = c.id) as client_documents_count,      -- CASCADE (fichiers Storage non supprimés, cf. requête 3)
  (select count(*) from public.client_insights       ci where ci.client_id = c.id) as client_insights_count,       -- CASCADE
  (select count(*) from public.projects              p  where p.client_id  = c.id) as projects_count,              -- SET NULL
  (select count(*) from public.invoices              i  where i.client_id  = c.id) as invoices_count,              -- SET NULL
  (select count(*) from public.tasks                 t  where t.client_id  = c.id) as tasks_count,                 -- SET NULL
  (select count(*) from public.time_entries          te where te.client_id = c.id) as time_entries_count,          -- SET NULL
  (select count(*) from public.finance_revenues      fr where fr.client_id = c.id) as finance_revenues_count       -- SET NULL
from public.clients c
where c.status = 'inactif'
  and c.id <> 'd8425d0d-5b13-444b-a225-1b1b20b810a0'
order by c.name;

-- ── 2. Cardinal Asphalte — vérification de son statut ──────────────────────────
-- Si cette requête retourne une ligne avec status = 'inactif', Cardinal
-- Asphalte est marqué inactif par erreur : exécuter le UPDATE ci-dessous
-- (actuellement commenté — à décommenter et lancer séparément si confirmé).

select id, name, status, created_at
from public.clients
where id = 'd8425d0d-5b13-444b-a225-1b1b20b810a0';

-- Décommenter et exécuter SEULEMENT si la requête ci-dessus montre status = 'inactif' :
-- update public.clients set status = 'actif' where id = 'd8425d0d-5b13-444b-a225-1b1b20b810a0';

-- ── 3. Fichiers Storage (bucket client-documents) pour les clients candidats ───
-- Ces lignes DB disparaîtraient en cascade avec le client, mais les objets
-- Storage correspondants (bucket 'client-documents') ne sont PAS supprimés
-- automatiquement par la cascade SQL — à nettoyer manuellement si confirmé.

select
  cd.client_id,
  c.name as client_name,
  cd.id as document_id,
  cd.name as document_name,
  cd.storage_path,
  cd.file_size,
  cd.created_at
from public.client_documents cd
join public.clients c on c.id = cd.client_id
where c.status = 'inactif'
  and c.id <> 'd8425d0d-5b13-444b-a225-1b1b20b810a0'
order by c.name, cd.created_at;

-- ── 4. Logos (bucket client-logos) pour les clients candidats ──────────────────
-- Chemin de convention {user_id}/... (pas {client_id}/...) — logo_url
-- suffit ici pour repérer si un client candidat a un logo uploadé.

select id, name, logo_url
from public.clients
where status = 'inactif'
  and id <> 'd8425d0d-5b13-444b-a225-1b1b20b810a0'
  and logo_url is not null
order by name;

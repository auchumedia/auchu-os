-- ══════════════════════════════════════════════════════════════════════════════
-- Migration 061 (additive, réversible) : renomme l'espace "Perso" en "Moi".
-- ══════════════════════════════════════════════════════════════════════════════
-- Renommage d'affichage seulement — le slug ('perso'), l'id et toutes les
-- lignes qui y sont rattachées (workspace_id) restent inchangés. Le code
-- applicatif lit déjà ce nom depuis la base (aucun "Perso" en dur) : cette
-- migration suffit à elle seule à changer ce qui s'affiche partout.
-- ══════════════════════════════════════════════════════════════════════════════

begin;

update public.workspaces
set name = 'Moi'
where slug = 'perso';

commit;

-- ── Vérification ──────────────────────────────────────────────────────────────
select id, slug, name, kind, owner_id from public.workspaces order by created_at;

-- ══════════════════════════════════════════════════════════════════════════════
-- ROLLBACK (à coller séparément si besoin de revenir en arrière) :
--
-- begin;
-- update public.workspaces set name = 'Perso' where slug = 'perso';
-- commit;
-- ══════════════════════════════════════════════════════════════════════════════

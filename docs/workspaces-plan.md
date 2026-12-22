# AuchuOS — Plan « Espaces de travail » (workspaces)

> **Statut : diagnostic seulement.** Aucun fichier de code, aucune migration
> n'a été modifié pour produire ce document. Tout ce qui suit est une lecture
> du code et des migrations réelles (décembre 2026) + une proposition de
> conception et de trajectoire de migration, à valider avant toute exécution.

---

## 0. Résumé exécutif

Aujourd'hui AuchuOS suppose **un seul tenant par propriétaire** : chaque
compte `owner` ne peut posséder qu'une seule `organizations` (la requête de
résolution fait `.eq('owner_id', user.id).maybeSingle()`), et toutes les
données « métier » (clients, tâches, contenu, finances…) sont rattachées
non pas à une organisation mais directement au **user_id du propriétaire**
(`dataOwnerId`). Les rôles (`director`, `stratège`, `monteur`) sont des
étiquettes fixes avec des permissions **codées en dur** dans
`src/lib/roles.ts` (et dupliquées côté SQL dans quelques fonctions).

Pour obtenir AuchuMedia + Betrics + Perso comme espaces distincts, avec des
permissions par module et par personne (ex. Benjamin voit Livrables +
Insight d'AuchuMedia mais jamais les finances), il faut un changement de
modèle : passer d'un **couple (user_id propriétaire → toutes ses données)**
à un **triplet (workspace_id → données) + (user_id, workspace_id) →
permissions par module**.

Ce document :
1. audite précisément ce qui existe aujourd'hui (fonctions SQL, tables,
   RLS, routes, accès publics) ;
2. propose le modèle cible (tables, permissions, fonctions SQL) ;
3. découpe la bascule en étapes additives, indépendantes et réversibles ;
4. propose un plan de test prouvant l'étanchéité des permissions ;
5. donne une estimation de l'effort et une liste de ce qui ne doit pas
   changer ;
6. pose 8 questions ouvertes concrètes.

---

## 1. Audit du modèle actuel

### 1.1 Résolution d'identité — `getOrgContext()` (`src/lib/org.ts` + `src/lib/orgContext.ts`)

`getOrgContext()` retourne un seul objet `OrgContext` par requête, résolu
dans cet ordre strict :

1. **Membre non-owner** (`org_members` où `role != 'owner'` et
   `status = 'actif'`) — prioritaire même si l'utilisateur possède aussi sa
   propre org (évite qu'une anomalie de données ne le traite comme
   propriétaire de l'org où il n'est qu'invité). `dataOwnerId` est résolu
   via l'embed PostgREST `organizations.owner_id`, avec un **filet de
   sécurité RPC** `my_org_owner_ids()` (SECURITY DEFINER) si l'embed échoue
   silencieusement (cache de schéma PostgREST périmé après une migration).
2. **Propriétaire** — `organizations` où `owner_id = user.id`, résolu avec
   `.maybeSingle()`. **Un compte ne peut donc posséder qu'une seule
   organisation aujourd'hui** — c'est la contrainte structurelle numéro un
   qui bloque « AuchuMedia + Betrics comme deux espaces possédés par la
   même personne ».
3. **Ni membership, ni org possédée** → `userHasOwnedData()` vérifie s'il
   existe au moins une ligne lui appartenant (`user_id = son id`) dans
   `clients`, `content_pieces`, `tasks`, `invoices`, `finance_revenues`.
   - Si oui → `owner_legacy` (accès complet, comme un owner normal, mais
     sans aucune ligne `organizations`/`org_members`). **C'est le cas du
     fondateur (raphael@auchumedia.com)** : migration 007 a bien automatisé
     un backfill d'organisation pour tout `user_id` trouvé dans
     `clients/projects/content_pieces/invoices` sans org — mais son compte
     n'a visiblement jamais matché cette condition au moment où 007 a
     tourné (compte recréé depuis, ou données insérées après coup). Le
     code le documente explicitement et volontairement : `getOrgContext`
     ne force jamais la création d'une ligne, lecture seule, pour ne pas
     modifier l'historique silencieusement.
   - Si non → `none` (accès refusé, redirection avec déconnexion).

**Comment gérer le fondateur dans le nouveau modèle** : ne pas essayer de
« réparer » `organizations` pour lui d'abord. Sous le modèle cible
(§2), on lui crée directement une ligne `workspace_members` (role `owner`)
dans le nouvel espace « AuchuMedia », **sans toucher `organizations`** — ça
lui donne, pour la première fois, une appartenance explicite et traçable,
sans dépendre du cas `owner_legacy`.

### 1.2 Fonctions SQL de sécurité (SECURITY DEFINER, contournent RLS)

| Fonction | Définie dans | Rôle |
|---|---|---|
| `my_org_ids()` | 009 | org_id des orgs où l'appelant est membre actif |
| `my_org_owner_ids()` | 009 | owner_id des orgs où l'appelant est membre actif — **clé de voûte** : presque toutes les policies « member read » s'appuient dessus (`user_id in (select my_org_owner_ids())`) |
| `my_managed_org_owner_ids()` | 009 | variante pour le rôle `manager` — **mort** : `manager` n'existe plus comme rôle depuis 044/045, cette fonction n'est plus jamais vraie |
| `my_org_id()` | 021 | org_id de l'appelant (singulier — suppose une seule org par membre) |
| `my_org_role()` | 021 | rôle de l'appelant dans son org |
| `my_team_id()` | 021 | équipe de l'appelant (stratège/monteur uniquement) |
| `can_manage_role(actor, target)` | 021, revu par 045 | miroir SQL de `MANAGEABLE_ROLES` (`src/lib/roles.ts`) — **doublon à synchroniser à la main**, déjà source d'un commentaire d'avertissement dans le code |
| `team_ids_with_active_invitation()` | 021 | self-join nécessaire pour qu'un invité puisse s'insérer dans `team_memberships` |
| `org_owner_ids_for_portal()`, `org_ids_for_active_invitations()` | 016 | variantes anti-récursion RLS |

Le pattern est cohérent dans tout le code : **toute policy qui a besoin de
lire `org_members`/`organizations` passe par une fonction SECURITY DEFINER**
pour éviter la récursion RLS (incident corrigé en 009 et 016). Le modèle
cible doit impérativement garder ce pattern (`has_permission()` sera
elle-même SECURITY DEFINER).

### 1.3 Tables avec `user_id`/`org_id` (inventaire complet, 26 tables)

**Groupe A — convention « dataOwnerId »** (toutes les lignes portent le
`user_id` du PROPRIÉTAIRE, jamais celui du membre qui agit — c'est le
cœur du modèle mono-tenant à remplacer) :

| Table | RLS actuelle (résumé) | Notes |
|---|---|---|
| `clients` | owner all · member read (`my_org_owner_ids`) · team read (stratège/monteur via `team_clients`) · **anon** portail (`portal_token`) | |
| `projects` | idem clients | peu utilisée (ancienne table projets, avant `content_pieces`) |
| `content_pieces` | owner all · member read/insert/update/delete (director/stratège/monteur) · team read · editor update assigned · **anon** portail | table la plus riche en policies |
| `calendar_events` | owner all · member read · **anon** portail | ⚠️ voir finding 1.6 |
| `tasks` | owner/director/stratège/monteur, assignation (034-037) | non auditées ligne à ligne ici, mais même famille |
| `invoices` (factures client) | owner all · manager read (**mort**, `manager` n'existe plus) · **anon** portail | policy « manager read » est un résidu mort (tout owner/director a déjà `owner all` via `dataOwnerId`… non en fait seul owner, pas director — à vérifier en §1.6) |
| `expenses` | owner all · manager read | ⚠️ **table morte** — aucun appel dans le code app (`grep` : 0 résultat), remplacée par `finance_expenses` (047) |
| `finance_revenues`, `finance_expenses` | owner all **uniquement** (056 a retiré l'accès director) | finances = owner-only strict, c'est la règle produit à préserver exactement |
| `quickbooks_connections` | **aucune policy authenticated** depuis 049 — service_role uniquement, vérification du rôle faite côté route API avant d'appeler le client admin | défense en profondeur volontaire |
| `client_insights` | owner all · director all · stratège (scopé équipe) · **rien** pour monteur | premier exemple existant de « permission par module » — bon gabarit pour `has_permission()` |
| `client_monthly_quotas` | même périmètre que `client_insights` (owner/director/stratège équipe) | |
| `client_documents` | owner all (`user_id` = qui a uploadé, PAS forcément le propriétaire) | |
| `client_platform_access` | owner all | mots de passe/accès plateformes clients |
| `user_notes` | owner all, scopé à `user_id` = **l'utilisateur courant lui-même**, pas dataOwnerId | bloc-notes **personnel**, volontairement pas partagé — à garder personnel même sous workspaces |

**Groupe B — déjà « org-native »** (clé `org_id`, pas `user_id` — déjà
proches du modèle cible, juste à renommer/relier) :
`organizations`, `org_members`, `teams`, `team_memberships`, `team_clients`,
`invitations`, `member_invoices` (038 — celle-ci utilise déjà `org_id`,
curieusement pas `user_id`), `member_billing_config` (`user_id` = PK du
membre + `org_id`, pas dataOwnerId).

**Groupe C — scopées par acteur, pas par tenant** (le `user_id` désigne QUI
AGIT, pas À QUI appartiennent les données) :
`time_entries` (qui a chronométré), `user_notes` (notes perso),
`client_documents.user_id` (qui a uploadé — distinct du `client_id` qui
porte la vraie donnée).

**Tables mortes identifiées** (aucun appel dans `src/` — candidates à la
suppression, hors scope de ce chantier mais à documenter) :
- `team_members` (001) — remplacée par `team_memberships` (021), le
  commentaire de la migration 021 le dit lui-même.
- `expenses` (002) — remplacée par `finance_expenses` (047).
- fonction `my_managed_org_owner_ids()` (009) — plus aucun rôle `manager`
  depuis 044/045.
- route `src/app/api/factures/route.ts` — **zéro appelant côté front**
  (`grep` sur `api/factures` ne remonte que le fichier lui-même).

**Nombre de lignes** : impossible à obtenir depuis cet environnement (pas de
`SUPABASE_SERVICE_ROLE_KEY` dans `.env.local`, seulement la clé anon — et
la quasi-totalité de ces tables refuse la lecture anon). Étant donné qu'il
n'y a aujourd'hui qu'**une seule agence réelle** (AuchuMedia) avec une
poignée de membres, les volumes sont presque certainement petits (dizaines
à quelques centaines de lignes par table, pas plus). À confirmer depuis le
dashboard Supabase (Table Editor → row count) avant de lancer les étapes de
backfill — ça change surtout le risque de verrouillage (lock) des `ALTER
TABLE`, qui reste négligeable à cette échelle.

### 1.4 Routes API et pages serveur qui dépendent de `ctx.dataOwnerId` ou du rôle (47 fichiers)

```
API :
  calendrier, clients(+[id], access, deletion-summary, documents(+[docId]),
  insights(+report), portal, quotas), contenus(+[id]), deliverables,
  equipe(+[id]), finance/depenses, finance/revenus, member-invoices(+[id]),
  org/create, quickbooks/(callback, connect, disconnect, status, sync),
  taches(+[id]), time-entries(+manual)

Pages / composants serveur :
  dashboard/FinanceSection.tsx, dashboard/ThisMonthCard.tsx,
  dashboard/calendrier/(page, CalendrierClient), dashboard/clients/
  (page, [id]/page, [id]/ClientDetail, [id]/DeletionTab, nouveau/page),
  dashboard/equipe/(page, EquipeClient), dashboard/mes-factures/
  (page, [id]/page, nouvelle/page), dashboard/page.tsx,
  dashboard/rapports-temps/page.tsx, dashboard/taches/page.tsx,
  settings/page.tsx
```

Chacun de ces fichiers devra, au moment de la bascule (§3, étape 7), recevoir
un `workspace_id` explicite (aujourd'hui implicite via `dataOwnerId`) — soit
en le lisant sur le contexte, soit en le passant en paramètre de requête.

**Finding — incohérence déjà présente** : `src/app/api/evenements/route.ts`
et `src/app/api/notes/route.ts` **n'utilisent PAS `ctx.dataOwnerId`** : ils
écrivent avec `user_id: user.id` (l'utilisateur qui agit, pas le
propriétaire des données). `api/evenements` est bien appelé en prod depuis
`ProjetsTab.tsx` — ce qui veut dire qu'un événement calendrier créé par un
`director`/`stratège`/`monteur` est enregistré sous **son propre** user_id,
pas celui du owner. Or la policy `calendar: member read` ne lit que
`user_id in (select my_org_owner_ids())` — qui ne retourne QUE des owner_id,
jamais l'id d'un membre. **Un événement créé par un non-owner via cette
route risque donc de ne jamais apparaître dans la vue calendrier « équipe »
des autres membres.** Ce n'est pas un bug à corriger ici (diagnostic
seulement), mais la bascule vers `workspace_id` est l'occasion naturelle de
le régler (toutes les lignes d'un même workspace deviennent visibles par
`workspace_id`, peu importe qui les a créées).

### 1.5 Accès publics (sans session authentifiée)

- **Portail client** (`/portail/[token]`, `/api/portail/[token]/...`) :
  rôle `anon`, `GRANT SELECT` explicite sur `clients/projects/invoices/
  content_pieces/calendar_events`, policy RLS :
  `using (portal_enabled = true and portal_token is not null)`.
  ⚠️ **Cette policy n'est PAS liée à la valeur précise du jeton présenté** —
  elle autorise la lecture de **n'importe quel** contact avec le portail
  activé, pour **n'importe quel** visiteur anonyme muni de la clé anon. Le
  filtrage réel (« seulement CE contact ») est fait uniquement par le
  `.eq('portal_token', token)` dans le code de la page `/portail/[token]`,
  pas par Postgres. C'est un design pré-existant (pas introduit par ce
  travail), qui fonctionne tant que personne n'interroge PostgREST
  directement avec la clé anon sans filtre — mais c'est une dépendance au
  code applicatif pour une garantie qui devrait idéalement être en base.
  Voir question ouverte 7.
- **Invitations** (`/invite/[code]`, `/api/invitations/*`) : `anon` peut
  lire `invitations` (policy « public read active », migration 015) et
  `/api/invitations/accept` crée le compte via `service_role`
  (`createAdminClient()`) — jamais via le `signUp` public, ce qui permet de
  garder « Allow new signups » désactivé côté Supabase Auth. Le code
  d'invitation est la seule porte d'entrée (vérifie email si
  `invited_email` renseigné).
- **Callback QuickBooks OAuth** (`/api/quickbooks/callback`) : utilise un
  `state` signé, vérifie le rôle côté serveur avant d'écrire dans
  `quickbooks_connections` via le client admin.

### 1.6 Autres observations utiles pour la conception cible

- Les rôles (`owner/director/stratège/monteur`) sont **codés en dur à deux
  endroits qui doivent rester synchronisés manuellement** :
  `src/lib/roles.ts` (TypeScript, source de vérité app) et les fonctions
  SQL `can_manage_role()` + les `check` constraints sur
  `org_members.role`/`invitations.role`. Le commentaire dans
  `045_remove_chef_equipe_refs.sql` le dit explicitement. Le modèle cible
  (role presets en données, pas en code) corrige structurellement ce risque
  de désynchronisation.
- `client_insights` (054) et `client_monthly_quotas` (055) sont déjà, de
  fait, des **permissions par module** avant la lettre : chaque table a sa
  propre policy par rôle, sans passer par une fonction générique. C'est
  exactement ce que `has_permission(workspace_id, module, level)` doit
  généraliser.
- Middleware (`src/middleware.ts` + `src/lib/middlewareAuth.ts`) ne fait
  **aucune autorisation fine** — seulement « authentifié ou non » +
  redirections anti-boucle. Tout le reste (rôle, module, permission) est
  décidé plus bas (page serveur / route API / RLS). Bonne nouvelle : le
  middleware n'a **aucune** connaissance du modèle org/rôle à adapter pour
  les workspaces.

---

## 2. Conception cible

### 2.1 Nouvelles tables

```sql
-- Un espace de travail (AuchuMedia, Betrics, Perso, …)
create table public.workspaces (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  type       text not null default 'agency' check (type in ('agency', 'project', 'personal')),
  logo_url   text,
  owner_id   uuid references auth.users(id) on delete restrict not null, -- qui peut tout, toujours
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Appartenance à un espace + préréglage de rôle
create table public.workspace_members (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid references public.workspaces(id) on delete cascade not null,
  user_id       uuid references auth.users(id) on delete cascade not null,
  role_preset   text not null check (role_preset in ('owner', 'director', 'stratege', 'monteur', 'custom')),
  status        text not null default 'actif' check (status in ('actif', 'inactif')),
  team_id       uuid references public.teams(id) on delete set null, -- inchangé, juste relié ici au lieu de org_members
  joined_at     timestamptz default now(),
  unique (workspace_id, user_id)
);

-- Les permissions PAR DÉFAUT de chaque préréglage — données, pas code,
-- donc plus de synchronisation manuelle TS/SQL à risque d'oubli.
create table public.role_preset_defaults (
  role_preset text not null check (role_preset in ('owner', 'director', 'stratege', 'monteur')),
  module      text not null check (module in ('livrables', 'insight', 'finances', 'clients', 'taches', 'calendrier', 'equipe')),
  level       text not null check (level in ('aucun', 'voir', 'modifier')),
  primary key (role_preset, module)
);

-- Dérogations PAR MEMBRE (ex. Benjamin : stratège mais finances='aucun'
-- explicitement, ou un accès complètement "custom" module par module).
-- Une ligne ici gagne TOUJOURS sur le préréglage.
create table public.workspace_permissions (
  workspace_member_id uuid references public.workspace_members(id) on delete cascade not null,
  module              text not null check (module in ('livrables', 'insight', 'finances', 'clients', 'taches', 'calendrier', 'equipe')),
  level               text not null check (level in ('aucun', 'voir', 'modifier')),
  primary key (workspace_member_id, module)
);
```

`role_preset_defaults` est **seedée pour reproduire EXACTEMENT** le
comportement actuel d'AuchuMedia (déduit de `src/lib/roles.ts`) :

| module | owner | director | stratège | monteur |
|---|---|---|---|---|
| finances | modifier | aucun | aucun | aucun |
| livrables | modifier | modifier | voir¹ | voir¹ |
| insight | modifier | modifier | modifier¹ | aucun |
| clients | modifier | modifier | voir¹ | voir¹ |
| taches | modifier | modifier | voir² | voir² |
| calendrier | modifier | modifier | voir | voir |
| equipe | modifier | modifier | voir (lecture seule) | voir (lecture seule) |

¹ scopé à l'équipe (`team_clients`) — le scoping équipe **reste séparé** de
`has_permission()` : la fonction répond « ce module, quel niveau, dans CET
espace », pas « sur quels clients précis ». Le filtrage par équipe continue
de se faire comme aujourd'hui, en combinant `has_permission()` ET
`team_clients`, exactement comme `client_insights`/`client_monthly_quotas`
le font déjà avec `my_org_role()` ET `team_clients`.
² stratège/monteur ne créent jamais de tâche (`canCreateTasks`), seulement
« voir + changer le statut des tâches assignées » — nuance à conserver
précisément dans la fonction applicative, `has_permission` donnant le
niveau module mais pas cette règle d'assignation fine.

Invitations : ajouter `workspace_id` (alias du futur rôle de `org_id`) +,
pour une invitation « custom » (type Benjamin), une table optionnelle
`invitation_permissions` miroir de `workspace_permissions`, appliquée à la
création du `workspace_member` lors de l'acceptation.

### 2.2 Fonction de sécurité `has_permission()`

```sql
create or replace function public.has_permission(p_workspace_id uuid, p_module text, p_level text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  with m as (
    select id, role_preset
    from public.workspace_members
    where workspace_id = p_workspace_id
      and user_id = auth.uid()
      and status = 'actif'
    limit 1
  ),
  effective as (
    select coalesce(
      (select wp.level from public.workspace_permissions wp, m where wp.workspace_member_id = m.id and wp.module = p_module),
      (select rpd.level from public.role_preset_defaults rpd, m where rpd.role_preset = m.role_preset and rpd.module = p_module)
    ) as level
  )
  select case
    when (select role_preset from m) = 'owner' then true -- owner = accès complet, toujours, même module absent de role_preset_defaults
    when p_level = 'voir'     then (select level from effective) in ('voir', 'modifier')
    when p_level = 'modifier' then (select level from effective) = 'modifier'
    else false
  end
$$;

grant execute on function public.has_permission(uuid, text, text) to authenticated;
```

`owner` garde un accès total inconditionnel (comme aujourd'hui — `owner
all` ne passe jamais par une liste de modules). C'est la seule règle
spéciale ; tous les autres rôles passent entièrement par
`role_preset_defaults` + `workspace_permissions`.

### 2.3 RLS cible (exemple sur une table « dataOwnerId » migrée)

```sql
-- Remplace, à terme, "clients: owner all" + "clients: member read" + "clients: team read"
create policy "clients: workspace read"
  on public.clients for select to authenticated
  using (public.has_permission(workspace_id, 'clients', 'voir'));

create policy "clients: workspace write"
  on public.clients for all to authenticated
  using      (public.has_permission(workspace_id, 'clients', 'modifier'))
  with check (public.has_permission(workspace_id, 'clients', 'modifier'));
```

Le scoping « équipe » (stratège/monteur limités à leurs clients assignés)
reste une policy **additionnelle**, exactement dans l'esprit actuel :

```sql
create policy "clients: workspace read scoped to team"
  on public.clients for select to authenticated
  using (
    public.has_permission(workspace_id, 'clients', 'voir')
    and (
      (select role_preset from public.workspace_members where workspace_id = clients.workspace_id and user_id = auth.uid()) not in ('stratege', 'monteur')
      or id in (select client_id from public.team_clients where team_id = public.my_team_id())
    )
  );
```

Finances : `finances` est le seul module où, par construction (seed de
`role_preset_defaults`), **seul `owner` a un niveau ≥ `voir`** — exactement
le périmètre actuel de `canViewFinance()`/migration 056. QuickBooks reste
`service_role`-only (aucune RLS `authenticated` à ajouter), avec juste
`workspace_id` en plus sur `quickbooks_connections` pour savoir à quel
espace la connexion appartient (une connexion QuickBooks par workspace, pas
par utilisateur).

---

## 3. Stratégie de migration (additive, réversible, sans interruption)

Principe directeur : **ajouter avant de retirer**, et ne jamais faire porter
à une seule étape à la fois une création de schéma ET un changement de
comportement visible. Chaque étape ci-dessous est indépendante : elle peut
être déployée, vérifiée, et annulée sans attendre la suivante.

| # | Étape | Risque | Vérification | Rollback |
|---|---|---|---|---|
| 1 | Créer `workspaces`, `workspace_members`, `role_preset_defaults`, `workspace_permissions`, `has_permission()`. Seeder `role_preset_defaults` avec le tableau §2.1. **Aucune policy existante n'y fait référence** — code mort tant que rien ne l'appelle. | Très faible (tables neuves, aucune lecture/écriture existante touchée) | Script SQL pur : pour chaque (rôle, module, niveau attendu) du tableau §2.1, `select has_permission(...)` avec un faux `auth.uid()` ou test unitaire direct sur `role_preset_defaults` | `drop table/function` des 4 objets |
| 2 | Backfill : créer la ligne `workspaces` « AuchuMedia », puis une ligne `workspace_members` pour **chaque** ligne active de `org_members` **+ une ligne explicite pour le fondateur** (`role_preset = 'owner'`, lui qui n'a aucune ligne `org_members` aujourd'hui — §1.1). Lecture seule sur l'existant, écriture seulement dans les nouvelles tables. | Faible | `count(workspace_members) = count(org_members actifs) + 1` ; vérifier le rôle de chaque membre correspond | Vider `workspace_members`/`workspaces` (rien d'autre n'y réfère encore) |
| 3 | Ajouter `workspace_id uuid null references workspaces(id)` (nullable, sans défaut) sur toutes les tables du Groupe A (§1.3) + sur `invitations` (renommage conceptuel de `org_id`, en colonne parallèle d'abord). ALTER TABLE pur metadata (pas de réécriture de table pour une colonne nullable sans défaut), donc rapide même si les tables grossissent un jour. | Très faible | `\d <table>` montre la colonne ; aucune requête existante ne la lit encore | `alter table ... drop column workspace_id` |
| 4 | Backfill `workspace_id` : `update <table> set workspace_id = '<id-auchumedia>' where workspace_id is null`. Une agence réelle aujourd'hui ⇒ une seule valeur à écrire partout, table par table (peut se faire une table à la fois, pas besoin de tout faire le même jour). | Faible — écriture de masse mais sur une seule colonne, sans toucher aux policies existantes qui continuent d'ignorer cette colonne | `select count(*) from <table> where workspace_id is null` = 0 | `update <table> set workspace_id = null` (aucune autre table n'en dépend encore) |
| 5 | Code applicatif : chaque route de création (clients, tâches, contenu, événements, finances, notes, documents…) écrit désormais `workspace_id` **en plus** de `user_id`, sans changer aucune lecture. Dual-write. | Moyen (c'est le premier déploiement de code qui touche les chemins d'écriture réels) mais le pire cas est un `workspace_id` null sur une nouvelle ligne — jamais une donnée perdue ou mal exposée, car rien ne lit encore cette colonne | Smoke test : créer un client/une tâche après déploiement, vérifier en base que `workspace_id` est renseigné | Revert du déploiement — aucune donnée existante affectée |
| 6 | Ajouter les **nouvelles** policies RLS basées sur `has_permission()` **en plus** des anciennes (Postgres additionne les policies permissives du même type de commande — ça ne peut qu'ÉLARGIR l'accès, jamais le restreindre tant que les anciennes restent). C'est le moment de faire vivre Betrics/Perso : un utilisateur qui n'a QU'une ligne `workspace_members` (aucune ligne `org_members`) obtient l'accès uniquement par cette nouvelle policy. | Moyen-élevé — RLS vit maintenant en double chemin | Suite de tests §4 contre un espace de test (Betrics ou un espace « QA ») n'ayant AUCUNE ligne `org_members` — doit fonctionner uniquement via `has_permission()` ; utilisateurs AuchuMedia existants : aucune régression (ancien chemin toujours actif) | `drop policy` des nouvelles policies — l'ancien chemin n'a jamais bougé |
| 7 | Bascule des lectures applicatives : `getOrgContext()` résout désormais un `workspace_id` actif (sélecteur d'espace, §Q4) ; chaque route API/page de la liste §1.4 lit/filtre explicitement par `workspace_id`. **Table par table**, une fois stable, retirer les anciennes policies `*: owner all` / `*: member read` / `*: team read` de cette table (gardant seulement les policies `has_permission()`). | Élevé — c'est la vraie bascule de comportement, à faire une table à la fois avec un temps de bake entre chaque | Rejouer §4 en entier après CHAQUE table basculée ; surveiller les logs d'erreur 403/401 en prod pendant le bake | Recréer la policy retirée (texte conservé dans la migration précédente) — `workspace_id` est déjà rempli depuis l'étape 4, donc aucune perte de données au retour arrière |
| 8 | Nettoyage final (optionnel, peut attendre) : supprimer `team_members`, `expenses`, `my_managed_org_owner_ids()`, la route `api/factures` si confirmée morte ; décider du sort de `organizations`/`org_members` (§Q5). | Faible si fait en dernier, après un bake long | — | Ces objets n'étant plus référencés, leur suppression est le dernier filet — à ne faire qu'après plusieurs semaines sans régression |

Les étapes 3 et 4 peuvent être répétées **table par table** plutôt que
toutes en une fois (14 tables du Groupe A) — c'est même recommandé : ça
réduit chaque déploiement à une seule `ALTER TABLE` + un seul `UPDATE`,
donc un rollback toujours trivial et localisé.

---

## 4. Plan de test

### 4.1 Comptes de test

Idéalement dans un **projet Supabase de staging séparé** (voir Q1) :
- `owner-test@...` — espace « QA », role_preset `owner`.
- `director-test@...` — même espace, `director`.
- `stratege-test@...` — même espace, `stratege`, équipe assignée à un client de test.
- `monteur-test@...` — même espace, `monteur`.
- `benjamin-test@...` — role_preset `custom` : `livrables=voir`,
  `insight=voir`, `finances=aucun`, `clients=aucun`, le scénario exact
  décrit par l'utilisateur.

### 4.2 Scripts prouvant l'étanchéité « finances »

Dans le même esprit que `scripts/test-roles.mts` (fonctions pures, aucun
réseau) :
- `scripts/test-workspace-permissions.mts` : pour chaque (role_preset,
  module, niveau attendu) du tableau §2.1, vérifie la logique TS
  équivalente à `has_permission()` (si elle est dupliquée côté app comme
  `canViewFinance()` l'est aujourd'hui) — même principe que
  `test-roles.mts` actuel.
- Un script **SQL** (via `psql`/Supabase CLI, pas `service_role` depuis
  l'app) qui se connecte **avec le JWT réel de `benjamin-test`** (pas la clé
  service_role) et tente `select * from finance_revenues where
  workspace_id = '<qa>'` → doit renvoyer 0 ligne, jamais une erreur masquant
  des données partielles.
- Un test d'intégration HTTP (lancer `next dev`, se logger comme
  `benjamin-test`, `GET /api/finance/revenus`) → doit renvoyer `403`, et le
  corps de la réponse ne doit contenir **aucune** clé numérique financière
  (test de regex sur la réponse brute, pas seulement le status code — pour
  attraper un bug qui renverrait 403 mais avec un corps `{ error, data: [...] }`
  où `data` serait quand même peuplé par erreur).

### 4.3 Portail client et invitations

- Avant toute migration : capturer la réponse exacte de 2-3 tokens de
  portail client existants (`/portail/<token>` et les endpoints
  `/api/portail/<token>/...`).
- Après chaque étape 3/4/6/7 touchant `clients`/`content_pieces`/
  `invoices`/`calendar_events` : rejouer les mêmes requêtes, diff strict
  des réponses. Le portail ne doit **jamais** dépendre de `workspace_id`
  pour fonctionner (il continue de filtrer par `portal_token`).
- Invitations : créer une invitation « custom » (type Benjamin) scopée à un
  workspace, vérifier que l'acceptation (`/api/invitations/accept`) produit
  bien une ligne `workspace_members` + les bonnes lignes
  `workspace_permissions`. Vérifier en parallèle qu'une invitation
  « ancienne école » (org_id, pendant la période de transition) continue de
  fonctionner sans changement.

---

## 5. Estimation et invariants

**Effort** : réaliste sur 7-8 étapes indépendantes (§3), chacune pouvant se
découper davantage (les étapes 3/4/6/7 par table) — en pratique probablement
**15 à 25 prompts/sessions** distincts si on compte le découpage par table
pour les étapes 6 et 7, étalés sur plusieurs semaines pour laisser du temps
de bake entre les étapes 6 et 7 (les deux seules à risque réellement
« moyen-élevé »). Les étapes 1, 2, 3, 4, 8 sont rapides et peu risquées
(quelques heures à quelques jours cumulés).

**Doit rester strictement inchangé** :
- Le comportement actuel d'AuchuMedia pour les 4 rôles existants — aucune
  régression tolérée, c'est tout l'objet du tableau §2.1 et du plan de test.
- Les 4 rôles (`owner/director/stratege/monteur`) comme valeurs valides —
  ils deviennent des **préréglages**, pas des concepts supprimés.
- Le calcul des livrables (`src/lib/deliverables.ts`) — aucune des étapes
  ci-dessus n'y touche, seul le filtrage « quel client appartient à quel
  espace » change en amont.
- L'accès au portail client par jeton (fonctionnement identique, scoping
  inchangé).
- Le flux d'invitation par code (email + expiration + usage unique) —
  seulement enrichi d'un `workspace_id`.
- `canManageQuickBooksConnection`/finances = owner-only — règle produit non
  négociable, reconduite à l'identique dans `role_preset_defaults`.

---

## 6. Questions ouvertes

1. **Environnement de test** : nouveau projet Supabase de staging séparé
   (isolation totale, recommandé) ou tests directs sur le projet actuel
   avec des comptes/espaces jetables ?
2. **Betrics et Perso** : créés vides dès l'étape 2 (prêts à l'emploi, même
   sans contenu) ou seulement plus tard, quand il y aura vraiment des
   données à y mettre ?
3. **Benjamin** : un rôle préréglé existant avec juste `finances` retiré,
   ou un vrai `custom` choisi module par module ? (Le système `custom`
   existera de toute façon dans le modèle cible — la question est juste si
   l'UI l'expose dès cette phase ou plus tard.)
4. **Multi-espace par compte** : un même utilisateur (toi) peut-il être
   membre de plusieurs espaces en même temps avec un sélecteur actif (comme
   la pastille d'espace du mockup dashboard), ou un seul espace « actif »
   par session pour l'instant ?
5. **`organizations`/`org_members`** : on les garde indéfiniment comme
   alias historique d'AuchuMedia (moins de risque, un peu de dette), ou on
   prévoit leur suppression complète à terme (étape 8) ?
6. **Tables mortes repérées** (`team_members`, `expenses`, fonction
   `my_managed_org_owner_ids()`, route `api/factures`) : seulement
   documentées ici, ou tu veux déjà les planifier pour suppression dans ce
   chantier ?
7. **Portail client** : la policy RLS actuelle autorise la lecture de
   n'importe quel contact « portail activé » par la clé anon — pas liée à
   la valeur précise du jeton (le filtrage réel est dans le code de la
   page, pas en base, §1.5). Je le signale comme risque préexistant : veux-tu
   que ce chantier le corrige aussi (ex. RPC `security definer` qui valide
   le jeton exact), ou c'est explicitement hors scope ?
8. **Calendrier de déploiement** : les étapes 6 et 7 demandent un temps de
   « bake » entre chaque sous-étape pour rester sûres — combien de temps
   peux-tu/veux-tu y consacrer (quelques jours ? quelques semaines ?) — ça
   change directement le découpage en prompts que je recommanderai.

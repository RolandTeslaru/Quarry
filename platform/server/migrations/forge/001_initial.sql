-- 001_initial — the `forge` schema.
--
-- Forge: recipes (how to compute resources, published by producers), builds and
-- their jobs (docs/design/forge.md), none of them a library resource; and schedules,
-- which are (docs/design/schedules.md).
--
-- Living document until launch: schema changes are edits to this file, not new
-- numbered migrations. Source of truth for the design: docs/design/forge.md.

CREATE SCHEMA IF NOT EXISTS forge;

-- RID types, built on foundations.rid. Outputs, input datasets and producers are other services' resources,
-- referenced through library.resource (rule 3); what's opened on an output (a Catalog transaction) has no FK.
CREATE DOMAIN forge.recipe_rid AS foundations.rid CHECK (VALUE LIKE 'ri.forge.main.recipe.%');
CREATE DOMAIN forge.build_rid    AS foundations.rid CHECK (VALUE LIKE 'ri.forge.main.build.%');
CREATE DOMAIN forge.job_rid      AS foundations.rid CHECK (VALUE LIKE 'ri.forge.main.job.%');
CREATE DOMAIN forge.schedule_rid AS foundations.rid CHECK (VALUE LIKE 'ri.forge.main.schedule.%');

-- ── recipes ────────────────────────────────────────────────────────────

-- Immutable: one row per publish, never updated.
CREATE TABLE forge.recipe (
    rid           forge.recipe_rid PRIMARY KEY,
    producer_rid  foundations.rid NOT NULL REFERENCES library.resource (rid) ON DELETE RESTRICT,   -- the workspace (later: pipeline)
    branch        text NOT NULL,
    runtime_config jsonb NOT NULL,                -- Forge.Runtime.Config: which runtime runs it, and what that runtime needs
    compute       jsonb NOT NULL,                 -- Forge.Recipe.Compute: cores and memory per job
    published_by  identity.user_rid REFERENCES identity.user(rid),
    published_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX recipe_producer ON forge.recipe (producer_rid, branch);

-- Each resource the recipe needs, and the permission its publisher and its builds' creators must hold on it.
-- Datasets it reads, at read. Credentials its runtime connects with: read when Quarry's runtime holds the values
-- (a sync), write when the recipe's own code does (a transform), as revealing them takes. Sources its code connects
-- to, at write: Data Connection reveals their credentials to the job. The publisher sets it.
CREATE TABLE forge.recipe_input (
    recipe_rid         forge.recipe_rid  NOT NULL REFERENCES forge.recipe(rid) ON DELETE CASCADE,
    resource_rid       foundations.rid   NOT NULL REFERENCES library.resource (rid) ON DELETE RESTRICT,
    kind               text              NOT NULL CHECK (kind IN ('dataset', 'credential', 'source')),
    gatekeeper_action  gatekeeper.action NOT NULL,
    PRIMARY KEY (recipe_rid, resource_rid),
    CHECK ((kind = 'dataset'    AND resource_rid LIKE 'ri.catalog.main.dataset.%'     AND gatekeeper_action = 'read')
        OR (kind = 'credential' AND resource_rid LIKE 'ri.keychain.main.credential.%' AND gatekeeper_action IN ('read', 'write'))
        OR (kind = 'source'     AND resource_rid LIKE 'ri.data-connection.main.source.%' AND gatekeeper_action = 'write'))
);

CREATE INDEX recipe_input_reader ON forge.recipe_input (resource_rid);   -- what needs this resource

-- Each resource the recipe writes — datasets, so far.
CREATE TABLE forge.recipe_output (
    recipe_rid    forge.recipe_rid NOT NULL REFERENCES forge.recipe(rid) ON DELETE CASCADE,
    resource_rid  foundations.rid NOT NULL REFERENCES library.resource (rid) ON DELETE RESTRICT,
    output        jsonb NOT NULL,                 -- Forge.Recipe.Output: its kind, and how a job writes it
    PRIMARY KEY (recipe_rid, resource_rid)
);

-- The pointer: which recipe computes this resource on this branch. The key is "one producer per resource per branch".
CREATE TABLE forge.current_recipe (
    resource_rid  foundations.rid NOT NULL REFERENCES library.resource (rid) ON DELETE CASCADE,
    branch        text NOT NULL,
    recipe_rid    forge.recipe_rid NOT NULL REFERENCES forge.recipe(rid) ON DELETE RESTRICT,
    PRIMARY KEY (resource_rid, branch)
);

CREATE INDEX current_recipe_by_recipe ON forge.current_recipe (recipe_rid);

-- ── schedules ────────────────────────────────────────────────────────────

-- A library resource: name, description and folder are its library row's.
CREATE TABLE forge.schedule (
    rid               forge.schedule_rid PRIMARY KEY,
    type              text NOT NULL DEFAULT 'schedule' CHECK (type = 'schedule'),
    trigger           jsonb NOT NULL,             -- Forge.Schedule.Trigger: { type: 'time', cron, timeZone } | { type: 'event', event, datasetRids }
    target            jsonb NOT NULL,             -- Forge.Build.Target, as a build's
    force_build       boolean NOT NULL,
    failure_strategy  jsonb NOT NULL,             -- Forge.Build.FailureStrategy
    owner_rid         identity.user_rid NOT NULL REFERENCES identity.user(rid),   -- its builds run as them
    paused            boolean NOT NULL DEFAULT false,
    last_firing       jsonb,                      -- Forge.Schedule.Firing; NULL: it never fired
    FOREIGN KEY (rid, type) REFERENCES library.resource (rid, type) ON DELETE RESTRICT
);

CREATE INDEX schedule_trigger_datasets ON forge.schedule USING gin ((trigger -> 'datasetRids'));   -- what fires on this dataset
CREATE INDEX schedule_target           ON forge.schedule USING gin ((target -> 'resourceRids'));   -- what builds this resource

-- ── builds and jobs ──────────────────────────────────────────────────────

CREATE TABLE forge.build (
    rid               forge.build_rid PRIMARY KEY,
    branch            text NOT NULL,
    fallback_branches text[] NOT NULL DEFAULT '{}',
    target            jsonb NOT NULL,             -- Forge.Build.Target: { type, resourceRids, inputRids? }
    plan              jsonb NOT NULL,             -- Forge.Build.Plan: { roots, children } — fixed at creation
    force_build       boolean NOT NULL DEFAULT false,
    failure_strategy  jsonb NOT NULL,             -- Forge.Build.FailureStrategy: { onJobFailure, jobRetryCount }
    status            text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'succeeded', 'failed', 'canceled')),
    created_by        identity.user_rid REFERENCES identity.user(rid),   -- NULL = the system
    schedule_rid      forge.schedule_rid REFERENCES library.resource (rid) ON DELETE RESTRICT,   -- NULL: started by hand; kept through a purge, the tombstone
    created_at        timestamptz NOT NULL DEFAULT now(),
    finished_at       timestamptz,
    CHECK ((status = 'running') = (finished_at IS NULL))
);

CREATE INDEX build_target  ON forge.build USING gin ((target -> 'resourceRids'));  -- builds of this resource
CREATE INDEX build_latest  ON forge.build (created_at DESC);
CREATE INDEX build_by_schedule ON forge.build (schedule_rid, created_at DESC) WHERE schedule_rid IS NOT NULL;

CREATE TABLE forge.job (
    rid           forge.job_rid PRIMARY KEY,
    build_rid     forge.build_rid NOT NULL REFERENCES forge.build(rid) ON DELETE CASCADE,
    recipe_rid    forge.recipe_rid NOT NULL REFERENCES forge.recipe(rid) ON DELETE RESTRICT,
    status        text NOT NULL DEFAULT 'waiting'
                  CHECK (status IN ('waiting', 'queued', 'running', 'succeeded', 'failed', 'canceled')),
    attempt       integer NOT NULL DEFAULT 1 CHECK (attempt >= 1),
    failure       jsonb,                          -- { message }
    inputs        jsonb,                          -- { <dataset rid>: <sequence> }: the versions it reads, pinned when it's claimed
    queued_at     timestamptz,                    -- may run from here: a root at initialization, a child when its last parent finished, a retried attempt — its message added to durable.outbox
    started_at    timestamptz,                    -- a ForgeAgent took it
    heartbeat_at  timestamptz,                    -- not indexed, so heartbeats stay HOT updates
    finished_at   timestamptz,
    CHECK ((status IN ('succeeded', 'failed', 'canceled')) = (finished_at IS NOT NULL)),
    CHECK (status NOT IN ('running', 'succeeded', 'failed') OR started_at IS NOT NULL),
    UNIQUE (build_rid, recipe_rid)                -- one job per node of the plan
);

-- Which job will write each resource on a branch: taken for every output of a build when it's created, all or none,
-- and released when the job finishes. Another build of one of them is refused meanwhile. Forge's alone: what the job
-- writes into (a Catalog transaction, an index version) is opened by its owner only when the job is claimed.
CREATE TABLE forge.output_lock (
    resource_rid  foundations.rid NOT NULL REFERENCES library.resource (rid) ON DELETE CASCADE,
    branch        text NOT NULL,
    build_rid     forge.build_rid NOT NULL REFERENCES forge.build(rid) ON DELETE CASCADE,
    job_rid       forge.job_rid NOT NULL REFERENCES forge.job(rid) ON DELETE CASCADE,
    PRIMARY KEY (resource_rid, branch)
);

CREATE INDEX output_lock_job ON forge.output_lock (job_rid);

-- ── row-level security (gatekeeper/001_initial.sql explains the setup) ─────
--
-- A recipe is its producer's: seen with discover on it, published with write on it — plus
-- read on each input and write on each output. A build is seen by whoever can discover one of
-- its targets, and created or changed by whoever can write all of them; its jobs follow it.

-- A recipe's producer, a build's targets — whatever the user can see — for the policies below.
CREATE FUNCTION forge.producer_of(p_recipe text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT producer_rid FROM forge.recipe WHERE rid = p_recipe
$$;

CREATE FUNCTION forge.targets_of(p_build text) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT ARRAY(SELECT jsonb_array_elements_text(target -> 'resourceRids')) FROM forge.build WHERE rid = p_build
$$;

-- Discover on any target.
CREATE FUNCTION forge.sees(p_targets text[]) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT EXISTS (SELECT 1 FROM unnest(p_targets) AS target WHERE gatekeeper.can(target, 'discover'))
$$;

-- Write on every target.
CREATE FUNCTION forge.writes(p_targets text[]) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT NOT EXISTS (SELECT 1 FROM unnest(p_targets) AS target WHERE NOT gatekeeper.can(target, 'write'))
$$;

ALTER TABLE forge.recipe ENABLE ROW LEVEL SECURITY;
CREATE POLICY discover ON forge.recipe FOR SELECT TO quarry_user USING (gatekeeper.can(producer_rid, 'discover'));
CREATE POLICY publish  ON forge.recipe FOR INSERT TO quarry_user WITH CHECK (gatekeeper.can(producer_rid, 'write'));

ALTER TABLE forge.recipe_input ENABLE ROW LEVEL SECURITY;
CREATE POLICY discover ON forge.recipe_input FOR SELECT TO quarry_user
    USING (gatekeeper.can(forge.producer_of(recipe_rid), 'discover'));
CREATE POLICY publish  ON forge.recipe_input FOR INSERT TO quarry_user
    WITH CHECK (gatekeeper.can(forge.producer_of(recipe_rid), 'write') AND gatekeeper.can(resource_rid, gatekeeper_action));

ALTER TABLE forge.recipe_output ENABLE ROW LEVEL SECURITY;
CREATE POLICY discover ON forge.recipe_output FOR SELECT TO quarry_user
    USING (gatekeeper.can(forge.producer_of(recipe_rid), 'discover'));
CREATE POLICY publish  ON forge.recipe_output FOR INSERT TO quarry_user
    WITH CHECK (gatekeeper.can(forge.producer_of(recipe_rid), 'write') AND gatekeeper.can(resource_rid, 'write'));

ALTER TABLE forge.current_recipe ENABLE ROW LEVEL SECURITY;
CREATE POLICY discover ON forge.current_recipe FOR SELECT TO quarry_user USING (gatekeeper.can(resource_rid, 'discover'));
CREATE POLICY point    ON forge.current_recipe FOR INSERT TO quarry_user WITH CHECK (gatekeeper.can(resource_rid, 'write'));
CREATE POLICY unpoint  ON forge.current_recipe FOR DELETE TO quarry_user USING (gatekeeper.can(resource_rid, 'write'));

ALTER TABLE forge.build ENABLE ROW LEVEL SECURITY;
CREATE POLICY discover ON forge.build FOR SELECT TO quarry_user
    USING (forge.sees(ARRAY(SELECT jsonb_array_elements_text(target -> 'resourceRids'))));
CREATE POLICY create_  ON forge.build FOR INSERT TO quarry_user
    WITH CHECK (forge.writes(ARRAY(SELECT jsonb_array_elements_text(target -> 'resourceRids'))));
CREATE POLICY change   ON forge.build FOR UPDATE TO quarry_user
    USING (forge.writes(ARRAY(SELECT jsonb_array_elements_text(target -> 'resourceRids'))))
    WITH CHECK (forge.writes(ARRAY(SELECT jsonb_array_elements_text(target -> 'resourceRids'))));

ALTER TABLE forge.job ENABLE ROW LEVEL SECURITY;
CREATE POLICY discover ON forge.job FOR SELECT TO quarry_user USING (forge.sees(forge.targets_of(build_rid)));
CREATE POLICY create_  ON forge.job FOR INSERT TO quarry_user WITH CHECK (forge.writes(forge.targets_of(build_rid)));
CREATE POLICY change   ON forge.job FOR UPDATE TO quarry_user
    USING (forge.writes(forge.targets_of(build_rid))) WITH CHECK (forge.writes(forge.targets_of(build_rid)));

-- A schedule is read with read on it, and made or changed with write on it, as a resource is.
ALTER TABLE forge.schedule ENABLE ROW LEVEL SECURITY;
CREATE POLICY read    ON forge.schedule FOR SELECT TO quarry_user USING (gatekeeper.can(rid, 'read'));
CREATE POLICY create_ ON forge.schedule FOR INSERT TO quarry_user WITH CHECK (gatekeeper.can(rid, 'write'));
CREATE POLICY change  ON forge.schedule FOR UPDATE TO quarry_user
    USING (gatekeeper.can(rid, 'write')) WITH CHECK (gatekeeper.can(rid, 'write'));

-- Taken with write on the resource, as a build is; released by whoever may change the build.
ALTER TABLE forge.output_lock ENABLE ROW LEVEL SECURITY;
CREATE POLICY discover ON forge.output_lock FOR SELECT TO quarry_user USING (gatekeeper.can(resource_rid, 'discover'));
CREATE POLICY take     ON forge.output_lock FOR INSERT TO quarry_user WITH CHECK (gatekeeper.can(resource_rid, 'write'));
CREATE POLICY release  ON forge.output_lock FOR DELETE TO quarry_user USING (forge.writes(forge.targets_of(build_rid)));

-- ── durable events Forge listens to (Forge.EventListener) ──
--
-- Catalog's dataset updates and its own succeeded jobs: what event-triggered schedules fire on.

INSERT INTO durable.event_listener (topic, queue_name) VALUES ('catalog:dataset:updated', 'forge.schedule-dataset-updated');
INSERT INTO durable.event_listener (topic, queue_name) VALUES ('forge:job:succeeded', 'forge.schedule-job-succeeded');

-- ── the service's roles: forge_service, forge_user (foundations.create_service_roles) ──
-- Its one resource type: schedules. Recipes, builds and jobs aren't Library resources.
SELECT foundations.create_service_roles('forge', ARRAY['schedule']);

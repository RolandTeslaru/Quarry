-- 001_initial — the `os_environment` schema.
--
-- OS Environs (docs/design/os-environs.md): the nodes (the machines), and the containers (environs) they run for
-- other services. Neither is a library resource: only the service reads and writes them, users never do.
--
-- Living document until launch: schema changes are edits to this file, not new
-- numbered migrations. Source of truth for the design: docs/design/database.md.

CREATE SCHEMA IF NOT EXISTS os_environment;

-- RID types, built on foundations.rid.
CREATE DOMAIN os_environment.node_rid    AS foundations.rid CHECK (VALUE LIKE 'ri.os-environment.main.node.%');
CREATE DOMAIN os_environment.environ_rid AS foundations.rid CHECK (VALUE LIKE 'ri.os-environment.main.environ.%');

CREATE TABLE os_environment.node (
    rid           os_environment.node_rid PRIMARY KEY,
    name          text NOT NULL UNIQUE,                    -- the machine's: registering again under it updates the row
    url           text NOT NULL,                           -- where the service reaches it
    registered_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at  timestamptz                              -- its last heartbeat (null until the first): Ready if recent, Lost if not. Not indexed: beats stay HOT updates
);

CREATE TABLE os_environment.environ (
    rid            os_environment.environ_rid PRIMARY KEY,
    owner          text NOT NULL CHECK (owner ~ '^[a-z][a-z0-9-]*$'),     -- the service that keeps it
    key            text NOT NULL CHECK (length(key) BETWEEN 1 AND 200),   -- what the owner finds it by
    image          text NOT NULL,
    spec_hash      text NOT NULL,                          -- what it was materialized from (image, files, env, volumes, setup), hashed: another rematerializes it
    compute        jsonb NOT NULL,                         -- { cpuCores, memoryGb }: another is applied in place
    idle_minutes   integer NOT NULL CHECK (idle_minutes > 0),
    node_rid       os_environment.node_rid NOT NULL REFERENCES os_environment.node (rid) ON DELETE RESTRICT,
    state          text NOT NULL DEFAULT 'creating' CHECK (state IN ('creating', 'running', 'stopped', 'failed')),
    failure        jsonb,                                  -- { message }: why creating it failed
    created_at     timestamptz NOT NULL DEFAULT now(),
    last_active_at timestamptz NOT NULL DEFAULT now(),     -- not indexed, so each exec's update stays HOT
    CHECK ((state = 'failed') = (failure IS NOT NULL)),
    UNIQUE (owner, key)                                    -- two first probes at once: one creates it, the other finds it
);

-- The idle sweep: each node's running environs.
CREATE INDEX environ_running ON os_environment.environ (node_rid) WHERE state = 'running';

-- Only the service's own role sees them (its policy is added below); users have no policy, so no rows.
ALTER TABLE os_environment.node    ENABLE ROW LEVEL SECURITY;
ALTER TABLE os_environment.environ ENABLE ROW LEVEL SECURITY;

-- ── the service's roles: os_environment_service, os_environment_user (foundations.create_service_roles) ──
-- No resource types: nothing here is a Library resource.
SELECT foundations.create_service_roles('os_environment', ARRAY[]::text[]);

-- 001_initial — the `holocron` schema.
--
-- What Holocron, the ontology's object storage, keeps in the main database: the edit queue. Its index servers
-- hold the indexes and nothing else. Part of the Ontology application, whose types these rows point at.
--
-- Living document until launch: schema changes are edits to this file, not new
-- numbered migrations.

CREATE SCHEMA IF NOT EXISTS holocron;

-- RID types, built on foundations.rid. An edit is the Ontology's (Ontology.Edit), kept here.
CREATE DOMAIN holocron.edit_rid AS foundations.rid CHECK (VALUE LIKE 'ri.ontology.main.edit.%');

-- ── the edit queue ───────────────────────────────────────────────────────
--
-- Every edit (Ontology.Edit): one change to one object, written by an action. Appended in the order the actions
-- ran and never changed: an object is its backing row with its edits applied in that order. An object is named
-- by its object type and its primary key (Ontology.Object.PK).

-- Each object type's count of the actions that edited it: an action's place in that type's queue is the next one,
-- written on each of its edits of that type, so nothing reads half an action. Taking it locks the row until the
-- action's transaction ends: the type's next action waits, its edits commit in order, and a rollback gives the
-- number back. Holocron's own: no user reads it.
CREATE TABLE holocron.edit_counter (
    object_type_rid  foundations.rid PRIMARY KEY REFERENCES library.resource (rid) ON DELETE CASCADE,
    last_sequence    bigint NOT NULL CHECK (last_sequence >= 1)   -- the type's edits are numbered 1 to this
);

CREATE TABLE holocron.edit_queue (
    rid              holocron.edit_rid PRIMARY KEY,
    sequence         bigint NOT NULL,                            -- its action's place in its object type's queue (holocron.edit_counter)
    action_type_rid  foundations.rid NOT NULL                    -- what wrote it. No reference: it stays when the action type is gone
                     CHECK (action_type_rid LIKE 'ri.ontology.main.action-type.%'),
    object_type_rid  foundations.rid NOT NULL REFERENCES library.resource (rid) ON DELETE CASCADE
                     CHECK (object_type_rid LIKE 'ri.ontology.main.object-type.%'),
    primary_key      text NOT NULL CHECK (primary_key <> ''),    -- the object's (Ontology.Object.PK), as text
    kind             text NOT NULL CHECK (kind IN ('create', 'modify', 'delete')),
    properties       jsonb NOT NULL DEFAULT '{}',                -- { <property>: <value> }: null empties one, one left out is untouched
    created_by       identity.user_rid NOT NULL REFERENCES identity.user(rid),   -- who ran the action
    created_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (object_type_rid, sequence, primary_key),            -- one edit per object per action; an object type's edits, in order
    CHECK (kind <> 'delete' OR properties = '{}')               -- a delete names no properties
);

-- ── row-level security (gatekeeper/001_initial.sql explains the setup) ─────
--
-- An edit is read by whoever may read its object type. No policy lets a user write one yet: who may run an
-- action is decided with action submission. Until then only the service appends.

ALTER TABLE holocron.edit_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE holocron.edit_counter ENABLE ROW LEVEL SECURITY;
CREATE POLICY read ON holocron.edit_queue FOR SELECT TO quarry_user USING (gatekeeper.can(object_type_rid, 'read'));

-- ── the service's roles: holocron_service, holocron_user (foundations.create_service_roles) ──
SELECT foundations.create_service_roles('holocron', ARRAY[]::text[]);

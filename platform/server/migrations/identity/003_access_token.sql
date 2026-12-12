CREATE DOMAIN identity.access_token_rid AS foundations.rid
    CHECK (VALUE LIKE 'ri.identity.main.access-token.%');

CREATE TABLE identity.access_token (
    rid          identity.access_token_rid PRIMARY KEY,
    user_rid     identity.user_rid NOT NULL REFERENCES identity.user(rid),
    name         text NOT NULL,
    prefix       text NOT NULL,
    hash         bytea NOT NULL UNIQUE,
    scope        jsonb NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz,
    last_used_at timestamptz,
    revoked_at   timestamptz
);

CREATE INDEX access_token_by_user ON identity.access_token (user_rid);

ALTER TABLE identity.access_token ENABLE ROW LEVEL SECURITY;

CREATE POLICY own_tokens ON identity.access_token TO quarry_user
    USING (user_rid = current_setting('app.user_rid', true));

GRANT SELECT (rid, user_rid, name, prefix, scope, created_at, expires_at, last_used_at, revoked_at),
      INSERT (rid, user_rid, name, prefix, hash, scope, expires_at),
      UPDATE (revoked_at)
    ON identity.access_token TO quarry_user;

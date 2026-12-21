ALTER TABLE constellation.constellation
    ADD COLUMN links jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN searches jsonb NOT NULL DEFAULT '[]'::jsonb;

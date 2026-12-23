-- Counts saves. A save names the one it started from, so a stale window can't replace a newer document.
ALTER TABLE dossier.dossier ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1);

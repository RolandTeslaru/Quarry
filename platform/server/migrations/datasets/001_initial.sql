-- Moving the existing domains preserves every RID and its prefix, including references in other applications.
ALTER DOMAIN catalog.dataset_rid SET SCHEMA datasets;
ALTER DOMAIN catalog.view_rid SET SCHEMA datasets;
ALTER TABLE catalog.dataset SET SCHEMA datasets;
ALTER TABLE catalog.view SET SCHEMA datasets;

ALTER TABLE datasets.view ADD FOREIGN KEY (dataset_rid) REFERENCES datasets.dataset (rid) ON DELETE CASCADE;

GRANT USAGE ON SCHEMA datasets TO quarry_user, quarry_service;

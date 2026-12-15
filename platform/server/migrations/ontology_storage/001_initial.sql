-- Keep generation numbers, active leases, indexes and row policies intact.
ALTER TABLE holocron.generation SET SCHEMA ontology_storage;

GRANT USAGE ON SCHEMA ontology_storage TO quarry_user, quarry_service;

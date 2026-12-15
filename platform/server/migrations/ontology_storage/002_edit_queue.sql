-- Move pending edits and their sequence counters together, preserving the existing grants and policies.
ALTER DOMAIN holocron.edit_rid SET SCHEMA ontology_storage;
ALTER TABLE holocron.edit_counter SET SCHEMA ontology_storage;
ALTER TABLE holocron.edit_queue SET SCHEMA ontology_storage;

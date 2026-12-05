-- 002_drop_source_workspace — sources no longer have a code workspace: a sync's recipe is published by Data Connection
-- itself, and its job runs the connector template straight from Quarry's repository.
ALTER TABLE data_connection.source DROP COLUMN IF EXISTS workspace_rid;

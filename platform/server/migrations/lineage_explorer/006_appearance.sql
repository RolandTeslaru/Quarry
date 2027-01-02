-- How an exploration is drawn is one value (LineageExplorer.Exploration.Appearance). Its edge type was the only part of it until now.
ALTER TABLE lineage_explorer.exploration
    ADD COLUMN appearance jsonb;

-- The explorations there already keep their edge type, and look as they did.
UPDATE lineage_explorer.exploration SET
    appearance = jsonb_build_object(
        'edgeType', edge_type,
        'arrows',   'filled'
    );

ALTER TABLE lineage_explorer.exploration
    ALTER COLUMN appearance SET NOT NULL,
    DROP COLUMN edge_type;

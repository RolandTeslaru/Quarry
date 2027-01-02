-- How a graph is drawn is one value (Constellation.Appearance). Its edge style was the only part of it until now.
ALTER TABLE constellation.constellation
    ADD COLUMN appearance jsonb;

-- The graphs there already keep their edge style, and look as they did.
UPDATE constellation.constellation SET
    appearance = jsonb_build_object(
        'edgeType',       edge_type,
        'arrows',         'filled',
        'showLinkLabels', true,
        'showNames',      true,
        'showTypes',      false
    );

ALTER TABLE constellation.constellation
    ALTER COLUMN appearance SET NOT NULL,
    DROP COLUMN edge_type;

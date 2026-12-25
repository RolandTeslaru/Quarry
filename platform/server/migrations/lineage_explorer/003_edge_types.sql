-- 'floating' was a straight line from border to border, which 'straight' now is on every canvas.
UPDATE lineage_explorer.exploration SET edge_type = 'straight' WHERE edge_type = 'floating';

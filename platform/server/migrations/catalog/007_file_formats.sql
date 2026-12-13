-- Each resource owns its accepted formats. Additions still require a format, key and byte count.
ALTER TABLE catalog.transaction_change DROP CONSTRAINT transaction_change_format_check;

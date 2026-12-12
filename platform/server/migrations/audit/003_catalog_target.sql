CREATE OR REPLACE FUNCTION audit.on_commit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    PERFORM audit.record_change(NEW.target_rid, jsonb_build_object(
        'op',             'commit',
        'transactionRid', NEW.rid,
        'type',           NEW.type,
        'sequence',       NEW.sequence));
    RETURN NULL;
END $$;

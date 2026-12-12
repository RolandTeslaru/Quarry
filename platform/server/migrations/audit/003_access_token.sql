CREATE FUNCTION audit.on_access_token() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM audit.record_change(NEW.rid, jsonb_build_object('op', 'create'));
    ELSE
        PERFORM audit.record_change(NEW.rid, jsonb_build_object('op', 'revoke'));
    END IF;

    RETURN NULL;
END $$;

CREATE TRIGGER audit_access_token
    AFTER INSERT OR UPDATE OF revoked_at ON identity.access_token
    FOR EACH ROW EXECUTE FUNCTION audit.on_access_token();

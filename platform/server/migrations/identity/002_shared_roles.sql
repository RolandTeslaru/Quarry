-- Identity has no resource rows. The server checks workspace administration.
GRANT USAGE ON SCHEMA identity TO quarry_user, quarry_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON identity.user, identity.group, identity.group_member
    TO quarry_user, quarry_service;

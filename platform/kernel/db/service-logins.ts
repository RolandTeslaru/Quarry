import { sql, type Kysely } from 'kysely';

/** Lets `role` log in with the password in `url` — which must log in as it. `variable` names the URL, for the error. */
export async function setLogin(database: Kysely<unknown>, role: string, url: string, variable: string): Promise<void> {
    const { username, password } = new URL(url);

    if (username !== role)
        throw new Error(`${variable} must log in as ${role}, not ${username}`);

    // ALTER ROLE takes no parameters: the password goes in as a quoted literal.
    await sql`alter role ${sql.id(role)} with login password ${sql.lit(decodeURIComponent(password))}`.execute(database);
}

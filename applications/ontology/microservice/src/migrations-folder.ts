import * as path from 'node:path';

/** The migrations of the database this service owns: its tabular index server's (`migrations/bookkeeping`). src/ sits beside them. */
export const MIGRATIONS_FOLDER = path.resolve(__dirname, '../migrations');

import * as path from 'node:path';

// src/ → microservice/ → code-workspace/ → applications/ → repo root. In containers, paths come absolute.
const root = (file: string) => path.resolve(__dirname, '../../../../', file);

/** A path from the environment: absolute as given, or relative to the repo root (as .env files are). */
export const resolveEnvPath = (value: string) => root(value);

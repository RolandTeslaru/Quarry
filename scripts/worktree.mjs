import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { basename, join } from 'node:path'
import { parseEnv } from 'node:util'

const AUTH_OVERRIDE = '.data/worktree-auth.yml'
const COMPOSE_FILES = `docker-compose.yml:${AUTH_OVERRIDE}`
const SERVICES      = ['postgres', 'postgres-ontology-index', 'redis', 'seaweedfs']

const git     = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const readEnv = file => parseEnv(readFileSync(file, 'utf8'))
const secret  = () => randomBytes(32).toString('hex')



// T3 runs this before npm install, so setup uses only Node and the local Docker CLI.
async function setup() {

    const root = git('rev-parse', '--show-toplevel')
    const main = git('worktree', 'list', '--porcelain', '-z').split('\0')[0].slice('worktree '.length)

    if (root === main)
        throw new Error('Worktree setup requires a linked checkout. The main checkout was left unchanged.')

    process.chdir(root)

    if (!existsSync('.env'))
        await configure(main)

    const env = readEnv('.env')

    if (!env.COMPOSE_PROJECT_NAME?.startsWith('quarry-wt-') || env.COMPOSE_FILE !== COMPOSE_FILES || !existsSync(AUTH_OVERRIDE))
        throw new Error('This worktree has a custom .env. Its configuration and services were left unchanged.')

    // A shell may be pointed at the remote cluster or have another worktree's Compose settings.
    const context = process.platform === 'darwin' ? 'desktop-linux' : 'default'
    const compose = (...args) => execFileSync('docker', ['--context', context, 'compose', ...args], {
        env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
        },
        stdio: 'inherit',
    })

    compose('up', '-d', '--wait', '--wait-timeout', '90', ...SERVICES)
    compose('run', '--rm', '--no-deps', 'seaweedfs-init')

    console.log(`${env.COMPOSE_PROJECT_NAME} ready. API ${env.QUARRY_SERVER_URL} · Web ${env.APP_URL}`)
}



// Reserve all ports together so simultaneous worktree setups get distinct assignments.
async function allocatePorts() {

    const sockets = Array.from({ length: 9 }, () => createServer().listen(0, '127.0.0.1'))

    try {
        await Promise.all(sockets.map(socket => once(socket, 'listening')))

        return sockets.map(socket => socket.address().port)
    }
    finally {
        for (const socket of sockets)
            socket.close()
    }
}



async function configure(main) {

    const branch = git('branch', '--show-current') || basename(process.cwd())
    const slug   = branch.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 35)
    const suffix = `${slug}-${randomBytes(4).toString('hex')}`
    const name   = `quarry_${suffix.replaceAll('-', '_')}`
    const stack  = `quarry-wt-${suffix}`

    const [postgres, index, redis, storage, auth, api, proxy, worker, web] = await allocatePorts()
    const local    = port => `127.0.0.1:${port}`
    const frontend = `http://localhost:${web}`

    const defaults      = readEnv('.env.example')
    const shared        = readEnv(join(main, '.env'))
    const password      = secret()
    const indexPassword = secret()
    const indexAddress  = `${local(index)}/${name}_index`

    const env = {
        ...defaults,
        COMPOSE_PROJECT_NAME: stack,
        COMPOSE_FILE:         COMPOSE_FILES,

        POSTGRES_USER:     'postgres',
        POSTGRES_PASSWORD: password,
        POSTGRES_DB:       name,
        POSTGRES_PORT:     local(postgres),
        DATABASE_URL:      `postgres://postgres:${password}@${local(postgres)}/${name}`,

        HOLOCRON_TABULAR_INDEX_POSTGRES_USER:     'postgres',
        HOLOCRON_TABULAR_INDEX_POSTGRES_PASSWORD: indexPassword,
        HOLOCRON_TABULAR_INDEX_POSTGRES_DB:       `${name}_index`,
        HOLOCRON_TABULAR_INDEX_POSTGRES_PORT:     local(index),
        HOLOCRON_TABULAR_INDEX_MIGRATION_URL:     `postgres://postgres:${indexPassword}@${indexAddress}`,
        HOLOCRON_TABULAR_INDEX_DATABASE_URL:      `postgres://holocron_service:${secret()}@${indexAddress}`,
        HOLOCRON_TABULAR_INDEX_READ_URL:          `postgres://wayfinder_reader:${secret()}@${indexAddress}`,
        HOLOCRON_TABULAR_INDEX_JOB_HOST:          `host.docker.internal:${index}`,

        REDIS_PORT:       local(redis),
        REDIS_URL:        `redis://${local(redis)}`,
        S3_PORT:          local(storage),
        S3_ENDPOINT:      `http://${local(storage)}`,
        STORAGE_ENDPOINT: `http://host.docker.internal:${storage}`,
        S3_ACCESS_KEY:    'quarry-local',
        S3_SECRET_KEY:    secret(),

        GOTRUE_PORT:                  local(auth),
        GOTRUE_URL:                   shared.GOTRUE_URL ?? defaults.GOTRUE_URL,
        GOTRUE_JWT_SECRET:            shared.GOTRUE_JWT_SECRET ?? defaults.GOTRUE_JWT_SECRET,
        QUARRY_BOOTSTRAP_ADMIN_EMAIL: shared.QUARRY_BOOTSTRAP_ADMIN_EMAIL ?? defaults.QUARRY_BOOTSTRAP_ADMIN_EMAIL,
        QUARRY_INTERNAL_TOKEN:        secret(),
        QUARRY_ENCRYPTION_KEY:        secret(),

        KUBES_NAMESPACE: stack,
        KUBES_CONTEXT:   'docker-desktop',
        KUBES_NODE_HOST: '127.0.0.1',

        PORT:                              api,
        API_PORT:                          local(api),
        WORKER_PORT:                       worker,
        QUARRY_SERVER_URL:                 `http://${local(api)}`,
        CODE_WORKSPACE_SESSION_SERVER_URL: `http://host.docker.internal:${api}`,
        CODE_WORKSPACE_IDE_PROXY_PORT:     proxy,
        CODE_WORKSPACE_IDE_PROXY_URL:      `http://${local(proxy)}`,
        CODE_WORKSPACE_APP_URL:            frontend,
        APP_URL:                           frontend,
        CORS_ORIGIN:                       frontend,
    }

    // Only the main checkout runs GoTrue. A manually started local auth container gets a separate signing key.
    const override = `services:
  gotrue:
    profiles: [local-auth]
    environment:
      GOTRUE_JWT_SECRET: "${secret()}"
`

    const lines = Object.entries(env).map(([key, value]) => `${key}=${value}`)

    mkdirSync('.data', { recursive: true })
    writeFileSync(AUTH_OVERRIDE, override, { flag: 'wx', mode: 0o600 })
    writeFileSync('.env', lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 })
}



await setup()

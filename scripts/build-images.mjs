// Builds Quarry's images on the cluster's own Docker, where its pods find them, and has the image holder (Kubes'
// ImageHolderService) hold the new ones:
//
//   npm run build:images

import { execFileSync } from 'node:child_process'

// Kubes' IMAGE_HOLDER (applications/kubes/microservice/src/manifests.ts).
const IMAGE_HOLDER = 'daemonset/kubes-image-holder'

const BUILDS = [
    'build:code-workspace-ide',
    'build:python-transforms',
]

const { KUBES_CONTEXT, KUBES_DOCKER_CONTEXT, KUBES_NAMESPACE = 'quarry' } = process.env

const buildEnv = { ...process.env }

if (KUBES_DOCKER_CONTEXT)
    buildEnv.DOCKER_CONTEXT = KUBES_DOCKER_CONTEXT

const cluster = ['--namespace', KUBES_NAMESPACE]

if (KUBES_CONTEXT)
    cluster.push('--context', KUBES_CONTEXT)

for (const build of BUILDS) {
    execFileSync('npm', ['run', build], { env: buildEnv, stdio: 'inherit' })

    // Its containers still run the image as it was: nothing uses the new one until they're replaced.
    if (isHolderRunning())
        execFileSync('kubectl', [...cluster, 'rollout', 'restart', IMAGE_HOLDER], { stdio: 'inherit' })
}



// Not before the server's first start: it makes the holder.
function isHolderRunning() {
    const found = execFileSync('kubectl', [...cluster, 'get', IMAGE_HOLDER, '--ignore-not-found', '--output', 'name'])

    return found.length > 0
}

import * as CheckRunMod from "./CheckRun"
import * as CheckMod    from "./Check"
import * as ManifestMod from "./Manifest"
import * as QueueMod    from "./queue"
import * as SweepMod    from "./sweep"
import * as DurableQueueMod from "./durable-queue"
import * as ApiMod      from "./api"

/**
 * CI for Code Workspaces: a check run per pushed branch head — quarry-ci.yml's
 * steps, then its recipes published. docs/design/code-workspaces/checks.md.
 */
export namespace CI {
    export import CheckRun = CheckRunMod.CheckRun
    export import Check    = CheckMod.Check
    export import Manifest = ManifestMod.Manifest
    export import Queue    = QueueMod.Queue
    export import Sweep    = SweepMod.Sweep
    export import DurableQueue = DurableQueueMod.DurableQueue

    export import API = ApiMod.API
}
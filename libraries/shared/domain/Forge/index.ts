import * as RecipeMod  from "./Recipe"
import * as RuntimeMod from "./Runtime"
import * as BuildMod   from "./Build"
import * as JobMod     from "./Job"
import * as ScheduleMod from "./Schedule"
import * as EventMod   from "./Event"
import * as QueueMod   from "./queue"
import * as SweepMod   from "./sweep"
import * as DurableQueueMod from "./durable-queue"
import * as DurableEventMod from "./durable-event"
import * as EventListenerMod from "./EventListener"
import * as McpMod     from "./mcp"
import * as ApiMod     from "./api"

/** Builds: computing new versions of datasets from the recipes producers publish. See docs/design/forge.md. */
export namespace Forge {
    export import Recipe  = RecipeMod.Recipe
    export import Runtime = RuntimeMod.Runtime
    export import Build   = BuildMod.Build
    export import Job     = JobMod.Job
    export import Schedule = ScheduleMod.Schedule

    export import MCP   = McpMod.MCP
    export import API   = ApiMod.API
    export import Queue = QueueMod.Queue
    export import Sweep = SweepMod.Sweep
    export import DurableQueue = DurableQueueMod.DurableQueue
    export import DurableEvent = DurableEventMod.DurableEvent
    export import EventListener = EventListenerMod.EventListener
    export import Event = EventMod.Event
}

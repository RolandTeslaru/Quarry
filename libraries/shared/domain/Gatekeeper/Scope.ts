import { z } from "zod"
import { Resource } from "../Library/Resource"
import { Service as PlatformService } from "../Platform/Service"
import { Action } from "./Action"
import { Role } from "./Role"

export namespace Scope {

    export const Permission = z.union([
        Action.Name,
        z.literal("none"),
    ])
    export type Permission = z.infer<typeof Permission>



    export namespace Service {

        export const Schema = z.object({
            default:   Permission,
            resources: z.record(Resource.Rid, Permission),
        })
    }
    export type Service = z.infer<typeof Service.Schema>



    export const Schema = z.partialRecord(PlatformService.Name, Service.Schema)



    export function getRankCap(scope: Scope, name: PlatformService.Name, rid?: Resource.Rid): Role.Rank {
        const service = scope[name]

        if (!service)
            return 0

        let permission = service.default

        if (rid)
            permission = service.resources[rid] ?? service.default

        return permission === "none" ? 0 : Action.MINIMUM_RANK[permission]
    }
}
export type Scope = z.infer<typeof Scope.Schema>

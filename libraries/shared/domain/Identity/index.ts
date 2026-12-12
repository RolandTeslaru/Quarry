import * as UserMod         from "./User"
import * as InternalUserMod from "./InternalUser"
import * as GroupMod        from "./Group"
import * as AccessTokenMod  from "./AccessToken"
import * as EventMod        from "./Event"
import * as ApiMod          from "./api"

/** Who is in this workspace. Authentication itself is GoTrue's. */
export namespace Identity {
    export import User         = UserMod.User
    export import InternalUser = InternalUserMod.InternalUser
    export import Group        = GroupMod.Group
    export import AccessToken  = AccessTokenMod.AccessToken
    export import Event        = EventMod.Event

    export import API = ApiMod.API
}

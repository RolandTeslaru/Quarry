import { User } from "./User"

// Quarry's own accounts: members nobody signs in as, seeded by identity/001_initial.sql and marked `internal`.
// A service works as its account through tokens the server mints for it, with only what the account was granted.
export namespace InternalUser {

    // Holocron's: the owner of its project (Holocron.PROJECT_RID).
    export namespace Holocron {
        export const RID = User.Rid.parse("ri.identity.main.user.00000000-0000-7000-8000-000000000001")
    }

    // Data Connection's: the owner of its project (DataConnection.PROJECT_RID) and of every source's workspace.
    export namespace DataConnection {
        export const RID = User.Rid.parse("ri.identity.main.user.00000000-0000-7000-8000-000000000002")
    }
}

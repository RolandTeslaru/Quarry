import * as FileMod from "./File"

/** Object storage, shared by every service that keeps bytes: datasets now; uploads, attachments later. */
export namespace Storage {
    export import File = FileMod.File
}

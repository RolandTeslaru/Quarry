import type { Source } from "./Source"

// Where Data Connection's resources sit in the Library, under its project. Paths are by name, so they create the
// resources; Data Connection finds them again by the RIDs it stores.
//
//   /Data Connection/Sources/<source rid>     the source's code workspace: its connector, a file per sync
export namespace FS {

    // The source's code workspace.
    export const getCodeWorkspacePath = (sourceRid: Source.Rid): string =>
        `/Data Connection/Sources/${sourceRid}`
}

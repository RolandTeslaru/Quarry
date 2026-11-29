import type { Source } from "./Source"

// Its hidden folder at the root of each project with sources, created the first time one is: anyone with a role on the
// project has it on the folder too, so whoever runs a sync can read its code. Paths are by name, so they create the
// folder; Data Connection finds a workspace again by the RID it stores on its source.
//
//   /<project>/.data-connection/                 flagged hidden
//       <source rid>                             the source's code workspace: its connector, a file per sync
export namespace FS {

    const FOLDER_NAME = ".data-connection"

    // The project's hidden folder.
    export const getFolderPath = (projectName: string): string =>
        `/${projectName}/${FOLDER_NAME}`

    // The source's code workspace, named by RID: a source can be renamed, its workspace keeps its name.
    export const getCodeWorkspacePath = (projectName: string, sourceRid: Source.Rid): string =>
        `${getFolderPath(projectName)}/${sourceRid}`
}

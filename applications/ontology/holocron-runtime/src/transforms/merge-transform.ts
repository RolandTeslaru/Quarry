import type { PipelineJob } from '../pipeline-job';


// The merge transform: the object type's backing dataset and its objects' edits, joined on the primary key into the
// merged dataset the index transform will load. Not built yet: it waits for the edits store, so a merge job fails.
export namespace MergeTransform {

    export async function run(_job: PipelineJob): Promise<void> {
        throw new Error('The merge transform is not built yet');
    }
}

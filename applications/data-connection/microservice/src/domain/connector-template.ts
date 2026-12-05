import * as path from 'node:path';
import { DataConnection } from '@quarry/shared/domain';
import { RepositoryTemplate } from '@quarry/shared/server/repository-template';
import { REPOSITORY_ROOT } from '@quarry/platform-kernel/repository-root';

/** A source type's connector template, from Quarry's repository: what its probes and its syncs' jobs run. */
export namespace ConnectorTemplate {

    export const load = (definitionId: DataConnection.Source.DefinitionId): Promise<RepositoryTemplate.Loaded> => {

        const directory = DataConnection.getTemplateDirectory(definitionId);

        return RepositoryTemplate.load(path.join(REPOSITORY_ROOT, directory));
    };
}

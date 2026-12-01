import * as path from 'node:path';
import type { CodeWorkspace } from '@quarry/shared/domain';
import { REPOSITORY_ROOT } from '@quarry/platform-kernel/repository-root';

/** The templates a user picks from when creating a workspace, by id: each a folder under repository-templates/. */
export const TEMPLATE_DIRECTORIES: Record<CodeWorkspace.Template.Id, string> = {
    'python-transforms': path.join(REPOSITORY_ROOT, 'repository-templates/python-transforms'),
};

// Code Workspaces, as other applications and the main server see it: its module, and CodeWorkspaceService — the one way in.
export { CodeWorkspaceModule } from './code-workspace.module';
export { RunCheckModule } from './services/ci/check-run/run-check.module';
export { IDEProxyModule } from './services/ide-session/ide-proxy.module';
export { CodeWorkspaceService } from './code-workspace.service';
export { RepositoryTemplate } from './templates/repository-template';

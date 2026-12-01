import { Module } from '@nestjs/common';
import { CodeWorkspaceModule } from '../../code-workspace.module';
import { IDEProxy } from './ide-proxy';

/**
 * The IDE proxy, on its own port: browsers reach sessions through it. Apart from CodeWorkspaceModule, so only the
 * server listens: tests of Code Workspaces import that module alone.
 */
@Module({
    imports:   [CodeWorkspaceModule],
    providers: [IDEProxy],
})
export class IDEProxyModule {}

import { ForbiddenException, Injectable } from '@nestjs/common';
import { Propagation, TransactionHost } from '@nestjs-cls/transactional';
import type { z } from 'zod';
import { Audit, Foundations, Platform } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { AuditRepository, type NewEvent } from './audit.repository';

const STORE = Principal.SELF('audit.store');

@Injectable()
export class AuditService {

    private readonly log = System.log.withContext('Audit');



    constructor(private readonly repository: AuditRepository) {}



    public async store(jobId: string, record: Audit.Queue.Record.Job): Promise<void> {
        await this.repository.store(STORE, jobId, record);
    }



    public async record(principal: Principal, event: NewEvent): Promise<void> {

        if (principal.type === 'service')
            return;

        await this.repository.record(principal, event);
    }



    // A denial must survive the caller's rollback, and a failed audit must preserve the refusal.
    public async recordDenied(principal: Principal, resourceRid: Foundations.Rid, action: string): Promise<void> {

        if (principal.type === 'service')
            return;

        try {
            await TransactionHost.getInstance().withTransaction(Propagation.RequiresNew, () =>
                this.repository.record(principal, {
                    resourceRid,
                    action: 'denied',
                    detail: { action },
                }),
            );
        }
        catch (error) {
            this.log.error('Could not record a denial', {
                resourceRid,
                action,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }



    public recents(
        principal: Principal.User,
        query:     {
            application: Platform.Application.Id;
            limit:       number;
        },
    ): Promise<Audit.AccessEvent.Recent[]> {
        return this.repository.recents(principal, query);
    }



    public list(
        principal: Principal.User,
        filter:    z.output<typeof Audit.API.AccessEvent.List.Request>,
    ): Promise<Audit.AccessEvent[]> {

        if (principal.workspaceRole !== 'admin')
            throw new ForbiddenException('Requires the workspace admin role');

        return this.repository.list(Principal.SELF('audit.list'), filter);
    }
}

import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Catalog } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { TransactionService } from '../transaction.service';

import API = Catalog.API.Transaction;


// Mirrors Catalog.API.Transaction: leased transactions, for a writer in another process — a job's runtime, whose
// token is its starter's, capped by its scope. RLS needs write on each dataset.
@Controller('catalog/transactions')
export class TransactionController {

    constructor(private readonly transactions: TransactionService) {}



    @Post('open')
    public async open(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Open.Request)) body: API.Open.Request,
    ): Promise<API.Open.Response> {

        const transactions = await this.transactions.openBatch(principal, body.openings);

        return { transactions };
    }



    @Post('heartbeat')
    @HttpCode(204)
    public async heartbeat(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Heartbeat.Request)) body: API.Heartbeat.Request,
    ): Promise<void> {

        await this.transactions.heartbeatBatch(principal, body.transactions);
    }



    @Post('commit')
    @HttpCode(204)
    public async commit(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Commit.Request)) body: API.Commit.Request,
    ): Promise<void> {

        await this.transactions.commitBatch(principal, body.transactions, body.incrementalStates);
    }



    @Post('abort')
    @HttpCode(204)
    public async abort(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Abort.Request)) body: API.Abort.Request,
    ): Promise<void> {

        await this.transactions.abortBatch(principal, body.transactions);
    }



    @Post('incremental-states')
    public async getIncrementalStates(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GetIncrementalStates.Request)) body: API.GetIncrementalStates.Request,
    ): Promise<API.GetIncrementalStates.Response> {

        const states = await this.transactions.getIncrementalStates(principal, body.datasetRids);

        return { states };
    }
}

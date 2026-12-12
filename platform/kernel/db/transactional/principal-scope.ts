import { InternalServerErrorException } from '@nestjs/common';
import { sql, type QueryExecutorProvider } from 'kysely';
import { ClsServiceManager } from 'nestjs-cls';
import type { Principal } from '@quarry/platform-kernel/auth/principal';

const cls = ClsServiceManager.getClsService();



export class PrincipalScope {

    private busy = false;



    private constructor(
        private readonly connectionName?: string,
        private readonly principal?:      Principal,
    ) {}



    public static open(connectionName?: string): void {
        cls.set(scopeKey(connectionName), new PrincipalScope(connectionName));
    }



    public static current(connectionName?: string): PrincipalScope {
        return cls.get<PrincipalScope>(scopeKey(connectionName));
    }



    // Joined calls inherit the same parent scope. Only one child at a time may use its connection.
    public async run<R>(
        trx:       QueryExecutorProvider,
        principal: Principal,
        work:      () => Promise<R>,
    ): Promise<R> {

        if (this.busy)
            throw new InternalServerErrorException('Overlapping repository calls on one transaction must be awaited sequentially');

        this.busy = true;

        try {
            cls.set(scopeKey(this.connectionName), new PrincipalScope(this.connectionName, principal));

            // Holocron's named connection already logs in as its only role.
            if (this.connectionName || this.principal === principal)
                return await work();

            await setPrincipal(trx, principal);

            return await restoreAfter(trx, this.principal, work);
        }
        finally {
            this.busy = false;
        }
    }
}



function scopeKey(connectionName?: string): symbol {
    return Symbol.for(`quarry.principal.${connectionName ?? 'main'}`);
}



async function restoreAfter<R>(
    trx:       QueryExecutorProvider,
    principal: Principal | undefined,
    work:      () => Promise<R>,
): Promise<R> {

    let result: R;

    try {
        result = await work();
    }
    catch (error) {
        // An aborted PostgreSQL transaction rejects even SET. Preserve the error that aborted it.
        try {
            await setPrincipal(trx, principal);
        }
        finally {
            throw error;
        }
    }

    await setPrincipal(trx, principal);

    return result;
}



export async function setPrincipal(trx: QueryExecutorProvider, principal?: Principal): Promise<void> {

    const role    = principal?.type === 'service' ? 'quarry_service' : 'quarry_user';
    const userRid = principal && principal.type !== 'service' ? principal.userRid : '';
    const via     = principal?.type === 'delegate' ? principal.via : '';
    const scope   = principal?.type === 'user' && principal.scope ? JSON.stringify(principal.scope) : '';

    await sql`
        select set_config('role', ${role}, true),
               set_config('app.user_rid', ${userRid}, true),
               set_config('app.via', ${via}, true),
               set_config('app.scope', ${scope}, true)
    `.execute(trx);
}

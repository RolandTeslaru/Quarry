import { Module } from '@nestjs/common';
import { sql } from 'kysely';
import type { Gatekeeper, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { KernelModule } from '@quarry/platform-kernel/kernel.module';
import { ResourceHarness } from '@quarry/platform-kernel/testing/resource-harness';
import { startTestServer } from '@quarry/platform-kernel/testing/test-server';
import { OntologySemanticModule, OntologySemanticService } from '@quarry/ontology-semantic-microservice';

@Module({ imports: [KernelModule, OntologySemanticModule] })
class OntologyTestModule {}



export class OntologyHarness extends ResourceHarness {

    public readonly objectTypes = this.get(OntologySemanticService).objectTypes;
    public readonly linkTypes   = this.get(OntologySemanticService).linkTypes;
    public readonly actionTypes = this.get(OntologySemanticService).actionTypes;
    public readonly collector   = this.get(OntologySemanticService).collector;



    public static async start(): Promise<OntologyHarness> {
        return new OntologyHarness(await startTestServer(OntologyTestModule));
    }



    public async grant(granter: Principal.User, resourceRid: Library.Resource.Rid, member: Principal.User, role: Gatekeeper.Role.Name): Promise<void> {
        await sql`
            insert into gatekeeper.role_grant (resource_rid, user_rid, role, granted_by)
            values (${resourceRid}, ${member.userRid}, ${role}, ${granter.userRid})`.execute(this.owner);
    }



    public async countRows(table: string, column: string, value: string): Promise<number> {
        const { rows } = await sql<{ count: string }>`
            select count(*) from ${sql.table(table)} where ${sql.ref(column)} = ${value}`.execute(this.owner);

        return Number(rows[0].count);
    }



    public async trash(principal: Principal.User, rid: Library.Resource.Rid): Promise<void> {
        await sql`update library.resource set trashed_at = now(), trashed_by = ${principal.userRid} where rid = ${rid}`.execute(this.owner);
    }
}

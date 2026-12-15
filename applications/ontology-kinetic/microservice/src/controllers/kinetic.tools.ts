import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { MCP, Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { OntologyKineticService } from '../ontology-kinetic.service';

import Execute = Ontology.MCP.ActionType.Execute;



@Injectable()
export class KineticTools {

    public constructor(private readonly kinetic: OntologyKineticService) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_ontology_execute_action'),
        description:  'Execute an action by action type RID and return a receipt for each object edit. '
                    + 'Supply parameters by API name and object references as primary key strings. '
                    + 'Omit optional parameters to leave mapped values untouched. Null clears a value.',
        inputSchema:  Execute.Request,
        outputSchema: Execute.Response,
        annotations:  { destructiveHint: true },
    })
    public async executeAction(
        request: Execute.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Execute.Response> {

        const { rid, parameters } = request;

        const { edits } = await this.kinetic.executeAction(principal, rid, { parameters });

        return {
            edits: edits.map(edit => ({
                objectTypeRid: edit.objectTypeRid,
                primaryKey:    edit.primaryKey,
                kind:          edit.kind,
                sequence:      edit.sequence,
            })),
        };
    }
}

import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { Forge, MCP } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ScheduleService } from '../schedule.service';

import Tools = Forge.MCP;



@Injectable()
export class ScheduleTools {

    public constructor(
        private readonly schedules: ScheduleService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_forge_list_schedules'),
        description:  'List schedules and their last firing. Filter by a target or trigger resource RID. '
                    + 'Use nextOffset as offset to continue.',
        inputSchema:  Tools.ListSchedules.Request,
        outputSchema: Tools.ListSchedules.Response,
        annotations:  { readOnlyHint: true },
    })
    public async list(
        request: Tools.ListSchedules.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ListSchedules.Response> {

        const schedules = await this.schedules.list(principal, request);
        const { items, nextOffset } = MCP.Page.select(schedules, request);

        return {
            schedules: items.map(getSummary),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_forge_get_schedule'),
        description:  'Read a schedule’s trigger, build target, retry policy, pause state and last firing.',
        inputSchema:  Tools.GetSchedule.Request,
        outputSchema: Tools.GetSchedule.Response,
        annotations:  { readOnlyHint: true },
    })
    public async get(
        request: Tools.GetSchedule.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.GetSchedule.Response> {
        return getDefinition(await this.schedules.get(principal, request.scheduleRid));
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_forge_create_schedule'),
        description:  'Create an active schedule in a project or folder. It builds as its creator on a five-field '
                    + 'cron in an IANA time zone, or on dataset events. To build only the named outputs, use '
                    + 'target {"type":"manual","resourceRids":["<output dataset RID>"]}. '
                    + 'Fresh outputs are skipped unless forceBuild is true.',
        inputSchema:  Tools.CreateSchedule.Request,
        outputSchema: Tools.CreateSchedule.Response,
    })
    public async create(
        request: Tools.CreateSchedule.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.CreateSchedule.Response> {
        return getDefinition(await this.schedules.create(principal, request));
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_forge_edit_schedule'),
        description:  'Replace the entire schedule definition. Read it first and include the trigger, target, '
                    + 'forceBuild and failureStrategy to preserve unchanged settings. A manual target builds '
                    + 'only the named outputs. Fresh outputs are skipped unless forceBuild is true.',
        inputSchema:  Tools.EditSchedule.Request,
        outputSchema: Tools.EditSchedule.Response,
    })
    public async edit(
        request: Tools.EditSchedule.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.EditSchedule.Response> {

        const { scheduleRid, ...definition } = request;

        return getDefinition(await this.schedules.replace(principal, scheduleRid, definition));
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_forge_run_schedule'),
        description:  'Fire a schedule now as the caller. Check lastFiring.outcome, then use lastFiring.buildRid '
                    + 'with quarry_forge_get_build. A build may succeed with zero jobs when outputs are fresh.',
        inputSchema:  Tools.RunSchedule.Request,
        outputSchema: Tools.RunSchedule.Response,
    })
    public async run(
        request: Tools.RunSchedule.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.RunSchedule.Response> {
        return getSummary(await this.schedules.run(principal, request.scheduleRid));
    }
}



function getSummary(schedule: Forge.Schedule): Tools.ListSchedules.Entry {
    const { rid, name, paused, lastFiring } = schedule;

    return {
        rid,
        name,
        paused,
        lastFiring: lastFiring && {
            at:       lastFiring.at.toISOString(),
            outcome:  lastFiring.outcome,
            buildRid: lastFiring.buildRid,
        },
    };
}



function getDefinition(schedule: Forge.Schedule): Tools.GetSchedule.Response {
    const { trigger, target, forceBuild, failureStrategy } = schedule;

    return {
        ...getSummary(schedule),
        trigger,
        target,
        forceBuild,
        failureStrategy,
    };
}

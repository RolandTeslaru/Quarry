import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { OSEnvironment } from '@quarry/shared/domain';
import { OSEnvironmentNodeOnly } from '@quarry/platform-kernel/auth/current-principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { NodeService } from '../node.service';

const NodeRidParam = new ZodPipe(OSEnvironment.Node.Rid);

/** Nodes only (`/api/os-environment/nodes/…`, the node token). Mirrors OSEnvironment.API.AudienceNode in @quarry/shared. */
@OSEnvironmentNodeOnly()
@Controller('os-environment/nodes')
export class NodeHttpController {

    constructor(
        private readonly nodes: NodeService,
    ) {}

    @Post('register')
    @HttpCode(200)
    public async register(
        @Body(new ZodPipe(OSEnvironment.API.AudienceNode.Register.Request)) body: OSEnvironment.API.AudienceNode.Register.Request,
    ): Promise<OSEnvironment.API.AudienceNode.Register.Response> {
        return this.nodes.register(body);
    }

    @Post(':rid/heartbeat')
    @HttpCode(200)
    public async heartbeat(
        @Param('rid', NodeRidParam) rid: OSEnvironment.Node.Rid,
    ): Promise<OSEnvironment.API.AudienceNode.Heartbeat.Response> {
        return this.nodes.heartbeat(rid);
    }
}

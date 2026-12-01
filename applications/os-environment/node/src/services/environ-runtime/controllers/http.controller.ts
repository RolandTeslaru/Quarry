import { Body, Controller, Delete, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { OSEnvironment } from '@quarry/shared/domain';
import { ServiceTokenGuard } from '../../../controllers/service-token.guard';
import { EnvironRuntimeService } from '../environ-runtime.service';

import Environ = OSEnvironment.Environ;

/** The service only (`/environs/…`, the internal token). Mirrors OSEnvironment.NodeAPI in @quarry/shared. */
@UseGuards(ServiceTokenGuard)
@Controller('environs')
export class EnvironRuntimeController {

    constructor(
        private readonly environs: EnvironRuntimeService,
    ) {}

    @Post(':rid')
    @HttpCode(204)
    public async createStable(
        @Param('rid') rid: Environ.Rid,
        @Body() body: OSEnvironment.NodeAPI.CreateStable.Request,
    ): Promise<void> {
        const { spec } = OSEnvironment.NodeAPI.CreateStable.Request.parse(body);

        await this.environs.createStable(Environ.Rid.parse(rid), spec);
    }

    @Post('ephemeral/:rid')
    @HttpCode(204)
    public async createEphemeral(
        @Param('rid') rid: Environ.Rid,
        @Body() body: OSEnvironment.NodeAPI.CreateEphemeral.Request,
    ): Promise<void> {
        const { spec } = OSEnvironment.NodeAPI.CreateEphemeral.Request.parse(body);

        await this.environs.createEphemeral(Environ.Rid.parse(rid), spec);
    }

    @Put(':rid/compute')
    @HttpCode(204)
    public async updateCompute(
        @Param('rid') rid: Environ.Rid,
        @Body() body: OSEnvironment.NodeAPI.UpdateCompute.Request,
    ): Promise<void> {
        const { compute } = OSEnvironment.NodeAPI.UpdateCompute.Request.parse(body);

        await this.environs.updateCompute(Environ.Rid.parse(rid), compute);
    }

    @Post(':rid/start')
    @HttpCode(204)
    public async start(@Param('rid') rid: Environ.Rid): Promise<void> {
        await this.environs.start(Environ.Rid.parse(rid));
    }

    @Post(':rid/stop')
    @HttpCode(204)
    public async stop(@Param('rid') rid: Environ.Rid): Promise<void> {
        await this.environs.stop(Environ.Rid.parse(rid));
    }

    @Delete(':rid')
    @HttpCode(204)
    public async remove(@Param('rid') rid: Environ.Rid): Promise<void> {
        await this.environs.remove(Environ.Rid.parse(rid));
    }

    @Post(':rid/exec')
    @HttpCode(200)
    public async exec(
        @Param('rid') rid: Environ.Rid,
        @Body() body: Environ.Exec.Request,
    ): Promise<Environ.Exec.Result> {
        return this.environs.exec(Environ.Rid.parse(rid), Environ.Exec.Request.parse(body));
    }
}

import { Controller, Get } from '@nestjs/common';

/** For container probes: the node is up. */
@Controller('health')
export class HealthController {

    @Get()
    public health() {
        return { ok: true, node: true };
    }
}

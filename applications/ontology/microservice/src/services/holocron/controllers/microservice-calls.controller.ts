import { Controller } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { MicroserviceCall } from '@quarry/platform-kernel/microservice/microservice-call.decorator';
import { MicroserviceCallReceiver } from '@quarry/platform-kernel/microservice/microservice-call-receiver';
import { HolocronService } from '../holocron.service';

import Calls = Ontology.Microservice;

// What Holocron serves other services (Ontology.Microservice.Calls). Index jobs build their versions through
// Holocron's runtime routes instead.
@Controller()
export class HolocronMicroserviceCallsController {

    constructor(
        readonly microserviceCalls: MicroserviceCallReceiver,
        private readonly holocron:  HolocronService,
    ) {}

    @MicroserviceCall(Calls.GetLiveIndexVersions, { from: ['forge'] })
    public getLiveIndexVersions(_principal: Principal, request: Calls.GetLiveIndexVersions.Request) {
        return this.holocron.getLiveIndexVersions(request.objectTypeRids, request.branch);
    }
}

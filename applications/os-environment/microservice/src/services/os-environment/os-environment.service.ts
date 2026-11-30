import { ForbiddenException, Injectable } from '@nestjs/common';
import { OSEnvironment } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { EnvironService } from '../environ/environ.service';

import Environ = OSEnvironment.Environ;



// OS Environment, as other applications use it: a service keeps its environs by key and runs processes in them. Only
// services keep environs, never users: the owner is the calling service (`Principal.SELF('data-connection')`).
//
//   ensureStable   the owner's environ with that key: created the first time, started if stopped. Ready for an exec
//   exec           one process in one of the owner's environs: stdin in, exit and output back
@Injectable()
export class OSEnvironmentService {

    constructor(
        private readonly environs: EnvironService,
    ) {}



    public async ensureStable(principal: Principal, key: Environ.Stable.Key, spec: Environ.Stable.Spec): Promise<Environ.Stable> {
        return this.environs.ensureStable(getOwner(principal), key, Environ.Stable.Spec.parse(spec));
    }



    public async exec(principal: Principal, rid: Environ.Rid, request: Environ.Exec.Request): Promise<Environ.Exec.Result> {
        return this.environs.exec(getOwner(principal), rid, request);
    }
}



function getOwner(principal: Principal): Environ.Owner {

    if (principal.type !== 'service')
        throw new ForbiddenException('Only services keep environs');

    return Environ.Owner.parse(principal.reason);
}

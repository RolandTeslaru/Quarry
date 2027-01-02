import { Injectable } from '@nestjs/common';
import { EnvironService } from './services/environ/environ.service';
import { ImageHolderService } from './services/image-holder/image-holder.service';
import { JobService } from './services/job/job.service';



// Kubes, as other applications use it: containers on Kubernetes. Only services keep them, never users: the owner is the
// calling service (`Principal.SELF('data-connection')`). Environs and jobs are each one service's, so they're public:
// callers use `environs` and `jobs` directly. Kubernetes is KubernetesService's.
//
// An environ is a StatefulSet found by its owner's key, materialized the first time (its files written to its own
// volume, its setup run), scaled to zero after its idle minutes without an exec and woken by the next. It follows its
// owner's spec: materialized again, from an empty volume, when what it's made from changes. A job is a Job for one
// piece of work: its owner holds the handle and deletes it when done; Kubernetes ends it once its lifetime has passed.
//
//   environs.ensure       the owner's environ with that key, running when it returns: ready for an exec
//   environs.exec         one process in it, woken first if it sleeps: stdin in, exit and output back
//   environs.getAddress   where one of its ports is reached from outside the cluster
//   environs.get          the handle of the owner's environ with that key, without asking Kubernetes
//   environs.touch        used now: the idle sweep counts from here
//   environs.restart      its pod replaced with a new one from its template, its volume kept
//   environs.deleteMany   every one whose key starts with a prefix: gone, with its volume
//   jobs.create           a new one, materialized when it returns: ready for an exec
//   jobs.exec             one process in it
//   jobs.stream           a process left running, its output as it comes
//   jobs.delete           gone, with whatever still runs in it
//   imageHolder.hold      the server's images, pulled to every node and kept from Kubernetes' disk cleanup
@Injectable()
export class KubesService {

    constructor(
        public readonly environs:    EnvironService,
        public readonly jobs:        JobService,
        public readonly imageHolder: ImageHolderService,
    ) {}
}

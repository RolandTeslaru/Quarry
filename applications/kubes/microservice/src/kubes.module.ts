import { Module } from '@nestjs/common';
import { KubesService } from './kubes.service';
import { EnvironService } from './services/environ/environ.service';
import { ImageHolderService } from './services/image-holder/image-holder.service';
import { JobService } from './services/job/job.service';
import { KubernetesService } from './services/kubernetes/kubernetes.service';

/**
 * Kubes: pods on Kubernetes, run for other services — stable ones kept by key, ephemeral ones for one piece of work.
 * Other applications use KubesService only.
 */
@Module({
    providers: [KubesService, EnvironService, JobService, ImageHolderService, KubernetesService],
    exports:   [KubesService],
})
export class KubesModule {}

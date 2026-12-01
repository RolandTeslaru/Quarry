import { Module } from '@nestjs/common';
import { KubernetesService } from './services/kubernetes/kubernetes.service';
import { KubesService } from './kubes.service';

/**
 * Kubes: pods on Kubernetes, run for other services — stable ones kept by key, ephemeral ones for one piece of work.
 * Other applications use KubesService only.
 */
@Module({
    providers: [KubesService, KubernetesService],
    exports:   [KubesService],
})
export class KubesModule {}

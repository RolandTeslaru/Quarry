import { Injectable } from '@nestjs/common';
import type * as k8s from '@kubernetes/client-node';
import { System } from '@quarry/shared/server/system';
import { Kubernetes, Kubes } from '@quarry/shared/domain';
import { IMAGE_HOLDER, IMAGE_HOLDER_LABELS, getImageHolder } from '../../manifests';
import { KubernetesService } from '../kubernetes/kubernetes.service';
import { getMessage, sleep } from '../kubernetes/utils';

import Image = Kubes.Image;
import Pod   = Kubernetes.Pod;

// Keeps images on every node: Kubernetes deletes the ones no container uses when a node's disk fills, and a local one
// can't be pulled back. One DaemonSet uses them all (getImageHolder).
@Injectable()
export class ImageHolderService {

    private readonly log = System.log.withContext('Kubes.ImageHolder');

    constructor(
        private readonly kubernetes: KubernetesService,
    ) {}



    // Exactly these from now on: one no longer listed is let go. Kubernetes being off, or an image missing, is logged:
    // the server runs without them.
    public async hold(images: Image[]): Promise<void> {
        try {
            await this.kubernetes.daemonSet.apply(getImageHolder(images));
            await this.waitForImages(images);
        }
        catch (error) {
            this.log.warning('Holding the images failed', { images, error: getMessage(error) });
        }
    }



    // Until every image is there or known to be missing. Kubernetes keeps trying a missing one, so it's held once built.
    private async waitForImages(images: Image[]): Promise<void> {

        const deadline = Date.now() + Pod.READY_TIMEOUT_MS;

        while (Date.now() < deadline) {
            const daemonSet = await this.kubernetes.daemonSet.get(IMAGE_HOLDER);
            const pods      = await this.kubernetes.pod.list(IMAGE_HOLDER_LABELS);

            const containers = pods.flatMap(pod => pod.status?.containerStatuses ?? []);
            const missing    = containers.filter(isStuck);
            const running    = containers.filter(container => container.state?.running);

            const isSettled = missing.length + running.length === pods.length * images.length;

            if (isRolledOut(daemonSet) && isSettled) {
                this.logResult(images, missing);
                return;
            }

            await sleep(Kubernetes.POLL_MS);
        }

        this.log.warning('Images still being pulled', { images });
    }



    private logResult(images: Image[], missing: k8s.V1ContainerStatus[]): void {

        if (missing.length === 0)
            this.log.info('Images held', { images });

        for (const { image, state } of missing) {
            const reason = state?.waiting?.reason;

            if (reason === 'ErrImageNeverPull')
                this.log.warning('Image missing: run npm run build:images', { image });
            else
                this.log.warning("Image can't be pulled", { image, reason });
        }
    }
}



function isStuck({ state }: k8s.V1ContainerStatus): boolean {
    return Pod.STUCK_REASONS.has(state?.waiting?.reason ?? '');
}



// Every node's pod is made from the DaemonSet as it was last applied, not from an earlier one.
function isRolledOut({ metadata, status }: k8s.V1DaemonSet): boolean {
    return status?.observedGeneration === metadata?.generation
        && status?.updatedNumberScheduled === status?.desiredNumberScheduled;
}

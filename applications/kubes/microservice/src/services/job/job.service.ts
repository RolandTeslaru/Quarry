import { randomBytes } from 'node:crypto';
import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Kubernetes, Kubes } from '@quarry/shared/domain';
import { CONTAINER, getJob, getOwner } from '../../manifests';
import { ensureSharedVolumes, runSetup, writeSpecFiles } from '../../materialize';
import { KubernetesService, type ExecStream } from '../kubernetes/kubernetes.service';
import { getMessage } from '../kubernetes/utils';

import Exec = Kubernetes.Exec;
import Job  = Kubes.Job;
import Spec = Kubes.Spec;

/** Jobs: a Job and its one pod, for one piece of work. */
@Injectable()
export class JobService {

    constructor(
        private readonly kubernetes: KubernetesService,
    ) {}



    public async create(principal: Principal.Service, spec: Spec.Job): Promise<Job> {

        const owner = getOwner(principal);
        const name  = Kubernetes.Job.Name.parse(`kubes-job-${randomBytes(8).toString('hex')}`);

        try {
            await ensureSharedVolumes(this.kubernetes, spec);
            await this.kubernetes.job.create(getJob(name, owner, spec));

            const podName = await this.kubernetes.job.getPodName(name);

            await this.kubernetes.pod.waitForReady(podName);
            await writeSpecFiles(this.kubernetes, podName, spec);
            await runSetup(this.kubernetes, podName, spec);

            return { name, podName, owner };
        }
        catch (error) {
            await this.kubernetes.job.delete(name).catch(() => undefined);

            throw new InternalServerErrorException(`Materializing the job failed: ${getMessage(error)}`);
        }
    }



    // A non-zero exit is a result; only exec itself failing throws.
    public async exec(principal: Principal.Service, job: Job, request: Exec.Request): Promise<Exec.Result> {
        return this.kubernetes.pod.exec(job.podName, CONTAINER, Exec.Request.parse(request));
    }



    // A process left running: what it prints comes as it's printed (`lines`), for a conversation over its stdio.
    public async stream(principal: Principal.Service, job: Job, command: string[]): Promise<ExecStream> {
        return this.kubernetes.pod.stream(job.podName, CONTAINER, command);
    }



    public async delete(principal: Principal.Service, job: Job): Promise<void> {
        await this.kubernetes.job.delete(job.name);
    }
}

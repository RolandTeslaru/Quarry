import { Injectable } from '@nestjs/common';
import { EditQueueService } from './services/edit-queue/edit-queue.service';
import { GenerationService } from './services/generation/generation.service';

@Injectable()
export class OntologyStorageService {

    public constructor(
        public readonly editQueue:   EditQueueService,
        public readonly generations: GenerationService,
    ) {}
}

import { BadRequestException, ConflictException, RequestTimeoutException } from '@nestjs/common';
import type { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import type { OntologySemanticService } from '@quarry/ontology-semantic-microservice';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';



export async function getTypes(
    principal: Principal,
    semantic:  OntologySemanticService,
    storage:   OntologyStorageService,
    scope?:    Set<Ontology.ObjectType.Rid>,
) {

    const { objectTypes } = await semantic.objectTypes.list(principal);
    const selected        = scope ? objectTypes.filter(type => scope.has(type.rid)) : objectTypes;
    const rids            = selected.map(type => type.rid);
    const generations     = await storage.generations.getLiveForRead(rids);

    const live: Ontology.Generation.Live[] = [];

    for (const objectType of selected) {
        const generation = generations[objectType.rid];

        if (generation)
            live.push({
                objectType,
                generation: generation.generation,
            });
    }

    return {
        live,
        readable: new Set(rids),
    };
}



export function rethrowQueryError(error: unknown): never {

    if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
        if (error.code === '57014')
            throw new RequestTimeoutException('Query exceeded the time limit');

        if (error.code === '42703')
            throw new ConflictException('A property is missing from the live index. Check indexing status and retry after reindexing.');

        if (error.code.startsWith('22') || error.code.startsWith('42'))
            throw new BadRequestException('Check your columns, expressions and value types');
    }

    throw error;
}

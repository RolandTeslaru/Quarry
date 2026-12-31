import { BadRequestException, ConflictException, RequestTimeoutException } from '@nestjs/common';



// What the user asked for is part of the SQL, so its mistakes are theirs to hear about.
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

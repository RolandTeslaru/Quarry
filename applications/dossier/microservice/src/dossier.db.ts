import { Dossier } from '@quarry/shared/domain';
import type { Table } from '@quarry/platform-kernel/db/table';
import { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';

export namespace DossierDB {

    export const Row = Dossier.Schema.pick({
        rid:     true,
        type:    true,
        content: true,
    });

    export const toMeta = (resource: LibraryDB.Resource.Row): Dossier.Meta =>
        Dossier.Meta.Schema.parse(LibraryDB.Resource.toBase(resource));

    export const toDomain = (resource: LibraryDB.Resource.Row, content: Dossier.Document): Dossier => ({
        ...toMeta(resource),
        content,
    });

    export interface Tables extends LibraryDB.ReadTables {
        'dossier.dossier': Table<typeof Row, 'type' | 'content'>;
    }
}

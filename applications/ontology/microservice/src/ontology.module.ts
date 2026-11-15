import { Module } from '@nestjs/common';
import { ActionTypeModule } from './services/action-type/action-type.module';
import { HolocronModule } from './services/holocron/holocron.module';
import { LinkTypeModule } from './services/link-type/link-type.module';
import { ObjectTypeModule } from './services/object-type/object-type.module';

/**
 * The Ontology application (docs/design/ontology.md): object types, link types and action types, the type layer on top of
 * datasets, and Holocron, which indexes them. Dataset schemas are Catalog's (CatalogService); lineage is the
 * kernel's Library. Nothing of it is for other applications.
 */
@Module({
    imports: [
        ObjectTypeModule,
        LinkTypeModule,
        ActionTypeModule,
        HolocronModule,
    ],
})
export class OntologyModule {}

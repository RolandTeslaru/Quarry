import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LinkTypeService } from '../link-type/link-type.service';
import { ObjectTypeService } from '../object-type/object-type.service';

import LinkType   = Ontology.LinkType;
import ObjectType = Ontology.ObjectType;

export namespace ResourceCollector {

    export interface Resources {
        linkTypes:   LinkType[];
        objectTypes: ObjectType[];
    }
}



/**
 * The link types a search follows, and the object types they need: both ends, and the one that stores the link.
 * What the caller can't read is left out.
 */
@Injectable()
export class ResourceCollector {

    public constructor(
        private readonly linkTypes:   LinkTypeService,
        private readonly objectTypes: ObjectTypeService,
    ) {}



    // Every way out of these object types. They're collected too, even if nothing links to them.
    @Transactional()
    public async collectAllFromObjectTypes(
        principal:      Principal,
        objectTypeRids: Iterable<ObjectType.Rid>,
    ): Promise<ResourceCollector.Resources> {

        const starts    = [...objectTypeRids];
        const linkTypes = await this.linkTypes.getAllByObjectTypes(principal, starts);

        return {
            linkTypes,
            objectTypes: await this.getObjectTypes(principal, linkTypes, starts),
        };
    }



    // `objectTypeRids` are collected too: an object on a graph may have no links.
    @Transactional()
    public async collectAllFromLinkTypes(
        principal:      Principal,
        linkTypeRids:   Iterable<LinkType.Rid>,
        objectTypeRids: Iterable<ObjectType.Rid>,
    ): Promise<ResourceCollector.Resources> {

        const found     = await this.linkTypes.getMany(principal, [...new Set(linkTypeRids)]);
        const linkTypes = Object.values(found);

        return {
            linkTypes,
            objectTypes: await this.getObjectTypes(principal, linkTypes, objectTypeRids),
        };
    }



    @Transactional()
    public async collectAll(principal: Principal): Promise<ResourceCollector.Resources> {
        return {
            linkTypes:   await this.linkTypes.getAll(principal),
            objectTypes: await this.objectTypes.getAll(principal),
        };
    }



    private async getObjectTypes(principal: Principal, linkTypes: LinkType[], others: Iterable<ObjectType.Rid>) {

        const rids = new Set(others);

        for (const linkType of linkTypes)
            for (const rid of LinkType.getObjectTypeRids(linkType))
                rids.add(rid);

        const objectTypes = await this.objectTypes.getMany(principal, [...rids]);

        return Object.values(objectTypes);
    }
}

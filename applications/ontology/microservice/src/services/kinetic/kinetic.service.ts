import { BadRequestException, Injectable } from '@nestjs/common';
import { Foundations, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ActionTypeService } from '../action-type/action-type.service';
import { HolocronService } from '../holocron/holocron.service';
import { ObjectTypeService } from '../object-type/object-type.service';

import API        = Ontology.API.Kinetic;
import ActionType = Ontology.ActionType;
import Edit       = Ontology.Edit;
import ObjectType = Ontology.ObjectType;
import Property   = Ontology.Property;
import Validation = Ontology.Validation.Action;

type Parameters = API.ExecuteAction.Request['parameters'];
type Properties = Record<Property.ApiName, Property.Value>;


@Injectable()
export class KineticService {

    public constructor(
        private readonly actionTypes: ActionTypeService,
        private readonly objectTypes: ObjectTypeService,
        private readonly holocron:    HolocronService,
    ) {}



    public async executeAction(
        principal:     Principal.User,
        actionTypeRid: ActionType.Rid,
        request:       API.ExecuteAction.Request,
    ): Promise<API.ExecuteAction.Response> {

        const { parameters } = request;

        const { actionType, objectTypeRids } = await this.actionTypes.get(principal, actionTypeRid);
        const objectTypes = await this.objectTypes.getMany(principal, objectTypeRids, { requireAll: true });

        const problems = Validation.validate(actionType, parameters);

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));

        const drafts = this.generateEditDrafts(principal, actionType, objectTypes, parameters);

        const edits = await this.holocron.appendEdits(objectTypes, drafts);

        return { edits };
    }



    private generateEditDrafts(
        principal:   Principal.User,
        actionType:  ActionType,
        objectTypes: Record<ObjectType.Rid, ObjectType>,
        parameters:  Parameters,
    ): Edit.Draft[] {

        const now = new Date();

        const byObject: Record<string, Edit.Draft> = {};
        const problems: string[] = [];

        for (const effect of actionType.effects) {
            const objectType = objectTypes[effect.objectTypeRid];
            const edit       = this.getEdit(principal, actionType, effect, objectType, parameters, now);

            if (typeof edit === 'string') {
                problems.push(edit);
                continue;
            }

            const key     = `${edit.objectTypeRid}:${edit.primaryKey}`;
            const earlier = byObject[key];
            const merged  = earlier ? this.merge(earlier, edit) : edit;

            if (typeof merged === 'string') {
                problems.push(merged);
                continue;
            }

            byObject[key] = merged;
        }

        if (problems.length > 0)
            throw new BadRequestException(problems.join('. '));

        return Object.values(byObject);
    }



    private getEdit(
        principal:  Principal.User,
        actionType: ActionType,
        effect:     ActionType.Effect,
        objectType: ObjectType,
        parameters: Parameters,
        now:        Date,
    ): Edit.Draft | string {

        switch (effect.kind) {
            case 'create': {
                const properties = this.getProperties(principal, effect.mappings, parameters, now);

                return this.getCreate(principal, actionType, objectType, properties);
            }

            case 'modify': {
                const properties = this.getProperties(principal, effect.mappings, parameters, now);
                const primaryKey = parameters[effect.objectParameter];

                return this.getChange(principal, actionType, objectType, 'modify', primaryKey, properties);
            }

            case 'create-or-modify': {
                const properties = this.getProperties(principal, effect.mappings, parameters, now);
                const primaryKey = parameters[effect.objectParameter];

                if (primaryKey === undefined || primaryKey === null)
                    return this.getCreate(principal, actionType, objectType, properties);

                // The picked object keeps its primary key.
                const { [objectType.primaryKey]: _primaryKey, ...changed } = properties;

                return this.getChange(principal, actionType, objectType, 'modify', primaryKey, changed);
            }

            case 'delete': {
                const primaryKey = parameters[effect.objectParameter];

                return this.getChange(principal, actionType, objectType, 'delete', primaryKey, {});
            }
        }
    }



    private getCreate(
        principal:  Principal.User,
        actionType: ActionType,
        objectType: ObjectType,
        properties: Properties,
    ): Edit.Draft | string {

        const primaryKey = properties[objectType.primaryKey];

        if (primaryKey === undefined || primaryKey === null || primaryKey === '')
            return `The new ${objectType.apiName} has no ${objectType.primaryKey}`;

        return {
            rid:           Edit.createRid(),
            actionTypeRid: actionType.rid,
            objectTypeRid: objectType.rid,
            primaryKey:    Ontology.Object.PK.parse(String(primaryKey)),
            kind:          'create',
            properties,
            createdBy:     principal.userRid,
        };
    }



    private getChange(
        principal:  Principal.User,
        actionType: ActionType,
        objectType: ObjectType,
        kind:       'modify' | 'delete',
        primaryKey: Property.Value | undefined,
        properties: Properties,
    ): Edit.Draft {

        return {
            rid:           Edit.createRid(),
            actionTypeRid: actionType.rid,
            objectTypeRid: objectType.rid,
            primaryKey:    Ontology.Object.PK.parse(primaryKey),
            kind,
            properties,
            createdBy:     principal.userRid,
        };
    }



    private getProperties(
        principal:  Principal.User,
        mappings:   Record<Property.ApiName, ActionType.Mapping>,
        parameters: Parameters,
        now:        Date,
    ): Properties {

        const given = Object.entries(mappings).filter(
            ([, mapping]) => mapping.from !== 'parameter' || mapping.parameter in parameters,
        );

        return Object.fromEntries(
            given.map(([apiName, mapping]) => [apiName, this.getValue(principal, mapping, parameters, now)]),
        );
    }



    private getValue(
        principal:  Principal.User,
        mapping:    ActionType.Mapping,
        parameters: Parameters,
        now:        Date,
    ): Property.Value {

        switch (mapping.from) {
            case 'parameter':
                return parameters[mapping.parameter];

            case 'static':
                return mapping.value;

            case 'current-user':
                return principal.userRid;

            case 'current-time':
                return now.toISOString();

            case 'generated':
                return Foundations.uuidv7();
        }
    }



    private merge(earlier: Edit.Draft, later: Edit.Draft): Edit.Draft | string {

        if (earlier.kind === 'delete')
            return `It changes ${later.primaryKey} after deleting it`;

        if (later.kind === 'create')
            return `It creates ${later.primaryKey}, which an earlier effect already writes`;

        if (later.kind === 'delete')
            return {
                ...earlier,
                kind:       'delete',
                properties: {},
            };

        return {
            ...earlier,
            properties: {
                ...earlier.properties,
                ...later.properties,
            },
        };
    }
}

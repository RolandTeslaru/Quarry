import { z } from 'zod';
import { Dataset, Holocron, Ontology } from '@quarry/shared/domain';
import type { ReadOnly, Table } from '@quarry/platform-kernel/db/table';
import type { IdentityDB } from '@quarry/platform-kernel/services/Identity/identity.db';
import { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';

/** The `ontology` schema: object types, link types and action types, each with its library row. */
export namespace OntologyDB {

    export namespace ObjectType {
        /** A property as stored: jsonb keeps no key order, so properties are a list with their API names. */
        export const PropertyRow = Ontology.Property.Schema.extend({ apiName: Ontology.Property.ApiName });
        export type  PropertyRow = z.infer<typeof PropertyRow>;

        export const Row = z.object({
            rid:                  Ontology.ObjectType.Rid,
            type:                 z.literal('object-type'),
            initialization:       Ontology.ObjectType.Initialization,
            initialization_error: z.string().nullable(),
            ontology_rid:         Ontology.Rid,
            api_name:             Ontology.ObjectType.ApiName,
            plural_display_name:  z.string(),
            ui:                   Ontology.ObjectType.Ui,
            backing_dataset_rid:  Dataset.Rid,
            primary_key:          Ontology.Property.ApiName,
            title_property:       Ontology.Property.ApiName,
            properties:           PropertyRow.array(),
        });
        export type Row = z.infer<typeof Row>;



        export const toDomain = (row: Row, resource: LibraryDB.Resource.Row) => {
            const properties: Ontology.ObjectType['properties'] = {};

            for (const { apiName, ...property } of row.properties)
                properties[apiName] = property;

            return Ontology.ObjectType.Schema.parse({
                ...LibraryDB.Resource.toBase(resource),
                initialization:       row.initialization,
                initializationError:  row.initialization_error,
                ontologyRid:          row.ontology_rid,
                apiName:              row.api_name,
                pluralDisplayName:    row.plural_display_name,
                ui:                   row.ui,
                backingDatasetRid:    row.backing_dataset_rid,
                primaryKey:           row.primary_key,
                titleProperty:        row.title_property,
                properties,
            });
        };

        export type Joined = LibraryDB.Resource.Row & Omit<Row, 'rid' | 'type'>;



        export const fromJoined = (joined: Joined) => toDomain({
            rid:                  joined.rid as Ontology.ObjectType.Rid,
            type:                 'object-type',
            initialization:       joined.initialization,
            initialization_error: joined.initialization_error,
            ontology_rid:         joined.ontology_rid,
            api_name:             joined.api_name,
            plural_display_name:  joined.plural_display_name,
            ui:                   joined.ui,
            backing_dataset_rid:  joined.backing_dataset_rid,
            primary_key:          joined.primary_key,
            title_property:       joined.title_property,
            properties:           joined.properties,
        }, joined);

        export type MetaJoined = Omit<Joined, 'properties'> & { property_count: number };



        export const fromMetaJoined = (joined: MetaJoined) => {
            return Ontology.ObjectType.Meta.Schema.parse({
                ...LibraryDB.Resource.toBase(joined),
                initialization:       joined.initialization,
                initializationError:  joined.initialization_error,
                ontologyRid:          joined.ontology_rid,
                apiName:              joined.api_name,
                pluralDisplayName:    joined.plural_display_name,
                ui:                   joined.ui,
                backingDatasetRid:    joined.backing_dataset_rid,
                primaryKey:           joined.primary_key,
                titleProperty:        joined.title_property,
                propertyCount:        joined.property_count,
            });
        };



        // Holocron's table: a list reads its status, and never writes it.
        export const PipelineRow = z.object({
            object_type_rid: Ontology.ObjectType.Rid,
            status:          Holocron.Pipeline.Status,
        });
        export type PipelineRow = z.infer<typeof PipelineRow>;



        // JSON arrays preserve the property order.
        export function toPropertyRows(properties: Ontology.ObjectType['properties']): PropertyRow[] {
            const rows: PropertyRow[] = [];

            for (const [apiName, property] of Object.entries(properties))
                rows.push({
                    apiName,
                    ...property,
                });

            return rows;
        }
    }

    export namespace LinkType {
        /** A side as stored: its object type is a column of its own. */
        export const SideRow = Ontology.LinkType.Side.Schema.omit({ objectTypeRid: true });
        export type  SideRow = z.infer<typeof SideRow>;

        export const Row = z.object({
            rid:                  Ontology.LinkType.Rid,
            type:                 z.literal('link-type'),
            ontology_rid:         Ontology.Rid,
            from_object_type_rid: Ontology.ObjectType.Rid,
            to_object_type_rid:   Ontology.ObjectType.Rid,
            sides:                z.object({ from: SideRow, to: SideRow }),
            backing:              Ontology.LinkType.Backing.Schema,
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row, resource: LibraryDB.Resource.Row) => Ontology.LinkType.Schema.parse({
            ...LibraryDB.Resource.toBase(resource),
            ontologyRid: row.ontology_rid,
            sides: {
                from: { ...row.sides.from, objectTypeRid: row.from_object_type_rid },
                to:   { ...row.sides.to, objectTypeRid: row.to_object_type_rid },
            },
            backing: row.backing,
        });

        /** A row as reads select it: joined with its library row. */
        export type Joined = LibraryDB.Resource.Row & Omit<Row, 'rid' | 'type'>;

        export const fromJoined = (joined: Joined) => {
            const { ontology_rid, from_object_type_rid, to_object_type_rid, sides, backing, ...resource } = joined;

            return toDomain({
                rid:  resource.rid as Ontology.LinkType.Rid,
                type: 'link-type',
                ontology_rid, from_object_type_rid, to_object_type_rid, sides, backing,
            }, resource);
        };

        /** Its sides as stored: their object types go in their own columns. */
        export function toSideRows(sides: Ontology.LinkType['sides']): Row['sides'] {
            const { objectTypeRid: _from, ...from } = sides.from;
            const { objectTypeRid: _to, ...to }     = sides.to;

            return { from, to };
        }
    }

    // An action type as stored: its parameters a list with their API names, since jsonb keeps no key order.
    export namespace ActionType {

        export const ParameterRow = z.object({
            apiName: Ontology.ActionType.Parameter.ApiName,
        }).and(Ontology.ActionType.Parameter.Schema);
        export type  ParameterRow = z.infer<typeof ParameterRow>;

        export const Row = z.object({
            rid:             Ontology.ActionType.Rid,
            type:            z.literal('action-type'),
            ontology_rid:    Ontology.Rid,
            api_name:        Ontology.ActionType.ApiName,
            ui:              Ontology.ObjectType.Ui,
            parameters:      ParameterRow.array(),
            effects:         Ontology.ActionType.Effect.Schema.array(),
        });
        export type Row = z.infer<typeof Row>;

        // A row as reads select it: joined with its library row.
        export type Joined = LibraryDB.Resource.Row & Omit<Row, 'rid' | 'type'>;



        export function toDomain(row: Row, resource: LibraryDB.Resource.Row): Ontology.ActionType {

            const parameters = Object.fromEntries(
                row.parameters.map(({ apiName, ...parameter }) => [apiName, parameter]),
            );

            return Ontology.ActionType.Schema.parse({
                ...LibraryDB.Resource.toBase(resource),
                ontologyRid:   row.ontology_rid,
                apiName:       row.api_name,
                ui:            row.ui,
                parameters,
                effects:       row.effects,
            });
        }



        export function fromJoined(joined: Joined): Ontology.ActionType {

            const { ontology_rid, api_name, ui, parameters, effects, ...resource } = joined;

            const row: Row = {
                rid:  resource.rid as Ontology.ActionType.Rid,
                type: 'action-type',
                ontology_rid,
                api_name,
                ui,
                parameters,
                effects,
            };

            return toDomain(row, resource);
        }



        // Its parameters as stored, in form order.
        export function toParameterRows(parameters: Ontology.ActionType['parameters']): ParameterRow[] {
            return Object.entries(parameters).map(([apiName, parameter]) => ({
                apiName,
                ...parameter,
            }));
        }



        // One object type an action type's effects write.
        export const ObjectTypeRow = z.object({
            action_type_rid: Ontology.ActionType.Rid,
            object_type_rid: Ontology.ObjectType.Rid,
        });
    }

    export interface Tables extends LibraryDB.ReadTables, IdentityDB.ReadTables {
        'ontology.object_type':             Table<typeof ObjectType.Row, 'type' | 'initialization' | 'initialization_error'>;
        'ontology.link_type':               Table<typeof LinkType.Row, 'type'>;
        'ontology.action_type':             Table<typeof ActionType.Row, 'type'>;
        'ontology.action_type_object_type': Table<typeof ActionType.ObjectTypeRow>;
        'holocron.pipeline':                ReadOnly<Table<typeof ObjectType.PipelineRow>>;
    }
}

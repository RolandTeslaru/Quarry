import type { DataConnection, Keychain } from '@quarry/shared/domain';
import { credentialToWire, type CredentialTemplate } from './core/credential';
import { toWire, type SourceDefinition } from './core/definition';
import { Definition as AzureBlob } from './AzureBlob/source-definition';
import { Definition as ClickHouse } from './ClickHouse/source-definition';
import { Definition as GCS } from './GCS/source-definition';
import { Definition as MongoDB } from './MongoDB/source-definition';
import { Definition as MySQL } from './MySQL/source-definition';
import { Definition as Postgres } from './Postgres/source-definition';
import { Definition as S3 } from './S3/source-definition';
import { Definition as SQLServer } from './SQLServer/source-definition';

export { credentialToWire, defineCredential, type CredentialTemplate, type ValuesOf } from './core/credential';
export { defineSource, defineSync, toWire, type ConfigOf, type CredentialOf, type SourceDefinition, type SyncConfigOf, type SyncDefinition } from './core/definition';

/**
 * Entry point for the API (and anything else): every source definition, and
 * nothing that can open a connection — this file must never import a runtime.
 *
 * Adding a system: a folder with source-definition.ts + runtime.ts (+ credential.ts
 * if it logs in), one entry here, one in runtimes.ts.
 */
export const SOURCE_DEFINITIONS: Readonly<Record<DataConnection.Source.DefinitionId, SourceDefinition>> = {
    [Postgres.id]:   Postgres,
    [MySQL.id]:      MySQL,
    [SQLServer.id]:  SQLServer,
    [ClickHouse.id]: ClickHouse,
    [S3.id]:         S3,
    [AzureBlob.id]:  AzureBlob,
    [GCS.id]:        GCS,
    [MongoDB.id]:    MongoDB,
};

// Keyed by id: a key that disagrees with its definition's id is a bug — fail at load.
for (const [id, definition] of Object.entries(SOURCE_DEFINITIONS))
    if (definition.id !== id)
        throw new Error(`SOURCE_DEFINITIONS['${id}'] holds definition '${definition.id}'`);

export const findDefinition = (id: DataConnection.Source.DefinitionId): SourceDefinition | undefined =>
    SOURCE_DEFINITIONS[id];

/**
 * Every credential template, from the definitions that name them — templates
 * live on definitions (PretzelGraph's blueprints), so this is the catalogue.
 */
export const CREDENTIAL_TEMPLATES: Readonly<Record<Keychain.Credential.Template.Id, CredentialTemplate>> = (() => {
    const templates: Record<Keychain.Credential.Template.Id, CredentialTemplate> = {};

    for (const definition of Object.values(SOURCE_DEFINITIONS)) {
        const template = definition.credential;

        if (!template)
            continue;

        // Two definitions may share a template object; two different templates may not share an id.
        if (templates[template.id] && templates[template.id] !== template)
            throw new Error(`Two credential templates use the id '${template.id}'`);

        templates[template.id] = template;
    }

    return templates;
})();

export const findCredentialTemplate = (id: Keychain.Credential.Template.Id): CredentialTemplate | undefined =>
    CREDENTIAL_TEMPLATES[id];

/** A record with each value mapped, the keys kept. */
const mapValues = <K extends string, V, W>(record: Readonly<Record<K, V>>, map: (value: V) => W): Record<K, W> =>
    Object.fromEntries(Object.entries<V>(record).map(([key, value]) => [key, map(value)])) as Record<K, W>;

/**
 * What the API sends: every definition and template as JSON (their zod Configs
 * and Fields as JSON Schema), by id. Built once at load — they're code, they
 * never change while the server runs.
 */
export const SOURCE_DEFINITIONS_WIRE = mapValues(SOURCE_DEFINITIONS, toWire);
export const CREDENTIAL_TEMPLATES_WIRE = mapValues(CREDENTIAL_TEMPLATES, credentialToWire);

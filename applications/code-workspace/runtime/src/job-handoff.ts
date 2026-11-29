import * as path from 'node:path';
import { type Catalog, type DataConnection, type Dataset, type Forge, Foundations, type Keychain } from '@quarry/shared/domain';
import { OUTPUTS } from './container';
import type { OutputFolder } from './output-uploads';

type RuntimeConfig = Extract<Forge.Runtime.Config, { type: 'code-workspace' }>;

/** What `quarry.transforms.run` reads on stdin: the transform, and its inputs, outputs, credentials and sources by parameter. */
export interface JobHandoff {
    readonly jobRid:      string;
    readonly transform:   string;
    readonly inputs:      Record<string, JobHandoff.Input>;
    readonly outputs:     Record<string, { readonly rid: string; readonly directory: string }>;
    readonly credentials: Record<string, JobHandoff.Credential>;
    readonly sources:     Record<string, JobHandoff.Source>;
}

export namespace JobHandoff {

    /** One version of an input: its files as signed read URLs, and the schema that says how to read them. */
    export interface DatasetVersion {
        readonly sequence: number;
        readonly files:    string[];
        readonly schema:   Catalog.ColumnSchema | null;
    }

    /** One input: its pinned version, and, if it asks (Input(last_run=True)), the version the last run read. */
    export interface Input extends DatasetVersion {
        readonly rid:     string;
        readonly lastRun: DatasetVersion | null;     // null: not asked for, or no job built the outputs yet
    }

    export interface Credential {
        readonly rid:    string;
        readonly values: Keychain.Credential.Values;
    }

    /** One source, as Data Connection gives the job: its config, and its credential if it takes one. */
    export interface Source {
        readonly rid:        string;
        readonly config:     DataConnection.Source['config'];
        readonly credential: Credential | null;
    }

    type SignedUrls = Catalog.API.Dataset.GetSignedReadUrls.Response['datasets'];
    type Connections = Record<DataConnection.Source.Rid, DataConnection.API.Runtime.GetConnection.Response>;

    /**
     * The job handoff for this recipe's transform: each input from its signed read URLs, each output a folder of its
     * own, each credential its values, each source its connection.
     */
    export function create(
        jobRid:           Forge.Job.Rid,
        runtimeConfig:    RuntimeConfig,
        inputUrls:        SignedUrls,
        lastRunInputUrls: SignedUrls,
        credentialValues: Record<Keychain.Credential.Rid, Keychain.Credential.Values>,
        connections:      Connections,
    ): JobHandoff {
        const jobHandoff: JobHandoff = {
            jobRid,
            transform:   runtimeConfig.transform,
            inputs:      {},
            outputs:     {},
            credentials: {},
            sources:     {},
        };

        for (const [parameter, datasetRid] of Foundations.getEntries(runtimeConfig.inputMapping)) {
            const lastRun = runtimeConfig.lastRunParameters.includes(parameter) ? lastRunInputUrls[datasetRid] : undefined;

            jobHandoff.inputs[parameter] = {
                rid:     datasetRid,
                ...getVersion(inputUrls[datasetRid]),
                lastRun: lastRun ? getVersion(lastRun) : null,
            };
        }

        for (const [parameter, datasetRid] of Foundations.getEntries(runtimeConfig.outputMapping))
            jobHandoff.outputs[parameter] = {
                rid:       datasetRid,
                directory: path.join(OUTPUTS, parameter),
            };

        for (const [parameter, credentialRid] of Foundations.getEntries(runtimeConfig.credentialMapping))
            jobHandoff.credentials[parameter] = {
                rid:    credentialRid,
                values: credentialValues[credentialRid],
            };

        for (const [parameter, sourceRid] of Foundations.getEntries(runtimeConfig.sourceMapping))
            jobHandoff.sources[parameter] = getSource(connections[sourceRid]);

        return jobHandoff;
    }

    /** The versions the last job read, of the inputs that ask for them: none it didn't read, or with no last job. */
    export function getLastRunVersions(
        runtimeConfig: RuntimeConfig,
        lastJob:       Forge.Job | null,
    ): Record<Dataset.Rid, Dataset.Sequence> {

        const versions: Record<Dataset.Rid, Dataset.Sequence> = {};
        const read     = lastJob?.inputs ?? {};

        for (const parameter of runtimeConfig.lastRunParameters) {
            const datasetRid = runtimeConfig.inputMapping[parameter];

            if (datasetRid in read)
                versions[datasetRid] = read[datasetRid];
        }

        return versions;
    }

    /** Each output's folder, as the uploads watch them: the same folders the job handoff gives Python. */
    export function getOutputFolders(runtimeConfig: RuntimeConfig): Record<string, OutputFolder> {
        const folders: Record<string, OutputFolder> = {};

        for (const [parameter, datasetRid] of Foundations.getEntries(runtimeConfig.outputMapping))
            folders[parameter] = {
                datasetRid,
                directory: path.join(OUTPUTS, parameter),
            };

        return folders;
    }



    function getSource({ source, credential }: Connections[DataConnection.Source.Rid]): Source {
        return {
            rid:        source.rid,
            config:     source.config,
            credential: source.credentialRid
                ? { rid: source.credentialRid, values: credential as Keychain.Credential.Values }
                : null,
        };
    }



    function getVersion(signed: SignedUrls[Dataset.Rid]): DatasetVersion {

        const files: string[] = [];

        for (const file of signed.files)
            files.push(file.url);

        return {
            sequence: signed.sequence,
            files,
            schema:   signed.schema,
        };
    }
}

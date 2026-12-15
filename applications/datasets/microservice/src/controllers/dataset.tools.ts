import { Readable } from 'node:stream';
import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { Dataset, MCP } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { DatasetService } from '../dataset.service';

import Tools = Dataset.MCP;



@Injectable()
export class DatasetTools {

    public constructor(
        private readonly datasets: DatasetService,
        private readonly library:  LibraryService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_create'),
        description:  'Create an empty dataset in a project or folder. Pass its RID to quarry_dataset_upload.',
        inputSchema:  Tools.Create.Request,
        outputSchema: Tools.Create.Response,
        annotations:  { destructiveHint: false },
    })
    public async create(
        request: Tools.Create.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Create.Response> {

        const dataset = await this.datasets.create(principal, request);

        return { rid: dataset.rid };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_get'),
        description:  'Inspect a dataset by Library path or RID. Omit sequence for the latest version. '
                    + 'Use quarry_dataset_list_versions for history and quarry_dataset_preview for rows. '
                    + 'If schema is null, use quarry_dataset_list_files.',
        inputSchema:  Tools.Get.Request,
        outputSchema: Tools.Get.Response,
        annotations:  { readOnlyHint: true },
    })
    public async get(
        request: Tools.Get.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Get.Response> {

        const { reference, sequence } = request;

        const rid     = await this.library.resolveReference(principal, reference, Dataset.Rid);
        const version = await this.datasets.getVersion(principal, rid, sequence);
        const dataset = await this.datasets.get(principal, rid);

        // Catalog no longer stores row counts. Only the statistics tool scans the files.
        const rowCount = version.files.length === 0 ? 0 : null;

        return {
            rid,
            name:         dataset.name,
            description:  dataset.description,
            sequence:     version.sequence,
            lastSequence: dataset.lastSequence,
            rowCount,
            fileCount:    version.files.length,
            schema:       version.schema,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_list_versions'),
        description:  'List committed versions newest first, including file additions and schema changes. '
                    + 'Use nextOffset as offset to continue. Pass a sequence to quarry_dataset_get to inspect it.',
        inputSchema:  Tools.ListVersions.Request,
        outputSchema: Tools.ListVersions.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listVersions(
        request: Tools.ListVersions.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ListVersions.Response> {

        const { rid, offset, limit } = request;

        const history = await this.datasets.getHistory(principal, rid, offset, limit);
        const changes = new Set(history.views.map(view => view.sequence));

        const versions: Tools.ListVersions.Entry[] = [];

        for (const { transaction, addedFiles, addedBytes } of history.transactions) {
            if (transaction.status !== 'committed')
                continue;

            versions.push({
                sequence:    transaction.sequence,
                committedAt: transaction.finishedAt?.toISOString() ?? null,
                type:        transaction.type,
                addedFiles,
                addedBytes,
                schemaChanged: changes.has(transaction.sequence),
            });
        }

        return {
            versions,
            nextOffset: history.nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_preview'),
        description:  'Read rows in the requested column order. Long integers are strings. To continue, pass nextOffset '
                    + 'as offset and keep the same columns and sequence. Omit sequence for latest.',
        inputSchema:  Tools.Preview.Request,
        outputSchema: Tools.Preview.Response,
        annotations:  { readOnlyHint: true },
    })
    public async preview(
        request: Tools.Preview.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Preview.Response> {

        const { rid, limit, ...query } = request;

        const preview = await this.datasets.preview(principal, rid, {
            ...query,
            limit: limit + 1,
        });

        const hasMore = preview.rows.length > limit;

        return {
            sequence:   preview.sequence,
            schema:     preview.schema ? { columns: preview.schema.columns } : null,
            rows:       preview.rows.slice(0, limit),
            hasMore,
            nextOffset: hasMore ? query.offset + limit : null,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_get_column_stats'),
        description:  'Scan a dataset version for its row count, null counts and approximate distinct counts '
                    + 'per column. This can be expensive on large datasets.',
        inputSchema:  Tools.GetColumnStats.Request,
        outputSchema: Tools.GetColumnStats.Response,
        annotations:  { readOnlyHint: true },
    })
    public getColumnStats(
        request: Tools.GetColumnStats.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.GetColumnStats.Response> {
        return this.datasets.getColumnStats(principal, request.rid, request.sequence);
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_list_files'),
        description:  'List files in a dataset version. Pass a file path to quarry_dataset_preview_file. '
                    + 'Use nextOffset as offset to read the next page.',
        inputSchema:  Tools.ListFiles.Request,
        outputSchema: Tools.ListFiles.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listFiles(
        request: Tools.ListFiles.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ListFiles.Response> {

        const { rid, sequence, offset, limit } = request;

        const version = await this.datasets.getVersion(principal, rid, sequence);
        const end     = offset + limit;

        const files = [...version.files]
            .sort((left, right) => left.logicalPath.localeCompare(right.logicalPath))
            .slice(offset, end)
            .map(file => ({
                path:   file.logicalPath,
                format: file.format,
                bytes:  file.bytes,
            }));

        return {
            sequence:   version.sequence,
            files,
            nextOffset: end < version.files.length ? end : null,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_preview_file'),
        description:  'Preview a file in a dataset version by its path from quarry_dataset_list_files. '
                    + 'Limit applies to CSV and Parquet rows. '
                    + `JSON returns up to ${Tools.PreviewFile.MAX_TEXT_CHARS} characters of text.`,
        inputSchema:  Tools.PreviewFile.Request,
        outputSchema: Tools.PreviewFile.Response,
        annotations:  { readOnlyHint: true },
    })
    public async previewFile(
        request: Tools.PreviewFile.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.PreviewFile.Response> {

        const { rid, sequence, path, limit } = request;

        const file = await this.datasets.previewFile(principal, rid, path, limit, sequence);

        if (file.format !== 'json')
            return { file };

        const max = Tools.PreviewFile.MAX_TEXT_CHARS;

        return {
            file: {
                format:    file.format,
                text:      file.text.slice(0, max),
                truncated: file.truncated || file.text.length > max,
            },
        };
    }



    // ── Writing ──────────────────────────────────────────────────────────────────────────────────────────────────────

    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_upload'),
        description:  'Commit CSV or JSON text (up to 64,000 characters). Returns the sequence and applied schema. '
                    + 'Snapshot replaces the file set. Append adds a new filename. Writes always target latest.',
        inputSchema:  Tools.Upload.Request,
        outputSchema: Tools.Upload.Response,
    })
    public async upload(
        request: Tools.Upload.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Upload.Response> {

        const { rid, filename, text, mode } = request;

        return this.datasets.upload(principal, rid, mode, {
            filename,
            stream: Readable.from([Buffer.from(text)]),
        });
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_detect_schema'),
        description:  'Infer a candidate schema from the latest files without changing them.',
        inputSchema:  Tools.DetectSchema.Request,
        outputSchema: Tools.DetectSchema.Response,
        annotations:  { readOnlyHint: true },
    })
    public async detectSchema(
        request: Tools.DetectSchema.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.DetectSchema.Response> {
        return { schema: await this.datasets.views.detectSchema(principal, request.rid) };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_dataset_set_schema'),
        description:  'Validate and apply a schema to the current version.',
        inputSchema:  Tools.SetSchema.Request,
        outputSchema: Tools.SetSchema.Response,
    })
    public async setSchema(
        request: Tools.SetSchema.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.SetSchema.Response> {

        const { rid, schema } = request;

        return { sequence: await this.datasets.views.set(principal, rid, schema) };
    }
}

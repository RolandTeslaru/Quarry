import { Readable } from 'node:stream';
import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { MCP, Mediaset } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { MediasetService } from '../mediaset.service';

import Tools = Mediaset.MCP;



@Injectable()
export class MediasetTools {

    public constructor(
        private readonly mediasets: MediasetService,
        private readonly library:   LibraryService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_mediaset_create'),
        description:  'Create an empty media collection in a project or folder. For mixed files use '
                    + 'configuration { "schemaType": "multimodal", "primaryFormat": null }.',
        inputSchema:  Tools.Create.Request,
        outputSchema: Tools.Create.Response,
        annotations:  { destructiveHint: false },
    })
    public async create(
        request: Tools.Create.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Create.Response> {

        const { configuration, ...resource } = request;

        const { rid } = await this.mediasets.create(principal, {
            ...resource,
            ...configuration,
        });

        return { rid };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_mediaset_get'),
        description:  'Get a mediaset’s format, latest sequence and item count by Library path or RID. '
                    + 'Use quarry_mediaset_list_items to browse files.',
        inputSchema:  Tools.Get.Request,
        outputSchema: Tools.Get.Response,
        annotations:  { readOnlyHint: true },
    })
    public async get(
        request: Tools.Get.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Get.Response> {

        const { reference } = request;

        const rid      = await this.library.resolveReference(principal, reference, Mediaset.Rid);
        const mediaset = await this.mediasets.get(principal, rid);
        const version  = await this.mediasets.getVersion(principal, rid);

        return {
            rid,
            name:          mediaset.name,
            description:   mediaset.description,
            configuration: {
                schemaType:    mediaset.schemaType,
                primaryFormat: mediaset.primaryFormat,
            } as Mediaset.Configuration,
            sequence:      version.sequence,
            itemCount:     version.items.length,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_mediaset_list_versions'),
        description:  'List committed versions newest first. Pass a sequence to quarry_mediaset_list_items '
                    + 'to see the collection at that version.',
        inputSchema:  Tools.ListVersions.Request,
        outputSchema: Tools.ListVersions.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listVersions(
        request: Tools.ListVersions.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ListVersions.Response> {

        const { rid, offset, limit } = request;

        const history = await this.mediasets.getHistory(principal, rid, offset, limit);
        const versions: Tools.ListVersions.Version[] = [];

        for (const { transaction, addedFiles, addedBytes } of history.slice(0, limit)) {
            if (transaction.status !== 'committed')
                continue;

            versions.push({
                sequence:    transaction.sequence,
                committedAt: transaction.finishedAt?.toISOString() ?? null,
                type:        transaction.type,
                addedItems:  addedFiles,
                addedBytes,
            });
        }

        return {
            versions,
            nextOffset: history.length > limit ? offset + limit : null,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_mediaset_list_items'),
        description:  'List file paths and immutable item RIDs in a mediaset version. Each item sequence is '
                    + 'the version that wrote it. Use the same collection sequence with nextOffset for stable paging.',
        inputSchema:  Tools.ListItems.Request,
        outputSchema: Tools.ListItems.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listItems(
        request: Tools.ListItems.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ListItems.Response> {

        const { rid, sequence, prefix } = request;

        const version = await this.mediasets.getVersion(principal, rid, sequence);
        const matches = version.items.filter(item => item.logicalPath.startsWith(prefix));

        const { items, nextOffset } = MCP.Page.select(matches, request);

        return {
            sequence: version.sequence,
            items:    items.map(getEntry),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_mediaset_item_history'),
        description:  'List every upload of a file at one exact mediaset path, newest first.',
        inputSchema:  Tools.ItemHistory.Request,
        outputSchema: Tools.ItemHistory.Response,
        annotations:  { readOnlyHint: true },
    })
    public async itemHistory(
        request: Tools.ItemHistory.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ItemHistory.Response> {

        const { rid, path } = request;

        const history = await this.mediasets.items.getHistory(principal, rid, path);

        const { items, nextOffset } = MCP.Page.select(history, request);

        return {
            items: items.map(getEntry),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_mediaset_upload'),
        description:  'Upload one small file from inline base64 (up to 48 KiB decoded). Append rejects '
                    + 'duplicate names. Use update to replace a file and retain its earlier versions.',
        inputSchema:  Tools.Upload.Request,
        outputSchema: Tools.Upload.Response,
    })
    public async upload(
        request: Tools.Upload.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.Upload.Response> {

        const { rid, filename, base64, mode } = request;

        async function* files() {
            yield {
                filename,
                stream: Readable.from(Buffer.from(base64, 'base64'), { objectMode: false }),
            };
        }

        const [item] = await this.mediasets.upload(principal, rid, files(), mode);

        return { item: getEntry(item) };
    }
}



function getEntry(item: Mediaset.Item) {
    return {
        rid:      item.rid,
        path:     item.logicalPath,
        sequence: item.sequence,
        bytes:    item.bytes,
        format:   item.format,
        mimeType: item.metadata.mimeType,
    };
}

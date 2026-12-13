import { Readable } from 'node:stream';
import { arrayBuffer } from 'node:stream/consumers';
import { Injectable } from '@nestjs/common';
import pLimit from 'p-limit';
import { Mediaset, type Storage } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { CacheService } from '@quarry/platform-kernel/infra/cache';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { ItemService } from '../item/item.service';
import { renderImage, renderPdf } from './generators/render';

import Item      = Mediaset.Item;
import Thumbnail = Mediaset.Thumbnail;

const MAX_ORIGINAL_BYTES = 32 * 1024 * 1024;
const MAX_CONCURRENT     = 2;

const IMAGES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/tiff', 'image/avif']);



@Injectable()
export class ThumbnailService {

    private readonly limit = pLimit(MAX_CONCURRENT);



    public constructor(
        private readonly items: ItemService,
        private readonly lake:  Lake,
        private readonly cache: CacheService,
    ) {}



    public async get(principal: Principal, rid: Item.Rid, size: Thumbnail.Size) {

        // Even a browser revalidation must resolve the item under the current principal.
        const { item, key } = await this.items.getFile(principal, rid);
        const mimeType      = item.metadata.mimeType;

        if (item.bytes > MAX_ORIGINAL_BYTES || (!IMAGES.has(mimeType) && mimeType !== 'application/pdf'))
            return null;

        const thumbnailKey = Thumbnail.getStorageKey(item, size);

        return {
            etag: `W/"${rid}-${size}"`,
            read: () => this.read(thumbnailKey, key, mimeType, size),
        };
    }



    private async read(
        thumbnailKey: Storage.File.Key,
        originalKey:  Storage.File.Key,
        mimeType:     string,
        size:         Thumbnail.Size,
    ): Promise<Readable | null> {

        const cached = await this.lake.downloadIfPresent(thumbnailKey);

        if (cached)
            return cached;

        // Only share the in-flight render. Lake owns the result and each reader needs its own stream.
        const bytes = await this.cache.withCache(thumbnailKey, () =>
            this.limit(() => this.generate(thumbnailKey, originalKey, mimeType, size))
                .finally(() => this.cache.invalidate(thumbnailKey)),
        );

        return bytes ? Readable.from([bytes]) : null;
    }



    private async generate(
        thumbnailKey: Storage.File.Key,
        originalKey:  Storage.File.Key,
        mimeType:     string,
        size:         Thumbnail.Size,
    ): Promise<Buffer | null> {

        const source = await this.lake.download(originalKey);
        const data   = await arrayBuffer(source);
        const render = mimeType === 'application/pdf' ? renderPdf : renderImage;

        let bytes: Buffer;

        try {
            bytes = await render(data, size);
        }
        catch {
            // Damaged or encrypted originals remain downloadable without a preview.
            return null;
        }

        await this.lake.upload(thumbnailKey, Readable.from([bytes]), Thumbnail.MIME_TYPE);

        return bytes;
    }
}

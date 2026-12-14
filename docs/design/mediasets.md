# Mediasets

A mediaset is a versioned collection of files. [Mediaset Viewer](../../platform/frontend/src/apps/mediasets)
can search by logical path, display metadata, preview images, PDFs, audio and video, and download originals.
The version picker selects a collection version. The item details panel follows a path across uploads.

Choose a [collection format](../../libraries/shared/domain/Mediaset/Mediaset.ts) when creating the
resource. A multimodal collection accepts mixed formats. A document collection accepts PDFs.
Image, audio and video collections each select a single primary format. The server checks the
detected type of each file against that setting.

## What a batch changes

[Upload](../../platform/frontend/src/SDKs/MediasetsSDK/dialogs/upload.tsx) sends the selected files together.
The default mode is `update`. If the current version contains `a.jpg` and `b.jpg`, uploading a replacement
`a.jpg` with `c.jpg` gives these results.

| Mode | Result |
| --- | --- |
| Update | New `a.jpg`, original `b.jpg`, new `c.jpg` |
| Snapshot | New `a.jpg` and `c.jpg` only |
| Append | Conflict because `a.jpg` already exists |

[MediasetService](../../applications/mediasets/microservice/src/mediaset.service.ts) opens one
[Catalog transaction](catalog.md) for the batch. It detects file types from the streams and enforces
the configured primary format if the collection has one. Staging rejects duplicate names in the batch.
The server stores the bytes before it opens the database transaction that registers all the changes,
commits the head and inserts the item records. A successful batch advances the sequence once.

## Item identity and storage

An [item](../../libraries/shared/domain/Mediaset/Item.ts) has its own RID, the collection RID, originating
transaction, logical path, size, format and MIME type. Replacing a path creates another item. An older
version still identifies its original item. The [repository](../../applications/mediasets/microservice/src/services/item/item.repository.ts)
matches resolved Catalog files by originating transaction and logical path within the mediaset.

The [thumbnail service](../../applications/mediasets/microservice/src/services/thumbnail/thumbnail.service.ts)
generates and caches thumbnails for supported images and PDFs. A thumbnail and an original have separate
read paths. The viewer can offer a download even when it cannot render the file.

## API

The [shared client](../../libraries/shared/domain/Mediaset/api.ts) uses `/api/mediasets`.
Use `POST /:rid/items` for a multipart batch, `GET /:rid/versions/:sequence` for a version and
`GET /:rid/history` with a logical path for item history. Individual item routes live under
`/items/:itemRid`, including `/content` and `/thumbnail`.

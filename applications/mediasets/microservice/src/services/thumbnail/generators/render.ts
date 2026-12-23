import { once } from 'node:events';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { PDFiumPageRender } from '@hyzyla/pdfium';
import sharp from 'sharp';
import type { Mediaset } from '@quarry/shared/domain';
import type { PdfRequest } from './pdf.worker.mjs';

const MAX_IMAGE_PIXELS = 40_000_000;
const WEBP_QUALITY     = 80;



export async function renderImage(data: ArrayBuffer, size: Mediaset.Thumbnail.Size): Promise<Buffer> {
    return sharp(data, { limitInputPixels: MAX_IMAGE_PIXELS })
        .rotate()
        .resize(size, size, {
            fit:                'inside',
            withoutEnlargement: true,
        })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer();
}



export async function renderPdf(
    data: ArrayBuffer,
    size: Mediaset.Thumbnail.Size,
    page: Mediaset.Item.Page,
): Promise<Buffer> {

    const bitmap = await openPdf<PDFiumPageRender>({
        data,
        render: {
            page,
            size,
        },
    });

    return sharp(bitmap.data, {
        raw: {
            width:    bitmap.width,
            height:   bitmap.height,
            channels: 4,
        },
    })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer();
}



export async function countPdfPages(data: ArrayBuffer): Promise<number> {
    return openPdf<number>({ data });
}



async function openPdf<Result>(request: PdfRequest): Promise<Result> {

    const entry  = __filename.endsWith('.ts') ? 'pdf.worker.mts' : 'pdf.worker.mjs';
    const worker = new Worker(join(__dirname, entry), {
        workerData:   request,
        transferList: [request.data],
        execArgv:     [],
    });

    try {
        const [result]: Result[] = await once(worker, 'message');

        return result;
    }
    finally {
        await worker.terminate();
    }
}

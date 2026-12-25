import { parentPort, workerData } from 'node:worker_threads';
import { PDFiumLibrary } from '@hyzyla/pdfium';
import type { Mediaset } from '@quarry/shared/domain/index.js';

export interface PdfRequest {
    data:    ArrayBuffer;
    // Only the page count is wanted without one.
    render?: {
        page: Mediaset.Item.Page;
        size: Mediaset.Thumbnail.Size;
    };
}



// PDFium renders synchronously in WebAssembly. Keep it off the API thread and release its heap after each document.
async function open({ data, render }: PdfRequest): Promise<void> {

    const library  = await PDFiumLibrary.init();
    const document = await library.loadDocument(new Uint8Array(data));

    try {
        if (!render) {
            parentPort?.postMessage(document.getPageCount());
            return;
        }

        const page = document.getPage(render.page - 1);
        const { originalWidth, originalHeight } = page.getOriginalSize();

        const bitmap = await page.render({
            scale:  render.size / Math.max(originalWidth, originalHeight),
            render: 'bitmap',
        });

        parentPort?.postMessage(bitmap);
    }
    finally {
        document.destroy();
        library.destroy();
    }
}



void open(workerData);

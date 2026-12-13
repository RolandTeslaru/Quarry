import { parentPort, workerData } from 'node:worker_threads';
import { PDFiumLibrary } from '@hyzyla/pdfium';
import type { Mediaset } from '@quarry/shared/domain/index.js';

export interface PdfRequest {
    data: ArrayBuffer;
    size: Mediaset.Thumbnail.Size;
}



// PDFium renders synchronously in WebAssembly. Keep it off the API thread and release its heap after each document.
async function render({ data, size }: PdfRequest): Promise<void> {

    const library  = await PDFiumLibrary.init();
    const document = await library.loadDocument(new Uint8Array(data));

    try {
        const page = document.getPage(0);
        const { originalWidth, originalHeight } = page.getOriginalSize();

        const bitmap = await page.render({
            scale:  size / Math.max(originalWidth, originalHeight),
            render: 'bitmap',
        });

        parentPort?.postMessage(bitmap);
    }
    finally {
        document.destroy();
        library.destroy();
    }
}



void render(workerData);

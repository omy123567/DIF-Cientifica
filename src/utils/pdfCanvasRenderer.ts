import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export interface RenderedPdfPage {
  pageNum: number;
  dataUrl: string;
  baseWidth: number;
  baseHeight: number;
}

let cachedWorkerBlobUrl: string | null = null;
let configuredWorkerSrc = false;

function ensureWorkerConfigured() {
  if (!configuredWorkerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;
    configuredWorkerSrc = true;
  }
}

async function getBlobWorkerUrl(): Promise<string> {
  if (cachedWorkerBlobUrl) return cachedWorkerBlobUrl;
  const res = await fetch(pdfjsWorkerUrl);
  if (!res.ok) {
    throw new Error(`No se pudo descargar el worker de PDF (HTTP ${res.status}).`);
  }
  const code = await res.text();
  if (code.trimStart().startsWith('<!')) {
    throw new Error('El servidor devolvió HTML en lugar del worker de PDF.');
  }
  const workerBlob = new Blob([code], { type: 'application/javascript' });
  cachedWorkerBlobUrl = URL.createObjectURL(workerBlob);
  return cachedWorkerBlobUrl;
}

async function openPdfDocumentWithFallback(data: Uint8Array) {
  ensureWorkerConfigured();

  // Attempt 1: Standard module worker (or existing configured fake worker)
  try {
    const task = pdfjsLib.getDocument({
      data: data.slice(),
      disableWorkerRendering: true,
      useWorkerFetch: false,
      isEvalSupported: false,
      verbosity: 0
    } as any);
    const doc = await task.promise;
    return { task, doc };
  } catch (firstErr) {
    console.warn('PDF.js intento 1 falló, reintentando con worker Blob:', firstErr);
  }

  // Attempt 2: Fetch worker script as Blob with explicit application/javascript MIME type
  try {
    const blobUrl = await getBlobWorkerUrl();
    const worker = new Worker(blobUrl, { type: 'module' });
    const pdfWorker = new pdfjsLib.PDFWorker({ port: worker } as any);
    const task = pdfjsLib.getDocument({
      data: data.slice(),
      worker: pdfWorker,
      disableWorkerRendering: true,
      useWorkerFetch: false,
      isEvalSupported: false,
      verbosity: 0
    } as any);
    const doc = await task.promise;
    return { task, doc, customWorker: worker };
  } catch (secondErr) {
    console.warn('PDF.js intento 2 falló, reintentando en hilo principal:', secondErr);
  }

  // Attempt 3: Main-thread bundled fake worker fallback (zero network fetch)
  const workerMod: any = await import('pdfjs-dist/build/pdf.worker.min.mjs');
  if (workerMod?.WorkerMessageHandler) {
    (globalThis as any).pdfjsWorker = workerMod;
    const task = pdfjsLib.getDocument({
      data: data.slice(),
      disableWorkerRendering: true,
      useWorkerFetch: false,
      isEvalSupported: false,
      verbosity: 0
    } as any);
    const doc = await task.promise;
    return { task, doc };
  }

  throw new Error('No se pudo inicializar el motor de vista preliminar PDF.');
}

/**
 * Renders every page of a PDF Blob or Uint8Array to crisp PNG data URLs.
 * Uses multi-stage worker fallback so preview works across dev, production,
 * Ubuntu/Nginx reverse proxies, and sandboxed iframes.
 */
export async function renderPdfBytesToPages(
  bytes: Uint8Array,
  options?: { scale?: number; shouldCancel?: () => boolean }
): Promise<RenderedPdfPage[]> {
  const renderScale = options?.scale ?? 1.8;
  const shouldCancel = options?.shouldCancel ?? (() => false);

  const opened = await openPdfDocumentWithFallback(bytes);
  const { task, doc } = opened;
  const customWorker = (opened as any).customWorker as Worker | undefined;

  try {
    if (shouldCancel()) {
      return [];
    }
    const pages: RenderedPdfPage[] = [];
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      if (shouldCancel()) break;
      const page = await doc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: renderScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('No se pudo crear el lienzo gráfico para renderizar el PDF.');
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page
        .render({
          canvas,
          canvasContext: ctx,
          viewport
        } as any)
        .promise;

      page.cleanup();
      if (shouldCancel()) break;

      pages.push({
        pageNum,
        dataUrl: canvas.toDataURL('image/png'),
        baseWidth: baseViewport.width,
        baseHeight: baseViewport.height
      });
    }
    return pages;
  } finally {
    await doc.cleanup().catch(() => {});
    await task.destroy().catch(() => {});
    if (customWorker) {
      try {
        customWorker.terminate();
      } catch {
        // ignore
      }
    }
  }
}

export async function renderPdfBlobToPages(
  blob: Blob,
  options?: { scale?: number; shouldCancel?: () => boolean }
): Promise<RenderedPdfPage[]> {
  const buffer = await blob.arrayBuffer();
  return renderPdfBytesToPages(new Uint8Array(buffer), options);
}

/** Converts a base64 PDF data URI to Uint8Array without fetch() issues. */
export function dataUriToBytes(dataUri: string): Uint8Array | null {
  try {
    const commaIdx = dataUri.indexOf(',');
    if (commaIdx === -1) return null;
    const base64 = dataUri.slice(commaIdx + 1).replace(/\s/g, '');
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

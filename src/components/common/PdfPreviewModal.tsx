import React, { useEffect, useState, useRef } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  X,
  Download,
  Printer,
  FileText,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  AlertCircle
} from 'lucide-react';
import { saveAs } from 'file-saver';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

export type SgpPaperSize = 'a4' | 'legal' | 'letter';
export type SgpOrientation = 'portrait' | 'landscape';

interface PdfPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  pdfBlob: Blob | null;
  filename: string;
  paperSize?: SgpPaperSize;
  orientation?: SgpOrientation;
  onChangeFormat?: (paperSize: SgpPaperSize, orientation: SgpOrientation) => void;
}

interface RenderedPage {
  pageNum: number;
  dataUrl: string;
  baseWidth: number;
  baseHeight: number;
}

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  isOpen,
  onClose,
  title,
  pdfBlob,
  filename,
  paperSize = 'a4',
  orientation = 'portrait',
  onChangeFormat
}) => {
  const [renderedPages, setRenderedPages] = useState<RenderedPage[]>([]);
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [currentSize, setCurrentSize] = useState<SgpPaperSize>(paperSize);
  const [currentOrientation, setCurrentOrientation] = useState<SgpOrientation>(orientation);
  const printIframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    setCurrentSize(paperSize);
  }, [paperSize]);

  useEffect(() => {
    setCurrentOrientation(orientation);
  }, [orientation]);

  useEffect(() => {
    if (!isOpen || !pdfBlob) {
      setRenderedPages([]);
      setLoadError(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

    const renderPdfPages = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const buffer = await pdfBlob.arrayBuffer();
        if (cancelled) return;
        const data = new Uint8Array(buffer);
        loadingTask = pdfjsLib.getDocument({ data });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy().catch(() => {});
          return;
        }

        const pages: RenderedPage[] = [];
        const renderScale = 2.0;

        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
          if (cancelled) break;
          const page = await pdfDoc.getPage(pageNum);
          const baseViewport = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: renderScale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }

          await page.render({
            canvas,
            viewport
          }).promise;

          if (cancelled) break;
          pages.push({
            pageNum,
            dataUrl: canvas.toDataURL('image/png'),
            baseWidth: baseViewport.width,
            baseHeight: baseViewport.height
          });
        }

        await pdfDoc.cleanup();
        await loadingTask.destroy().catch(() => {});

        if (!cancelled) {
          setRenderedPages(pages);
          setIsLoading(false);
        }
      } catch (err: any) {
        if (!cancelled) {
          console.error('PDF.js preview render error:', err);
          setLoadError(err?.message || 'No se pudo renderizar la vista preliminar del PDF.');
          setRenderedPages([]);
          setIsLoading(false);
        }
      }
    };

    renderPdfPages();

    return () => {
      cancelled = true;
      if (loadingTask) {
        loadingTask.destroy().catch(() => {});
      }
    };
  }, [isOpen, pdfBlob]);

  if (!isOpen || !pdfBlob) return null;

  const cleanFilename = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;

  const handleDownload = () => {
    try {
      saveAs(pdfBlob, cleanFilename);
      return;
    } catch {
      // fallback below
    }
    const downloadUrl = URL.createObjectURL(pdfBlob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = downloadUrl;
    a.download = cleanFilename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (document.body.contains(a)) {
        document.body.removeChild(a);
      }
      URL.revokeObjectURL(downloadUrl);
    }, 3000);
  };

  const handleOpenNewTab = () => {
    const tabUrl = URL.createObjectURL(pdfBlob);
    const a = document.createElement('a');
    a.href = tabUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (document.body.contains(a)) {
        document.body.removeChild(a);
      }
      URL.revokeObjectURL(tabUrl);
    }, 10000);
  };

  const handlePrint = () => {
    if (renderedPages.length === 0) {
      handleDownload();
      return;
    }

    if (printIframeRef.current && document.body.contains(printIframeRef.current)) {
      document.body.removeChild(printIframeRef.current);
    }

    const iframe = document.createElement('iframe');
    iframe.className = 'fixed w-0 h-0 border-0 opacity-0 pointer-events-none';
    document.body.appendChild(iframe);
    printIframeRef.current = iframe;

    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      handleDownload();
      return;
    }

    const pageImgsHtml = renderedPages
      .map(
        (p) =>
          `<div class="print-page"><img src="${p.dataUrl}" alt="Página ${p.pageNum}" /></div>`
      )
      .join('');

    const sizeCss = currentSize === 'legal' ? 'legal' : currentSize === 'letter' ? 'letter' : 'A4';
    const orientCss = currentOrientation === 'landscape' ? 'landscape' : 'portrait';

    doc.open();
    doc.write(`<!DOCTYPE html>
<html>
<head>
  <title>${title.replace(/</g, '&lt;')}</title>
  <style>
    @page { size: ${sizeCss} ${orientCss}; margin: 0; }
    html, body { margin: 0; padding: 0; background: #fff; }
    .print-page { page-break-after: always; break-after: page; display: flex; justify-content: center; align-items: flex-start; width: 100%; }
    .print-page:last-child { page-break-after: auto; break-after: auto; }
    img { width: 100%; height: auto; display: block; }
  </style>
</head>
<body>${pageImgsHtml}</body>
</html>`);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        handleDownload();
      }
    }, 250);
  };

  const handleChangePaperSize = (newSize: SgpPaperSize) => {
    setCurrentSize(newSize);
    if (onChangeFormat) {
      onChangeFormat(newSize, currentOrientation);
    }
  };

  const handleChangeOrientation = (newOrient: SgpOrientation) => {
    setCurrentOrientation(newOrient);
    if (onChangeFormat) {
      onChangeFormat(currentSize, newOrient);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-2 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-6xl h-[94vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Top Control Bar */}
        <div className="flex flex-wrap items-center justify-between px-5 py-3 bg-slate-950 border-b border-slate-800 text-white shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-blue-600/20 text-blue-400 rounded-xl ring-1 ring-blue-500/30 shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white tracking-wide truncate">
                Vista Preliminar de Reporte Oficial
              </h3>
              <p className="text-[11px] text-slate-400 font-mono truncate max-w-md">
                {title} • {cleanFilename}
                {renderedPages.length > 0 ? ` • ${renderedPages.length} pág.` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {onChangeFormat && (
              <div className="flex items-center gap-2 bg-slate-800/80 px-2 py-1 rounded-xl border border-slate-700 text-xs">
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Papel:</span>
                  <button
                    type="button"
                    onClick={() => handleChangePaperSize('a4')}
                    className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                      currentSize === 'a4'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    A4
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangePaperSize('legal')}
                    className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                      currentSize === 'legal'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Oficio
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangePaperSize('letter')}
                    className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                      currentSize === 'letter'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Carta
                  </button>
                </div>

                <div className="h-4 w-px bg-slate-700" />

                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Orientación:</span>
                  <button
                    type="button"
                    onClick={() => handleChangeOrientation('portrait')}
                    className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                      currentOrientation === 'portrait'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Vertical
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeOrientation('landscape')}
                    className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                      currentOrientation === 'landscape'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Horizontal
                  </button>
                </div>
              </div>
            )}

            {/* Zoom Controls */}
            <div className="hidden sm:flex items-center gap-1 bg-slate-800/80 px-2 py-1 rounded-lg border border-slate-700 text-xs text-slate-300">
              <button
                type="button"
                onClick={() => setZoomLevel((prev) => Math.max(prev - 15, 60))}
                className="p-1 hover:text-white"
                title="Reducir zoom"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-[11px] w-11 text-center tabular-nums">{zoomLevel}%</span>
              <button
                type="button"
                onClick={() => setZoomLevel((prev) => Math.min(prev + 15, 190))}
                className="p-1 hover:text-white"
                title="Aumentar zoom"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel(100)}
                className="p-1 hover:text-white ml-0.5 border-l border-slate-700 pl-1.5"
                title="Restablecer 100%"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleOpenNewTab}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors border border-slate-700 whitespace-nowrap shrink-0"
              title="Abrir en pestaña independiente"
            >
              <ExternalLink className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden sm:inline">Pestaña Completa</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors border border-slate-700 whitespace-nowrap shrink-0"
              title="Imprimir documento"
            >
              <Printer className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden sm:inline">Imprimir</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-all shadow-xs active:scale-95 whitespace-nowrap shrink-0"
              title="Descargar archivo PDF al equipo"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors ml-1"
              title="Cerrar vista previa"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Rendered PDF Sheets Container */}
        <div className="flex-1 bg-slate-900 overflow-auto p-4 sm:p-6">
          {isLoading ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs gap-3">
              <div className="w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin" />
              <span>Renderizando vista preliminar del documento PDF...</span>
            </div>
          ) : loadError ? (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-4">
              <AlertCircle className="w-12 h-12 text-amber-400" />
              <div className="max-w-md">
                <h4 className="text-base font-bold text-white mb-1">
                  No se pudo mostrar la vista preliminar en pantalla
                </h4>
                <p className="text-xs text-slate-300">{loadError}</p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleOpenNewTab}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-md"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Abrir en Pestaña Nueva</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl border border-slate-700"
                >
                  <Download className="w-4 h-4" />
                  <span>Descargar PDF</span>
                </button>
              </div>
            </div>
          ) : renderedPages.length > 0 ? (
            <div className="flex flex-col items-center gap-6 pb-8">
              {renderedPages.map((page) => {
                const displayWidth = Math.round(page.baseWidth * 1.28 * (zoomLevel / 100));
                return (
                  <div
                    key={page.pageNum}
                    className="flex flex-col items-center gap-1.5 max-w-full"
                  >
                    <div className="bg-white rounded-md shadow-2xl border border-slate-700/60 overflow-hidden max-w-full">
                      <img
                        src={page.dataUrl}
                        alt={`Página ${page.pageNum} de ${renderedPages.length}`}
                        width={displayWidth}
                        className="max-w-full h-auto block select-none"
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      Página {page.pageNum} de {renderedPages.length}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs gap-3">
              <AlertCircle className="w-8 h-8 text-amber-500" />
              <span>El documento no contiene páginas renderizables.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

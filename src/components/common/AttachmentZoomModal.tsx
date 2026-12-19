import React, { useState, useEffect } from 'react';
import { X, ZoomIn, ZoomOut, RotateCw, Download, Maximize2, FileText, ExternalLink, AlertCircle } from 'lucide-react';
import { renderPdfBytesToPages, dataUriToBytes, RenderedPdfPage } from '../../utils/pdfCanvasRenderer';

interface AttachmentZoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl?: string;
  imageSrc?: string;
  fileName?: string;
  mimeType?: string;
  title?: string;
  subtitle?: string;
}

export function isImageDataUri(src?: string, mimeType?: string, fileName?: string): boolean {
  if (!src) return false;
  if (src.startsWith('data:image/')) return true;
  if (mimeType && mimeType.toLowerCase().startsWith('image/')) return true;
  if (/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(fileName || '')) return true;
  if (src.startsWith('http') || src.startsWith('/')) {
    return /\.(png|jpe?g|gif|webp|bmp|svg)(\?.*)?$/i.test(src);
  }
  return false;
}

export function isPdfAttachment(src?: string, mimeType?: string, fileName?: string): boolean {
  if (!src) return false;
  if (src.startsWith('data:application/pdf')) return true;
  if (mimeType && mimeType.toLowerCase() === 'application/pdf') return true;
  if (/\.pdf$/i.test(fileName || '')) return true;
  return false;
}

export function isHtmlAttachment(src?: string, mimeType?: string, fileName?: string): boolean {
  if (!src) return false;
  if (src.startsWith('data:text/html')) return true;
  if (mimeType && mimeType.toLowerCase().includes('text/html')) return true;
  if (/\.html?$/i.test(fileName || '')) return true;
  return false;
}

export function extractAttachmentExtension(src?: string, mimeType?: string, fileName?: string): string {
  if (fileName && fileName.includes('.')) {
    const ext = fileName.split('.').pop()?.trim().toUpperCase();
    if (ext) return ext;
  }
  if (mimeType) {
    if (mimeType.includes('pdf')) return 'PDF';
    if (mimeType.includes('wordprocessingml')) return 'DOCX';
    if (mimeType.includes('msword')) return 'DOC';
    if (mimeType.includes('html')) return 'HTML';
    if (mimeType.includes('opendocument.text')) return 'ODT';
    if (mimeType.includes('plain')) return 'TXT';
    if (mimeType.startsWith('image/')) return mimeType.replace('image/', '').toUpperCase();
  }
  if (src?.startsWith('data:')) {
    const header = src.slice(5, src.indexOf(';'));
    if (header.includes('pdf')) return 'PDF';
    if (header.includes('wordprocessingml')) return 'DOCX';
    if (header.includes('msword')) return 'DOC';
    if (header.includes('html')) return 'HTML';
    if (header.startsWith('image/')) return header.replace('image/', '').toUpperCase();
  }
  return 'ARCHIVO';
}

export const AttachmentZoomModal: React.FC<AttachmentZoomModalProps> = ({
  isOpen,
  onClose,
  imageUrl,
  imageSrc,
  fileName,
  mimeType,
  title = 'Vista Preliminar de Archivo Adjunto',
  subtitle
}) => {
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [pdfPages, setPdfPages] = useState<RenderedPdfPage[]>([]);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const effectiveSrc = imageUrl || imageSrc;
  const isImg = isImageDataUri(effectiveSrc, mimeType, fileName);
  const isPdf = isPdfAttachment(effectiveSrc, mimeType, fileName);
  const isHtml = isHtmlAttachment(effectiveSrc, mimeType, fileName);
  const fileExt = extractAttachmentExtension(effectiveSrc, mimeType, fileName);

  useEffect(() => {
    if (!isOpen || !effectiveSrc || !isPdf) {
      setPdfPages([]);
      setPdfLoading(false);
      setPdfError(null);
      return;
    }
    let cancelled = false;
    setPdfLoading(true);
    setPdfError(null);

    const load = async () => {
      try {
        let bytes: Uint8Array | null = null;
        if (effectiveSrc.startsWith('data:')) {
          bytes = dataUriToBytes(effectiveSrc);
        } else {
          const resp = await fetch(effectiveSrc);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          bytes = new Uint8Array(await resp.arrayBuffer());
        }
        if (!bytes) throw new Error('Archivo PDF inválido o dañado.');
        const pages = await renderPdfBytesToPages(bytes, {
          scale: 1.6,
          shouldCancel: () => cancelled
        });
        if (!cancelled) {
          setPdfPages(pages);
          setPdfLoading(false);
        }
      } catch (err: any) {
        if (!cancelled) {
          setPdfError(err?.message || 'No se pudo previsualizar el PDF adjunto.');
          setPdfLoading(false);
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, effectiveSrc, isPdf]);

  if (!isOpen || !effectiveSrc) return null;

  const handleZoomIn = () => setZoom((prev) => Math.min(prev + 0.25, 3));
  const handleZoomOut = () => setZoom((prev) => Math.max(prev - 0.25, 0.5));
  const handleReset = () => {
    setZoom(1);
    setRotation(0);
  };

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = effectiveSrc;
    const defaultExt = fileExt.toLowerCase() === 'archivo' ? 'bin' : fileExt.toLowerCase();
    link.download = fileName?.trim() || `${title.replace(/\s+/g, '_')}_${Date.now()}.${defaultExt}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      className="fixed inset-0 z-70 bg-black/90 backdrop-blur-md flex flex-col justify-between p-3 sm:p-6 select-none animate-in fade-in"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div
        className="flex items-center justify-between bg-slate-900/90 border border-slate-800 rounded-2xl px-5 py-3 text-white max-w-4xl w-full mx-auto shadow-2xl gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <h3 className="text-sm font-bold truncate max-w-md">{title}</h3>
          {(subtitle || fileName) && (
            <p className="text-xs text-slate-400 font-mono truncate">
              {fileName ? `${fileName}${subtitle ? ` • ${subtitle}` : ''}` : subtitle}
            </p>
          )}
        </div>

        {/* Controls */}
        <div className="flex items-center gap-1.5 bg-slate-800 p-1 rounded-xl shrink-0">
          {(isImg || isPdf) && (
            <>
              <button
                type="button"
                onClick={handleZoomOut}
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-slate-700 transition-colors"
                title="Alejar (-)"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono px-2 text-slate-300 min-w-12 text-center tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={handleZoomIn}
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-slate-700 transition-colors"
                title="Acercar (+)"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-slate-700 transition-colors"
                title="Restablecer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((prev) => (prev + 90) % 360)}
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-slate-700 transition-colors"
                title="Rotar 90°"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold text-slate-100 hover:text-white rounded-lg hover:bg-slate-700 transition-colors"
            title="Descargar archivo"
          >
            <Download className="w-4 h-4" />
            {!isImg && <span>Descargar {fileExt}</span>}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-rose-400 hover:text-rose-200 rounded-lg hover:bg-rose-950/50 transition-colors ml-1"
            title="Cerrar (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main viewport */}
      <div
        className="flex-1 flex items-center justify-center overflow-auto p-4"
        onClick={(e) => e.stopPropagation()}
      >
        {isImg ? (
          <div
            className="transition-transform duration-150 ease-out flex items-center justify-center max-w-full max-h-full cursor-grab active:cursor-grabbing"
            style={{
              transform: `scale(${zoom}) rotate(${rotation}deg)`
            }}
          >
            <img
              src={effectiveSrc}
              alt={title}
              className="max-h-[82vh] max-w-[90vw] object-contain rounded-xl shadow-2xl border border-slate-800"
            />
          </div>
        ) : isPdf ? (
          <div className="w-full max-w-5xl max-h-[82vh] overflow-auto rounded-2xl bg-slate-900/90 border border-slate-700 p-4">
            {pdfLoading ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-300 text-xs">
                <div className="w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin" />
                <span>Renderizando vista preliminar del PDF adjunto...</span>
              </div>
            ) : pdfError ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
                <AlertCircle className="w-10 h-10 text-amber-400" />
                <p className="text-xs text-slate-300 max-w-md">{pdfError}</p>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold"
                >
                  <Download className="w-4 h-4" />
                  <span>Descargar PDF</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-5">
                {pdfPages.map((page) => (
                  <div key={page.pageNum} className="flex flex-col items-center gap-1 max-w-full">
                    <div className="bg-white rounded-md shadow-2xl overflow-hidden max-w-full">
                      <img
                        src={page.dataUrl}
                        alt={`Página ${page.pageNum}`}
                        width={Math.round(page.baseWidth * 1.2 * zoom)}
                        className="max-w-full h-auto block"
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      Página {page.pageNum} de {pdfPages.length}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : isHtml ? (
          <div className="w-full max-w-5xl h-[80vh] bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-700">
            <iframe
              src={effectiveSrc}
              title={fileName || title}
              className="w-full h-full border-0"
              sandbox="allow-same-origin"
            />
          </div>
        ) : (
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-8 max-w-md w-full text-center space-y-4 shadow-2xl">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-blue-500/15 text-blue-400 flex items-center justify-center">
              <FileText className="w-7 h-7" />
            </div>
            <div>
              <span className="inline-block px-2.5 py-0.5 text-[11px] font-bold font-mono rounded-md bg-slate-800 text-blue-300 border border-slate-700 mb-2">
                DOCUMENTO {fileExt}
              </span>
              <h4 className="text-sm font-bold text-white break-all">
                {fileName || title}
              </h4>
              <p className="text-xs text-slate-400 mt-1">
                Este formato no admite vista previa directa en el navegador. Descárguelo para abrirlo con su aplicación correspondiente.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-lg transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Descargar / Abrir Archivo ({fileExt})</span>
            </button>
          </div>
        )}
      </div>

      {/* Footer helper */}
      <div className="text-center text-xs text-slate-500 font-mono">
        {isImg
          ? `Haga clic fuera o presione cerrar para salir • Rotación: ${rotation}° • Escala: ${Math.round(zoom * 100)}%`
          : `Archivo adjunto formato ${fileExt} • Haga clic fuera o presione cerrar para salir`}
      </div>
    </div>
  );
};

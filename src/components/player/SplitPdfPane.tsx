import React, { useRef, useState } from 'react';
import { CourseMaterial } from '../../types';
import { FileText, ExternalLink, X, Loader2, AlertTriangle, GripVertical, BookmarkPlus } from 'lucide-react';

interface SplitPdfPaneProps {
  pdfMaterials: CourseMaterial[];
  modulePdfCount: number;
  totalPdfCount: number;
  pdfScope: 'module' | 'all';
  onPdfScopeChange: (scope: 'module' | 'all') => void;
  selectedPdfId: string;
  onSelectPdf: (id: string) => void;
  pdfPage: number;
  onPageChange: (page: number) => void;
  pdfUrl: string;
  pdfLoading: boolean;
  pdfError: string | null;
  widthPct: number;
  onWidthPctChange: (pct: number) => void;
  onAnnotatePage?: (pdfTitle: string, page: number) => void;
  onClose: () => void;
}

export const SplitPdfPane: React.FC<SplitPdfPaneProps> = ({
  pdfMaterials,
  modulePdfCount,
  totalPdfCount,
  pdfScope,
  onPdfScopeChange,
  selectedPdfId,
  onSelectPdf,
  pdfPage,
  onPageChange,
  pdfUrl,
  pdfLoading,
  pdfError,
  widthPct,
  onWidthPctChange,
  onAnnotatePage,
  onClose
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(widthPct);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    startXRef.current = e.clientX;
    startWidthRef.current = widthPct;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = startXRef.current - moveEvent.clientX;
      const viewportW = window.innerWidth || 1280;
      const deltaPct = (deltaX / viewportW) * 100;
      const next = Math.max(28, Math.min(68, Math.round(startWidthRef.current + deltaPct)));
      onWidthPctChange(next);
    };

    const onMouseUp = () => {
      setIsDragging(false);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  const effectivePdfUrl = pdfUrl ? `${pdfUrl.split('#')[0]}#page=${Math.max(1, pdfPage)}` : '';

  return (
    <div
      style={{ width: `${widthPct}%` }}
      className="min-w-[320px] bg-slate-950 border-l border-border flex flex-col h-full z-20 shrink-0 relative"
    >
      {/* Drag-to-resize handle */}
      <div
        onMouseDown={handleMouseDown}
        title="Arraste para redimensionar vídeo e apostila"
        className={`absolute left-0 top-0 bottom-0 w-2 -translate-x-1/2 cursor-col-resize z-30 flex items-center justify-center group ${
          isDragging ? 'bg-primary-500/40' : 'hover:bg-primary-500/30'
        }`}
      >
        <div className="w-4 h-8 rounded bg-slate-800/90 border border-border flex items-center justify-center text-slate-400 group-hover:text-white shadow">
          <GripVertical className="w-3 h-3" />
        </div>
      </div>

      {/* Header */}
      <div className="h-12 px-3 bg-background-subtle border-b border-border flex items-center justify-between gap-2 shrink-0">
        {modulePdfCount > 0 && (
          <div className="flex items-center bg-background p-0.5 rounded-lg border border-border text-[10px] font-semibold shrink-0">
            <button
              type="button"
              onClick={() => onPdfScopeChange('module')}
              className={`px-2 py-1 rounded-md transition-colors ${
                pdfScope === 'module' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
              title="Mostrar apenas apostilas deste módulo"
            >
              Módulo ({modulePdfCount})
            </button>
            <button
              type="button"
              onClick={() => onPdfScopeChange('all')}
              className={`px-2 py-1 rounded-md transition-colors ${
                pdfScope === 'all' ? 'bg-primary-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
              title="Mostrar todas as apostilas do curso"
            >
              Curso ({totalPdfCount})
            </button>
          </div>
        )}

        <div className="flex items-center gap-2 min-w-0 flex-1">
          <FileText className="w-4 h-4 text-rose-400 shrink-0" />
          {pdfMaterials.length > 0 ? (
            <select
              value={selectedPdfId}
              onChange={(e) => onSelectPdf(e.target.value)}
              className="bg-background border border-border rounded-lg px-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:border-primary-500 truncate max-w-full flex-1"
            >
              {pdfMaterials.map((mat) => (
                <option key={mat.id} value={mat.id}>
                  {mat.title}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-slate-400 truncate">Nenhuma apostila PDF encontrada neste curso</span>
          )}
        </div>

        {/* Page bookmark input */}
        {pdfMaterials.length > 0 && (
          <div className="flex items-center gap-1 shrink-0 text-[11px] text-slate-400">
            <span>Pág.</span>
            <input
              type="number"
              min={1}
              value={pdfPage}
              onChange={(e) => onPageChange(Math.max(1, parseInt(e.target.value || '1', 10)))}
              className="w-12 bg-background border border-border rounded-md px-1.5 py-0.5 text-xs text-white text-center focus:outline-none focus:border-primary-500"
              title="Memorizar número da página atual desta apostila"
            />
            {onAnnotatePage && selectedPdfId && (
              <button
                type="button"
                onClick={() => {
                  const mat = pdfMaterials.find((m) => m.id === selectedPdfId);
                  onAnnotatePage(mat?.title || 'Apostila', pdfPage);
                }}
                className="ml-1 flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[10px] font-semibold transition-colors"
                title="Criar anotação vinculada ao minuto da aula + página atual do PDF"
              >
                <BookmarkPlus className="w-3 h-3" />
                <span>Anotar Pág.</span>
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-1 shrink-0">
          {selectedPdfId && (
            <button
              onClick={() => {
                const mat = pdfMaterials.find((m) => m.id === selectedPdfId);
                if (mat && window.api?.openPath) {
                  window.api.openPath(mat.file_path);
                }
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
              title="Abrir PDF no aplicativo padrão"
            >
              <ExternalLink className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            title="Fechar Split Screen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Viewer Body */}
      <div className="flex-1 relative bg-slate-900 overflow-hidden flex items-center justify-center">
        {isDragging && <div className="absolute inset-0 z-40" />}
        {pdfLoading ? (
          <div className="flex flex-col items-center gap-2 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-primary-500" />
            <span className="text-xs">Carregando apostila PDF...</span>
          </div>
        ) : pdfError ? (
          <div className="p-6 text-center space-y-2 max-w-sm">
            <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
            <p className="text-xs text-slate-300">{pdfError}</p>
          </div>
        ) : effectivePdfUrl ? (
          <iframe
            key={effectivePdfUrl}
            src={effectivePdfUrl}
            title="Visualizador de Apostila PDF"
            className="w-full h-full border-0 bg-slate-900"
          />
        ) : (
          <div className="p-6 text-center space-y-2 max-w-xs text-slate-400">
            <FileText className="w-10 h-10 mx-auto opacity-40" />
            <p className="text-xs">
              Selecione um PDF acima ou adicione apostilas na pasta do curso para estudar lado a lado.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

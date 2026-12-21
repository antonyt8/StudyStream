import React, { useEffect, useMemo, useState } from 'react';
import { CourseMaterial, PdfUnlockStatus } from '../../types';
import { useFeedback } from '../common/FeedbackProvider';
import {
  FileText,
  FolderArchive,
  Search,
  X,
  List,
  LayoutGrid,
  ExternalLink,
  Loader2,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  LockOpen,
  Eye,
  CheckCircle2,
  AlertCircle,
  DownloadCloud
} from 'lucide-react';

interface CourseMaterialsTabProps {
  courseId: string;
  coursePdfPassword?: string;
  materials: CourseMaterial[];
  openingPath: string | null;
  onOpenMaterial: (filePath: string) => void;
  onCourseUpdated?: () => void;
}

export const CourseMaterialsTab: React.FC<CourseMaterialsTabProps> = ({
  courseId,
  coursePdfPassword,
  materials,
  openingPath,
  onOpenMaterial,
  onCourseUpdated
}) => {
  const { toast } = useFeedback();
  const [materialSearch, setMaterialSearch] = useState('');
  const [materialTypeFilter, setMaterialTypeFilter] = useState<'all' | 'pdf' | 'zip' | 'other'>('all');
  const [materialViewMode, setMaterialViewMode] = useState<'list' | 'grid'>('list');
  const [materialPage, setMaterialPage] = useState(1);
  const materialsPerPage = 24;

  // Integrated PDF preview modal
  const [previewPdf, setPreviewPdf] = useState<{ title: string; url: string } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Batch PDF Password Unlock modal
  const [isUnlockOpen, setIsUnlockOpen] = useState(false);
  const [unlockStatus, setUnlockStatus] = useState<PdfUnlockStatus | null>(null);
  const [pdfPassword, setPdfPassword] = useState(coursePdfPassword || '');
  const [unlocking, setUnlocking] = useState(false);
  const [installingEngine, setInstallingEngine] = useState(false);
  const [unlockProgressText, setUnlockProgressText] = useState('');
  const [unlockResult, setUnlockResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [downloadingMaterials, setDownloadingMaterials] = useState(false);
  const [materialsDlProgress, setMaterialsDlProgress] = useState<{ current: number; total: number } | null>(null);

  useEffect(() => {
    if (!downloadingMaterials || !window.api?.onMaterialsDownloadProgress) return;
    const unsub = window.api.onMaterialsDownloadProgress((p) => {
      if (p.courseId === courseId) {
        setMaterialsDlProgress({ current: p.current, total: p.total });
      }
    });
    return () => { unsub(); };
  }, [downloadingMaterials, courseId]);

  const hasRemoteMaterials = useMemo(
    () => materials.some((m) => m.file_path && (m.file_path.startsWith('tg://') || /^[a-zA-Z0-9_-]+:/.test(m.file_path))),
    [materials]
  );

  const handleDownloadAllMaterials = async () => {
    if (!window.api?.startMaterialsDownload || downloadingMaterials) return;
    setDownloadingMaterials(true);
    try {
      const res = await window.api.startMaterialsDownload(courseId);
      if (res.downloadedCount > 0) {
        toast.success(`${res.downloadedCount} material(is) baixado(s) para: ${res.outputDir}`, 'Materiais Offline');
        onCourseUpdated?.();
      } else if (res.failedCount > 0) {
        toast.error(`Falha ao baixar ${res.failedCount} material(is). Verifique a conexão/logs.`);
      } else {
        toast.info('Todos os materiais já estão disponíveis localmente.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao baixar materiais');
    } finally {
      setDownloadingMaterials(false);
      setMaterialsDlProgress(null);
    }
  };

  useEffect(() => {
    setPdfPassword(coursePdfPassword || '');
  }, [coursePdfPassword]);

  useEffect(() => {
    if (!isUnlockOpen || !window.api?.getPdfUnlockStatus) return;
    window.api.getPdfUnlockStatus().then(setUnlockStatus).catch(() => {});
  }, [isUnlockOpen]);

  const pdfCount = useMemo(() => materials.filter((m) => m.file_type === 'pdf').length, [materials]);
  const zipCount = useMemo(() => materials.filter((m) => m.file_type === 'zip').length, [materials]);
  const otherCount = useMemo(
    () => materials.filter((m) => m.file_type !== 'pdf' && m.file_type !== 'zip').length,
    [materials]
  );

  const filteredMaterials = useMemo(() => {
    return materials.filter((m) => {
      if (materialTypeFilter === 'pdf' && m.file_type !== 'pdf') return false;
      if (materialTypeFilter === 'zip' && m.file_type !== 'zip') return false;
      if (materialTypeFilter === 'other' && (m.file_type === 'pdf' || m.file_type === 'zip')) return false;
      if (materialSearch.trim()) {
        return m.title.toLowerCase().includes(materialSearch.trim().toLowerCase());
      }
      return true;
    });
  }, [materials, materialTypeFilter, materialSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredMaterials.length / materialsPerPage));
  const safePage = Math.min(materialPage, totalPages);
  const displayedMaterials = filteredMaterials.slice(
    (safePage - 1) * materialsPerPage,
    safePage * materialsPerPage
  );

  const formatFileSize = (bytes: number): string => {
    if (!bytes) return 'Tamanho n/d';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const renderMaterialIcon = (type: string) => {
    if (type === 'pdf') return <FileText className="w-5 h-5 text-rose-400 shrink-0" />;
    if (type === 'zip') return <FolderArchive className="w-5 h-5 text-amber-400 shrink-0" />;
    return <FileText className="w-5 h-5 text-primary-400 shrink-0" />;
  };

  const handlePreviewPdf = async (mat: CourseMaterial, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.api?.getMaterialUrl) return;
    setPreviewLoading(true);
    try {
      const res = await window.api.getMaterialUrl(mat.id);
      if (res.url) {
        setPreviewPdf({ title: mat.title, url: res.url });
      } else {
        toast.error(res.error || 'Não foi possível carregar o PDF no leitor interno.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao abrir PDF');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleRunUnlock = async () => {
    if (!window.api?.unlockCoursePdfs || !pdfPassword.trim()) return;
    setUnlocking(true);
    setUnlockResult(null);
    setUnlockProgressText('Iniciando remoção de senha...');
    const unsub = window.api.onUnlockPdfsProgress?.((p) => {
      if (p.courseId === courseId) {
        setUnlockProgressText(`Desbloqueando ${p.current}/${p.total}: ${p.title}`);
      }
    });
    try {
      const res = await window.api.unlockCoursePdfs({ courseId, password: pdfPassword.trim() });
      setUnlockResult({
        ok: res.unlockedCount > 0,
        message: `${res.unlockedCount} de ${res.total} PDFs desbloqueados em "${res.outputDir}"!${
          res.failedCount > 0 ? ` (${res.failedCount} falharam: ${res.errors[0] || ''})` : ''
        }`
      });
      if (onCourseUpdated) onCourseUpdated();
    } catch (err: any) {
      setUnlockResult({ ok: false, message: err?.message || 'Erro ao desbloquear PDFs' });
    } finally {
      if (unsub) unsub();
      setUnlocking(false);
      setUnlockProgressText('');
    }
  };

  if (materials.length === 0) {
    return (
      <div className="p-12 text-center bg-background-surface/40 border border-border/50 rounded-2xl space-y-3">
        <FileText className="w-10 h-10 text-slate-500 mx-auto" />
        <h4 className="text-base font-bold text-white">Nenhum material de apoio anexado</h4>
        <p className="text-xs text-slate-400 max-w-sm mx-auto">
          Este curso não possui apostilas em PDF, slides ou arquivos de texto complementares na pasta de origem.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Control Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-background-surface/60 border border-border/60 p-3 rounded-xl shadow-sm">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar material por nome..."
            value={materialSearch}
            onChange={(e) => {
              setMaterialSearch(e.target.value);
              setMaterialPage(1);
            }}
            className="w-full pl-9 pr-8 py-2 bg-background border border-border rounded-lg text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-primary-500"
          />
          {materialSearch && (
            <button
              onClick={() => {
                setMaterialSearch('');
                setMaterialPage(1);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 justify-between md:justify-end">
          {hasRemoteMaterials && (
            <button
              type="button"
              disabled={downloadingMaterials}
              onClick={handleDownloadAllMaterials}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 text-emerald-300 border border-emerald-500/30 text-xs font-semibold transition-colors"
              title="Baixar todos os PDFs e materiais remotos deste curso para leitura offline"
            >
              {downloadingMaterials ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <DownloadCloud className="w-3.5 h-3.5" />
              )}
              <span>
                {downloadingMaterials
                  ? materialsDlProgress
                    ? `Baixando ${materialsDlProgress.current}/${materialsDlProgress.total}...`
                    : 'Baixando...'
                  : 'Baixar Materiais'}
              </span>
            </button>
          )}
          {pdfCount > 0 && (
            <button
              type="button"
              onClick={() => setIsUnlockOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-semibold transition-colors"
              title="Definir senha padrão dos PDFs deste curso ou remover senha de todos em lote"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{coursePdfPassword ? 'Senha Salva / Desbloquear' : 'Tirar Senha dos PDFs'}</span>
            </button>
          )}

          <div className="flex items-center gap-1 bg-background p-1 rounded-lg border border-border/60 text-xs">
            <button
              onClick={() => {
                setMaterialTypeFilter('all');
                setMaterialPage(1);
              }}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                materialTypeFilter === 'all' ? 'bg-primary-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Todos ({materials.length})
            </button>
            {pdfCount > 0 && (
              <button
                onClick={() => {
                  setMaterialTypeFilter('pdf');
                  setMaterialPage(1);
                }}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                  materialTypeFilter === 'pdf' ? 'bg-rose-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                PDFs ({pdfCount})
              </button>
            )}
            {zipCount > 0 && (
              <button
                onClick={() => {
                  setMaterialTypeFilter('zip');
                  setMaterialPage(1);
                }}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                  materialTypeFilter === 'zip' ? 'bg-amber-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                ZIP ({zipCount})
              </button>
            )}
            {otherCount > 0 && (
              <button
                onClick={() => {
                  setMaterialTypeFilter('other');
                  setMaterialPage(1);
                }}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                  materialTypeFilter === 'other' ? 'bg-primary-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Outros ({otherCount})
              </button>
            )}
          </div>

          <div className="flex items-center bg-background p-1 rounded-lg border border-border/60">
            <button
              onClick={() => setMaterialViewMode('list')}
              className={`p-1.5 rounded-md transition-colors ${
                materialViewMode === 'list' ? 'bg-primary-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Exibição em Lista Compacta"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setMaterialViewMode('grid')}
              className={`p-1.5 rounded-md transition-colors ${
                materialViewMode === 'grid' ? 'bg-primary-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Exibição em Grade"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Results */}
      {filteredMaterials.length === 0 ? (
        <div className="p-12 text-center bg-background-surface/40 border border-border/50 rounded-2xl space-y-3">
          <Search className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-semibold text-slate-300">
            Nenhum material encontrado com os filtros aplicados
          </p>
          <button
            onClick={() => {
              setMaterialSearch('');
              setMaterialTypeFilter('all');
              setMaterialPage(1);
            }}
            className="text-xs text-primary-400 hover:underline"
          >
            Redefinir filtros
          </button>
        </div>
      ) : materialViewMode === 'list' ? (
        <div className="bg-background-surface/80 border border-border rounded-xl overflow-hidden divide-y divide-border/40 shadow-sm">
          {displayedMaterials.map((mat) => (
            <div
              key={mat.id}
              onClick={() => onOpenMaterial(mat.file_path)}
              className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-background-elevated/60 cursor-pointer group transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                {renderMaterialIcon(mat.file_type)}
                <div className="min-w-0">
                  <h5 className="text-xs sm:text-sm font-semibold text-white group-hover:text-primary-300 truncate" title={mat.title}>
                    {mat.title}
                  </h5>
                  <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                    <span className="font-bold uppercase text-primary-400">{mat.file_type}</span>
                    <span>•</span>
                    <span>{formatFileSize(mat.file_size)}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {mat.file_type === 'pdf' && (
                  <button
                    type="button"
                    onClick={(e) => handlePreviewPdf(mat, e)}
                    disabled={previewLoading}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-600 border border-rose-500/30 text-xs font-semibold text-rose-300 hover:text-white transition-colors"
                    title="Ler PDF aqui no StudyStream"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Ler Aqui</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenMaterial(mat.file_path);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-background border border-border group-hover:border-primary-500 text-xs font-semibold text-slate-300 group-hover:text-white transition-colors"
                >
                  {openingPath === mat.file_path ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-accent-cyan" />
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5 text-primary-400 group-hover:text-white" />
                  )}
                  <span className="hidden sm:inline">Abrir</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {displayedMaterials.map((mat) => (
            <div
              key={mat.id}
              onClick={() => onOpenMaterial(mat.file_path)}
              className="p-3.5 bg-background-surface/80 hover:bg-background-elevated/70 border border-border hover:border-slate-600 rounded-xl cursor-pointer transition-all flex items-center justify-between group shadow-sm"
            >
              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                {renderMaterialIcon(mat.file_type)}
                <div className="min-w-0">
                  <h5 className="text-xs font-bold text-white group-hover:text-primary-300 truncate" title={mat.title}>
                    {mat.title}
                  </h5>
                  <div className="text-[11px] text-slate-400 mt-0.5 uppercase flex items-center gap-1.5">
                    <span className="font-semibold text-primary-400">{mat.file_type}</span>
                    <span>•</span>
                    <span>{formatFileSize(mat.file_size)}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {mat.file_type === 'pdf' && (
                  <button
                    type="button"
                    onClick={(e) => handlePreviewPdf(mat, e)}
                    className="p-1.5 rounded-lg text-rose-400 hover:text-white hover:bg-rose-600 transition-colors"
                    title="Ler PDF aqui"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                )}
                <div className="p-1.5 rounded-lg text-slate-400 group-hover:text-white group-hover:bg-primary-600 transition-colors">
                  {openingPath === mat.file_path ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-accent-cyan" />
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5" />
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination Bar */}
      {totalPages > 1 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-border/40 text-xs text-slate-400">
          <div>
            Mostrando {(safePage - 1) * materialsPerPage + 1} a {Math.min(safePage * materialsPerPage, filteredMaterials.length)} de {filteredMaterials.length} materiais
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setMaterialPage((p) => Math.max(1, p - 1))}
              disabled={safePage === 1}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-background-surface border border-border hover:bg-background-elevated disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-slate-200 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Anterior</span>
            </button>

            <span className="px-2 font-medium text-slate-300">
              Página {safePage} de {totalPages}
            </span>

            <button
              onClick={() => setMaterialPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage === totalPages}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-background-surface border border-border hover:bg-background-elevated disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-slate-200 transition-colors"
            >
              <span>Próxima</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Batch Unlock PDFs Modal */}
      {isUnlockOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-background-surface border border-border rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <LockOpen className="w-4 h-4 text-amber-400" />
                <span>Remover Senha dos PDFs do Curso ({pdfCount})</span>
              </h3>
              <button onClick={() => setIsUnlockOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Informe a senha única usada pelos PDFs deste curso (ex: seu CPF). O StudyStream salva a senha no curso para abrir automaticamente no Split Screen e permite gerar cópias locais sem senha em lote.
            </p>

            {unlockStatus && !unlockStatus.available && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                <p className="text-xs text-amber-300">{unlockStatus.message}</p>
                <button
                  type="button"
                  disabled={installingEngine}
                  onClick={async () => {
                    if (!window.api?.installPdfUnlockEngine) return;
                    setInstallingEngine(true);
                    try {
                      const res = await window.api.installPdfUnlockEngine();
                      setUnlockResult({ ok: res.success, message: res.message });
                      const st = await window.api.getPdfUnlockStatus();
                      setUnlockStatus(st);
                    } finally {
                      setInstallingEngine(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  {installingEngine ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <DownloadCloud className="w-3.5 h-3.5" />}
                  <span>Instalar Motor PDF (pypdf)</span>
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Senha dos PDFs deste Curso</label>
              <input
                type="password"
                placeholder="Digite a senha (ex: CPF ou senha do cursinho)"
                value={pdfPassword}
                onChange={(e) => setPdfPassword(e.target.value)}
                className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            {unlockProgressText && (
              <div className="p-2.5 rounded-lg bg-background border border-border text-xs text-amber-300 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">{unlockProgressText}</span>
              </div>
            )}

            {unlockResult && (
              <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${unlockResult.ok ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300' : 'bg-rose-500/10 border-rose-500/20 text-rose-300'}`}>
                {unlockResult.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                <span>{unlockResult.message}</span>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={async () => {
                  await window.api?.updateCourse(courseId, { pdf_password: pdfPassword.trim() });
                  setUnlockResult({ ok: true, message: 'Senha salva no curso! Ao abrir PDFs no Split Screen ou "Ler Aqui", ela será aplicada automaticamente.' });
                  if (onCourseUpdated) onCourseUpdated();
                }}
                disabled={!pdfPassword.trim()}
                className="px-3.5 py-2 rounded-lg bg-background-elevated border border-border text-xs font-semibold text-slate-200 hover:text-white disabled:opacity-40"
              >
                Apenas Salvar Senha
              </button>
              <button
                type="button"
                disabled={unlocking || !pdfPassword.trim() || !unlockStatus?.available}
                onClick={handleRunUnlock}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5"
              >
                {unlocking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LockOpen className="w-3.5 h-3.5" />}
                <span>{unlocking ? 'Desbloqueando...' : 'Tirar Senha de Todos'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Integrated PDF Reader Modal */}
      {previewPdf && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col p-4">
          <div className="bg-background-surface border border-border rounded-2xl flex-1 flex flex-col overflow-hidden shadow-2xl">
            <div className="h-12 px-4 border-b border-border flex items-center justify-between bg-background-subtle">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="text-xs font-bold text-white truncate">{previewPdf.title}</span>
              </div>
              <button
                onClick={() => setPreviewPdf(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <iframe src={previewPdf.url} title={previewPdf.title} className="flex-1 w-full h-full border-0 bg-slate-900" />
          </div>
        </div>
      )}
    </div>
  );
};

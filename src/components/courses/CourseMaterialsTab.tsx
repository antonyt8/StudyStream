import React, { useMemo, useState } from 'react';
import { CourseMaterial } from '../../types';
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
  ChevronRight
} from 'lucide-react';

interface CourseMaterialsTabProps {
  materials: CourseMaterial[];
  openingPath: string | null;
  onOpenMaterial: (filePath: string) => void;
}

export const CourseMaterialsTab: React.FC<CourseMaterialsTabProps> = ({
  materials,
  openingPath,
  onOpenMaterial
}) => {
  const [materialSearch, setMaterialSearch] = useState('');
  const [materialTypeFilter, setMaterialTypeFilter] = useState<'all' | 'pdf' | 'zip' | 'other'>('all');
  const [materialViewMode, setMaterialViewMode] = useState<'list' | 'grid'>('list');
  const [materialPage, setMaterialPage] = useState(1);
  const materialsPerPage = 24;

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

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenMaterial(mat.file_path);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-background border border-border group-hover:border-primary-500 text-xs font-semibold text-slate-300 group-hover:text-white transition-colors shrink-0"
              >
                {openingPath === mat.file_path ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-accent-cyan" />
                ) : (
                  <ExternalLink className="w-3.5 h-3.5 text-primary-400 group-hover:text-white" />
                )}
                <span className="hidden sm:inline">Abrir</span>
              </button>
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

              <div className="p-1.5 rounded-lg text-slate-400 group-hover:text-white group-hover:bg-primary-600 transition-colors shrink-0">
                {openingPath === mat.file_path ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-accent-cyan" />
                ) : (
                  <ExternalLink className="w-3.5 h-3.5" />
                )}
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
    </div>
  );
};

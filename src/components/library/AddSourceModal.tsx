import React, { useEffect, useState } from 'react';
import { X, BookOpen, AlertCircle, Send, Folder, Loader2, RefreshCw, CheckCircle2 } from 'lucide-react';
import { FolderExplorer } from './FolderExplorer';
import { SourceType, TelegramDialogInfo } from '../../types';

interface AddSourceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSourceAdded: (sourceId: string) => void;
}

export const AddSourceModal: React.FC<AddSourceModalProps> = ({
  isOpen,
  onClose,
  onSourceAdded
}) => {
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'explorer' | 'telegram'>('explorer');
  const [tgDialogs, setTgDialogs] = useState<TelegramDialogInfo[]>([]);
  const [tgLoading, setTgLoading] = useState(false);
  const [tgSearch, setTgSearch] = useState('');
  const [tgAuthorized, setTgAuthorized] = useState<boolean | null>(null);

  useEffect(() => {
    if (!isOpen || mode !== 'telegram' || !window.api?.getTelegramAuthStatus) return;
    setTgLoading(true);
    setError(null);
    window.api
      .getTelegramAuthStatus()
      .then(async (st) => {
        setTgAuthorized(st.authorized);
        if (st.authorized && window.api?.listTelegramDialogs) {
          const list = await window.api.listTelegramDialogs();
          setTgDialogs(list);
        }
      })
      .catch((err: any) => setError(err?.message || 'Erro ao carregar canais do Telegram'))
      .finally(() => setTgLoading(false));
  }, [isOpen, mode]);

  if (!isOpen) return null;

  const handleAddCourse = async (data: {
    name: string;
    sourceType: SourceType;
    rootPath: string;
    remoteName?: string;
    scanMode?: 'single_course' | 'multi_course';
  }) => {
    setError(null);
    try {
      if (!window.api) return;
      const created = await window.api.addSource({
        name: data.name,
        sourceType: data.sourceType,
        rootPath: data.rootPath,
        remoteName: data.remoteName,
        scanMode: data.scanMode || 'single_course'
      });

      if (created) {
        onSourceAdded(created.id);
        onClose();
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-background-surface border border-border rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-background-subtle">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-primary-400" />
              <span>Navegador de Cursos & Origens</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Navegue pelas pastas e subpastas no Google Drive ou no computador e adicione o curso desejado à sua biblioteca
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-background-elevated flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mx-6 mt-4 p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Mode Switcher */}
        <div className="px-6 pt-3 flex items-center gap-2 border-b border-border/50 bg-background-subtle/50 pb-3">
          <button
            type="button"
            onClick={() => setMode('explorer')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'explorer' ? 'bg-primary-600 text-white shadow-glow' : 'bg-background text-slate-400 hover:text-white border border-border'
            }`}
          >
            <Folder className="w-3.5 h-3.5" />
            <span>Pastas (Google Drive / PC)</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('telegram')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'telegram' ? 'bg-sky-600 text-white shadow-glow' : 'bg-background text-slate-400 hover:text-white border border-border'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Canais do Telegram</span>
          </button>
        </div>

        {/* Content */}
        {mode === 'explorer' ? (
          <div className="p-4 flex-1 overflow-hidden">
            <FolderExplorer
              onAddCourse={handleAddCourse}
              onCancel={onClose}
            />
          </div>
        ) : (
          <div className="p-6 flex-1 overflow-y-auto space-y-4">
            {tgLoading ? (
              <div className="py-12 flex flex-col items-center gap-2 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
                <span className="text-xs">Conectando ao Telegram e listando canais...</span>
              </div>
            ) : tgAuthorized === false ? (
              <div className="p-8 text-center bg-background rounded-2xl border border-border space-y-3 max-w-md mx-auto">
                <Send className="w-10 h-10 text-sky-400 mx-auto" />
                <h3 className="text-base font-bold text-white">Conecte sua conta Telegram</h3>
                <p className="text-xs text-slate-400">
                  Vá em <strong>Configurações &gt; Integração Telegram</strong> para informar seu API ID, API Hash (my.telegram.org) e validar seu login com código SMS/Telegram.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <input
                    type="search"
                    value={tgSearch}
                    onChange={(e) => setTgSearch(e.target.value)}
                    placeholder="Filtrar canais ou grupos do Telegram..."
                    className="flex-1 bg-background border border-border rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.api?.listTelegramDialogs) return;
                      setTgLoading(true);
                      try {
                        setTgDialogs(await window.api.listTelegramDialogs());
                      } finally {
                        setTgLoading(false);
                      }
                    }}
                    className="p-2 rounded-xl bg-background border border-border text-slate-300 hover:text-white"
                    title="Atualizar lista de canais"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[50vh] overflow-y-auto pr-1">
                  {tgDialogs
                    .filter((d) => !tgSearch.trim() || d.title.toLowerCase().includes(tgSearch.toLowerCase()))
                    .map((dialog) => (
                      <div
                        key={dialog.id}
                        className="p-3 rounded-xl bg-background border border-border hover:border-sky-500/50 flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{dialog.title}</div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                            <span className="uppercase text-sky-400 font-semibold">{dialog.type}</span>
                            {dialog.username && <span>@{dialog.username}</span>}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleAddCourse({
                              name: dialog.title,
                              sourceType: 'telegram',
                              rootPath: dialog.id,
                              scanMode: 'single_course'
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold shrink-0 flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Indexar</span>
                        </button>
                      </div>
                    ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { AppSettings, RcloneStatus, Source, RcloneDiagnostics, CloudBackupStatus, WhisperStatus, TelegramAuthStatus } from '../types';
import { useFeedback } from '../components/common/FeedbackProvider';
import { SettingsTelegramCard } from '../components/settings/SettingsTelegramCard';
import {
  Settings as SettingsIcon,
  HardDrive,
  Cloud,
  Database,
  RefreshCw,
  Folder,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Save,
  ShieldCheck,
  DownloadCloud,
  UploadCloud,
  Loader2,
  Activity,
  Cpu,
  FileCode,
  FileDown,
  Sparkles,
  ShieldAlert,
  Moon,
  Sun,
  FileText,
  Mic,
  Send
} from 'lucide-react';

interface SettingsPageProps {
  onReScanSource: (sourceId: string) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ onReScanSource }) => {
  const { toast, confirmDialog } = useFeedback();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [rcloneStatus, setRcloneStatus] = useState<RcloneStatus | null>(null);
  const [testingRemote, setTestingRemote] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [diagnostics, setDiagnostics] = useState<RcloneDiagnostics | null>(null);
  const [runningDiagnostics, setRunningDiagnostics] = useState(false);
  const [integrityResult, setIntegrityResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);

  // Cloud Backup & Whisper status
  const [cloudStatus, setCloudStatus] = useState<CloudBackupStatus | null>(null);
  const [cloudBusy, setCloudBusy] = useState<'backup' | 'restore' | null>(null);
  const [cloudFeedback, setCloudFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [whisperStatus, setWhisperStatus] = useState<WhisperStatus | null>(null);
  const [whisperBusy, setWhisperBusy] = useState<'model' | 'ffmpeg' | 'pip' | null>(null);
  const [whisperFeedback, setWhisperFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  // Telegram MTProto Auth state
  const [tgStatus, setTgStatus] = useState<TelegramAuthStatus | null>(null);
  const [diskUsage, setDiskUsage] = useState<{
    offlineDownloadsBytes: number;
    unlockedPdfCacheBytes: number;
    tempCacheBytes: number;
    totalBytes: number;
  } | null>(null);
  const [clearingBucket, setClearingBucket] = useState<'offline' | 'unlocked-pdfs' | 'temp' | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);

  const formatBytes = (bytes: number) => {
    if (!bytes) return '0 B';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  const refreshDiskUsage = async () => {
    if (window.api?.getDiskUsage) {
      try {
        const du = await window.api.getDiskUsage();
        setDiskUsage(du);
      } catch {}
    }
  };

  const handleClearBucket = async (bucket: 'offline' | 'unlocked-pdfs' | 'temp', label: string) => {
    const ok = await confirmDialog({
      title: `Limpar ${label}?`,
      message: bucket === 'offline'
        ? 'Isso removerá os vídeos e materiais baixados offline do disco. Os arquivos originais na nuvem não são afetados.'
        : `Deseja apagar todos os arquivos em ${label}?`,
      confirmLabel: 'Limpar',
      danger: true
    });
    if (!ok || !window.api?.clearDiskBucket) return;
    setClearingBucket(bucket);
    try {
      const res = await window.api.clearDiskBucket(bucket);
      if (res.success) {
        toast.success(`${label} limpo com sucesso.`);
        await refreshDiskUsage();
      } else {
        toast.error(res.error || 'Falha ao limpar.');
      }
    } finally {
      setClearingBucket(null);
    }
  };

  const loadData = async () => {
    try {
      if (window.api) {
        const [s, srcList, rStatus, wStatus] = await Promise.all([
          window.api.getSettings(),
          window.api.listSources(),
          window.api.checkRcloneStatus(),
          window.api.getWhisperStatus ? window.api.getWhisperStatus() : Promise.resolve(null)
        ]);
        setSettings(s);
        setSources(srcList);
        refreshDiskUsage();
        setRcloneStatus(rStatus);
        setWhisperStatus(wStatus);
        if (window.api.getCloudBackupStatus) {
          window.api.getCloudBackupStatus().then(setCloudStatus).catch(() => { });
        }
        if (window.api.getTelegramAuthStatus) {
          window.api.getTelegramAuthStatus().then(setTgStatus).catch(() => { });
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleCloudBackupNow = async () => {
    if (!window.api?.backupToCloudNow) return;
    setCloudBusy('backup');
    setCloudFeedback(null);
    try {
      const res = await window.api.backupToCloudNow();
      if (res.success) {
        setCloudFeedback({ ok: true, message: `Snapshot enviado para ${res.remotePath}` });
        const st = await window.api.getCloudBackupStatus();
        setCloudStatus(st);
      } else {
        setCloudFeedback({ ok: false, message: res.error || 'Falha ao enviar backup para a nuvem' });
      }
    } catch (err: any) {
      setCloudFeedback({ ok: false, message: err?.message || 'Erro no backup em nuvem' });
    } finally {
      setCloudBusy(null);
    }
  };

  const handleCloudRestore = async () => {
    if (!window.api?.restoreFromCloud) return;
    const confirmed = await confirmDialog({
      title: 'Restaurar Banco da Nuvem',
      message: 'Restaurar o banco de dados diretamente da nuvem? Os dados locais atuais serão substituídos pelo snapshot do Google Drive.',
      confirmLabel: 'Restaurar da Nuvem',
      danger: true
    });
    if (!confirmed) return;
    setCloudBusy('restore');
    setCloudFeedback(null);
    try {
      const res = await window.api.restoreFromCloud();
      if (res.success) {
        setCloudFeedback({ ok: true, message: res.message || 'Restaurado! Recarregando...' });
        setTimeout(() => window.location.reload(), 1200);
      } else {
        setCloudFeedback({ ok: false, message: res.error || 'Falha ao restaurar da nuvem' });
      }
    } catch (err: any) {
      setCloudFeedback({ ok: false, message: err?.message || 'Erro ao restaurar da nuvem' });
    } finally {
      setCloudBusy(null);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings || !window.api) return;

    try {
      const updated = await window.api.saveSettings(settings);
      setSettings(updated);
      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 2500);
    } catch (err) {
      console.error(err);
    }
  };

  const handleSelectDownloadDir = async () => {
    try {
      const dir = await window.api.selectDownloadDir();
      if (dir && settings) {
        setSettings({ ...settings, defaultDownloadPath: dir });
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleTestRemote = async () => {
    if (!settings?.selectedRemote) return;
    setTestingRemote(true);
    setTestResult(null);
    try {
      const res = await window.api.testRcloneRemote(settings.selectedRemote);
      setTestResult({
        success: res.success,
        message: res.message || (res.success ? 'Conexão funcionando com sucesso!' : 'Erro na conexão')
      });
    } catch (err: any) {
      setTestResult({ success: false, message: err.message });
    } finally {
      setTestingRemote(false);
    }
  };

  const handleRunDiagnostics = async () => {
    if (!settings || !window.api) return;
    setRunningDiagnostics(true);
    setDiagnostics(null);
    try {
      const res = await window.api.getRcloneDiagnostics(settings.rclonePath, settings.selectedRemote);
      setDiagnostics(res);
    } catch (err: any) {
      setDiagnostics({
        installed: false,
        version: '',
        configPath: '',
        remotesCount: 0,
        canConnectDrive: false,
        message: err.message
      });
    } finally {
      setRunningDiagnostics(false);
    }
  };

  const handleDeleteSource = async (id: string, name: string) => {
    const confirmed = await confirmDialog({
      title: 'Desvincular Origem',
      message: `Deseja desvincular a origem "${name}"? Os arquivos originais NÃO serão apagados do seu computador ou Google Drive.`,
      confirmLabel: 'Desvincular',
      danger: true
    });
    if (confirmed) {
      await window.api.deleteSource(id);
      toast.success(`Origem "${name}" desvinculada.`);
      loadData();
    }
  };

  const handleBackup = async () => {
    const res = await window.api.backupDatabase();
    if (res.success) {
      toast.success('Backup do banco de dados salvo com sucesso!');
    } else if (!res.cancelled) {
      toast.error(res.error || 'Erro desconhecido', 'Erro ao criar backup');
    }
  };

  const handleRestore = async () => {
    const confirmed = await confirmDialog({
      title: 'Restaurar Backup Local',
      message: 'A restauração substituirá todos os dados atuais pelo arquivo selecionado. Deseja prosseguir?',
      confirmLabel: 'Restaurar',
      danger: true
    });
    if (confirmed) {
      const res = await window.api.restoreDatabase();
      if (res.success) {
        toast.success('Banco de dados restaurado! Recarregando...');
        setTimeout(() => window.location.reload(), 1000);
      } else if (!res.cancelled) {
        toast.error(res.error || 'Erro desconhecido', 'Erro ao restaurar backup');
      }
    }
  };

  const handleCheckIntegrity = async () => {
    const res = await window.api.checkDbIntegrity();
    setIntegrityResult(res);
  };

  const handleExportJson = async () => {
    const res = await window.api.exportUserDataJson();
    if (res.success && res.filePath) {
      toast.success(`Salvo em:\n${res.filePath}`, 'Dados exportados com sucesso!');
    } else if (!res.cancelled && res.error) {
      toast.error(res.error, 'Erro ao exportar dados');
    }
  };

  const handleClearCache = async () => {
    const confirmed = await confirmDialog({
      title: 'Limpar Cache Temporário',
      message: 'Deseja limpar os arquivos temporários e cache de reprodução?',
      confirmLabel: 'Limpar Cache'
    });
    if (confirmed) {
      const res = await window.api.clearCache();
      if (res.success) {
        toast.success('Cache temporário limpo com sucesso!');
      } else {
        toast.error(res.error || 'Erro desconhecido', 'Erro ao limpar cache');
      }
    }
  };

  const handleOpenLogs = async () => {
    const res = await window.api.openLogs();
    if (!res.success) {
      toast.error(res.error || 'Erro desconhecido', 'Erro ao abrir logs');
    }
  };

  const handleResetLocalData = async () => {
    const confirm1 = await confirmDialog({
      title: 'Resetar Dados Locais',
      message: 'ATENÇÃO: Deseja realmente resetar todos os dados locais do aplicativo (cursos indexados, anotações, histórico e metas)?\n\nNENHUM ARQUIVO de curso será apagado do seu computador ou Google Drive.',
      confirmLabel: 'Continuar',
      danger: true
    });
    if (!confirm1) return;
    const confirm2 = await confirmDialog({
      title: 'Confirmação Final',
      message: 'Esta ação é irreversível a menos que você tenha um backup prévio. Deseja prosseguir com a exclusão dos dados locais?',
      confirmLabel: 'Sim, Resetar Tudo',
      danger: true
    });
    if (!confirm2) return;

    const res = await window.api.resetLocalData();
    if (res.success) {
      toast.success('Dados locais resetados! Recarregando...');
      setTimeout(() => window.location.reload(), 1000);
    } else {
      toast.error(res.error || 'Erro desconhecido', 'Erro ao resetar');
    }
  };

  if (!settings) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-8 space-y-8 select-none">
      <div>
        <h2 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
          <SettingsIcon className="w-6 h-6 text-primary-400" />
          Configurações do Sistema
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Gerenciamento de origens, Rclone, preferências de reprodução e banco de dados SQLite
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-8 max-w-4xl">
        {/* Section 1: Preferências Gerais e Player */}
        <div className="p-6 bg-background-surface/80 border border-border rounded-2xl space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-primary-400" />
            <span>Preferências do Player e Geral</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                {settings.theme === 'dark' ? <Moon className="w-3.5 h-3.5 text-primary-400" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
                <span>Tema Visual da Interface</span>
              </label>
              <select
                value={settings.theme}
                onChange={(e) => setSettings({ ...settings, theme: e.target.value as 'dark' | 'light' })}
                className="w-full bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary-500"
              >
                <option value="dark">Tema Escuro (Padrão Streaming)</option>
                <option value="light">Tema Claro</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Idioma da Aplicação
              </label>
              <select
                value={settings.language}
                onChange={(e) => setSettings({ ...settings, language: e.target.value })}
                className="w-full bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary-500"
              >
                <option value="pt-BR">Português (Brasil)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Velocidade Padrão de Reprodução
              </label>
              <select
                value={settings.defaultPlaybackSpeed}
                onChange={(e) => setSettings({ ...settings, defaultPlaybackSpeed: parseFloat(e.target.value) })}
                className="w-full bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary-500"
              >
                <option value={0.75}>0.75x</option>
                <option value={1}>1.0x (Normal)</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
                <option value={1.75}>1.75x</option>
                <option value={2}>2.0x</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Conclusão Automática da Aula
              </label>
              <select
                value={settings.autoCompleteThreshold}
                onChange={(e) => setSettings({ ...settings, autoCompleteThreshold: parseFloat(e.target.value) })}
                className="w-full bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary-500"
              >
                <option value={0.8}>Ao assistir 80% do vídeo</option>
                <option value={0.9}>Ao assistir 90% do vídeo (Padrão)</option>
                <option value={0.95}>Ao assistir 95% do vídeo</option>
                <option value={1}>Somente com 100%</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Pasta Padrão para Downloads Offline
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  placeholder="Selecione um diretório de download..."
                  value={settings.defaultDownloadPath}
                  className="flex-1 bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSelectDownloadDir}
                  className="px-3.5 py-2 bg-background-elevated hover:bg-primary-600 text-white rounded-lg text-xs font-medium border border-border transition-colors flex items-center gap-1.5"
                >
                  <Folder className="w-4 h-4" />
                  <span>Escolher</span>
                </button>
              </div>
            </div>

            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-border bg-background/50 hover:bg-background cursor-pointer transition-colors text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={settings.autoResume}
                  onChange={(e) => setSettings({ ...settings, autoResume: e.target.checked })}
                  className="rounded border-border text-primary-600 focus:ring-primary-500 w-4 h-4"
                />
                <span>Retomar vídeo automaticamente de onde parou</span>
              </label>

              <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-border bg-background/50 hover:bg-background cursor-pointer transition-colors text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={settings.startWithWindows}
                  onChange={(e) => setSettings({ ...settings, startWithWindows: e.target.checked })}
                  className="rounded border-border text-primary-600 focus:ring-primary-500 w-4 h-4"
                />
                <span>Iniciar StudyStream com o Windows</span>
              </label>
            </div>
          </div>
        </div>

        {/* Section 2: Integração Google Drive & Rclone */}
        <div className="p-6 bg-background-surface/80 border border-border rounded-2xl space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Cloud className="w-5 h-5 text-accent-cyan" />
              <span>Integração Rclone & Google Drive</span>
            </h3>

            {rcloneStatus?.installed ? (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Rclone detectado ({rcloneStatus.version || 'Instalado'})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-full border border-amber-500/20 font-medium">
                <AlertCircle className="w-3.5 h-3.5" />
                Rclone não detectado no PATH
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Caminho do Executável Rclone
              </label>
              <input
                type="text"
                value={settings.rclonePath}
                onChange={(e) => setSettings({ ...settings, rclonePath: e.target.value })}
                placeholder="rclone (ou caminho absoluto no Windows)"
                className="w-full bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Remote Padrão do Google Drive
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={settings.selectedRemote}
                  onChange={(e) => setSettings({ ...settings, selectedRemote: e.target.value })}
                  placeholder="Ex: gdrive:"
                  className="flex-1 bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary-500"
                />
                {rcloneStatus && rcloneStatus.remotes.length > 0 && (
                  <select
                    value={settings.selectedRemote}
                    onChange={(e) => setSettings({ ...settings, selectedRemote: e.target.value })}
                    className="bg-background-elevated border border-border text-xs text-slate-300 rounded-lg px-2.5 py-2 focus:outline-none"
                    title="Remotes detectados no seu computador"
                  >
                    <option value="" disabled>Detectados</option>
                    {rcloneStatus.remotes.map((r) => (
                      <option key={r.name} value={r.name.endsWith(':') ? r.name : `${r.name}:`}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Subpasta Remota Padrão (Opcional)
              </label>
              <input
                type="text"
                value={settings.remoteFolderPath || ''}
                onChange={(e) => setSettings({ ...settings, remoteFolderPath: e.target.value })}
                placeholder="Ex: Cursos ou MeusCursos/TI (deixe em branco para raiz do remote)"
                className="w-full bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary-500"
              />
            </div>
          </div>

          {/* Advanced VFS Cache & Streaming Performance */}
          <div className="p-4 bg-background border border-border rounded-xl space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
              <Cpu className="w-4 h-4 text-primary-400" />
              <span>Ajustes Avançados de Cache VFS & Streaming HTTP</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Modo de Cache VFS
                </label>
                <select
                  value={settings.rcloneVfsCacheMode || 'full'}
                  onChange={(e) => setSettings({ ...settings, rcloneVfsCacheMode: e.target.value as any })}
                  className="w-full bg-background-surface border border-border text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none"
                >
                  <option value="full">full (Recomendado para vídeo)</option>
                  <option value="minimal">minimal</option>
                  <option value="writes">writes</option>
                  <option value="full">full</option>
                  <option value="off">off (sem cache)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Tamanho Máximo do Cache VFS
                </label>
                <input
                  type="text"
                  value={settings.rcloneVfsCacheMaxSize || '50G'}
                  onChange={(e) => setSettings({ ...settings, rcloneVfsCacheMaxSize: e.target.value })}
                  placeholder="Ex: 10G ou 20G"
                  className="w-full bg-background-surface border border-border text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Idade Máxima do Cache (Max Age)
                </label>
                <input
                  type="text"
                  value={settings.rcloneVfsCacheMaxAge || '72h'}
                  onChange={(e) => setSettings({ ...settings, rcloneVfsCacheMaxAge: e.target.value })}
                  placeholder="Ex: 24h ou 48h"
                  className="w-full bg-background-surface border border-border text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Chunk Size de Leitura VFS
                </label>
                <input
                  type="text"
                  value={settings.rcloneVfsReadChunkSize || '64M'}
                  onChange={(e) => setSettings({ ...settings, rcloneVfsReadChunkSize: e.target.value })}
                  placeholder="Ex: 128M ou 64M"
                  className="w-full bg-background-surface border border-border text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Tempo de Cache de Diretórios
                </label>
                <input
                  type="text"
                  value={settings.rcloneDirCacheTime || '5m'}
                  onChange={(e) => setSettings({ ...settings, rcloneDirCacheTime: e.target.value })}
                  placeholder="Ex: 5m ou 10m"
                  className="w-full bg-background-surface border border-border text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Limite de Banda (Bandwidth)
                </label>
                <input
                  type="text"
                  value={settings.rcloneBandwidthLimit || 'off'}
                  onChange={(e) => setSettings({ ...settings, rcloneBandwidthLimit: e.target.value })}
                  placeholder="Ex: off ou 10M"
                  className="w-full bg-background-surface border border-border text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Test Remote & Diagnostic Buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleTestRemote}
              disabled={testingRemote}
              className="px-4 py-2 bg-background-elevated hover:bg-background-elevated/80 border border-border text-xs font-semibold text-primary-300 rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              {testingRemote ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              <span>Testar Acesso ao Google Drive</span>
            </button>

            <button
              type="button"
              onClick={handleRunDiagnostics}
              disabled={runningDiagnostics}
              className="px-4 py-2 bg-background-elevated hover:bg-background-elevated/80 border border-border text-xs font-semibold text-accent-cyan rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              {runningDiagnostics ? <Loader2 className="w-4 h-4 animate-spin" /> : <Activity className="w-4 h-4" />}
              <span>Diagnóstico Completo Rclone</span>
            </button>

            {testResult && (
              <span className={`text-xs flex items-center gap-1 ${testResult.success ? 'text-emerald-400' : 'text-rose-400'}`}>
                {testResult.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                {testResult.message}
              </span>
            )}
          </div>

          {/* Diagnostics Results Panel */}
          {diagnostics && (
            <div className="p-4 bg-background border border-border rounded-xl space-y-2.5 animate-fadeIn">
              <div className="flex items-center justify-between text-xs font-bold text-white">
                <span className="flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-accent-cyan" />
                  Resultado do Diagnóstico do Rclone
                </span>
                <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold ${diagnostics.canConnectDrive ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                  }`}>
                  {diagnostics.canConnectDrive ? 'Operacional' : 'Com Erro'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 bg-background-surface rounded-lg border border-border/60">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold">Versão do Rclone</span>
                  <div className="text-slate-200 font-mono mt-0.5">{diagnostics.version || 'Não detectada'}</div>
                </div>

                <div className="p-2.5 bg-background-surface rounded-lg border border-border/60">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold">Latência de Resposta</span>
                  <div className="text-slate-200 font-mono mt-0.5">
                    {diagnostics.latencyMs !== undefined ? `${diagnostics.latencyMs} ms` : 'Inacessível'}
                  </div>
                </div>

                <div className="sm:col-span-2 p-2.5 bg-background-surface rounded-lg border border-border/60">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold">Arquivo de Configuração</span>
                  <div className="text-slate-200 font-mono text-[11px] mt-0.5 break-all select-all">
                    {diagnostics.configPath}
                  </div>
                </div>

                <div className="sm:col-span-2 p-2.5 bg-background-surface rounded-lg border border-border/60">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold">Status de Conectividade</span>
                  <div className={`mt-0.5 font-medium ${diagnostics.canConnectDrive ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {diagnostics.message} ({diagnostics.remotesCount} remotes configurados)
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Section 3: Origens Cadastradas */}
        <div className="p-6 bg-background-surface/80 border border-border rounded-2xl space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Folder className="w-5 h-5 text-amber-400" />
            <span>Origens da Biblioteca ({sources.length})</span>
          </h3>

          {sources.length > 0 ? (
            <div className="divide-y divide-border/60 border border-border rounded-xl overflow-hidden bg-background">
              {sources.map((s) => (
                <div key={s.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{s.name}</span>
                      <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-background-elevated text-slate-300">
                        {s.source_type === 'gdrive' ? 'Google Drive' : 'Pasta Local'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 font-mono mt-0.5 truncate">
                      {s.root_path}
                    </p>
                    {s.last_scan_at && (
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        Última varredura: {new Date(s.last_scan_at).toLocaleString('pt-BR')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onReScanSource(s.id)}
                      className="px-3 py-1.5 bg-primary-600/20 hover:bg-primary-600 text-primary-300 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      title="Reindexar esta pasta"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reindexar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteSource(s.id, s.name)}
                      className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-background-elevated rounded transition-colors"
                      title="Desvincular origem"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Nenhuma pasta ou remote cadastrado ainda. Use o botão "Adicionar Origem" no topo.
            </p>
          )}
        </div>

        {/* Section 4: Banco de Dados SQLite e Manutenção */}
        <div className="p-6 bg-background-surface/80 border border-border rounded-2xl space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Database className="w-5 h-5 text-emerald-400" />
            <span>Banco de Dados SQLite & Backup</span>
          </h3>

          <div className="p-3 bg-background border border-border rounded-xl">
            <div className="text-[11px] text-slate-400 uppercase font-semibold">Local do Arquivo SQLite</div>
            <div className="text-xs text-slate-200 font-mono mt-1 select-all break-all">
              {settings.dbPath || 'studystream.db'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleBackup}
              className="px-4 py-2 bg-background-elevated hover:bg-background-elevated/80 border border-border text-xs font-semibold text-slate-200 rounded-lg flex items-center gap-2 transition-colors"
            >
              <DownloadCloud className="w-4 h-4" />
              <span>Criar Backup do Banco (.db)</span>
            </button>

            <button
              type="button"
              onClick={handleRestore}
              className="px-4 py-2 bg-background-elevated hover:bg-background-elevated/80 border border-border text-xs font-semibold text-slate-200 rounded-lg flex items-center gap-2 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Restaurar Backup</span>
            </button>

            <button
              type="button"
              onClick={handleCheckIntegrity}
              className="px-4 py-2 bg-background-elevated hover:bg-background-elevated/80 border border-border text-xs font-semibold text-slate-200 rounded-lg flex items-center gap-2 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Verificar Integridade SQLite</span>
            </button>

            <button
              type="button"
              onClick={handleOpenLogs}
              className="px-4 py-2 bg-background-elevated hover:bg-background-elevated/80 border border-border text-xs font-semibold text-slate-200 rounded-lg flex items-center gap-2 transition-colors"
            >
              <FileText className="w-4 h-4" />
              <span>Abrir Pasta de Logs</span>
            </button>
          </div>

          {integrityResult && (
            <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${integrityResult.ok ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300' : 'bg-rose-500/10 border-rose-500/20 text-rose-300'}`}>
              {integrityResult.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              <span>Integridade do banco: {integrityResult.message}</span>
            </div>
          )}

          {/* Cloud Backup Panel (Google Drive) */}
          <div className="mt-4 pt-4 border-t border-border space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-accent-cyan" />
                  Backup Automático em Nuvem (Google Drive)
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Destino: <span className="font-mono text-slate-300">{cloudStatus?.remotePath || 'gdrive:.studystream_backup/studystream.db'}</span>
                </p>
              </div>
              <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={Boolean(settings.autoCloudBackup)}
                  onChange={(e) => setSettings({ ...settings, autoCloudBackup: e.target.checked })}
                  className="rounded border-border bg-background text-primary-600 focus:ring-primary-500"
                />
                <span>Backup diário automático</span>
              </label>
            </div>

            {cloudStatus && (
              <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  Status na nuvem:{' '}
                  <strong className={cloudStatus.exists ? 'text-emerald-400' : 'text-slate-300'}>
                    {cloudStatus.exists ? 'Snapshot encontrado' : 'Nenhum backup enviado ainda'}
                  </strong>
                </span>
                {cloudStatus.remoteModTime && (
                  <span>Atualizado em: {new Date(cloudStatus.remoteModTime).toLocaleString('pt-BR')}</span>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleCloudBackupNow}
                disabled={cloudBusy !== null}
                className="px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:opacity-50 text-xs font-semibold text-white rounded-lg flex items-center gap-2 transition-colors shadow-glow"
              >
                {cloudBusy === 'backup' ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
                <span>Enviar Backup para Nuvem Agora</span>
              </button>

              <button
                type="button"
                onClick={handleCloudRestore}
                disabled={cloudBusy !== null || !cloudStatus?.exists}
                className="px-4 py-2 bg-background-elevated hover:bg-background-elevated/80 disabled:opacity-40 border border-border text-xs font-semibold text-slate-200 rounded-lg flex items-center gap-2 transition-colors"
              >
                {cloudBusy === 'restore' ? <Loader2 className="w-4 h-4 animate-spin" /> : <DownloadCloud className="w-4 h-4 text-accent-cyan" />}
                <span>Restaurar da Nuvem (1 Clique)</span>
              </button>
            </div>

            {cloudFeedback && (
              <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${cloudFeedback.ok ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300' : 'bg-rose-500/10 border-rose-500/20 text-rose-300'}`}>
                {cloudFeedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                <span>{cloudFeedback.message}</span>
              </div>
            )}
          </div>
        </div>

        {/* Section 4.5: Transcrição Local (Whisper IA) */}
        <div className="p-6 bg-background-surface/80 border border-border rounded-2xl space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Mic className="w-5 h-5 text-primary-400" />
              <span>Transcrição Local (Whisper IA)</span>
            </h3>
            {whisperStatus && (
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${whisperStatus.available
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                }`}>
                {whisperStatus.available ? 'Pronto para transcrever' : 'Configuração pendente'}
              </span>
            )}
          </div>

          {whisperStatus && (
            <p className="text-xs text-slate-400">{whisperStatus.message}</p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Caminho do Executável Whisper (opcional)
              </label>
              <input
                type="text"
                placeholder="Ex: C:\tools\whisper\whisper-cli.exe ou whisper"
                value={settings.whisperPath || ''}
                onChange={(e) => setSettings({ ...settings, whisperPath: e.target.value })}
                className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-primary-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Caminho do Modelo GGML (para whisper.cpp)
              </label>
              <input
                type="text"
                placeholder="Ex: C:\tools\whisper\ggml-base.bin"
                value={settings.whisperModelPath || ''}
                onChange={(e) => setSettings({ ...settings, whisperModelPath: e.target.value })}
                className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-primary-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={whisperBusy !== null}
              onClick={async () => {
                if (!window.api?.downloadWhisperModel) return;
                setWhisperBusy('model');
                setWhisperFeedback(null);
                try {
                  const res = await window.api.downloadWhisperModel();
                  if (res.success && res.modelPath) {
                    setSettings({ ...settings, whisperModelPath: res.modelPath });
                    setWhisperFeedback({ ok: true, message: `Modelo salvo em ${res.modelPath}` });
                  } else {
                    setWhisperFeedback({ ok: false, message: res.error || 'Falha ao baixar modelo' });
                  }
                } finally {
                  setWhisperBusy(null);
                }
              }}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:opacity-50 text-xs font-semibold text-white rounded-lg flex items-center gap-2 transition-colors shadow-glow"
            >
              {whisperBusy === 'model' ? <Loader2 className="w-4 h-4 animate-spin" /> : <DownloadCloud className="w-4 h-4" />}
              <span>Baixar Modelo ggml-base (~142 MB)</span>
            </button>

            {!whisperStatus?.ffmpegInstalled && (
              <button
                type="button"
                disabled={whisperBusy !== null}
                onClick={async () => {
                  if (!window.api?.installFfmpegWinget) return;
                  setWhisperBusy('ffmpeg');
                  setWhisperFeedback(null);
                  try {
                    const res = await window.api.installFfmpegWinget();
                    setWhisperFeedback({ ok: res.success, message: res.message });
                    if (res.success && window.api.getWhisperStatus) {
                      window.api.getWhisperStatus().then(setWhisperStatus).catch(() => { });
                    }
                  } finally {
                    setWhisperBusy(null);
                  }
                }}
                className="px-4 py-2 bg-background-elevated hover:bg-background-elevated/80 disabled:opacity-50 border border-border text-xs font-semibold text-slate-200 rounded-lg flex items-center gap-2 transition-colors"
              >
                {whisperBusy === 'ffmpeg' ? <Loader2 className="w-4 h-4 animate-spin" /> : <DownloadCloud className="w-4 h-4 text-accent-cyan" />}
                <span>Instalar FFmpeg via WinGet</span>
              </button>
            )}

            {!whisperStatus?.whisperInstalled && (
              <button
                type="button"
                disabled={whisperBusy !== null}
                onClick={async () => {
                  if (!window.api?.installWhisperPip) return;
                  setWhisperBusy('pip');
                  setWhisperFeedback(null);
                  try {
                    const res = await window.api.installWhisperPip();
                    setWhisperFeedback({ ok: res.success, message: res.message });
                    if (res.success && window.api.getWhisperStatus) {
                      window.api.getWhisperStatus().then(setWhisperStatus).catch(() => { });
                    }
                  } finally {
                    setWhisperBusy(null);
                  }
                }}
                className="px-4 py-2 bg-background-elevated hover:bg-background-elevated/80 disabled:opacity-50 border border-border text-xs font-semibold text-slate-200 rounded-lg flex items-center gap-2 transition-colors"
              >
                {whisperBusy === 'pip' ? <Loader2 className="w-4 h-4 animate-spin" /> : <DownloadCloud className="w-4 h-4 text-primary-400" />}
                <span>Instalar openai-whisper (pip)</span>
              </button>
            )}
          </div>

          {whisperFeedback && (
            <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${whisperFeedback.ok ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300' : 'bg-rose-500/10 border-rose-500/20 text-rose-300'}`}>
              {whisperFeedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{whisperFeedback.message}</span>
            </div>
          )}
        </div>

        {/* Section 4.6: Integração Telegram (MTProto Streaming, Download & Envio) */}
        <SettingsTelegramCard
          settings={settings}
          onChangeSettings={setSettings}
          tgStatus={tgStatus}
          onStatusChange={setTgStatus}
        />

        {/* Section 5: Privacidade, Dados Pessoais & Limpeza */}
        <div className="p-6 bg-background-surface/80 border border-border rounded-2xl space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-accent-rose" />
            <span>Privacidade, Dados Pessoais & Manutenção</span>
          </h3>

          <p className="text-xs text-slate-400">
            Exportação de dados no formato aberto JSON, higienização de arquivos temporários e redefinição segura do banco de dados local.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="p-4 rounded-xl border border-border bg-background/50 flex flex-col justify-between space-y-3">
              <div>
                <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5 mb-1">
                  <FileDown className="w-4 h-4 text-primary-400" />
                  <span>Exportar Dados (JSON)</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Exporta todas as suas anotações, marcadores, metas, histórico e listas personalizadas em arquivo JSON estruturado.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportJson}
                className="w-full px-3 py-2 bg-background-elevated hover:bg-primary-600/30 border border-border text-xs font-semibold text-primary-300 hover:text-white rounded-lg flex items-center justify-center gap-1.5 transition-colors"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Exportar JSON</span>
              </button>
            </div>

            <div className="p-4 rounded-xl border border-border bg-background/50 flex flex-col justify-between space-y-3">
              <div>
                <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5 mb-1">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>Limpar Cache & Temporários</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Apaga miniaturas e fragmentos de streaming temporários do disco para liberar espaço.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClearCache}
                className="w-full px-3 py-2 bg-background-elevated hover:bg-amber-600/30 border border-border text-xs font-semibold text-amber-300 hover:text-white rounded-lg flex items-center justify-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Limpar Cache</span>
              </button>
            </div>

            <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/5 flex flex-col justify-between space-y-3">
              <div>
                <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5 mb-1">
                  <Trash2 className="w-4 h-4 text-rose-400" />
                  <span>Redefinir Dados Locais</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Limpa o catálogo e tabelas locais. Não apaga nenhum arquivo original de vídeo do seu computador ou Google Drive.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetLocalData}
                className="w-full px-3 py-2 bg-rose-600/20 hover:bg-rose-600 border border-rose-500/30 text-xs font-semibold text-rose-300 hover:text-white rounded-lg flex items-center justify-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Resetar Dados</span>
              </button>
            </div>
          </div>

          {/* Disk Usage & Selective Cleanup */}
          <div className="mt-4 pt-4 border-t border-border/60 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-primary-400" />
                <span>Uso de Disco & Limpeza Seletiva</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={async () => {
                    if (!window.api?.vacuumDatabase) return;
                    const res = await window.api.vacuumDatabase();
                    if (res.success) {
                      toast.success(`Banco otimizado (VACUUM): ${formatBytes(res.sizeBytes || 0)}.`);
                    } else {
                      toast.error(res.error || 'Erro ao otimizar banco.');
                    }
                  }}
                  className="px-2.5 py-1 rounded-md bg-background-elevated hover:bg-emerald-600/30 border border-border text-[11px] font-semibold text-emerald-300 hover:text-white transition-colors"
                >
                  Otimizar Banco (VACUUM)
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!window.api?.getDiagnostics) return;
                    const diag = await window.api.getDiagnostics();
                    await navigator.clipboard.writeText(diag);
                    toast.success('Resumo de diagnóstico e logs copiado para a área de transferência!');
                  }}
                  className="px-2.5 py-1 rounded-md bg-background-elevated hover:bg-slate-700 border border-border text-[11px] font-semibold text-slate-300 hover:text-white transition-colors"
                >
                  Copiar Diagnóstico
                </button>
                <button
                  type="button"
                  disabled={checkingUpdates}
                  onClick={async () => {
                    if (!window.api?.checkUpdates) return;
                    setCheckingUpdates(true);
                    try {
                      const res = await window.api.checkUpdates();
                      if (res.error) {
                        toast.error(res.error);
                      } else if (res.hasUpdate) {
                        const go = await confirmDialog({
                          title: `Nova versão v${res.latestVersion}`,
                          message: `Você está na v${res.currentVersion}. Deseja abrir/baixar o instalador da v${res.latestVersion}?`,
                          confirmLabel: 'Baixar Atualização'
                        });
                        if (go && res.downloadUrl && window.api.downloadUpdate) {
                          await window.api.downloadUpdate(res.downloadUrl);
                        }
                      } else {
                        toast.success(`Você já está na versão mais recente (v${res.currentVersion}).`);
                      }
                    } finally {
                      setCheckingUpdates(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-md bg-background-elevated hover:bg-primary-600/30 border border-border text-[11px] font-semibold text-primary-300 hover:text-white transition-colors"
                >
                  {checkingUpdates ? 'Verificando...' : 'Verificar Atualizações'}
                </button>
                <span className="text-xs font-semibold text-slate-400">
                  Total gerenciado: {diskUsage ? formatBytes(diskUsage.totalBytes) : 'Calculando...'}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-lg bg-background/60 border border-border/60 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-slate-300">Downloads Offline</div>
                  <div className="text-xs font-bold text-white">{diskUsage ? formatBytes(diskUsage.offlineDownloadsBytes) : '...'}</div>
                </div>
                <button
                  type="button"
                  disabled={clearingBucket === 'offline'}
                  onClick={() => handleClearBucket('offline', 'Downloads Offline')}
                  className="px-2.5 py-1.5 rounded-md bg-background-elevated hover:bg-rose-600/30 text-[11px] font-semibold text-slate-300 hover:text-white border border-border transition-colors"
                >
                  {clearingBucket === 'offline' ? '...' : 'Limpar'}
                </button>
              </div>

              <div className="p-3 rounded-lg bg-background/60 border border-border/60 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-slate-300">Cache PDFs Desbloqueados</div>
                  <div className="text-xs font-bold text-white">{diskUsage ? formatBytes(diskUsage.unlockedPdfCacheBytes) : '...'}</div>
                </div>
                <button
                  type="button"
                  disabled={clearingBucket === 'unlocked-pdfs'}
                  onClick={() => handleClearBucket('unlocked-pdfs', 'Cache de PDFs')}
                  className="px-2.5 py-1.5 rounded-md bg-background-elevated hover:bg-amber-600/30 text-[11px] font-semibold text-slate-300 hover:text-white border border-border transition-colors"
                >
                  {clearingBucket === 'unlocked-pdfs' ? '...' : 'Limpar'}
                </button>
              </div>

              <div className="p-3 rounded-lg bg-background/60 border border-border/60 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-slate-300">Temporários / Streaming</div>
                  <div className="text-xs font-bold text-white">{diskUsage ? formatBytes(diskUsage.tempCacheBytes) : '...'}</div>
                </div>
                <button
                  type="button"
                  disabled={clearingBucket === 'temp'}
                  onClick={() => handleClearBucket('temp', 'Arquivos Temporários')}
                  className="px-2.5 py-1.5 rounded-md bg-background-elevated hover:bg-amber-600/30 text-[11px] font-semibold text-slate-300 hover:text-white border border-border transition-colors"
                >
                  {clearingBucket === 'temp' ? '...' : 'Limpar'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Save Bar */}
        <div className="flex items-center justify-between pt-2">
          {savedFeedback ? (
            <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Configurações salvas com sucesso!
            </span>
          ) : <div />}

          <button
            type="submit"
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-500 text-white font-bold text-sm shadow-glow transition-all active:scale-[0.98]"
          >
            <Save className="w-4 h-4" />
            <span>Salvar Alterações</span>
          </button>
        </div>
      </form>
    </div>
  );
};

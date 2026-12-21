import React, { useState } from 'react';
import { AppSettings, TelegramAuthStatus } from '../../types';
import { Send, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';

interface SettingsTelegramCardProps {
  settings: AppSettings;
  onChangeSettings: (next: AppSettings) => void;
  tgStatus: TelegramAuthStatus | null;
  onStatusChange: (status: TelegramAuthStatus) => void;
}

export const SettingsTelegramCard: React.FC<SettingsTelegramCardProps> = ({
  settings,
  onChangeSettings,
  tgStatus,
  onStatusChange
}) => {
  const [tgPhone, setTgPhone] = useState('');
  const [tgCode, setTgCode] = useState('');
  const [tgPassword, setTgPassword] = useState('');
  const [tgStep, setTgStep] = useState<'idle' | 'code_sent' | 'needs_password'>('idle');
  const [tgBusy, setTgBusy] = useState(false);
  const [tgFeedback, setTgFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  return (
    <div className="p-6 bg-background-surface/80 border border-border rounded-2xl space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Send className="w-5 h-5 text-sky-400" />
          <span>Integração Telegram (Canais, Streaming & Envio)</span>
        </h3>
        {tgStatus && (
          <span
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
              tgStatus.authorized
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : 'bg-slate-700/40 text-slate-300 border-border'
            }`}
          >
            {tgStatus.authorized
              ? `Conectado (${tgStatus.user?.firstName || tgStatus.user?.username || 'Usuário'})`
              : 'Desconectado'}
          </span>
        )}
      </div>

      <p className="text-xs text-slate-400">
        Conecte sua conta Telegram (com <strong>API ID</strong> e <strong>API Hash</strong> de{' '}
        <span className="font-mono text-sky-300">my.telegram.org</span>) para assistir aulas direto de canais, baixar
        cursos do Telegram e enviar arquivos locais para seus canais.
      </p>

      {!tgStatus?.authorized ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">API ID</label>
              <input
                type="text"
                placeholder="Ex: 12345678"
                value={settings.telegramApiId || ''}
                onChange={(e) => onChangeSettings({ ...settings, telegramApiId: e.target.value })}
                className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">API Hash</label>
              <input
                type="password"
                placeholder="Hash de my.telegram.org"
                value={settings.telegramApiHash || ''}
                onChange={(e) => onChangeSettings({ ...settings, telegramApiHash: e.target.value })}
                className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Telefone (com DDI)</label>
              <input
                type="text"
                placeholder="Ex: +5582999999999"
                value={tgPhone}
                onChange={(e) => setTgPhone(e.target.value)}
                className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {tgStep === 'idle' ? (
            <button
              type="button"
              disabled={tgBusy || !settings.telegramApiId || !settings.telegramApiHash || !tgPhone}
              onClick={async () => {
                if (!window.api?.sendTelegramCode) return;
                setTgBusy(true);
                setTgFeedback(null);
                try {
                  const res = await window.api.sendTelegramCode({
                    apiId: Number(settings.telegramApiId),
                    apiHash: settings.telegramApiHash || '',
                    phoneNumber: tgPhone
                  });
                  if (res.success) {
                    setTgStep('code_sent');
                    setTgFeedback({ ok: true, message: 'Código enviado para o seu aplicativo Telegram!' });
                  } else {
                    setTgFeedback({ ok: false, message: res.error || 'Falha ao enviar código' });
                  }
                } finally {
                  setTgBusy(false);
                }
              }}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-semibold text-white rounded-lg flex items-center gap-2"
            >
              {tgBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>Enviar Código de Verificação</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Código Recebido</label>
                <input
                  type="text"
                  placeholder="12345"
                  value={tgCode}
                  onChange={(e) => setTgCode(e.target.value)}
                  className="w-36 bg-background border border-border rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-sky-500"
                />
              </div>
              {tgStep === 'needs_password' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Senha 2FA do Telegram</label>
                  <input
                    type="password"
                    placeholder="Senha em duas etapas"
                    value={tgPassword}
                    onChange={(e) => setTgPassword(e.target.value)}
                    className="w-48 bg-background border border-border rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
              )}
              <button
                type="button"
                disabled={tgBusy}
                onClick={async () => {
                  if (!window.api?.verifyTelegramCode) return;
                  setTgBusy(true);
                  setTgFeedback(null);
                  try {
                    const res = await window.api.verifyTelegramCode({
                      code: tgCode,
                      password2FA: tgStep === 'needs_password' ? tgPassword : undefined
                    });
                    if (res.needsPassword) {
                      setTgStep('needs_password');
                      setTgFeedback({ ok: true, message: 'Sua conta tem verificação em 2 etapas. Informe a senha.' });
                    } else if (res.success) {
                      setTgStep('idle');
                      setTgFeedback({ ok: true, message: 'Telegram conectado com sucesso!' });
                      const st = await window.api.getTelegramAuthStatus();
                      onStatusChange(st);
                    } else {
                      setTgFeedback({ ok: false, message: res.error || 'Código inválido' });
                    }
                  } finally {
                    setTgBusy(false);
                  }
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white rounded-lg flex items-center gap-2"
              >
                {tgBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>Confirmar Login</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-background border border-border">
          <div className="text-xs text-slate-300">
            Conectado como <strong className="text-white">{tgStatus.user?.firstName}</strong>{' '}
            {tgStatus.user?.username && <span className="text-sky-400">(@{tgStatus.user.username})</span>}.
            Use <strong>Adicionar Origem &gt; Canais do Telegram</strong> para indexar qualquer canal.
          </div>
          <button
            type="button"
            onClick={async () => {
              await window.api?.logoutTelegram?.();
              onStatusChange({ configured: true, connected: false, authorized: false });
              setTgFeedback({ ok: true, message: 'Sessão Telegram encerrada.' });
            }}
            className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-300"
          >
            Desconectar Telegram
          </button>
        </div>
      )}

      {tgFeedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            tgFeedback.ok
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-300'
          }`}
        >
          {tgFeedback.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{tgFeedback.message}</span>
        </div>
      )}
    </div>
  );
};

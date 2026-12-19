import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: string;
  kind: ToastKind;
  title?: string;
  message: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface FeedbackContextValue {
  toast: {
    success: (message: string, title?: string) => void;
    error: (message: string, title?: string) => void;
    info: (message: string, title?: string) => void;
    warning: (message: string, title?: string) => void;
  };
  confirmDialog: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export const useFeedback = (): FeedbackContextValue => {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error('useFeedback must be used within FeedbackProvider');
  }
  return ctx;
};

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<{
    options: ConfirmOptions;
    resolve: (value: boolean) => void;
  } | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (kind: ToastKind, message: string, title?: string) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { id, kind, title, message }]);
      const ttl = kind === 'error' ? 6000 : 4200;
      setTimeout(() => dismissToast(id), ttl);
    },
    [dismissToast]
  );

  const confirmDialog = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm({ options, resolve });
    });
  }, []);

  const closeConfirm = (result: boolean) => {
    if (pendingConfirm) {
      pendingConfirm.resolve(result);
      setPendingConfirm(null);
    }
  };

  useEffect(() => {
    if (!pendingConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeConfirm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingConfirm]);

  const value: FeedbackContextValue = {
    toast: {
      success: (msg, title) => pushToast('success', msg, title),
      error: (msg, title) => pushToast('error', msg, title),
      info: (msg, title) => pushToast('info', msg, title),
      warning: (msg, title) => pushToast('warning', msg, title)
    },
    confirmDialog
  };

  const getToastStyle = (kind: ToastKind) => {
    switch (kind) {
      case 'success':
        return {
          border: 'border-emerald-500/40',
          icon: <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
        };
      case 'error':
        return {
          border: 'border-rose-500/40',
          icon: <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
        };
      case 'warning':
        return {
          border: 'border-amber-500/40',
          icon: <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
        };
      default:
        return {
          border: 'border-primary-500/40',
          icon: <Info className="w-5 h-5 text-primary-400 shrink-0" />
        };
    }
  };

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      {/* Toast Stack */}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => {
          const style = getToastStyle(t.kind);
          return (
            <div
              key={t.id}
              className={`pointer-events-auto bg-slate-950/95 backdrop-blur-xl border ${style.border} rounded-xl p-3.5 shadow-2xl flex items-start gap-3 animate-fadeIn`}
            >
              {style.icon}
              <div className="flex-1 min-w-0">
                {t.title && <div className="text-xs font-bold text-white mb-0.5">{t.title}</div>}
                <p className="text-xs text-slate-200 whitespace-pre-line break-words leading-relaxed">
                  {t.message}
                </p>
              </div>
              <button
                onClick={() => dismissToast(t.id)}
                className="text-slate-500 hover:text-white p-0.5 rounded transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Confirm Modal */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => closeConfirm(false)}
        >
          <div
            className="bg-background-surface border border-border rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl animate-fadeIn"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  pendingConfirm.options.danger
                    ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                    : 'bg-primary-600/15 text-primary-400 border-primary-500/30'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-white">{pendingConfirm.options.title}</h3>
                <p className="text-xs text-slate-300 mt-1.5 whitespace-pre-line leading-relaxed">
                  {pendingConfirm.options.message}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => closeConfirm(false)}
                className="px-4 py-2 rounded-xl bg-background-elevated hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
              >
                {pendingConfirm.options.cancelLabel || 'Cancelar'}
              </button>
              <button
                type="button"
                onClick={() => closeConfirm(true)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold text-white transition-colors ${
                  pendingConfirm.options.danger
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-primary-600 hover:bg-primary-500 shadow-glow'
                }`}
              >
                {pendingConfirm.options.confirmLabel || 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  );
};

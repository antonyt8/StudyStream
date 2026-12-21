import React, { useEffect, useRef, useState } from 'react';
import { Timer, Play, Pause, RotateCcw, Coffee, Flame } from 'lucide-react';
import { useFeedback } from '../common/FeedbackProvider';

interface PomodoroWidgetProps {
  onFocusComplete?: () => void;
}

type Preset = '25/5' | '50/10';
type Phase = 'focus' | 'break';

export const PomodoroWidget: React.FC<PomodoroWidgetProps> = ({ onFocusComplete }) => {
  const { toast } = useFeedback();
  const [preset, setPreset] = useState<Preset>('25/5');
  const [phase, setPhase] = useState<Phase>('focus');
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState(false);
  const [autoPauseVideo, setAutoPauseVideo] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const intervalRef = useRef<number | null>(null);

  const getDuration = (p: Preset, ph: Phase) => {
    if (p === '25/5') return (ph === 'focus' ? 25 : 5) * 60;
    return (ph === 'focus' ? 50 : 10) * 60;
  };

  const playChime = () => {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.16);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.55);
    } catch {
      // ignore audio errors
    }
  };

  useEffect(() => {
    if (!running) {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    intervalRef.current = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          playChime();
          const nextPhase: Phase = phase === 'focus' ? 'break' : 'focus';
          if (phase === 'focus') {
            if (autoPauseVideo && onFocusComplete) onFocusComplete();
            toast.success('Ciclo de foco concluído! Hora de uma pausa.', 'Pomodoro');
          } else {
            toast.info('Pausa concluída! Pronto para retomar o foco.', 'Pomodoro');
          }
          setPhase(nextPhase);
          setRunning(false);
          return getDuration(preset, nextPhase);
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [running, phase, preset, autoPauseVideo, onFocusComplete, toast]);

  const handleSelectPreset = (nextPreset: Preset) => {
    setPreset(nextPreset);
    setRunning(false);
    setPhase('focus');
    setSecondsLeft(getDuration(nextPreset, 'focus'));
  };

  const handleReset = () => {
    setRunning(false);
    setSecondsLeft(getDuration(preset, phase));
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
          running
            ? phase === 'focus'
              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
              : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
            : 'bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white border-white/10'
        }`}
        title="Timer Pomodoro integrado"
      >
        <Timer className="w-3.5 h-3.5" />
        <span className="font-mono tabular-nums">{mm}:{ss}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-64 bg-background-surface/95 backdrop-blur-xl border border-border rounded-xl shadow-2xl p-3.5 z-50 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              {phase === 'focus' ? (
                <Flame className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Coffee className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>{phase === 'focus' ? 'Foco' : 'Pausa'}</span>
            </span>
            <div className="flex items-center gap-1 bg-background p-0.5 rounded-lg border border-border text-[10px]">
              <button
                type="button"
                onClick={() => handleSelectPreset('25/5')}
                className={`px-2 py-0.5 rounded font-semibold ${preset === '25/5' ? 'bg-primary-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                25/5
              </button>
              <button
                type="button"
                onClick={() => handleSelectPreset('50/10')}
                className={`px-2 py-0.5 rounded font-semibold ${preset === '50/10' ? 'bg-primary-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                50/10
              </button>
            </div>
          </div>

          <div className="text-center py-1">
            <div className="text-3xl font-mono font-bold text-white tabular-nums tracking-tight">
              {mm}:{ss}
            </div>
          </div>

          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-primary-600 hover:bg-primary-500 text-white text-xs font-semibold transition-colors"
            >
              {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{running ? 'Pausar' : 'Iniciar'}</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="p-1.5 rounded-lg bg-background-elevated hover:bg-slate-700 text-slate-300 border border-border"
              title="Reiniciar ciclo"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-1 border-t border-border/60">
            <input
              type="checkbox"
              checked={autoPauseVideo}
              onChange={(e) => setAutoPauseVideo(e.target.checked)}
              className="rounded border-border text-primary-600 focus:ring-0"
            />
            <span>Pausar vídeo ao concluir foco</span>
          </label>
        </div>
      )}
    </div>
  );
};

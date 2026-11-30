import React from 'react';
import { SlidersHorizontal } from 'lucide-react';

interface AudioSettingsPopoverProps {
  playbackSpeed: number;
  onSpeedChange: (speed: number) => void;
  volumeBoost: number;
  onVolumeBoostChange: (boost: number) => void;
  vocalClarity: boolean;
  onToggleVocalClarity: () => void;
}

export const AudioSettingsPopover: React.FC<AudioSettingsPopoverProps> = ({
  playbackSpeed,
  onSpeedChange,
  volumeBoost,
  onVolumeBoostChange,
  vocalClarity,
  onToggleVocalClarity
}) => {
  return (
    <div className="absolute bottom-20 right-5 w-64 rounded-xl border border-white/10 bg-slate-950/95 p-3 shadow-2xl backdrop-blur-md space-y-3 z-40">
      <div>
        <div className="px-1 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Velocidade de reprodução
        </div>
        <div className="grid grid-cols-4 gap-1 mt-1">
          {[0.75, 1, 1.25, 1.5, 1.75, 2, 2.5].map((sp) => (
            <button
              key={sp}
              onClick={() => onSpeedChange(sp)}
              className={`rounded-lg px-1.5 py-1.5 text-xs font-bold transition-colors ${
                playbackSpeed === sp
                  ? 'bg-primary-600 text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {sp}x
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-white/10 pt-2.5">
        <div className="flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          <span className="flex items-center gap-1">
            <SlidersHorizontal className="w-3 h-3 text-accent-cyan" />
            Volume Boost
          </span>
          <span className="text-accent-cyan font-mono">{Math.round(volumeBoost * 100)}%</span>
        </div>
        <input
          type="range"
          min={1}
          max={3}
          step={0.1}
          value={volumeBoost}
          onChange={(e) => onVolumeBoostChange(parseFloat(e.target.value))}
          className="w-full h-1.5 mt-2 bg-white/15 rounded-full appearance-none cursor-pointer accent-cyan-400"
        />
        <div className="flex justify-between text-[9px] text-slate-500 mt-1 px-0.5">
          <button onClick={() => onVolumeBoostChange(1)} className="hover:text-white">100%</button>
          <button onClick={() => onVolumeBoostChange(1.5)} className="hover:text-white">150%</button>
          <button onClick={() => onVolumeBoostChange(2)} className="hover:text-white">200%</button>
          <button onClick={() => onVolumeBoostChange(3)} className="hover:text-white">300%</button>
        </div>
      </div>

      <div className="border-t border-white/10 pt-2.5 flex items-center justify-between px-1">
        <div>
          <div className="text-xs font-semibold text-white">Realce de Voz</div>
          <div className="text-[10px] text-slate-400">Equalizador para aulas baixas</div>
        </div>
        <button
          onClick={onToggleVocalClarity}
          className={`w-10 h-5 rounded-full transition-colors p-0.5 ${
            vocalClarity ? 'bg-primary-600' : 'bg-slate-700'
          }`}
        >
          <div
            className={`w-4 h-4 rounded-full bg-white transition-transform ${
              vocalClarity ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
    </div>
  );
};

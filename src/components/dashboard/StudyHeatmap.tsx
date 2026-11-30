import React, { useMemo, useState } from 'react';
import { Flame, Calendar } from 'lucide-react';

export interface HeatmapDay {
  date: string;
  seconds: number;
  sessions: number;
}

interface StudyHeatmapProps {
  data: HeatmapDay[];
  streakDays: number;
}

const MONTH_NAMES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function toLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDurationPt(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins <= 0) return 'Nenhum estudo registrado';
  if (mins < 60) return `${mins} min estudados`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h}h ${rem}m estudadas` : `${h}h estudadas`;
}

function formatDatePt(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  return dateObj.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export const StudyHeatmap: React.FC<StudyHeatmapProps> = ({ data, streakDays }) => {
  const [hoveredCell, setHoveredCell] = useState<{ date: string; seconds: number; sessions: number } | null>(null);

  const { weeks, monthLabels, totalActiveDays, totalHours } = useMemo(() => {
    const map = new Map<string, { seconds: number; sessions: number }>();
    let totalSec = 0;
    let activeDays = 0;

    for (const item of data) {
      map.set(item.date, { seconds: item.seconds, sessions: item.sessions });
      if (item.seconds > 0) {
        totalSec += item.seconds;
        activeDays++;
      }
    }

    const today = new Date();
    today.setHours(12, 0, 0, 0);

    // Start 52 weeks ago on Sunday
    const start = new Date(today);
    start.setDate(today.getDate() - 364);
    start.setDate(start.getDate() - start.getDay());

    const weeksArr: Array<Array<{ date: string; seconds: number; sessions: number; isFuture: boolean }>> = [];
    const monthsArr: Array<{ label: string; weekIndex: number }> = [];

    let cursor = new Date(start);
    let lastMonth = -1;
    let weekIdx = 0;

    while (cursor <= today || weeksArr.length < 53) {
      const week: Array<{ date: string; seconds: number; sessions: number; isFuture: boolean }> = [];
      for (let dow = 0; dow < 7; dow++) {
        const ymd = toLocalYmd(cursor);
        const isFuture = cursor > today;
        const entry = map.get(ymd);

        if (dow === 0 && !isFuture) {
          const m = cursor.getMonth();
          if (m !== lastMonth) {
            monthsArr.push({ label: MONTH_NAMES[m], weekIndex: weekIdx });
            lastMonth = m;
          }
        }

        week.push({
          date: ymd,
          seconds: entry?.seconds || 0,
          sessions: entry?.sessions || 0,
          isFuture
        });

        cursor.setDate(cursor.getDate() + 1);
      }
      weeksArr.push(week);
      weekIdx++;
      if (cursor > today && weeksArr.length >= 52) break;
    }

    return {
      weeks: weeksArr,
      monthLabels: monthsArr,
      totalActiveDays: activeDays,
      totalHours: Math.round((totalSec / 3600) * 10) / 10
    };
  }, [data]);

  const getCellClass = (seconds: number, isFuture: boolean): string => {
    if (isFuture) return 'bg-transparent border-transparent pointer-events-none';
    const mins = seconds / 60;
    if (mins <= 0) return 'bg-slate-800/70 border-slate-700/40 hover:border-slate-500';
    if (mins < 30) return 'bg-emerald-950 border-emerald-800/60 hover:border-emerald-500';
    if (mins < 60) return 'bg-emerald-800/85 border-emerald-600/50 hover:border-emerald-400';
    if (mins < 120) return 'bg-emerald-600/90 border-emerald-400/60 hover:border-emerald-300';
    return 'bg-emerald-400 border-emerald-200/70 shadow-[0_0_8px_rgba(52,211,153,0.4)] hover:border-white';
  };

  return (
    <section className="glass-card rounded-2xl p-5 border border-border space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-400" />
            Consistência Anual de Estudos
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {totalHours}h acumuladas em {totalActiveDays} dias ativos nos últimos 12 meses
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {hoveredCell ? (
            <div className="px-3 py-1 rounded-lg bg-background border border-emerald-500/30 text-xs text-slate-200 flex items-center gap-2">
              <span className="font-semibold text-emerald-400">{formatDatePt(hoveredCell.date)}</span>
              <span className="text-slate-500">•</span>
              <span>{formatDurationPt(hoveredCell.seconds)}</span>
              {hoveredCell.sessions > 0 && (
                <span className="text-slate-400">({hoveredCell.sessions} {hoveredCell.sessions === 1 ? 'sessão' : 'sessões'})</span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs font-semibold text-amber-400">
              <Flame className="w-3.5 h-3.5" />
              <span>Ofensiva: {streakDays} {streakDays === 1 ? 'dia' : 'dias'}</span>
            </div>
          )}
        </div>
      </div>

      {/* Heatmap Grid */}
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex flex-col gap-1.5 min-w-max">
          {/* Month labels */}
          <div className="flex items-center pl-8 relative h-4 text-[10px] text-slate-400 font-medium">
            {monthLabels.map((m, idx) => (
              <span
                key={`${m.label}-${idx}`}
                style={{ left: `${32 + m.weekIndex * 15}px` }}
                className="absolute"
              >
                {m.label}
              </span>
            ))}
          </div>

          <div className="flex items-start gap-2">
            {/* Day of week labels */}
            <div className="grid grid-rows-7 gap-[3px] text-[10px] text-slate-500 w-6 text-right pr-1 leading-[12px]">
              <span />
              <span>Seg</span>
              <span />
              <span>Qua</span>
              <span />
              <span>Sex</span>
              <span />
            </div>

            {/* Weeks columns */}
            <div className="flex gap-[3px]">
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-[3px]">
                  {week.map((cell) => (
                    <div
                      key={cell.date}
                      onMouseEnter={() => !cell.isFuture && setHoveredCell(cell)}
                      onMouseLeave={() => setHoveredCell(null)}
                      title={cell.isFuture ? '' : `${formatDatePt(cell.date)}: ${formatDurationPt(cell.seconds)}`}
                      className={`w-[12px] h-[12px] rounded-[2.5px] border transition-colors cursor-default ${getCellClass(cell.seconds, cell.isFuture)}`}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center justify-end gap-1.5 text-[10px] text-slate-400">
        <span>Menos</span>
        <span className="w-2.5 h-2.5 rounded-[2px] bg-slate-800/70 border border-slate-700/40" />
        <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-950 border border-emerald-800/60" />
        <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-800/85 border border-emerald-600/50" />
        <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-600/90 border border-emerald-400/60" />
        <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-400 border border-emerald-200/70" />
        <span>Mais</span>
      </div>
    </section>
  );
};

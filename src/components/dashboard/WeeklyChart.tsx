import React from 'react';
import { BarChart3 } from 'lucide-react';

export interface WeeklyDayPoint {
  date: string;
  dayLabel: string;
  minutes: number;
}

interface WeeklyChartProps {
  data: WeeklyDayPoint[];
  dailyGoalMinutes: number;
}

export const WeeklyChart: React.FC<WeeklyChartProps> = ({ data, dailyGoalMinutes }) => {
  const maxMinutes = Math.max(dailyGoalMinutes || 60, ...data.map((d) => d.minutes), 30);
  const totalWeekMinutes = data.reduce((sum, d) => sum + d.minutes, 0);
  const goalPct = Math.min(100, Math.round((dailyGoalMinutes / maxMinutes) * 100));

  return (
    <section className="glass-card rounded-2xl p-5 border border-border flex flex-col justify-between space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-accent-cyan" />
            Ritmo dos Últimos 7 Dias
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {totalWeekMinutes >= 60
              ? `${Math.floor(totalWeekMinutes / 60)}h ${totalWeekMinutes % 60}m estudadas na semana`
              : `${totalWeekMinutes} min estudados na semana`}
          </p>
        </div>
        <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-primary-600/15 text-primary-300 border border-primary-500/30">
          Meta: {dailyGoalMinutes} min/dia
        </span>
      </div>

      {/* Bar Chart */}
      <div className="relative h-40 pt-4 pb-1 flex items-end justify-between gap-2">
        {/* Daily goal dashed line */}
        <div
          className="absolute left-0 right-0 border-t border-dashed border-amber-400/50 pointer-events-none z-0"
          style={{ bottom: `${Math.max(12, Math.min(92, goalPct * 0.85 + 8))}%` }}
        />

        {data.map((day) => {
          const heightPct = day.minutes > 0 ? Math.max(8, Math.round((day.minutes / maxMinutes) * 100)) : 3;
          const reachedGoal = day.minutes >= dailyGoalMinutes;

          return (
            <div key={day.date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end z-10 group">
              <span className="text-[10px] font-mono text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity">
                {day.minutes}m
              </span>
              <div className="w-full max-w-[36px] flex-1 flex items-end justify-center">
                <div
                  title={`${day.dayLabel} (${day.date}): ${day.minutes} min`}
                  style={{ height: `${heightPct}%` }}
                  className={`w-full rounded-t-lg transition-all duration-300 ${
                    day.minutes === 0
                      ? 'bg-slate-800/70'
                      : reachedGoal
                      ? 'bg-gradient-to-t from-emerald-600 to-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.3)]'
                      : 'bg-gradient-to-t from-primary-700 to-primary-400'
                  }`}
                />
              </div>
              <span className="text-[11px] font-semibold text-slate-400">{day.dayLabel}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
};

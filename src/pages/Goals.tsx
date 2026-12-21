import React, { useEffect, useState } from 'react';
import { StudyGoal, StudyTask, Course } from '../types';
import { Target, CheckCircle2, Circle, Plus, Trash2, Clock, Calendar, Flame, RotateCcw, Sparkles, Play } from 'lucide-react';
import { useFeedback } from '../components/common/FeedbackProvider';

interface GoalsPageProps {
  onOpenPlayer?: (courseId: string, lessonId: string) => void;
}

export const GoalsPage: React.FC<GoalsPageProps> = ({ onOpenPlayer }) => {
  const { toast } = useFeedback();
  const [goals, setGoals] = useState<StudyGoal[]>([]);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [stats, setStats] = useState<any>(null);

  // Study Cycle Planner state
  const [cycleItems, setCycleItems] = useState<any[]>([]);
  const [suggestedCycle, setSuggestedCycle] = useState<any | null>(null);
  const [cycleCourseId, setCycleCourseId] = useState('');
  const [cycleSubject, setCycleSubject] = useState('');
  const [cycleHours, setCycleHours] = useState(4);

  // New task form state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskCourseId, setTaskCourseId] = useState('');

  // Daily goal input
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(60);
  const [weeklyGoalMinutes, setWeeklyGoalMinutes] = useState(300);

  const loadData = async () => {
    try {
      if (window.api) {
        const [gList, tList, cList, dStats, cycList, cycNext] = await Promise.all([
          window.api.listGoals(),
          window.api.listTasks(),
          window.api.listCourses(),
          window.api.getDashboardStats(),
          window.api.listStudyCycle ? window.api.listStudyCycle() : Promise.resolve([]),
          window.api.getSuggestedCycleNext ? window.api.getSuggestedCycleNext() : Promise.resolve(null)
        ]);
        setGoals(gList);
        setTasks(tList);
        setCourses(cList);
        setStats(dStats);
        setCycleItems(cycList || []);
        setSuggestedCycle(cycNext || null);
        if (!cycleCourseId && cList.length > 0) setCycleCourseId(cList[0].id);

        const daily = gList.find((g: StudyGoal) => g.goal_type === 'daily_minutes');
        if (daily) setDailyGoalMinutes(daily.target_value);

        const weekly = gList.find((g: StudyGoal) => g.goal_type === 'weekly_minutes');
        if (weekly) setWeeklyGoalMinutes(weekly.target_value);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleUpdateGoal = async (type: string, val: number) => {
    await window.api.updateGoal(type, val);
    loadData();
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;

    await window.api.createTask({
      title: taskTitle.trim(),
      dueDate: taskDueDate || undefined,
      courseId: taskCourseId || undefined
    });

    setTaskTitle('');
    setTaskDueDate('');
    setTaskCourseId('');
    loadData();
  };

  const handleToggleTask = async (task: StudyTask) => {
    const next = task.status === 'completed' ? 'pending' : 'completed';
    await window.api.updateTaskStatus(task.id, next);
    loadData();
  };

  const handleDeleteTask = async (id: string) => {
    await window.api.deleteTask(id);
    loadData();
  };

  const todayMinutes = stats ? Math.round(stats.todayStudySeconds / 60) : 0;
  const weekMinutes = stats ? Math.round(stats.weekStudySeconds / 60) : 0;

  const dailyPct = Math.min(100, Math.round((todayMinutes / Math.max(1, dailyGoalMinutes)) * 100));
  const weeklyPct = Math.min(100, Math.round((weekMinutes / Math.max(1, weeklyGoalMinutes)) * 100));

  return (
    <div className="flex-1 overflow-y-auto p-8 space-y-8 select-none">
      <div>
        <h2 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
          <Target className="w-6 h-6 text-primary-400" />
          Metas e Produtividade
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Defina seus objetivos de dedicação diária e gerencie suas tarefas de estudo
        </p>
      </div>

      {/* Goals Progress Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Daily Goal Card */}
        <div className="glass-card p-6 rounded-2xl border border-border space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold text-primary-400 uppercase tracking-wider">Meta Diária</span>
              <h3 className="text-lg font-bold text-white mt-0.5">{dailyGoalMinutes} minutos por dia</h3>
            </div>
            <div className="text-right">
              <span className="text-2xl font-black text-white">{todayMinutes}</span>
              <span className="text-xs text-slate-400"> / {dailyGoalMinutes} min</span>
            </div>
          </div>

          {/* Progress bar */}
          <div className="w-full h-3 bg-background rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                dailyPct >= 100 ? 'bg-emerald-500 shadow-glow' : 'bg-primary-500 shadow-glow'
              }`}
              style={{ width: `${dailyPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
            <span>{dailyPct}% atingido hoje</span>
            <div className="flex items-center gap-1.5">
              <span>Alterar meta:</span>
              <select
                value={dailyGoalMinutes}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setDailyGoalMinutes(val);
                  handleUpdateGoal('daily_minutes', val);
                }}
                className="bg-background border border-border rounded px-2 py-1 text-slate-200 focus:outline-none focus:border-primary-500 font-semibold"
              >
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={60}>60 min</option>
                <option value={90}>90 min</option>
                <option value={120}>120 min</option>
              </select>
            </div>
          </div>
        </div>

        {/* Weekly Goal Card */}
        <div className="glass-card p-6 rounded-2xl border border-border space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold text-accent-cyan uppercase tracking-wider">Meta Semanal</span>
              <h3 className="text-lg font-bold text-white mt-0.5">{weeklyGoalMinutes} minutos na semana</h3>
            </div>
            <div className="text-right">
              <span className="text-2xl font-black text-white">{weekMinutes}</span>
              <span className="text-xs text-slate-400"> / {weeklyGoalMinutes} min</span>
            </div>
          </div>

          {/* Progress bar */}
          <div className="w-full h-3 bg-background rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                weeklyPct >= 100 ? 'bg-emerald-500 shadow-glow' : 'bg-accent-cyan shadow-glow-cyan'
              }`}
              style={{ width: `${weeklyPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
            <span>{weeklyPct}% da meta semanal</span>
            <div className="flex items-center gap-1.5">
              <span>Alterar meta:</span>
              <select
                value={weeklyGoalMinutes}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setWeeklyGoalMinutes(val);
                  handleUpdateGoal('weekly_minutes', val);
                }}
                className="bg-background border border-border rounded px-2 py-1 text-slate-200 focus:outline-none focus:border-accent-cyan font-semibold"
              >
                <option value={180}>3 horas (180m)</option>
                <option value={300}>5 horas (300m)</option>
                <option value={420}>7 horas (420m)</option>
                <option value={600}>10 horas (600m)</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Study Tasks Checklist Section */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          <span>Tarefas de Estudo</span>
        </h3>

        {/* Create Task Form */}
        <form onSubmit={handleCreateTask} className="p-4 bg-background-surface/80 border border-border rounded-xl flex flex-wrap items-center gap-3">
          <input
            type="text"
            placeholder="Nova tarefa de estudo (ex: Terminar módulo 3 de CSS)..."
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            className="flex-1 min-w-[240px] bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:outline-none focus:border-primary-500"
          />

          {courses.length > 0 && (
            <select
              value={taskCourseId}
              onChange={(e) => setTaskCourseId(e.target.value)}
              className="bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:outline-none focus:border-primary-500 max-w-[200px] truncate"
            >
              <option value="">Curso Opcional</option>
              {courses.map(c => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          )}

          <input
            type="date"
            value={taskDueDate}
            onChange={(e) => setTaskDueDate(e.target.value)}
            className="bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary-500"
          />

          <button
            type="submit"
            disabled={!taskTitle.trim()}
            className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-glow transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Adicionar</span>
          </button>
        </form>

        {/* Tasks List */}
        <div className="space-y-2">
          {tasks.length > 0 ? (
            tasks.map((task) => {
              const isCompleted = task.status === 'completed';

              return (
                <div
                  key={task.id}
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-4 transition-colors ${
                    isCompleted
                      ? 'bg-background/40 border-border/40 opacity-70'
                      : 'bg-background-surface/80 border-border hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleToggleTask(task)}
                      className="text-slate-500 hover:text-emerald-400 transition-colors shrink-0"
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      ) : (
                        <Circle className="w-5 h-5 text-slate-500" />
                      )}
                    </button>

                    <div className="min-w-0">
                      <div className={`text-xs font-medium truncate ${isCompleted ? 'text-slate-400 line-through' : 'text-white'}`}>
                        {task.title}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400">
                        {task.course_title && (
                          <span className="text-primary-400">{task.course_title}</span>
                        )}
                        {task.due_date && (
                          <span className="flex items-center gap-1 text-slate-400">
                            <Calendar className="w-3 h-3" />
                            Prazo: {new Date(task.due_date).toLocaleDateString('pt-BR')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => handleDeleteTask(task.id)}
                    className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-background-elevated rounded transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          ) : (
            <div className="p-8 text-center text-xs text-slate-500 bg-background-surface/40 rounded-xl border border-border">
              Nenhuma tarefa cadastrada. Adicione tarefas acima para organizar seu cronograma de estudos.
            </div>
          )}
        </div>
      </div>

      {/* Ciclo de Estudos por Matéria */}
      <div className="space-y-4 pt-2 border-t border-border/60">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary-400" />
              <span>Ciclo de Estudos Semanal por Matéria</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Defina metas semanais por disciplina e deixe o sistema sugerir a próxima matéria para manter o estudo balanceado.
            </p>
          </div>
          {cycleItems.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                await window.api?.resetStudyCycleWeek?.();
                toast.success('Horas semanais do ciclo zeradas!');
                loadData();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-background-surface border border-border hover:border-slate-500 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Nova Semana</span>
            </button>
          )}
        </div>

        {suggestedCycle && (
          <div className="p-4 rounded-xl bg-primary-600/10 border border-primary-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-primary-400">
                Sugestão para estudar agora
              </div>
              <div className="text-sm font-bold text-white mt-0.5">
                {suggestedCycle.subject_name}{' '}
                <span className="text-xs font-normal text-slate-400">({suggestedCycle.course_title})</span>
              </div>
              {suggestedCycle.next_lesson_title && (
                <div className="text-xs text-slate-300 mt-0.5">
                  Próxima aula: {suggestedCycle.next_lesson_title}
                </div>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-primary-300">
                {Math.round((suggestedCycle.studied_minutes_week / Math.max(1, suggestedCycle.target_minutes_week)) * 100)}% da meta semanal
              </span>
              {suggestedCycle.next_lesson_id && onOpenPlayer && (
                <button
                  type="button"
                  onClick={() => onOpenPlayer(suggestedCycle.course_id, suggestedCycle.next_lesson_id)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-600 hover:bg-primary-500 text-white text-xs font-semibold shadow-glow transition-all"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Abrir Próxima Aula</span>
                </button>
              )}
            </div>
          </div>
        )}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!cycleCourseId || !cycleSubject.trim() || !window.api?.addStudyCycleItem) return;
            await window.api.addStudyCycleItem({
              courseId: cycleCourseId,
              subjectName: cycleSubject.trim(),
              targetMinutesWeek: Math.max(1, cycleHours) * 60
            });
            setCycleSubject('');
            toast.success('Matéria adicionada ao ciclo!');
            loadData();
          }}
          className="flex flex-wrap gap-2 bg-background-surface/60 p-3 rounded-xl border border-border"
        >
          <select
            value={cycleCourseId}
            onChange={(e) => setCycleCourseId(e.target.value)}
            className="bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary-500 max-w-[220px]"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>
          <input
            type="text"
            value={cycleSubject}
            onChange={(e) => setCycleSubject(e.target.value)}
            placeholder="Nome da matéria (ex: Direito Constitucional)"
            className="flex-1 min-w-[200px] bg-background border border-border text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary-500"
          />
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={60}
              value={cycleHours}
              onChange={(e) => setCycleHours(Number(e.target.value))}
              className="w-16 bg-background border border-border text-xs text-slate-200 rounded-lg px-2.5 py-2 text-center focus:outline-none focus:border-primary-500"
            />
            <span className="text-xs text-slate-400">h/sem</span>
          </div>
          <button
            type="submit"
            disabled={!cycleSubject.trim() || !cycleCourseId}
            className="flex items-center gap-1.5 px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Adicionar Matéria</span>
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {cycleItems.map((item) => {
            const pct = Math.min(100, Math.round((item.studied_minutes_week / Math.max(1, item.target_minutes_week)) * 100));
            return (
              <div key={item.id} className="p-4 rounded-xl bg-background-surface/80 border border-border space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">{item.subject_name}</div>
                    <div className="text-[11px] text-slate-400 truncate">{item.course_title}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await window.api?.logStudyCycleMinutes?.(item.id, 30);
                        loadData();
                      }}
                      className="px-2 py-1 rounded bg-primary-600/20 hover:bg-primary-600/35 text-primary-300 text-[11px] font-semibold"
                      title="Registrar +30 minutos estudados nesta matéria"
                    >
                      +30m
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await window.api?.deleteStudyCycleItem?.(item.id);
                        loadData();
                      }}
                      className="p-1 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>{(item.studied_minutes_week / 60).toFixed(1)}h / {(item.target_minutes_week / 60).toFixed(1)}h</span>
                  <span className="font-semibold text-white">{pct}%</span>
                </div>
                <div className="w-full h-1.5 bg-background rounded-full overflow-hidden">
                  <div className="h-full bg-primary-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

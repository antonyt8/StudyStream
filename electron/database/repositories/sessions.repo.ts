import { DatabaseService } from '../connection';
import { StudySession } from '../../types';

export class SessionsRepository {
  private db = DatabaseService.getInstance();

  public recordSession(data: {
    courseId: string;
    lessonId: string;
    startedAt: string;
    endedAt: string;
    elapsedSeconds: number;
    status?: 'completed' | 'interrupted';
  }): void {
    if (data.elapsedSeconds <= 0) return; // Don't record empty sessions

    const id = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    this.db.run(`
      INSERT INTO study_sessions (id, course_id, lesson_id, started_at, ended_at, elapsed_seconds, session_status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      id,
      data.courseId,
      data.lessonId,
      data.startedAt,
      data.endedAt,
      data.elapsedSeconds,
      data.status || 'completed'
    ]);
  }

  public listRecent(limit: number = 50, courseId?: string): StudySession[] {
    let sql = `
      SELECT 
        s.id, s.course_id, s.lesson_id, s.started_at, s.ended_at, 
        s.elapsed_seconds, s.session_status,
        c.title AS course_title,
        l.title AS lesson_title
      FROM study_sessions s
      JOIN courses c ON c.id = s.course_id
      JOIN lessons l ON l.id = s.lesson_id
      WHERE 1=1
    `;
    const params: any[] = [];
    if (courseId) {
      sql += ` AND s.course_id = ?`;
      params.push(courseId);
    }
    sql += ` ORDER BY s.started_at DESC LIMIT ?`;
    params.push(limit);

    return this.db.all<StudySession>(sql, params);
  }

  public getStats(): {
    todaySeconds: number;
    weekSeconds: number;
    monthSeconds: number;
    streakDays: number;
  } {
    // Today
    const today = this.db.get<{ total: number }>(`
      SELECT COALESCE(SUM(elapsed_seconds), 0) AS total
      FROM study_sessions
      WHERE date(started_at, 'localtime') = date('now', 'localtime')
    `);

    // Week (last 7 days)
    const week = this.db.get<{ total: number }>(`
      SELECT COALESCE(SUM(elapsed_seconds), 0) AS total
      FROM study_sessions
      WHERE started_at >= datetime('now', '-7 days')
    `);

    // Month (last 30 days)
    const month = this.db.get<{ total: number }>(`
      SELECT COALESCE(SUM(elapsed_seconds), 0) AS total
      FROM study_sessions
      WHERE started_at >= datetime('now', '-30 days')
    `);

    // Streak calculation: distinct local days with sessions ordered descending
    const days = this.db.all<{ study_date: string }>(`
      SELECT DISTINCT date(started_at, 'localtime') AS study_date
      FROM study_sessions
      ORDER BY study_date DESC
    `);

    const toLocalDateStr = (d: Date): string => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    let streak = 0;
    if (days.length > 0) {
      const todayStr = toLocalDateStr(new Date());
      const yesterday = toLocalDateStr(new Date(Date.now() - 86400000));

      const expectedDateStr = days[0].study_date === todayStr ? todayStr : (days[0].study_date === yesterday ? yesterday : null);

      if (expectedDateStr) {
        let curr = new Date(`${expectedDateStr}T12:00:00`);
        for (const d of days) {
          const expected = toLocalDateStr(curr);
          if (d.study_date === expected) {
            streak++;
            curr = new Date(curr.getTime() - 86400000);
          } else {
            break;
          }
        }
      }
    }

    return {
      todaySeconds: today?.total || 0,
      weekSeconds: week?.total || 0,
      monthSeconds: month?.total || 0,
      streakDays: streak
    };
  }

  public getHeatmapData(days: number = 365): Array<{ date: string; seconds: number; sessions: number }> {
    const safeDays = Math.max(1, Math.min(730, Math.floor(days)));
    return this.db.all<{ date: string; seconds: number; sessions: number }>(`
      SELECT
        date(started_at, 'localtime') AS date,
        COALESCE(SUM(elapsed_seconds), 0) AS seconds,
        COUNT(id) AS sessions
      FROM study_sessions
      WHERE date(started_at, 'localtime') >= date('now', 'localtime', '-${safeDays} days')
      GROUP BY date(started_at, 'localtime')
      ORDER BY date ASC
    `);
  }

  public getWeeklyChartData(): Array<{ date: string; dayLabel: string; minutes: number }> {
    const rows = this.db.all<{ date: string; seconds: number }>(`
      SELECT
        date(started_at, 'localtime') AS date,
        COALESCE(SUM(elapsed_seconds), 0) AS seconds
      FROM study_sessions
      WHERE date(started_at, 'localtime') >= date('now', 'localtime', '-6 days')
      GROUP BY date(started_at, 'localtime')
    `);

    const byDate = new Map(rows.map((r) => [r.date, Math.round(r.seconds / 60)]));
    const dayLabels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const result: Array<{ date: string; dayLabel: string; minutes: number }> = [];

    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date();
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() - offset);
      const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      result.push({
        date: ymd,
        dayLabel: dayLabels[d.getDay()],
        minutes: byDate.get(ymd) || 0
      });
    }

    return result;
  }
}

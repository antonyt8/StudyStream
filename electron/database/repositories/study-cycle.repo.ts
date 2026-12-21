import { DatabaseService } from '../connection';

export interface StudyCycleItem {
  id: string;
  course_id: string;
  module_id: string | null;
  subject_name: string;
  target_minutes_week: number;
  studied_minutes_week: number;
  sort_order: number;
  created_at: string;
  course_title?: string;
  module_title?: string;
  next_lesson_id?: string | null;
  next_lesson_title?: string | null;
}

export class StudyCycleRepository {
  private db = DatabaseService.getInstance();

  public list(): StudyCycleItem[] {
    const items = this.db.all<StudyCycleItem>(`
      SELECT
        sci.*,
        c.title AS course_title,
        m.title AS module_title
      FROM study_cycle_items sci
      JOIN courses c ON c.id = sci.course_id
      LEFT JOIN modules m ON m.id = sci.module_id
      ORDER BY sci.sort_order ASC, sci.created_at ASC
    `);

    return items.map((item) => {
      const next = item.module_id
        ? this.db.get<{ id: string; title: string }>(
            `
            SELECT l.id, l.title
            FROM lessons l
            LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id
            WHERE l.module_id = ? AND COALESCE(lp.completed, 0) = 0
            ORDER BY l.position ASC
            LIMIT 1
            `,
            [item.module_id]
          )
        : this.db.get<{ id: string; title: string }>(
            `
            SELECT l.id, l.title
            FROM lessons l
            LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id
            WHERE l.course_id = ? AND COALESCE(lp.completed, 0) = 0
            ORDER BY l.position ASC
            LIMIT 1
            `,
            [item.course_id]
          );

      return {
        ...item,
        next_lesson_id: next?.id || null,
        next_lesson_title: next?.title || null
      };
    });
  }

  public add(data: {
    courseId: string;
    moduleId?: string;
    subjectName: string;
    targetMinutesWeek: number;
  }): StudyCycleItem {
    const id = `cyc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const maxOrder = this.db.get<{ m: number }>(`SELECT COALESCE(MAX(sort_order), 0) AS m FROM study_cycle_items`)?.m || 0;

    this.db.run(
      `
      INSERT INTO study_cycle_items (id, course_id, module_id, subject_name, target_minutes_week, studied_minutes_week, sort_order)
      VALUES (?, ?, ?, ?, ?, 0, ?)
      `,
      [id, data.courseId, data.moduleId || null, data.subjectName.trim(), Math.max(15, data.targetMinutesWeek), maxOrder + 1]
    );

    return this.list().find((i) => i.id === id)!;
  }

  public logMinutes(id: string, minutes: number): StudyCycleItem | null {
    this.db.run(
      `UPDATE study_cycle_items SET studied_minutes_week = MAX(0, studied_minutes_week + ?) WHERE id = ?`,
      [Math.round(minutes), id]
    );
    return this.list().find((i) => i.id === id) || null;
  }

  public resetWeek(): void {
    this.db.run(`UPDATE study_cycle_items SET studied_minutes_week = 0`);
  }

  public delete(id: string): void {
    this.db.run(`DELETE FROM study_cycle_items WHERE id = ?`, [id]);
  }

  public getSuggestedNext(): StudyCycleItem | null {
    const items = this.list();
    if (items.length === 0) return null;
    // Pick item with lowest completion ratio (studied / target)
    const sorted = [...items].sort((a, b) => {
      const ratioA = a.studied_minutes_week / Math.max(1, a.target_minutes_week);
      const ratioB = b.studied_minutes_week / Math.max(1, b.target_minutes_week);
      if (ratioA !== ratioB) return ratioA - ratioB;
      return a.sort_order - b.sort_order;
    });
    return sorted[0];
  }
}

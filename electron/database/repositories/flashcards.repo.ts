import { DatabaseService } from '../connection';
import { Flashcard } from '../../types';

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export class FlashcardsRepository {
  private db = DatabaseService.getInstance();

  public list(filter: { courseId?: string; dueOnly?: boolean } = {}): Flashcard[] {
    let sql = `
      SELECT
        f.id, f.course_id, f.lesson_id, f.front_text, f.back_text, f.image_data,
        f.interval_days, f.ease_factor, f.repetitions, f.next_review_at,
        f.last_reviewed_at, f.created_at, f.updated_at,
        c.title AS course_title,
        l.title AS lesson_title
      FROM flashcards f
      JOIN courses c ON c.id = f.course_id
      LEFT JOIN lessons l ON l.id = f.lesson_id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (filter.courseId) {
      sql += ` AND f.course_id = ?`;
      params.push(filter.courseId);
    }
    if (filter.dueOnly) {
      sql += ` AND datetime(f.next_review_at) <= datetime('now')`;
    }

    sql += ` ORDER BY datetime(f.next_review_at) ASC, f.created_at DESC`;
    return this.db.all<Flashcard>(sql, params);
  }

  public getDueCount(): number {
    const row = this.db.get<{ cnt: number }>(`
      SELECT COUNT(id) AS cnt
      FROM flashcards
      WHERE datetime(next_review_at) <= datetime('now')
    `);
    return Number(row?.cnt || 0);
  }

  public create(data: {
    courseId: string;
    lessonId?: string;
    frontText: string;
    backText: string;
    imageData?: string;
  }): Flashcard {
    const id = `fc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    this.db.run(`
      INSERT INTO flashcards (
        id, course_id, lesson_id, front_text, back_text, image_data,
        interval_days, ease_factor, repetitions, next_review_at, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, 0, 2.5, 0, ?, ?, ?)
    `, [
      id,
      data.courseId,
      data.lessonId || null,
      data.frontText.trim(),
      data.backText.trim(),
      data.imageData || null,
      now,
      now,
      now
    ]);

    return this.db.get<Flashcard>(`
      SELECT
        f.*, c.title AS course_title, l.title AS lesson_title
      FROM flashcards f
      JOIN courses c ON c.id = f.course_id
      LEFT JOIN lessons l ON l.id = f.lesson_id
      WHERE f.id = ?
    `, [id])!;
  }

  /**
   * SM-2 Spaced Repetition Algorithm
   */
  public review(id: string, rating: ReviewRating): Flashcard | null {
    const card = this.db.get<Flashcard>(`SELECT * FROM flashcards WHERE id = ?`, [id]);
    if (!card) return null;

    let repetitions = Number(card.repetitions || 0);
    let intervalDays = Number(card.interval_days || 0);
    let easeFactor = Number(card.ease_factor || 2.5);

    if (rating === 'again') {
      repetitions = 0;
      intervalDays = 1;
      easeFactor = Math.max(1.3, easeFactor - 0.2);
    } else if (rating === 'hard') {
      repetitions += 1;
      intervalDays = repetitions === 1 ? 1 : Math.max(2, Math.round(intervalDays * 1.2));
      easeFactor = Math.max(1.3, easeFactor - 0.15);
    } else if (rating === 'good') {
      repetitions += 1;
      if (repetitions === 1) intervalDays = 1;
      else if (repetitions === 2) intervalDays = 6;
      else intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    } else {
      // easy
      repetitions += 1;
      if (repetitions === 1) intervalDays = 4;
      else intervalDays = Math.max(2, Math.round(intervalDays * easeFactor * 1.3));
      easeFactor = easeFactor + 0.15;
    }

    const now = new Date();
    const nextReview = new Date(now.getTime() + intervalDays * 86400000).toISOString();
    const nowIso = now.toISOString();

    this.db.run(`
      UPDATE flashcards
      SET interval_days = ?, ease_factor = ?, repetitions = ?,
          next_review_at = ?, last_reviewed_at = ?, updated_at = ?
      WHERE id = ?
    `, [
      intervalDays,
      Math.round(easeFactor * 100) / 100,
      repetitions,
      nextReview,
      nowIso,
      nowIso,
      id
    ]);

    return this.db.get<Flashcard>(`
      SELECT f.*, c.title AS course_title, l.title AS lesson_title
      FROM flashcards f
      JOIN courses c ON c.id = f.course_id
      LEFT JOIN lessons l ON l.id = f.lesson_id
      WHERE f.id = ?
    `, [id]);
  }

  public update(id: string, data: { frontText: string; backText: string }): Flashcard | null {
    const nowIso = new Date().toISOString();
    this.db.run(
      `UPDATE flashcards SET front_text = ?, back_text = ?, updated_at = ? WHERE id = ?`,
      [data.frontText.trim(), data.backText.trim(), nowIso, id]
    );
    return this.db.get<Flashcard>(
      `
      SELECT f.*, c.title AS course_title, l.title AS lesson_title
      FROM flashcards f
      JOIN courses c ON c.id = f.course_id
      LEFT JOIN lessons l ON l.id = f.lesson_id
      WHERE f.id = ?
      `,
      [id]
    );
  }

  public delete(id: string): void {
    this.db.run(`DELETE FROM flashcards WHERE id = ?`, [id]);
  }
}

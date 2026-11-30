import { DatabaseService } from '../connection';
import { LessonTranscript } from '../../types';

export class TranscriptsRepository {
  private db = DatabaseService.getInstance();

  public getByLesson(lessonId: string): LessonTranscript | null {
    return this.db.get<LessonTranscript>(`
      SELECT id, lesson_id, course_id, language, vtt_content, plain_text, segments_json, model_name, created_at
      FROM transcripts
      WHERE lesson_id = ?
    `, [lessonId]);
  }

  public upsert(data: {
    lessonId: string;
    courseId: string;
    language: string;
    vttContent: string;
    plainText: string;
    segmentsJson: string;
    modelName?: string;
  }): LessonTranscript {
    const existing = this.getByLesson(data.lessonId);
    const id = existing ? existing.id : `tr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    if (existing) {
      this.db.run(`
        UPDATE transcripts
        SET language = ?, vtt_content = ?, plain_text = ?, segments_json = ?, model_name = ?, created_at = ?
        WHERE id = ?
      `, [data.language, data.vttContent, data.plainText, data.segmentsJson, data.modelName || null, now, id]);
    } else {
      this.db.run(`
        INSERT INTO transcripts (id, lesson_id, course_id, language, vtt_content, plain_text, segments_json, model_name, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [id, data.lessonId, data.courseId, data.language, data.vttContent, data.plainText, data.segmentsJson, data.modelName || null, now]);
    }

    return this.getByLesson(data.lessonId)!;
  }

  public searchInCourse(courseId: string, query: string): Array<{ lesson_id: string; lesson_title: string; plain_text: string }> {
    const term = `%${query.trim()}%`;
    return this.db.all(`
      SELECT t.lesson_id, l.title AS lesson_title, t.plain_text
      FROM transcripts t
      JOIN lessons l ON l.id = t.lesson_id
      WHERE t.course_id = ? AND t.plain_text LIKE ?
      ORDER BY l.position ASC
    `, [courseId, term]);
  }
}

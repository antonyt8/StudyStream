import { DatabaseService } from '../connection';
import { Course, CourseModule, Lesson, GlobalSearchResult, CourseMaterial } from '../../types';
import { encryptSecret, decryptSecret } from '../../security/secret-storage';

export interface CourseFilter {
  search?: string;
  categoryId?: string;
  status?: string;
  favoritesOnly?: boolean;
  sourceId?: string;
  sortBy?: 'title' | 'last_watched' | 'created_at' | 'progress';
  sortOrder?: 'asc' | 'desc';
  availability?: 'all' | 'available' | 'unavailable';
}

export class CoursesRepository {
  private db = DatabaseService.getInstance();

  public list(filter: CourseFilter = {}): Course[] {
    let sql = `
      SELECT 
        c.id, c.source_id, c.title, c.description, c.instructor, 
        c.category_id, c.cover_path, c.total_duration_seconds, 
        c.status, c.is_favorite, c.root_folder, c.pdf_password, c.created_at, c.updated_at,
        s.name AS source_name, s.source_type,
        cat.name AS category_name,
        COUNT(DISTINCT l.id) AS total_lessons,
        COUNT(DISTINCT CASE WHEN lp.completed = 1 THEN l.id END) AS completed_lessons,
        MAX(lp.last_watched_at) AS last_watched_at
      FROM courses c
      JOIN sources s ON s.id = c.source_id
      LEFT JOIN categories cat ON cat.id = c.category_id
      LEFT JOIN lessons l ON l.course_id = c.id
      LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id
      WHERE 1=1
    `;

    const params: any[] = [];

    if (filter.search && filter.search.trim()) {
      sql += ` AND (
        c.title LIKE ? OR c.description LIKE ? OR c.instructor LIKE ? OR
        l.title LIKE ? OR l.original_path LIKE ? OR EXISTS (
          SELECT 1 FROM notes n WHERE n.course_id = c.id AND (n.title LIKE ? OR n.content LIKE ?)
        )
      )`;
      const term = `%${filter.search.trim()}%`;
      params.push(term, term, term, term, term, term, term);
    }

    if (filter.categoryId) {
      sql += ` AND c.category_id = ?`;
      params.push(filter.categoryId);
    }

    if (filter.status && filter.status !== 'all') {
      sql += ` AND c.status = ?`;
      params.push(filter.status);
    }

    if (filter.favoritesOnly) {
      sql += ` AND c.is_favorite = 1`;
    }

    if (filter.sourceId) {
      sql += ` AND c.source_id = ?`;
      params.push(filter.sourceId);
    }

    if (filter.availability === 'available') {
      sql += ` AND (s.source_type = 'gdrive' OR COALESCE(l.is_available, 0) = 1)`;
    } else if (filter.availability === 'unavailable') {
      sql += ` AND s.source_type = 'local' AND COALESCE(l.is_available, 0) = 0`;
    }

    sql += ` GROUP BY c.id`;

    // Order by
    const order = filter.sortOrder?.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
    if (filter.sortBy === 'last_watched') {
      sql += ` ORDER BY last_watched_at ${order} NULLS LAST`;
    } else if (filter.sortBy === 'created_at') {
      sql += ` ORDER BY c.created_at ${order}`;
    } else if (filter.sortBy === 'progress') {
      sql += ` ORDER BY (CAST(COUNT(DISTINCT CASE WHEN lp.completed = 1 THEN l.id END) AS FLOAT) / MAX(1, COUNT(DISTINCT l.id))) ${order}`;
    } else {
      sql += ` ORDER BY c.title ${order}`;
    }

    const rows = this.db.all<any>(sql, params);
    return rows.map(row => {
      const total = Number(row.total_lessons || 0);
      const completed = Number(row.completed_lessons || 0);
      const progressPercent = total > 0 ? Math.round((completed / total) * 100) : 0;
      return {
        ...row,
        pdf_password: decryptSecret(row.pdf_password),
        total_lessons: total,
        completed_lessons: completed,
        progress_percent: progressPercent
      };
    });
  }

  public getById(id: string): Course | null {
    const list = this.list();
    return list.find(c => c.id === id) || null;
  }

  public getFullCourse(id: string): { course: Course; modules: CourseModule[]; materials: CourseMaterial[] } | null {
    const course = this.getById(id);
    if (!course) return null;

    const modules = this.db.all<CourseModule>(`
      SELECT id, course_id, title, position, relative_path, created_at, updated_at
      FROM modules
      WHERE course_id = ?
      ORDER BY position ASC, title ASC
    `, [id]);

    const lessons = this.db.all<any>(`
      SELECT 
        l.id, l.module_id, l.course_id, l.title, l.original_path, 
        l.local_path, l.remote_path, l.duration_seconds, l.position, 
        l.media_type, l.file_size, l.is_available, l.created_at, l.updated_at,
        lp.id AS progress_id, lp.position_seconds, lp.duration_seconds AS progress_duration,
        lp.progress_percent, lp.completed, lp.last_watched_at
      FROM lessons l
      LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id
      WHERE l.course_id = ?
      ORDER BY l.position ASC, l.title ASC
    `, [id]);

    const materials = this.db.all<CourseMaterial>(`
      SELECT id, course_id, module_id, title, file_path, file_type, file_size, created_at
      FROM materials
      WHERE course_id = ?
      ORDER BY title ASC
    `, [id]);

    // Group lessons into modules
    const modulesWithLessons = modules.map(m => {
      const moduleLessons: Lesson[] = lessons
        .filter(l => l.module_id === m.id)
        .map(l => ({
          id: l.id,
          module_id: l.module_id,
          course_id: l.course_id,
          title: l.title,
          original_path: l.original_path,
          local_path: l.local_path,
          remote_path: l.remote_path,
          duration_seconds: l.duration_seconds,
          position: l.position,
          media_type: l.media_type,
          file_size: l.file_size,
          is_available: l.is_available,
          created_at: l.created_at,
          updated_at: l.updated_at,
          progress: l.progress_id ? {
            id: l.progress_id,
            lesson_id: l.id,
            course_id: l.course_id,
            position_seconds: l.position_seconds || 0,
            duration_seconds: l.progress_duration || 0,
            progress_percent: l.progress_percent || 0,
            completed: l.completed || 0,
            last_watched_at: l.last_watched_at,
            updated_at: l.last_watched_at
          } : undefined
        }));

      return {
        ...m,
        lessons: moduleLessons
      };
    });

    return { course, modules: modulesWithLessons, materials };
  }

  public upsert(course: {
    id: string;
    source_id: string;
    title: string;
    description?: string;
    instructor?: string;
    category_id?: string;
    cover_path?: string;
    root_folder: string;
  }): void {
    const existing = this.db.get<any>(`SELECT id FROM courses WHERE id = ?`, [course.id]);
    const now = new Date().toISOString();
    if (existing) {
      this.db.run(`
        UPDATE courses
        SET source_id = ?, title = ?, root_folder = ?, description = COALESCE(?, description),
            instructor = COALESCE(?, instructor), category_id = COALESCE(?, category_id),
            cover_path = COALESCE(?, cover_path), updated_at = ?
        WHERE id = ?
      `, [course.source_id, course.title, course.root_folder, course.description || null, course.instructor || null, course.category_id || null, course.cover_path || null, now, course.id]);
    } else {
      this.db.run(`
        INSERT INTO courses (id, source_id, title, description, instructor, category_id, cover_path, total_duration_seconds, status, is_favorite, root_folder, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'not_started', 0, ?, ?, ?)
      `, [course.id, course.source_id, course.title, course.description || null, course.instructor || null, course.category_id || null, course.cover_path || null, course.root_folder, now, now]);
    }
  }

  public toggleFavorite(id: string): number {
    const current = this.db.get<{ is_favorite: number }>(`SELECT is_favorite FROM courses WHERE id = ?`, [id]);
    const newStatus = current && current.is_favorite === 1 ? 0 : 1;
    this.db.run(`UPDATE courses SET is_favorite = ?, updated_at = ? WHERE id = ?`, [newStatus, new Date().toISOString(), id]);
    return newStatus;
  }

  public updateCourse(id: string, updates: Partial<Course>): void {
    const fields: string[] = [];
    const params: any[] = [];
    if (updates.title !== undefined) { fields.push('title = ?'); params.push(updates.title); }
    if (updates.description !== undefined) { fields.push('description = ?'); params.push(updates.description); }
    if (updates.instructor !== undefined) { fields.push('instructor = ?'); params.push(updates.instructor); }
    if (updates.category_id !== undefined) { fields.push('category_id = ?'); params.push(updates.category_id); }
    if (updates.cover_path !== undefined) { fields.push('cover_path = ?'); params.push(updates.cover_path); }
    if (updates.status !== undefined) { fields.push('status = ?'); params.push(updates.status); }
    if (updates.pdf_password !== undefined) {
      fields.push('pdf_password = ?');
      params.push(updates.pdf_password ? encryptSecret(updates.pdf_password) : null);
    }

    if (fields.length > 0) {
      fields.push('updated_at = ?');
      params.push(new Date().toISOString());
      params.push(id);
      this.db.run(`UPDATE courses SET ${fields.join(', ')} WHERE id = ?`, params);
    }
  }

  public delete(id: string): void {
    const course = this.getById(id);
    const sourceId = course ? course.source_id : null;
    this.db.transaction(() => {
      this.db.run(`DELETE FROM lesson_progress WHERE course_id = ?`, [id]);
      this.db.run(`DELETE FROM study_sessions WHERE course_id = ?`, [id]);
      this.db.run(`DELETE FROM notes WHERE course_id = ?`, [id]);
      this.db.run(`DELETE FROM bookmarks WHERE course_id = ?`, [id]);
      this.db.run(`DELETE FROM custom_list_courses WHERE course_id = ?`, [id]);
      this.db.run(`DELETE FROM downloads WHERE course_id = ?`, [id]);
      this.db.run(`DELETE FROM materials WHERE course_id = ?`, [id]);
      this.db.run(`DELETE FROM lessons WHERE course_id = ?`, [id]);
      this.db.run(`DELETE FROM modules WHERE course_id = ?`, [id]);
      this.db.run(`DELETE FROM courses WHERE id = ?`, [id]);

      if (sourceId) {
        const remaining = this.db.get<{ count: number }>(
          `SELECT count(*) as count FROM courses WHERE source_id = ?`,
          [sourceId]
        );
        if (!remaining || remaining.count === 0) {
          this.db.run(`DELETE FROM sources WHERE id = ?`, [sourceId]);
        }
      }
    });
    this.db.saveImmediate();
  }

  public resetProgress(id: string): void {
    this.db.transaction(() => {
      this.db.run(`DELETE FROM lesson_progress WHERE course_id = ?`, [id]);
      this.db.run(`UPDATE courses SET status = 'not_started', updated_at = ? WHERE id = ?`, [new Date().toISOString(), id]);
    });
    this.db.saveImmediate();
  }

  public globalSearch(query: string): GlobalSearchResult {
    const trimmed = query ? query.trim() : '';
    if (!trimmed) {
      return { courses: [], lessons: [], notes: [] };
    }

    const term = `%${trimmed}%`;

    // 1. Matched Courses
    const courseRows = this.db.all<any>(`
      SELECT 
        c.id, c.title, c.instructor, cat.name AS category_name, s.source_type,
        COUNT(DISTINCT l.id) AS total_lessons,
        COUNT(DISTINCT CASE WHEN lp.completed = 1 THEN l.id END) AS completed_lessons
      FROM courses c
      JOIN sources s ON s.id = c.source_id
      LEFT JOIN categories cat ON cat.id = c.category_id
      LEFT JOIN lessons l ON l.course_id = c.id
      LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id
      WHERE c.title LIKE ? OR c.description LIKE ? OR c.instructor LIKE ? OR cat.name LIKE ?
      GROUP BY c.id
      LIMIT 8
    `, [term, term, term, term]);

    const courses = courseRows.map(r => {
      const tot = Number(r.total_lessons || 0);
      const comp = Number(r.completed_lessons || 0);
      return {
        id: r.id,
        title: r.title,
        instructor: r.instructor || undefined,
        category_name: r.category_name || undefined,
        source_type: r.source_type,
        total_lessons: tot,
        progress_percent: tot > 0 ? Math.round((comp / tot) * 100) : 0
      };
    });

    // 2. Matched Lessons
    const lessonRows = this.db.all<any>(`
      SELECT 
        l.id, l.course_id, c.title AS course_title, m.title AS module_title,
        l.title, l.duration_seconds, COALESCE(lp.completed, 0) AS completed
      FROM lessons l
      JOIN courses c ON c.id = l.course_id
      JOIN modules m ON m.id = l.module_id
      LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id
      WHERE l.title LIKE ? OR l.original_path LIKE ?
      LIMIT 12
    `, [term, term]);

    const lessons = lessonRows.map(r => ({
      id: r.id,
      course_id: r.course_id,
      course_title: r.course_title,
      module_title: r.module_title,
      title: r.title,
      duration_seconds: r.duration_seconds || 0,
      completed: r.completed || 0
    }));

    // 3. Matched Notes
    const noteRows = this.db.all<any>(`
      SELECT 
        n.id, n.course_id, n.lesson_id, c.title AS course_title,
        l.title AS lesson_title, n.title, n.content, n.timestamp_seconds
      FROM notes n
      JOIN courses c ON c.id = n.course_id
      LEFT JOIN lessons l ON l.id = n.lesson_id
      WHERE n.title LIKE ? OR n.content LIKE ?
      LIMIT 8
    `, [term, term]);

    const notes = noteRows.map(r => ({
      id: r.id,
      course_id: r.course_id,
      lesson_id: r.lesson_id || undefined,
      course_title: r.course_title,
      lesson_title: r.lesson_title || undefined,
      title: r.title,
      content: r.content,
      timestamp_seconds: r.timestamp_seconds !== null && r.timestamp_seconds !== undefined ? Number(r.timestamp_seconds) : undefined
    }));

    // 4. Matched Materials (PDFs, apostilas, docs)
    const materialRows = this.db.all<any>(`
      SELECT m.id, m.course_id, c.title AS course_title, m.title, m.file_path, m.file_type
      FROM materials m
      JOIN courses c ON c.id = m.course_id
      WHERE m.title LIKE ? OR m.file_path LIKE ?
      LIMIT 8
    `, [term, term]);

    const materials = materialRows.map(r => ({
      id: r.id,
      course_id: r.course_id,
      course_title: r.course_title,
      title: r.title,
      file_path: r.file_path,
      file_type: r.file_type
    }));

    // 5. Matched Transcripts (Whisper)
    let transcripts: NonNullable<GlobalSearchResult['transcripts']> = [];
    try {
      const trRows = this.db.all<any>(`
        SELECT t.lesson_id, t.course_id, c.title AS course_title, l.title AS lesson_title, t.plain_text
        FROM transcripts t
        JOIN courses c ON c.id = t.course_id
        JOIN lessons l ON l.id = t.lesson_id
        WHERE t.plain_text LIKE ?
        LIMIT 6
      `, [term]);

      const lowerQ = trimmed.toLowerCase();
      transcripts = trRows.map(r => {
        const text = String(r.plain_text || '');
        const idx = text.toLowerCase().indexOf(lowerQ);
        const start = Math.max(0, idx - 35);
        const end = Math.min(text.length, (idx >= 0 ? idx + lowerQ.length : 0) + 65);
        const snippet = (start > 0 ? '...' : '') + text.slice(start, end) + (end < text.length ? '...' : '');
        return {
          lesson_id: r.lesson_id,
          course_id: r.course_id,
          course_title: r.course_title,
          lesson_title: r.lesson_title,
          snippet
        };
      });
    } catch {
      // transcripts table might not exist in isolated unit DBs
    }

    // 6. Matched Flashcards
    let flashcards: NonNullable<GlobalSearchResult['flashcards']> = [];
    try {
      flashcards = this.db.all<any>(`
        SELECT f.id, f.course_id, c.title AS course_title, f.front_text, f.back_text
        FROM flashcards f
        JOIN courses c ON c.id = f.course_id
        WHERE f.front_text LIKE ? OR f.back_text LIKE ?
        LIMIT 6
      `, [term, term]);
    } catch {
      // flashcards table might not exist in isolated unit DBs
    }

    return { courses, lessons, notes, materials, transcripts, flashcards };
  }
}

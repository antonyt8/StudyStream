import { ipcMain } from 'electron';
import { FlashcardsRepository, ReviewRating } from '../database/repositories/flashcards.repo';

export function registerFlashcardsIpc(): void {
  const repo = new FlashcardsRepository();

  ipcMain.handle('flashcards:list', async (_, filter?: { courseId?: string; dueOnly?: boolean }) => {
    return repo.list(filter || {});
  });

  ipcMain.handle('flashcards:due-count', async () => {
    return repo.getDueCount();
  });

  ipcMain.handle('flashcards:create', async (_, data: {
    courseId: string;
    lessonId?: string;
    frontText: string;
    backText: string;
    imageData?: string;
  }) => {
    if (!data?.courseId || !data?.frontText?.trim() || !data?.backText?.trim()) {
      throw new Error('Curso, frente e verso do flashcard são obrigatórios');
    }
    return repo.create(data);
  });

  ipcMain.handle('flashcards:review', async (_, data: { id: string; rating: ReviewRating }) => {
    if (!data?.id || !['again', 'hard', 'good', 'easy'].includes(data.rating)) {
      throw new Error('Avaliação de revisão inválida');
    }
    return repo.review(data.id, data.rating);
  });

  ipcMain.handle('flashcards:update', async (_, data: { id: string; frontText: string; backText: string }) => {
    if (!data?.id || !data?.frontText?.trim() || !data?.backText?.trim()) {
      throw new Error('ID, frente e verso do flashcard são obrigatórios');
    }
    return repo.update(data.id, { frontText: data.frontText, backText: data.backText });
  });

  ipcMain.handle('flashcards:delete', async (_, id: string) => {
    repo.delete(id);
    return { success: true };
  });
}

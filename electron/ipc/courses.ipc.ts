import { ipcMain, BrowserWindow } from 'electron';
import { CoursesRepository, CourseFilter } from '../database/repositories/courses.repo';
import { PdfUnlockService } from '../services/pdf-unlock.service';

export function registerCoursesIpc(mainWindow?: BrowserWindow): void {
  const coursesRepo = new CoursesRepository();
  const pdfUnlock = PdfUnlockService.getInstance();

  ipcMain.handle('courses:list', async (_, filter?: CourseFilter) => {
    return coursesRepo.list(filter || {});
  });

  ipcMain.handle('courses:get-details', async (_, id: string) => {
    return coursesRepo.getFullCourse(id);
  });

  ipcMain.handle('courses:toggle-favorite', async (_, id: string) => {
    return coursesRepo.toggleFavorite(id);
  });

  ipcMain.handle('courses:update', async (_, id: string, updates: any) => {
    coursesRepo.updateCourse(id, updates);
    return coursesRepo.getById(id);
  });

  ipcMain.handle('courses:delete', async (_, id: string) => {
    coursesRepo.delete(id);
    return { success: true };
  });

  ipcMain.handle('courses:reset-progress', async (_, id: string) => {
    coursesRepo.resetProgress(id);
    return { success: true };
  });

  ipcMain.handle('courses:global-search', async (_, query: string) => {
    return coursesRepo.globalSearch(query);
  });

  ipcMain.handle('courses:pdf-unlock-status', async () => {
    return pdfUnlock.getStatus();
  });

  ipcMain.handle('courses:pdf-unlock-install', async () => {
    return pdfUnlock.installEngine();
  });

  ipcMain.handle('courses:unlock-pdfs', async (_, data: { courseId: string; password: string }) => {
    if (!data?.courseId || !data?.password) {
      throw new Error('Curso e senha dos PDFs são obrigatórios');
    }
    return pdfUnlock.unlockCoursePdfs(data.courseId, data.password, (progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('courses:unlock-pdfs-progress', { courseId: data.courseId, ...progress });
      }
    });
  });
}

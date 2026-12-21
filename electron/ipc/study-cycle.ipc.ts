import { ipcMain } from 'electron';
import { StudyCycleRepository } from '../database/repositories/study-cycle.repo';

export function registerStudyCycleIpc(): void {
  const repo = new StudyCycleRepository();

  ipcMain.handle('study-cycle:list', async () => {
    return repo.list();
  });

  ipcMain.handle('study-cycle:suggested', async () => {
    return repo.getSuggestedNext();
  });

  ipcMain.handle('study-cycle:add', async (_, data: {
    courseId: string;
    moduleId?: string;
    subjectName: string;
    targetMinutesWeek: number;
  }) => {
    if (!data?.courseId || !data?.subjectName?.trim()) {
      throw new Error('Curso e nome da matéria são obrigatórios');
    }
    return repo.add(data);
  });

  ipcMain.handle('study-cycle:log-minutes', async (_, id: string, minutes: number) => {
    return repo.logMinutes(id, minutes);
  });

  ipcMain.handle('study-cycle:reset-week', async () => {
    repo.resetWeek();
    return { success: true };
  });

  ipcMain.handle('study-cycle:delete', async (_, id: string) => {
    repo.delete(id);
    return { success: true };
  });
}

import { ipcMain, dialog, BrowserWindow } from 'electron';
import fs from 'node:fs';
import { TelegramService } from '../services/telegram.service';
import { CoursesRepository } from '../database/repositories/courses.repo';

export function registerTelegramIpc(mainWindow: BrowserWindow): void {
  const tg = TelegramService.getInstance();
  const coursesRepo = new CoursesRepository();

  ipcMain.handle('telegram:auth-status', async () => {
    return tg.getAuthStatus();
  });

  ipcMain.handle('telegram:send-code', async (_, data: { apiId: number; apiHash: string; phoneNumber: string }) => {
    if (!data?.apiId || !data?.apiHash || !data?.phoneNumber) {
      return { success: false, error: 'API ID, API Hash e número de telefone são obrigatórios.' };
    }
    return tg.sendCode(Number(data.apiId), data.apiHash, data.phoneNumber);
  });

  ipcMain.handle('telegram:verify-code', async (_, data: { code: string; password2FA?: string }) => {
    return tg.verifyCode(data.code || '', data.password2FA);
  });

  ipcMain.handle('telegram:logout', async () => {
    await tg.logout();
    return { success: true };
  });

  ipcMain.handle('telegram:list-dialogs', async () => {
    return tg.listDialogs();
  });

  ipcMain.handle('telegram:upload-file', async (_, data: { chatId: string; caption?: string }) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecionar Vídeo ou PDF para Enviar ao Canal Telegram',
      properties: ['openFile']
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { success: false, cancelled: true };
    }
    const filePath = result.filePaths[0];
    const res = await tg.uploadFileToChannel(data.chatId, filePath, data.caption, (percent) => {
      if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send('telegram:upload-progress', { filePath, percent });
      }
    });
    return { success: true, msgId: res.msgId };
  });

  ipcMain.handle('telegram:upload-course', async (_, data: { courseId: string; chatId: string }) => {
    const full = coursesRepo.getFullCourse(data.courseId);
    if (!full) throw new Error('Curso não encontrado');

    const filesToSend: Array<{ path: string; caption: string }> = [];
    for (const mod of full.modules) {
      for (const les of mod.lessons || []) {
        const localFile = les.local_path && fs.existsSync(les.local_path)
          ? les.local_path
          : (fs.existsSync(les.original_path) ? les.original_path : '');
        if (localFile) {
          filesToSend.push({
            path: localFile,
            caption: `${les.title}\n#Modulo: ${mod.title}`
          });
        }
      }
    }

    if (filesToSend.length === 0) {
      throw new Error('Nenhuma aula local/baixada disponível neste curso para enviar ao Telegram.');
    }

    tg.resetUploadCancel();
    let uploadedCount = 0;
    for (let i = 0; i < filesToSend.length; i++) {
      if (tg.isUploadCancelled()) {
        return { success: true, uploadedCount, cancelled: true };
      }
      const item = filesToSend[i];
      await tg.uploadFileToChannel(data.chatId, item.path, item.caption, (percent) => {
        if (!mainWindow.isDestroyed()) {
          mainWindow.webContents.send('telegram:upload-progress', {
            courseId: data.courseId,
            currentIndex: i + 1,
            total: filesToSend.length,
            filePath: item.path,
            percent
          });
        }
      });
      uploadedCount++;
    }

    return { success: true, uploadedCount };
  });

  ipcMain.handle('telegram:cancel-upload', async () => {
    tg.cancelUpload();
    return { success: true };
  });
}

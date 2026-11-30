import { ipcMain, BrowserWindow } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { DownloadsRepository } from '../database/repositories/downloads.repo';
import { LessonsRepository } from '../database/repositories/lessons.repo';
import { CoursesRepository } from '../database/repositories/courses.repo';
import { ModulesRepository } from '../database/repositories/modules.repo';
import { SettingsRepository } from '../database/repositories/settings.repo';
import { RcloneService } from '../services/rclone.service';
import { TelegramService } from '../services/telegram.service';

const MAX_CONCURRENT_DOWNLOADS = 2;

export function registerDownloadsIpc(mainWindow: BrowserWindow): void {
  const downloadsRepo = new DownloadsRepository();
  const lessonsRepo = new LessonsRepository();
  const coursesRepo = new CoursesRepository();
  const modulesRepo = new ModulesRepository();
  const settingsRepo = new SettingsRepository();
  const rcloneService = RcloneService.getInstance();
  const telegramService = TelegramService.getInstance();

  const activeDownloads = new Map<string, AbortController>();
  const pendingQueue: Array<{ dlId: string; lessonId: string; remotePath: string; localDest: string; fileSize: number }> = [];

  ipcMain.handle('downloads:list', async () => {
    return downloadsRepo.list();
  });

  const processQueue = () => {
    while (activeDownloads.size < MAX_CONCURRENT_DOWNLOADS && pendingQueue.length > 0) {
      const next = pendingQueue.shift();
      if (!next) break;
      if (activeDownloads.has(next.dlId)) continue;

      const controller = new AbortController();
      activeDownloads.set(next.dlId, controller);
      downloadsRepo.updateStatus(next.dlId, 'downloading');

      (async () => {
        try {
          const settings = settingsRepo.getAll();
          fs.mkdirSync(path.dirname(next.localDest), { recursive: true });

          const onProgress = (pct: number, speed: number, downloaded: number, total: number) => {
            downloadsRepo.updateProgress(next.dlId, downloaded, total, speed);
            if (!mainWindow.isDestroyed()) {
              mainWindow.webContents.send('downloads:progress', {
                id: next.dlId,
                percent: pct,
                speed,
                downloaded,
                total
              });
            }
          };

          const tgMatch = next.remotePath.match(/^tg:\/\/([^/]+)\/(\d+)$/);
          if (tgMatch) {
            const [, chatId, msgIdStr] = tgMatch;
            await telegramService.downloadMessage(
              chatId,
              Number(msgIdStr),
              next.localDest,
              onProgress,
              controller.signal
            );
          } else {
            await rcloneService.downloadFile(
              settings.rclonePath || 'rclone',
              next.remotePath,
              next.localDest,
              onProgress,
              controller.signal
            );
          }

          downloadsRepo.updateStatus(next.dlId, 'completed');
          lessonsRepo.updateLocalPath(next.lessonId, next.localDest);
          if (!mainWindow.isDestroyed()) {
            mainWindow.webContents.send('downloads:completed', { id: next.dlId, localPath: next.localDest });
          }
        } catch (err: any) {
          downloadsRepo.updateStatus(next.dlId, controller.signal.aborted ? 'paused' : 'error', err.message);
          if (!mainWindow.isDestroyed()) {
            mainWindow.webContents.send('downloads:error', { id: next.dlId, error: err.message });
          }
        } finally {
          activeDownloads.delete(next.dlId);
          processQueue();
        }
      })();
    }
  };

  const enqueueDownloadInternal = async (lessonId: string) => {
    const lesson = lessonsRepo.getById(lessonId);
    if (!lesson || !lesson.remote_path) {
      return null;
    }

    if (lesson.local_path && fs.existsSync(lesson.local_path)) {
      return null;
    }

    const course = coursesRepo.getById(lesson.course_id);
    const modules = modulesRepo.listByCourse(lesson.course_id);
    const mod = modules.find((m) => m.id === lesson.module_id);
    const settings = settingsRepo.getAll();
    const defaultDir = settings.defaultDownloadPath || path.join(process.env.USERPROFILE || process.cwd(), 'Downloads', 'StudyStream');

    const isTg = lesson.remote_path.startsWith('tg://');
    const ext = isTg
      ? (lesson.media_type === 'application/pdf' ? '.pdf' : '.mp4')
      : (path.extname(lesson.remote_path) || '.mp4');
    const safeTitle = lesson.title.replace(/[<>:"/\\|?*]/g, '_').slice(0, 120);
    const safeCourse = (course?.title || 'Curso').replace(/[<>:"/\\|?*]/g, '_').slice(0, 100);
    const safeModule = (mod?.title || 'Geral').replace(/[<>:"/\\|?*]/g, '_').slice(0, 80);
    const localDest = path.join(defaultDir, safeCourse, safeModule, `${safeTitle}${ext}`);

    const existing = downloadsRepo.getActiveByLesson(lessonId);
    const dlItem = existing && existing.destination_path === localDest
      ? existing
      : downloadsRepo.create({
          lessonId,
          courseId: lesson.course_id,
          remotePath: lesson.remote_path,
          destinationPath: localDest,
          totalBytes: lesson.file_size
        });

    fs.mkdirSync(path.dirname(localDest), { recursive: true });
    if (lesson.file_size > 0) {
      const disk = fs.statfsSync(path.dirname(localDest));
      const availableBytes = Number(disk.bavail) * Number(disk.bsize);
      if (availableBytes < lesson.file_size) {
        throw new Error('Espaço disponível insuficiente para o download.');
      }
    }

    if (!activeDownloads.has(dlItem.id) && !pendingQueue.some((q) => q.dlId === dlItem.id)) {
      pendingQueue.push({
        dlId: dlItem.id,
        lessonId,
        remotePath: lesson.remote_path,
        localDest,
        fileSize: lesson.file_size
      });
    }

    processQueue();
    return dlItem;
  };

  ipcMain.handle('downloads:start', async (_, lessonId: string) => {
    const item = await enqueueDownloadInternal(lessonId);
    if (!item) {
      throw new Error('Aula não pôde ser baixada ou já se encontra disponível localmente.');
    }
    return item;
  });

  ipcMain.handle('downloads:start-batch', async (_, lessonIds: string[]) => {
    let count = 0;
    for (const lid of lessonIds) {
      const res = await enqueueDownloadInternal(lid);
      if (res) count++;
    }
    return { queuedCount: count };
  });

  ipcMain.handle('downloads:start-course', async (_, courseId: string) => {
    const full = coursesRepo.getFullCourse(courseId);
    if (!full) throw new Error('Curso não encontrado');
    let count = 0;
    for (const mod of full.modules) {
      for (const les of mod.lessons || []) {
        if (les.remote_path && (!les.local_path || !fs.existsSync(les.local_path))) {
          const res = await enqueueDownloadInternal(les.id);
          if (res) count++;
        }
      }
    }
    return { queuedCount: count };
  });

  ipcMain.handle('downloads:pause-all', async () => {
    pendingQueue.length = 0;
    for (const [id, controller] of activeDownloads.entries()) {
      controller.abort();
      downloadsRepo.updateStatus(id, 'paused', 'Pausado em lote pelo usuário');
    }
    return { success: true };
  });

  ipcMain.handle('downloads:clear-completed', async () => {
    const list = downloadsRepo.list();
    for (const item of list) {
      if (item.status === 'completed') {
        downloadsRepo.delete(item.id);
      }
    }
    return { success: true };
  });

  ipcMain.handle('downloads:delete', async (_, id: string) => {
    const idx = pendingQueue.findIndex((q) => q.dlId === id);
    if (idx >= 0) pendingQueue.splice(idx, 1);
    activeDownloads.get(id)?.abort();
    activeDownloads.delete(id);
    const item = downloadsRepo.getById(id);
    if (item?.destination_path && fs.existsSync(item.destination_path)) {
      fs.rmSync(item.destination_path, { force: true });
    }
    downloadsRepo.delete(id);
    return { success: true };
  });

  ipcMain.handle('downloads:cancel', async (_, id: string) => {
    const idx = pendingQueue.findIndex((q) => q.dlId === id);
    if (idx >= 0) {
      pendingQueue.splice(idx, 1);
      downloadsRepo.updateStatus(id, 'paused', 'Download pausado na fila');
      return { success: true };
    }
    const controller = activeDownloads.get(id);
    if (!controller) return { success: false, error: 'Download não está ativo' };
    controller.abort();
    downloadsRepo.updateStatus(id, 'paused', 'Download pausado pelo usuário');
    return { success: true };
  });
}

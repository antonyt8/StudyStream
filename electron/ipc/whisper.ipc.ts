import { ipcMain } from 'electron';
import { WhisperService } from '../services/whisper.service';
import { TranscriptsRepository } from '../database/repositories/transcripts.repo';

export function registerWhisperIpc(): void {
  const whisper = WhisperService.getInstance();
  const repo = new TranscriptsRepository();

  ipcMain.handle('whisper:status', async () => {
    return whisper.getStatus();
  });

  ipcMain.handle('whisper:get-transcript', async (_, lessonId: string) => {
    return repo.getByLesson(lessonId);
  });

  ipcMain.handle('whisper:transcribe-lesson', async (_, lessonId: string) => {
    return whisper.transcribeLesson(lessonId);
  });

  ipcMain.handle('whisper:search', async (_, courseId: string, query: string) => {
    if (!courseId || !query?.trim()) return [];
    return repo.searchInCourse(courseId, query);
  });

  ipcMain.handle('whisper:download-model', async () => {
    return whisper.downloadBaseModel();
  });

  ipcMain.handle('whisper:install-ffmpeg', async () => {
    return whisper.installFfmpegViaWinget();
  });
}

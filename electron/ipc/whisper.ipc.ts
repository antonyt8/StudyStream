import { ipcMain, BrowserWindow } from 'electron';
import { WhisperService } from '../services/whisper.service';
import { TranscriptsRepository } from '../database/repositories/transcripts.repo';
import { OllamaService } from '../services/ollama.service';

export function registerWhisperIpc(mainWindow?: BrowserWindow): void {
  const whisper = WhisperService.getInstance();
  const repo = new TranscriptsRepository();
  const ollama = OllamaService.getInstance();

  ipcMain.handle('whisper:status', async () => {
    return whisper.getStatus();
  });

  ipcMain.handle('whisper:get-transcript', async (_, lessonId: string) => {
    return repo.getByLesson(lessonId);
  });

  ipcMain.handle('whisper:transcribe-lesson', async (_, lessonId: string) => {
    return whisper.transcribeLesson(lessonId, (stage) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('whisper:lesson-progress', { lessonId, stage });
      }
    });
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

  ipcMain.handle('whisper:install-pip', async () => {
    return whisper.installWhisperViaPip();
  });

  ipcMain.handle('whisper:transcribe-module', async (_, moduleId: string) => {
    return whisper.transcribeModule(moduleId, (p) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('whisper:batch-progress', { moduleId, ...p });
      }
    });
  });

  ipcMain.handle('ollama:status', async () => {
    return ollama.getStatus();
  });

  ipcMain.handle('ollama:summarize', async (_, data: { transcriptText: string; lessonTitle: string; model?: string }) => {
    return ollama.summarizeTranscript(data.transcriptText, data.lessonTitle, data.model);
  });

  ipcMain.handle('ollama:flashcards', async (_, data: { transcriptText: string; lessonTitle: string; model?: string }) => {
    return ollama.generateFlashcards(data.transcriptText, data.lessonTitle, data.model);
  });

  ipcMain.handle('ollama:quiz', async (_, data: { transcriptText: string; lessonTitle: string; model?: string }) => {
    return ollama.generateQuiz(data.transcriptText, data.lessonTitle, data.model);
  });
}

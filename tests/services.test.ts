import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { DatabaseService } from '../electron/database/connection';
import { SettingsRepository } from '../electron/database/repositories/settings.repo';
import { RcloneService } from '../electron/services/rclone.service';
import { CloudBackupService } from '../electron/services/cloud-backup.service';
import { WhisperService } from '../electron/services/whisper.service';
import { PdfUnlockService } from '../electron/services/pdf-unlock.service';
import { TelegramService } from '../electron/services/telegram.service';
import { encryptSecret, decryptSecret } from '../electron/security/secret-storage';
import { FlashcardsRepository } from '../electron/database/repositories/flashcards.repo';
import { StudyCycleRepository } from '../electron/database/repositories/study-cycle.repo';
import { OllamaService } from '../electron/services/ollama.service';
import { parsePlaybackRange } from '../electron/services/playback.service';

describe('CloudBackupService and WhisperService Unit Tests', () => {
  const testDbDir = path.join(os.tmpdir(), `studystream_srv_test_${Date.now()}`);
  const testDbPath = path.join(testDbDir, 'test_srv.db');
  let dbService: DatabaseService;

  beforeAll(async () => {
    dbService = DatabaseService.getInstance();
    await dbService.initialize(testDbPath);
  });

  afterAll(() => {
    dbService.close();
    if (fs.existsSync(testDbDir)) {
      fs.rmSync(testDbDir, { recursive: true, force: true });
    }
    vi.restoreAllMocks();
  });

  it('WhisperService.parseVttToSegments should parse WebVTT timestamps and plain text', () => {
    const whisper = WhisperService.getInstance();
    const sampleVtt = [
      'WEBVTT',
      '',
      '00:00:01.500 --> 00:00:04.250',
      'Olá pessoal, bem-vindos à aula de Direito Constitucional.',
      '',
      '00:01:12.000 --> 00:01:16.500',
      'Hoje vamos estudar os direitos fundamentais.',
      ''
    ].join('\n');

    const parsed = whisper.parseVttToSegments(sampleVtt);
    expect(parsed.segments).toHaveLength(2);
    expect(parsed.segments[0].start).toBeCloseTo(1.5, 2);
    expect(parsed.segments[0].end).toBeCloseTo(4.25, 2);
    expect(parsed.segments[0].text).toContain('Direito Constitucional');
    expect(parsed.segments[1].start).toBeCloseTo(72.0, 2);
    expect(parsed.plainText).toBe(
      'Olá pessoal, bem-vindos à aula de Direito Constitucional. Hoje vamos estudar os direitos fundamentais.'
    );
  });

  it('WhisperService.getStatus should return structured availability status', () => {
    const whisper = WhisperService.getInstance();
    const status = whisper.getStatus();
    expect(typeof status.available).toBe('boolean');
    expect(typeof status.whisperInstalled).toBe('boolean');
    expect(typeof status.ffmpegInstalled).toBe('boolean');
    expect(status.message.length).toBeGreaterThan(0);
  });

  it('CloudBackupService should report status, upload snapshot, and restore with mocked Rclone', async () => {
    const settingsRepo = new SettingsRepository();
    settingsRepo.set('selectedRemote', 'gdrive:');

    const rclone = RcloneService.getInstance();
    const listSpy = vi.spyOn(rclone, 'listJson').mockResolvedValue([
      {
        Path: 'studystream.db',
        Name: 'studystream.db',
        Size: 4096,
        MimeType: 'application/octet-stream',
        ModTime: '2026-11-30T01:00:00Z',
        IsDir: false
      }
    ]);
    const uploadSpy = vi.spyOn(rclone, 'uploadFile').mockResolvedValue(undefined);
    const copySpy = vi.spyOn(rclone, 'copyFileTo').mockImplementation(async (_exec, _remote, localDest) => {
      dbService.backup(localDest);
    });

    const cloudBackup = CloudBackupService.getInstance();

    const status = await cloudBackup.getStatus();
    expect(status.configured).toBe(true);
    expect(status.exists).toBe(true);
    expect(status.remotePath).toBe('gdrive:.studystream_backup/studystream.db');
    expect(listSpy).toHaveBeenCalled();

    const uploadRes = await cloudBackup.backupToCloud();
    expect(uploadRes.success).toBe(true);
    expect(uploadRes.remotePath).toBe('gdrive:.studystream_backup/studystream.db');
    expect(uploadSpy).toHaveBeenCalled();

    const restoreRes = await cloudBackup.restoreFromCloud();
    expect(restoreRes.success).toBe(true);
    expect(copySpy).toHaveBeenCalled();
  });

  it('encryptSecret and decryptSecret should safely round-trip secrets and pass through plaintext', () => {
    expect(encryptSecret('')).toBe('');
    expect(decryptSecret('plain_legacy_value')).toBe('plain_legacy_value');
    const cipher = encryptSecret('my_super_secret_token');
    expect(decryptSecret(cipher)).toBe('my_super_secret_token');
  });

  it('PdfUnlockService.getStatus should return structured availability', () => {
    const pdfUnlock = PdfUnlockService.getInstance();
    const status = pdfUnlock.getStatus();
    expect(typeof status.available).toBe('boolean');
    expect(status.message.length).toBeGreaterThan(0);
  });

  it('TelegramService should track upload cancellation flags cleanly', () => {
    const tg = TelegramService.getInstance();
    tg.resetUploadCancel();
    expect(tg.isUploadCancelled()).toBe(false);
    tg.cancelUpload();
    expect(tg.isUploadCancelled()).toBe(true);
    tg.resetUploadCancel();
    expect(tg.isUploadCancelled()).toBe(false);
  });

  it('FlashcardsRepository.update and StudyCycleRepository should persist and suggest next subject', () => {
    dbService.run(`INSERT INTO sources (id, name, source_type, root_path) VALUES ('src_t', 'Local', 'local', 'C:/tmp')`);
    dbService.run(`INSERT INTO courses (id, source_id, title, root_folder) VALUES ('crs_t', 'src_t', 'Direito', 'C:/tmp/d')`);

    const fcRepo = new FlashcardsRepository();
    const created = fcRepo.create({ courseId: 'crs_t', frontText: 'Pergunta 1', backText: 'Resposta 1' });
    const updated = fcRepo.update(created.id, { frontText: 'Pergunta Editada', backText: 'Resposta Editada' });
    expect(updated?.front_text).toBe('Pergunta Editada');
    expect(updated?.back_text).toBe('Resposta Editada');
    fcRepo.delete(created.id);

    const cycleRepo = new StudyCycleRepository();
    const c1 = cycleRepo.add({ courseId: 'crs_t', subjectName: 'Constitucional', targetMinutesWeek: 120 });
    const c2 = cycleRepo.add({ courseId: 'crs_t', subjectName: 'Administrativo', targetMinutesWeek: 120 });
    cycleRepo.logMinutes(c1.id, 60);
    const next = cycleRepo.getSuggestedNext();
    expect(next?.id).toBe(c2.id);
    cycleRepo.delete(c1.id);
    cycleRepo.delete(c2.id);
  });

  it('parsePlaybackRange should validate HTTP byte ranges and reject invalid ranges', () => {
    expect(parsePlaybackRange('bytes=0-1023', 4096)).toEqual({ start: 0, end: 1023 });
    expect(parsePlaybackRange('bytes=500-', 4096)).toEqual({ start: 500, end: 4095 });
    expect(parsePlaybackRange('bytes=-256', 4096)).toEqual({ start: 3840, end: 4095 });
    expect(parsePlaybackRange('bytes=5000-6000', 4096)).toBeNull();
  });

  it('OllamaService should parse mocked quiz and flashcards JSON responses', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
      if (String(url).endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'llama3.2' }] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          response: JSON.stringify([
            { question: 'Qual o art. 5º?', options: ['A', 'B', 'C', 'D'], correctIndex: 1 }
          ])
        }),
        { status: 200 }
      );
    });

    const ollama = OllamaService.getInstance();
    const status = await ollama.getStatus();
    expect(status.available).toBe(true);
    expect(status.models).toContain('llama3.2');

    const quiz = await ollama.generateQuiz('Texto da aula', 'Direito Constitucional');
    expect(quiz).toHaveLength(1);
    expect(quiz[0].correctIndex).toBe(1);
    fetchSpy.mockRestore();
  });
});

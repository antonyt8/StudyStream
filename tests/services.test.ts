import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { DatabaseService } from '../electron/database/connection';
import { SettingsRepository } from '../electron/database/repositories/settings.repo';
import { RcloneService } from '../electron/services/rclone.service';
import { CloudBackupService } from '../electron/services/cloud-backup.service';
import { WhisperService } from '../electron/services/whisper.service';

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
});

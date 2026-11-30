import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseService } from '../database/connection';
import { SettingsRepository } from '../database/repositories/settings.repo';
import { RcloneService } from './rclone.service';
import { CloudBackupStatus } from '../types';

export class CloudBackupService {
  private static instance: CloudBackupService | null = null;
  private db = DatabaseService.getInstance();
  private settingsRepo = new SettingsRepository();
  private rclone = RcloneService.getInstance();
  private scheduleTimer: NodeJS.Timeout | null = null;

  private constructor() {}

  public static getInstance(): CloudBackupService {
    if (!CloudBackupService.instance) {
      CloudBackupService.instance = new CloudBackupService();
    }
    return CloudBackupService.instance;
  }

  private getBackupRemoteTarget(): { configured: boolean; rclonePath: string; remoteFolder: string; remoteFile: string } {
    const settings = this.settingsRepo.getAll();
    const rclonePath = settings.rclonePath || 'rclone';
    let remote = (settings.selectedRemote || '').trim();
    if (!remote) {
      return { configured: false, rclonePath, remoteFolder: '', remoteFile: '' };
    }
    if (!remote.endsWith(':') && !remote.endsWith('/')) {
      remote = `${remote}:`;
    }
    const base = remote.endsWith(':') ? `${remote}.studystream_backup` : `${remote}/.studystream_backup`;
    return {
      configured: true,
      rclonePath,
      remoteFolder: base,
      remoteFile: `${base}/studystream.db`
    };
  }

  public async getStatus(): Promise<CloudBackupStatus> {
    const settings = this.settingsRepo.getAll();
    const target = this.getBackupRemoteTarget();
    if (!target.configured) {
      return {
        configured: false,
        remotePath: '',
        exists: false,
        lastBackupAt: settings.lastCloudBackupAt,
        autoBackupEnabled: !!settings.autoCloudBackup,
        error: 'Nenhum remote Rclone configurado nas opções'
      };
    }

    try {
      const items = await this.rclone.listJson(target.rclonePath, target.remoteFolder, { recursive: false });
      const dbItem = items.find((i) => !i.IsDir && i.Name === 'studystream.db');
      return {
        configured: true,
        remotePath: target.remoteFile,
        exists: Boolean(dbItem),
        sizeBytes: dbItem?.Size,
        remoteModTime: dbItem?.ModTime,
        lastBackupAt: settings.lastCloudBackupAt,
        autoBackupEnabled: !!settings.autoCloudBackup
      };
    } catch (err: any) {
      const msg = err?.message || '';
      const isNotFound = msg.includes('not found') || msg.includes('directory not found');
      return {
        configured: true,
        remotePath: target.remoteFile,
        exists: false,
        lastBackupAt: settings.lastCloudBackupAt,
        autoBackupEnabled: !!settings.autoCloudBackup,
        error: isNotFound ? undefined : msg
      };
    }
  }

  public async backupToCloud(): Promise<{ success: boolean; remotePath?: string; timestamp?: string; error?: string }> {
    const target = this.getBackupRemoteTarget();
    if (!target.configured) {
      return { success: false, error: 'Configure um remote do Google Drive (ex: gdrive:) antes de enviar backup.' };
    }

    const tempFile = path.join(os.tmpdir(), `studystream_cloud_snapshot_${Date.now()}.db`);
    try {
      const snap = this.db.backup(tempFile);
      if (!snap.success) {
        return { success: false, error: snap.error || 'Falha ao gerar snapshot local do SQLite' };
      }

      await this.rclone.uploadFile(target.rclonePath, tempFile, target.remoteFile);
      const now = new Date().toISOString();
      this.settingsRepo.set('lastCloudBackupAt', now);

      return { success: true, remotePath: target.remoteFile, timestamp: now };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao enviar backup para o Google Drive' };
    } finally {
      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
      } catch {
        // ignore cleanup error
      }
    }
  }

  public async restoreFromCloud(): Promise<{ success: boolean; message?: string; error?: string }> {
    const target = this.getBackupRemoteTarget();
    if (!target.configured) {
      return { success: false, error: 'Nenhum remote Rclone configurado.' };
    }

    const tempFile = path.join(os.tmpdir(), `studystream_cloud_restore_${Date.now()}.db`);
    try {
      await this.rclone.copyFileTo(target.rclonePath, target.remoteFile, tempFile);
      if (!fs.existsSync(tempFile) || fs.statSync(tempFile).size === 0) {
        return { success: false, error: 'Arquivo de backup baixado está vazio ou não foi encontrado.' };
      }
      const res = this.db.restore(tempFile);
      if (!res.success) {
        return { success: false, error: res.error || 'Falha na validação de integridade do banco restaurado.' };
      }
      return { success: true, message: 'Banco de dados restaurado da nuvem com sucesso!' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao restaurar backup da nuvem' };
    } finally {
      try {
        if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
      } catch {
        // ignore
      }
    }
  }

  public startScheduler(): void {
    if (this.scheduleTimer) return;

    const runIfDue = async () => {
      try {
        const settings = this.settingsRepo.getAll();
        if (!settings.autoCloudBackup) return;
        const last = settings.lastCloudBackupAt ? new Date(settings.lastCloudBackupAt).getTime() : 0;
        const oneDayMs = 24 * 60 * 60 * 1000;
        if (Date.now() - last >= oneDayMs) {
          await this.backupToCloud();
        }
      } catch {
        // Silent background check
      }
    };

    // Initial check 60s after startup, then every 6 hours
    setTimeout(runIfDue, 60 * 1000);
    this.scheduleTimer = setInterval(runIfDue, 6 * 60 * 60 * 1000);
  }

  public stopScheduler(): void {
    if (this.scheduleTimer) {
      clearInterval(this.scheduleTimer);
      this.scheduleTimer = null;
    }
  }
}

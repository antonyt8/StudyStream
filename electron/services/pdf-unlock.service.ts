import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { app } from 'electron';
import { DatabaseService } from '../database/connection';
import { CoursesRepository } from '../database/repositories/courses.repo';
import { SourcesRepository } from '../database/repositories/sources.repo';
import { SettingsRepository } from '../database/repositories/settings.repo';
import { RcloneService } from './rclone.service';
import { TelegramService } from './telegram.service';
import { AppLogger } from './app-logger';
import { PdfUnlockStatus } from '../types';

export class PdfUnlockService {
  private static instance: PdfUnlockService | null = null;
  private db = DatabaseService.getInstance();
  private coursesRepo = new CoursesRepository();
  private sourcesRepo = new SourcesRepository();
  private settingsRepo = new SettingsRepository();
  private rclone = RcloneService.getInstance();
  private telegram = TelegramService.getInstance();
  private logger = AppLogger.getInstance();

  private constructor() {}

  public static getInstance(): PdfUnlockService {
    if (!PdfUnlockService.instance) {
      PdfUnlockService.instance = new PdfUnlockService();
    }
    return PdfUnlockService.instance;
  }

  private hasCommand(cmd: string, args: string[]): boolean {
    try {
      const res = spawnSync(cmd, args, { windowsHide: true, timeout: 4000 });
      return res.status === 0;
    } catch {
      return false;
    }
  }

  public getStatus(): PdfUnlockStatus {
    if (this.hasCommand('qpdf', ['--version'])) {
      return { available: true, engine: 'qpdf', message: 'Motor QPDF pronto para remover senhas de PDFs.' };
    }
    if (this.hasCommand('python', ['-c', 'import pypdf'])) {
      return { available: true, engine: 'pypdf', message: 'Motor Python (pypdf) pronto para remover senhas de PDFs.' };
    }
    return {
      available: false,
      message: 'Instale o motor leve pypdf (Python) ou qpdf para remover senhas automaticamente.'
    };
  }

  private runProcess(cmd: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      const child = spawn(cmd, args, { windowsHide: true, shell: false });
      let stdout = '';
      let stderr = '';
      child.stdout?.on('data', (d) => (stdout += d.toString()));
      child.stderr?.on('data', (d) => (stderr += d.toString()));
      child.on('error', reject);
      child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
    });
  }

  public async installEngine(): Promise<{ success: boolean; message: string }> {
    if (this.hasCommand('python', ['--version'])) {
      const res = await this.runProcess('python', ['-m', 'pip', 'install', '--quiet', 'pypdf']);
      if (res.code === 0) {
        return { success: true, message: 'Motor pypdf instalado com sucesso!' };
      }
    }
    if (process.platform === 'win32') {
      const wRes = await this.runProcess('winget', [
        'install', '--id', 'qpdf.qpdf', '-e',
        '--accept-package-agreements', '--accept-source-agreements'
      ]);
      if (wRes.code === 0) {
        return { success: true, message: 'QPDF instalado via WinGet! Reinicie o app para atualizar o PATH.' };
      }
      return { success: false, message: wRes.stderr.trim() || 'Não foi possível instalar pypdf/qpdf automaticamente.' };
    }
    return { success: false, message: 'Instale pypdf (pip install pypdf) ou qpdf no sistema.' };
  }

  public async unlockPdfFile(inputPath: string, outputPath: string, password: string): Promise<{ unlocked: boolean; wasEncrypted: boolean }> {
    const status = this.getStatus();
    if (!status.available || !status.engine) {
      throw new Error(status.message);
    }

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });

    if (status.engine === 'qpdf') {
      const res = await this.runProcess('qpdf', [`--password=${password}`, '--decrypt', inputPath, outputPath]);
      if (res.code !== 0 && res.code !== 3) {
        throw new Error(res.stderr.trim() || 'Senha incorreta ou falha ao descriptografar PDF com QPDF.');
      }
      return { unlocked: true, wasEncrypted: true };
    }

    // Python pypdf engine
    const pyScript = [
      'import sys',
      'from pypdf import PdfReader, PdfWriter',
      'src, dst, pwd = sys.argv[1], sys.argv[2], sys.argv[3]',
      'reader = PdfReader(src)',
      'was_enc = reader.is_encrypted',
      'if was_enc:',
      '    res = reader.decrypt(pwd)',
      '    if res == 0:',
      '        sys.stderr.write("WRONG_PASSWORD")',
      '        sys.exit(2)',
      'writer = PdfWriter()',
      'writer.append(reader)',
      'with open(dst, "wb") as f:',
      '    writer.write(f)',
      'print("ENCRYPTED" if was_enc else "PLAIN")'
    ].join('\n');

    const res = await this.runProcess('python', ['-c', pyScript, inputPath, outputPath, password]);
    if (res.code === 2 || res.stderr.includes('WRONG_PASSWORD')) {
      throw new Error('Senha incorreta para este PDF.');
    }
    if (res.code !== 0) {
      throw new Error(res.stderr.trim() || 'Falha ao processar PDF com pypdf.');
    }
    return { unlocked: true, wasEncrypted: res.stdout.includes('ENCRYPTED') };
  }

  /**
   * Unlocks a single PDF on-the-fly for integrated viewing (cached in temp)
   */
  public async getOrCreateUnlockedTempPdf(materialId: string, sourceFilePath: string, sourceType: 'local' | 'gdrive' | 'telegram', password: string): Promise<string> {
    const cacheDir = path.join(app?.getPath('temp') || os.tmpdir(), 'StudyStream_Unlocked');
    fs.mkdirSync(cacheDir, { recursive: true });
    const cachedFile = path.join(cacheDir, `${materialId}.pdf`);

    if (fs.existsSync(cachedFile) && fs.statSync(cachedFile).size > 0) {
      return cachedFile;
    }

    let localInput = sourceFilePath;
    let tempDownload = '';

    try {
      if (sourceType === 'gdrive' && !fs.existsSync(sourceFilePath)) {
        const settings = this.settingsRepo.getAll();
        tempDownload = path.join(cacheDir, `dl_${materialId}.pdf`);
        await this.rclone.copyFileTo(settings.rclonePath || 'rclone', sourceFilePath, tempDownload);
        localInput = tempDownload;
      } else if (sourceType === 'telegram' || sourceFilePath.startsWith('tg://')) {
        const match = sourceFilePath.match(/^tg:\/\/([^/]+)\/(\d+)$/);
        if (match) {
          tempDownload = path.join(cacheDir, `dl_${materialId}.pdf`);
          await this.telegram.downloadMessage(match[1], Number(match[2]), tempDownload, () => {});
          localInput = tempDownload;
        }
      }

      await this.unlockPdfFile(localInput, cachedFile, password);
      return cachedFile;
    } finally {
      if (tempDownload && fs.existsSync(tempDownload)) {
        try { fs.unlinkSync(tempDownload); } catch {}
      }
    }
  }

  /**
   * Batch unlocks all PDFs of a course, saving clean unlocked copies locally and linking them
   */
  public async unlockCoursePdfs(
    courseId: string,
    password: string,
    onProgress?: (p: { current: number; total: number; title: string }) => void
  ): Promise<{ total: number; unlockedCount: number; failedCount: number; outputDir: string; errors: string[] }> {
    const status = this.getStatus();
    if (!status.available) {
      throw new Error(status.message);
    }

    const course = this.coursesRepo.getById(courseId);
    if (!course) throw new Error('Curso não encontrado');

    this.coursesRepo.updateCourse(courseId, { pdf_password: password });

    const source = this.sourcesRepo.getById(course.source_id);
    const settings = this.settingsRepo.getAll();
    const defaultDir = settings.defaultDownloadPath || path.join(process.env.USERPROFILE || process.cwd(), 'Downloads', 'StudyStream');
    const safeCourse = course.title.replace(/[<>:"/\\|?*]/g, '_').slice(0, 100);
    const outputDir = path.join(defaultDir, safeCourse, 'PDFs_Sem_Senha');
    fs.mkdirSync(outputDir, { recursive: true });

    const pdfMaterials = this.db.all<{ id: string; title: string; file_path: string }>(
      `SELECT id, title, file_path FROM materials WHERE course_id = ? AND file_type = 'pdf'`,
      [courseId]
    );

    let unlockedCount = 0;
    let failedCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < pdfMaterials.length; i++) {
      const mat = pdfMaterials[i];
      if (onProgress) onProgress({ current: i + 1, total: pdfMaterials.length, title: mat.title });

      const safeTitle = mat.title.replace(/[<>:"/\\|?*]/g, '_');
      const finalName = safeTitle.toLowerCase().endsWith('.pdf') ? safeTitle : `${safeTitle}.pdf`;
      const destPath = path.join(outputDir, finalName);

      let inputPath = mat.file_path;
      let tempDl = '';

      try {
        if (!fs.existsSync(inputPath)) {
          tempDl = path.join(os.tmpdir(), `unlock_dl_${Date.now()}_${i}.pdf`);
          if (source?.source_type === 'telegram' || mat.file_path.startsWith('tg://')) {
            const match = mat.file_path.match(/^tg:\/\/([^/]+)\/(\d+)$/);
            if (!match) throw new Error('Caminho Telegram inválido');
            await this.telegram.downloadMessage(match[1], Number(match[2]), tempDl, () => {});
          } else {
            await this.rclone.copyFileTo(settings.rclonePath || 'rclone', mat.file_path, tempDl);
          }
          inputPath = tempDl;
        }

        await this.unlockPdfFile(inputPath, destPath, password);

        // Update material record to point to the unlocked local PDF
        this.db.run(`UPDATE materials SET file_path = ? WHERE id = ?`, [destPath, mat.id]);
        this.db.run(`UPDATE lessons SET local_path = ? WHERE course_id = ? AND original_path = ?`, [destPath, courseId, mat.file_path]);
        unlockedCount++;
      } catch (err: any) {
        failedCount++;
        errors.push(`${mat.title}: ${err?.message || 'Erro'}`);
        this.logger.error(`[PdfUnlock] Falha ao remover senha de "${mat.title}"`, err);
      } finally {
        if (tempDl && fs.existsSync(tempDl)) {
          try { fs.unlinkSync(tempDl); } catch {}
        }
      }
    }

    return {
      total: pdfMaterials.length,
      unlockedCount,
      failedCount,
      outputDir,
      errors
    };
  }
}

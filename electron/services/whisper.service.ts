import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import https from 'node:https';
import { spawn, spawnSync } from 'node:child_process';
import { app } from 'electron';
import { SettingsRepository } from '../database/repositories/settings.repo';
import { LessonsRepository } from '../database/repositories/lessons.repo';
import { CoursesRepository } from '../database/repositories/courses.repo';
import { SourcesRepository } from '../database/repositories/sources.repo';
import { TranscriptsRepository } from '../database/repositories/transcripts.repo';
import { RcloneService } from './rclone.service';
import { TelegramService } from './telegram.service';
import { AppLogger } from './app-logger';
import { WhisperStatus, TranscriptSegment, LessonTranscript } from '../types';

export class WhisperService {
  private static instance: WhisperService | null = null;
  private settingsRepo = new SettingsRepository();
  private lessonsRepo = new LessonsRepository();
  private coursesRepo = new CoursesRepository();
  private sourcesRepo = new SourcesRepository();
  private transcriptsRepo = new TranscriptsRepository();
  private rclone = RcloneService.getInstance();
  private telegram = TelegramService.getInstance();
  private logger = AppLogger.getInstance();

  private isValidRealBinary(p: string): boolean {
    if (!p || !path.isAbsolute(p) || !fs.existsSync(p)) return false;
    const lower = p.toLowerCase();
    if (lower.includes(`${path.sep}winget${path.sep}links${path.sep}`) || lower.includes(`${path.sep}windowsapps${path.sep}`)) {
      return false;
    }
    try {
      const st = fs.statSync(p);
      return st.isFile() && st.size > 0;
    } catch {
      return false;
    }
  }

  private constructor() {}

  public static getInstance(): WhisperService {
    if (!WhisperService.instance) {
      WhisperService.instance = new WhisperService();
    }
    return WhisperService.instance;
  }

  private findExeInDir(dir: string, targetNames: string[], maxDepth: number = 3): string | null {
    if (maxDepth < 0 || !fs.existsSync(dir)) return null;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isFile() && targetNames.includes(entry.name.toLowerCase())) {
          return full;
        }
        if (entry.isDirectory() && maxDepth > 0) {
          const nested = this.findExeInDir(full, targetNames, maxDepth - 1);
          if (nested) return nested;
        }
      }
    } catch {
      // ignore permission errors
    }
    return null;
  }

  private resolveBinary(candidates: string[]): string | null {
    for (const c of candidates) {
      if (!c) continue;
      const clean = c.trim().replace(/^["']|["']$/g, '');
      if (this.isValidRealBinary(clean)) {
        return clean;
      }
    }

    const pathEnv = process.env.PATH || '';
    const dirs = pathEnv.split(path.delimiter).filter(Boolean);
    for (const name of candidates) {
      if (path.isAbsolute(name)) continue;
      const exts = process.platform === 'win32' && !name.endsWith('.exe') ? ['.exe', '.cmd', '.bat', ''] : [''];
      for (const dir of dirs) {
        for (const ext of exts) {
          const full = path.join(dir, `${name}${ext}`);
          if (this.isValidRealBinary(full)) {
            return full;
          }
        }
      }
    }

    if (process.platform === 'win32') {
      const localAppData = process.env.LOCALAPPDATA || '';
      const userProfile = process.env.USERPROFILE || '';
      const extraDirs = [
        path.join(userProfile, 'scoop', 'shims'),
        'C:\\ProgramData\\chocolatey\\bin'
      ];
      for (const dir of extraDirs) {
        for (const name of candidates) {
          if (path.isAbsolute(name)) continue;
          const full = path.join(dir, name.endsWith('.exe') ? name : `${name}.exe`);
          if (fs.existsSync(full)) return full;
        }
      }

      // Scan WinGet Packages directly (avoids 0-byte WinGet\Links reparse points that cause spawn UNKNOWN)
      const wingetPackages = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
      const exeNames = candidates
        .filter((n) => !path.isAbsolute(n))
        .map((n) => (n.toLowerCase().endsWith('.exe') ? n.toLowerCase() : `${n.toLowerCase()}.exe`));
      if (fs.existsSync(wingetPackages) && exeNames.length > 0) {
        try {
          for (const pkg of fs.readdirSync(wingetPackages, { withFileTypes: true })) {
            if (!pkg.isDirectory()) continue;
            const pLower = pkg.name.toLowerCase();
            if (exeNames.some((e) => pLower.includes(e.replace('.exe', '').split('-')[0]))) {
              const found = this.findExeInDir(path.join(wingetPackages, pkg.name), exeNames, 3);
              if (found) return found;
            }
          }
        } catch {
          // ignore
        }
      }

      // Scan Python Scripts folders
      const pyBase = path.join(localAppData, 'Programs', 'Python');
      if (fs.existsSync(pyBase)) {
        try {
          for (const pyDir of fs.readdirSync(pyBase, { withFileTypes: true })) {
            if (!pyDir.isDirectory()) continue;
            const scriptsDir = path.join(pyBase, pyDir.name, 'Scripts');
            for (const exe of exeNames) {
              const full = path.join(scriptsDir, exe);
              if (fs.existsSync(full)) return full;
            }
          }
        } catch {
          // ignore
        }
      }
    }

    return null;
  }

  public getStatus(): WhisperStatus {
    const settings = this.settingsRepo.getAll();
    const whisperCandidates = [
      settings.whisperPath || '',
      path.join(process.cwd(), 'tools', 'whisper', 'whisper-cli.exe'),
      path.join(process.cwd(), 'tools', 'whisper', 'main.exe'),
      'whisper-cli',
      'whisper',
      'faster-whisper'
    ].filter(Boolean);

    const ffmpegCandidates = [
      path.join(process.cwd(), 'tools', 'ffmpeg', 'ffmpeg.exe'),
      'ffmpeg'
    ];

    let whisperBin = this.resolveBinary(whisperCandidates);
    if (!whisperBin) {
      const pyBin = this.resolveBinary(['python', 'python3']);
      if (pyBin) {
        try {
          const chk = spawnSync(pyBin, ['-c', 'import whisper'], { windowsHide: true, timeout: 5000 });
          if (chk.status === 0) {
            whisperBin = `${pyBin}::module`;
          }
        } catch {
          // ignore
        }
      }
    }
    const ffmpegBin = this.resolveBinary(ffmpegCandidates);

    const whisperInstalled = Boolean(whisperBin);
    const ffmpegInstalled = Boolean(ffmpegBin);

    let message = 'Pronto para transcrever aulas localmente.';
    if (!whisperInstalled && !ffmpegInstalled) {
      message = 'Instale Whisper (whisper.cpp ou openai-whisper) e FFmpeg no PATH para habilitar transcrição local.';
    } else if (!whisperInstalled) {
      message = 'FFmpeg detectado, mas o executável do Whisper não foi encontrado (configure em Configurações).';
    } else if (!ffmpegInstalled) {
      message = 'Whisper detectado, mas o FFmpeg não foi encontrado no sistema.';
    }

    return {
      available: whisperInstalled && ffmpegInstalled,
      whisperInstalled,
      ffmpegInstalled,
      whisperPath: whisperBin || undefined,
      ffmpegPath: ffmpegBin || undefined,
      message
    };
  }

  private runProcess(
    bin: string,
    args: string[],
    extraEnv?: Record<string, string>
  ): Promise<{ code: number; stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      const needsShell = process.platform === 'win32' && (bin.toLowerCase().endsWith('.cmd') || bin.toLowerCase().endsWith('.bat'));
      const child = spawn(bin, args, {
        windowsHide: true,
        shell: needsShell,
        env: extraEnv ? { ...process.env, ...extraEnv } : process.env
      });
      let stdout = '';
      let stderr = '';
      child.stdout?.on('data', (d) => (stdout += d.toString()));
      child.stderr?.on('data', (d) => (stderr += d.toString()));
      child.on('error', (err) => reject(new Error(`Falha ao executar "${bin}": ${err.message}`)));
      child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
    });
  }

  public parseVttToSegments(vtt: string): { segments: TranscriptSegment[]; plainText: string } {
    const lines = vtt.replace(/\r\n/g, '\n').split('\n');
    const segments: TranscriptSegment[] = [];

    const parseTs = (ts: string): number => {
      const parts = ts.trim().replace(',', '.').split(':');
      if (parts.length === 3) {
        return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + parseFloat(parts[2]);
      }
      if (parts.length === 2) {
        return Number(parts[0]) * 60 + parseFloat(parts[1]);
      }
      return 0;
    };

    let i = 0;
    while (i < lines.length) {
      const line = lines[i].trim();
      if (line.includes('-->')) {
        const [startStr, endStr] = line.split('-->');
        const start = parseTs(startStr);
        const end = parseTs((endStr || '').trim().split(' ')[0]);
        i++;
        const textLines: string[] = [];
        while (i < lines.length && lines[i].trim() !== '') {
          textLines.push(lines[i].trim());
          i++;
        }
        const text = textLines.join(' ').trim();
        if (text) {
          segments.push({ start, end, text });
        }
      }
      i++;
    }

    return {
      segments,
      plainText: segments.map((s) => s.text).join(' ')
    };
  }

  public async transcribeLesson(
    lessonId: string,
    onStage?: (stage: string) => void
  ): Promise<LessonTranscript> {
    const status = this.getStatus();
    if (!status.available || !status.whisperPath || !status.ffmpegPath) {
      throw new Error(status.message);
    }

    const lesson = this.lessonsRepo.getById(lessonId);
    if (!lesson) throw new Error('Aula não encontrada');

    const course = this.coursesRepo.getById(lesson.course_id);
    if (!course) throw new Error('Curso não encontrado');

    const source = this.sourcesRepo.getById(course.source_id);
    if (!source) throw new Error('Origem não encontrada');

    const settings = this.settingsRepo.getAll();
    const tmpDir = path.join(os.tmpdir(), `studystream_whisper_${Date.now()}`);
    fs.mkdirSync(tmpDir, { recursive: true });

    let inputMediaPath = lesson.local_path && fs.existsSync(lesson.local_path) ? lesson.local_path : '';
    const wavPath = path.join(tmpDir, 'audio_16k.wav');
    const outPrefix = path.join(tmpDir, 'transcript');

    try {
      this.logger.info('[Whisper] Iniciando transcrição', {
        lessonId,
        whisperPath: status.whisperPath,
        ffmpegPath: status.ffmpegPath
      });

      if (!inputMediaPath && source.source_type === 'gdrive' && lesson.remote_path) {
        onStage?.('Baixando vídeo do Google Drive...');
        const rclonePath = settings.rclonePath || 'rclone';
        const tempVideo = path.join(tmpDir, path.basename(lesson.remote_path) || 'lesson.mp4');
        await this.rclone.copyFileTo(rclonePath, lesson.remote_path, tempVideo);
        inputMediaPath = tempVideo;
      } else if (!inputMediaPath && (source.source_type === 'telegram' || lesson.remote_path?.startsWith('tg://')) && lesson.remote_path) {
        const match = lesson.remote_path.match(/^tg:\/\/([^/]+)\/(\d+)$/);
        if (match) {
          onStage?.('Baixando vídeo do Telegram...');
          const tempVideo = path.join(tmpDir, 'lesson_tg.mp4');
          await this.telegram.downloadMessage(match[1], Number(match[2]), tempVideo, (pct) => {
            onStage?.(`Baixando vídeo (${pct}%)...`);
          });
          inputMediaPath = tempVideo;
        }
      }

      if (!inputMediaPath || !fs.existsSync(inputMediaPath)) {
        throw new Error('Arquivo de vídeo não acessível localmente ou via Rclone.');
      }

      const ffmpegDir = path.dirname(status.ffmpegPath);
      const extraEnv = {
        PATH: `${ffmpegDir}${path.delimiter}${process.env.PATH || ''}`,
        PYTHONIOENCODING: 'utf-8'
      };

      // 1. Extract 16kHz mono WAV using FFmpeg
      onStage?.('Extraindo áudio (FFmpeg)...');
      const ffRes = await this.runProcess(
        status.ffmpegPath,
        ['-y', '-i', inputMediaPath, '-vn', '-acodec', 'pcm_s16le', '-ar', '16000', '-ac', '1', wavPath],
        extraEnv
      );
      if (ffRes.code !== 0 || !fs.existsSync(wavPath)) {
        throw new Error(`FFmpeg falhou ao extrair áudio: ${ffRes.stderr.slice(-300)}`);
      }

      // 2. Run Whisper (supports whisper.cpp CLI or python openai-whisper CLI)
      onStage?.('Transcrevendo com Whisper...');
      const isWhisperCpp = path.basename(status.whisperPath).toLowerCase().includes('whisper-cli') ||
        path.basename(status.whisperPath).toLowerCase().includes('main');

      if (isWhisperCpp) {
        const defaultModel = path.join(app?.getPath('userData') || os.tmpdir(), 'whisper-models', 'ggml-base.bin');
        const modelPath = settings.whisperModelPath || (fs.existsSync(defaultModel) ? defaultModel : '');
        if (!modelPath || !fs.existsSync(modelPath)) {
          throw new Error('Configure ou baixe o modelo GGML do Whisper (ggml-base.bin) em Configurações.');
        }
        const wRes = await this.runProcess(
          status.whisperPath,
          ['-m', modelPath, '-f', wavPath, '-l', 'pt', '-ovtt', '-of', outPrefix],
          extraEnv
        );
        if (wRes.code !== 0) {
          throw new Error(`Whisper.cpp falhou: ${wRes.stderr.slice(-300)}`);
        }
      } else if (status.whisperPath.endsWith('::module')) {
        const pyExe = status.whisperPath.slice(0, -'::module'.length);
        const wRes = await this.runProcess(
          pyExe,
          [
            '-m', 'whisper',
            wavPath,
            '--language', 'Portuguese',
            '--model', 'base',
            '--fp16', 'False',
            '--output_format', 'vtt',
            '--output_dir', tmpDir
          ],
          extraEnv
        );
        if (wRes.code !== 0) {
          throw new Error(`Python Whisper falhou: ${wRes.stderr.slice(-300)}`);
        }
      } else {
        const wRes = await this.runProcess(
          status.whisperPath,
          [
            wavPath,
            '--language', 'Portuguese',
            '--model', 'base',
            '--fp16', 'False',
            '--output_format', 'vtt',
            '--output_dir', tmpDir
          ],
          extraEnv
        );
        if (wRes.code !== 0) {
          throw new Error(`Whisper CLI falhou: ${wRes.stderr.slice(-300)}`);
        }
      }

      const expectedVtt = isWhisperCpp ? `${outPrefix}.vtt` : path.join(tmpDir, 'audio_16k.vtt');
      if (!fs.existsSync(expectedVtt)) {
        throw new Error('Arquivo de legenda .vtt não foi gerado pelo Whisper.');
      }

      const vttContent = fs.readFileSync(expectedVtt, 'utf-8');
      const { segments, plainText } = this.parseVttToSegments(vttContent);

      return this.transcriptsRepo.upsert({
        lessonId,
        courseId: course.id,
        language: 'pt',
        vttContent,
        plainText,
        segmentsJson: JSON.stringify(segments),
        modelName: isWhisperCpp ? path.basename(settings.whisperModelPath || 'whisper.cpp') : 'whisper-base'
      });
    } catch (err: any) {
      this.logger.error(`[Whisper] Falha ao transcrever aula ${lessonId}`, err);
      throw err;
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup
      }
    }
  }

  public async downloadBaseModel(): Promise<{ success: boolean; modelPath?: string; error?: string }> {
    const modelsDir = path.join(app?.getPath('userData') || path.join(os.homedir(), '.studystream'), 'whisper-models');
    fs.mkdirSync(modelsDir, { recursive: true });
    const destPath = path.join(modelsDir, 'ggml-base.bin');

    if (fs.existsSync(destPath) && fs.statSync(destPath).size > 50 * 1024 * 1024) {
      this.settingsRepo.set('whisperModelPath', destPath);
      return { success: true, modelPath: destPath };
    }

    const url = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin';
    const tempPath = `${destPath}.tmp`;

    const downloadWithRedirects = (targetUrl: string, redirectsLeft = 5): Promise<void> =>
      new Promise((resolve, reject) => {
        https
          .get(targetUrl, (res) => {
            if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
              res.resume();
              downloadWithRedirects(res.headers.location, redirectsLeft - 1).then(resolve, reject);
              return;
            }
            if (res.statusCode !== 200) {
              reject(new Error(`Falha ao baixar modelo (HTTP ${res.statusCode})`));
              return;
            }
            const file = fs.createWriteStream(tempPath);
            res.pipe(file);
            file.on('finish', () => {
              file.close(() => {
                fs.renameSync(tempPath, destPath);
                resolve();
              });
            });
            file.on('error', (err) => {
              try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch {}
              reject(err);
            });
          })
          .on('error', reject);
      });

    try {
      await downloadWithRedirects(url);
      this.settingsRepo.set('whisperModelPath', destPath);
      return { success: true, modelPath: destPath };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao baixar modelo Whisper' };
    }
  }

  public async installFfmpegViaWinget(): Promise<{ success: boolean; message: string }> {
    if (process.platform !== 'win32') {
      return { success: false, message: 'Instalação assistida via WinGet disponível apenas no Windows.' };
    }
    try {
      const res = await this.runProcess('winget', [
        'install', '--id', 'Gyan.FFmpeg', '-e',
        '--accept-package-agreements', '--accept-source-agreements'
      ]);
      if (res.code === 0) {
        return { success: true, message: 'FFmpeg instalado com sucesso via WinGet! Reinicie o app para atualizar o PATH.' };
      }
      return { success: false, message: res.stderr.trim() || res.stdout.trim() || `WinGet retornou código ${res.code}` };
    } catch (err: any) {
      return { success: false, message: err?.message || 'WinGet não encontrado no sistema.' };
    }
  }

  public async installWhisperViaPip(): Promise<{ success: boolean; message: string }> {
    const pyCmd = this.resolveBinary(['python', 'python3']) || 'python';
    try {
      const res = await this.runProcess(pyCmd, ['-m', 'pip', 'install', '-U', 'openai-whisper']);
      if (res.code === 0) {
        return { success: true, message: 'openai-whisper instalado via pip! Clique em Verificar novamente.' };
      }
      return { success: false, message: res.stderr.slice(-300) || `pip retornou código ${res.code}` };
    } catch (err: any) {
      this.logger.error('[Whisper] Falha ao instalar openai-whisper via pip', err);
      return { success: false, message: err?.message || 'Python/pip não encontrado no sistema.' };
    }
  }

  public async transcribeModule(
    moduleId: string,
    onProgress?: (p: { current: number; total: number; title: string }) => void
  ): Promise<{ total: number; transcribed: number; skipped: number; failed: number }> {
    const lessons = this.lessonsRepo.listByModule(moduleId);
    let transcribed = 0;
    let skipped = 0;
    let failed = 0;

    for (let i = 0; i < lessons.length; i++) {
      const lesson = lessons[i];
      if (onProgress) onProgress({ current: i + 1, total: lessons.length, title: lesson.title });
      const existing = this.transcriptsRepo.getByLesson(lesson.id);
      if (existing) {
        skipped++;
        continue;
      }
      try {
        await this.transcribeLesson(lesson.id);
        transcribed++;
      } catch (err: any) {
        failed++;
        this.logger.error(`[Whisper] Erro em lote na aula ${lesson.id}`, err);
      }
    }

    return { total: lessons.length, transcribed, skipped, failed };
  }
}

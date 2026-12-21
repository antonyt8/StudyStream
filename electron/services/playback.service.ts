import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { shell, app } from 'electron';
import { PathSecurity } from '../security/path-validation';
import { SourcesRepository } from '../database/repositories/sources.repo';
import { RcloneService } from './rclone.service';
import { TelegramService } from './telegram.service';
import { PdfUnlockService } from './pdf-unlock.service';
import { SettingsRepository } from '../database/repositories/settings.repo';
import { AppLogger } from './app-logger';

export function parsePlaybackRange(value: string | undefined, fileSize: number): { start: number; end: number } | null {
  if (!value) return null;
  const match = value.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return null;
  const suffix = !match[1] && Boolean(match[2]);
  const start = suffix ? Math.max(0, fileSize - Number(match[2])) : Number(match[1]);
  const end = suffix || !match[2] ? fileSize - 1 : Math.min(Number(match[2]), fileSize - 1);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= fileSize || start > end) {
    return null;
  }
  return { start, end };
}

export class PlaybackService {
  private static instance: PlaybackService | null = null;
  private localServer: http.Server | null = null;
  private localServerPort: number = 0;
  private playbackTokens = new Map<string, number>();
  private activePrefetches = new Map<string, http.ClientRequest>();
  private tgRangeCache = new Map<string, Buffer>();
  private tgRangeCacheBytes = 0;
  private readonly MAX_TG_CACHE_BYTES = 32 * 1024 * 1024;
  private sourcesRepo = new SourcesRepository();
  private settingsRepo = new SettingsRepository();
  private rcloneService = RcloneService.getInstance();
  private logger = AppLogger.getInstance();

  private constructor() {
    this.startLocalServer();
    process.on('exit', () => this.stop());
  }

  public static getInstance(): PlaybackService {
    if (!PlaybackService.instance) {
      PlaybackService.instance = new PlaybackService();
    }
    return PlaybackService.instance;
  }

  /**
   * Starts a secure loopback HTTP server with HTTP 206 Partial Content Range support for local files
   */
  private startLocalServer(): void {
    this.localServer = http.createServer(async (req, res) => {
      // Security headers
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Range, Authorization');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405);
        res.end('Method Not Allowed');
        return;
      }

      try {
        const parsedUrl = new URL(req.url || '/', `http://127.0.0.1:${this.localServerPort}`);
        const token = parsedUrl.searchParams.get('token');

        const expiresAt = token ? this.playbackTokens.get(token) : undefined;
        if (!token || !expiresAt || expiresAt < Date.now()) {
          if (token) this.playbackTokens.delete(token);
          res.writeHead(403);
          res.end('Forbidden: Invalid session token');
          return;
        }

        // Handle Telegram MTProto streaming route (/telegram?chatId=...&msgId=...&token=...)
        if (parsedUrl.pathname === '/telegram') {
          const chatId = parsedUrl.searchParams.get('chatId');
          const msgId = Number(parsedUrl.searchParams.get('msgId'));
          if (!chatId || !Number.isFinite(msgId) || msgId <= 0) {
            res.writeHead(400);
            res.end('Bad Request: Invalid Telegram parameters');
            return;
          }

          const tg = TelegramService.getInstance();
          const { size, mimeType } = await tg.getMediaEntry(chatId, msgId);
          if (!size) {
            res.writeHead(404);
            res.end('Telegram media size unavailable');
            return;
          }

          const range = req.headers.range;
          if (range) {
            const parsedRange = parsePlaybackRange(range, size);
            if (!parsedRange) {
              res.writeHead(416, { 'Content-Range': `bytes */${size}` });
              res.end();
              return;
            }
            const { start, end } = parsedRange;
            res.writeHead(206, {
              'Content-Range': `bytes ${start}-${end}/${size}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': end - start + 1,
              'Content-Type': mimeType || 'video/mp4',
              ...(mimeType === 'application/pdf' ? { 'Content-Disposition': 'inline' } : {})
            });
            if (req.method === 'HEAD') {
              res.end();
              return;
            }
            let aborted = false;
            req.on('aborted', () => { aborted = true; });
            res.on('close', () => { aborted = true; });
            const cacheKey = `${chatId}:${msgId}:${start}:${end}`;
            const cached = this.tgRangeCache.get(cacheKey);
            if (cached) {
              this.tgRangeCache.delete(cacheKey);
              this.tgRangeCache.set(cacheKey, cached);
              res.write(cached);
              if (!res.writableEnded) res.end();
              return;
            }
            const collected: Buffer[] = [];
            const shouldCache = end - start + 1 <= 2 * 1024 * 1024;
            for await (const chunk of tg.streamRange(chatId, msgId, start, end)) {
              if (aborted || res.destroyed) break;
              if (shouldCache) collected.push(chunk);
              res.write(chunk);
            }
            if (!aborted && shouldCache && collected.length > 0) {
              const buf = Buffer.concat(collected);
              while (this.tgRangeCacheBytes + buf.length > this.MAX_TG_CACHE_BYTES && this.tgRangeCache.size > 0) {
                const oldestKey = this.tgRangeCache.keys().next().value;
                if (!oldestKey) break;
                const old = this.tgRangeCache.get(oldestKey);
                this.tgRangeCache.delete(oldestKey);
                if (old) this.tgRangeCacheBytes -= old.length;
              }
              this.tgRangeCache.set(cacheKey, buf);
              this.tgRangeCacheBytes += buf.length;
            }
            if (!res.writableEnded) res.end();
            return;
          } else {
            res.writeHead(200, {
              'Content-Length': size,
              'Content-Type': mimeType || 'video/mp4',
              'Accept-Ranges': 'bytes',
              ...(mimeType === 'application/pdf' ? { 'Content-Disposition': 'inline' } : {})
            });
            if (req.method === 'HEAD') {
              res.end();
              return;
            }
            let aborted = false;
            req.on('aborted', () => { aborted = true; });
            res.on('close', () => { aborted = true; });
            for await (const chunk of tg.streamRange(chatId, msgId, 0, size - 1)) {
              if (aborted || res.destroyed) break;
              res.write(chunk);
            }
            if (!res.writableEnded) res.end();
            return;
          }
        }

        const rawPath = parsedUrl.searchParams.get('file');
        if (!rawPath) {
          res.writeHead(400);
          res.end('Bad Request: Missing file parameter');
          return;
        }

        let decodedPath: string;
        try {
          decodedPath = decodeURIComponent(rawPath);
        } catch {
          res.writeHead(400);
          res.end('Bad Request: Invalid file path encoding');
          return;
        }

        // Security check: Verify file exists and belongs to configured library sources
        const sources = this.sourcesRepo.list();
        const allowedRoots = sources.filter(s => s.source_type === 'local').map(s => s.root_path);
        
        // Also allow default download folder and unlocked PDF cache folder
        const settings = this.settingsRepo.getAll();
        allowedRoots.push(
          settings.defaultDownloadPath ||
          path.join(process.env.USERPROFILE || process.cwd(), 'Downloads', 'StudyStream'),
          path.join(app?.getPath('temp') || os.tmpdir(), 'StudyStream_Unlocked')
        );

        if (!PathSecurity.isPathWithinRoots(decodedPath, allowedRoots)) {
          res.writeHead(403);
          res.end('Access Denied: File path outside authorized library sources');
          return;
        }

        if (!fs.existsSync(decodedPath)) {
          res.writeHead(404);
          res.end('File Not Found');
          return;
        }

        const stat = fs.statSync(decodedPath);
        if (!stat.isFile()) {
          res.writeHead(404);
          res.end('File Not Found');
          return;
        }
        if (stat.size === 0) {
          res.writeHead(409);
          res.end('File is empty or the download is incomplete');
          return;
        }
        const fileSize = stat.size;
        const range = req.headers.range;
        const entityTag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
        res.setHeader('ETag', entityTag);
        res.setHeader('Last-Modified', stat.mtime.toUTCString());
        if (req.headers['if-none-match'] === entityTag && !range) {
          res.writeHead(304);
          res.end();
          return;
        }

        const ext = path.extname(decodedPath).toLowerCase();

        // Subtitles support (.vtt and .srt on-the-fly conversion)
        if (ext === '.vtt') {
          res.writeHead(200, {
            'Content-Type': 'text/vtt; charset=utf-8',
            'Access-Control-Allow-Origin': '*'
          });
          fs.createReadStream(decodedPath).pipe(res);
          return;
        }

        if (ext === '.srt') {
          try {
            const srtContent = fs.readFileSync(decodedPath, 'utf-8');
            const vttContent = 'WEBVTT\n\n' + srtContent
              .replace(/\r\n|\r/g, '\n')
              .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
            res.writeHead(200, {
              'Content-Type': 'text/vtt; charset=utf-8',
              'Access-Control-Allow-Origin': '*'
            });
            res.end(vttContent);
            return;
          } catch (e: any) {
            res.writeHead(500);
            res.end(`Error parsing subtitle: ${e.message}`);
            return;
          }
        }

        let mime = 'video/mp4';
        if (ext === '.webm') mime = 'video/webm';
        else if (ext === '.mkv') mime = 'video/x-matroska';
        else if (ext === '.mov') mime = 'video/quicktime';
        else if (ext === '.avi') mime = 'video/x-msvideo';
        else if (ext === '.pdf') {
          mime = 'application/pdf';
          res.setHeader('Content-Disposition', 'inline');
        }

        if (range) {
          // Parse Range: bytes=start-end
          const parsedRange = parsePlaybackRange(range, fileSize);
          if (!parsedRange) {
            res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
            res.end();
            return;
          }

          const { start, end } = parsedRange;

          if (req.socket) req.socket.setNoDelay(true);
          const chunksize = end - start + 1;
          const stream = fs.createReadStream(decodedPath, {
            start,
            end,
            highWaterMark: 2 * 1024 * 1024
          });

          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': chunksize,
            'Content-Type': mime,
            'Cache-Control': 'public, max-age=86400',
          });

          if (req.method === 'HEAD') {
            res.end();
          } else {
            const closeStream = () => stream.destroy();
            req.on('aborted', closeStream);
            res.on('close', closeStream);
            stream.on('error', (err) => {
              if (!res.headersSent) {
                res.writeHead(500);
              }
              res.destroy(err);
            });
            stream.pipe(res);
          }
        } else {
          // Full file stream
          if (req.socket) req.socket.setNoDelay(true);
          res.writeHead(200, {
            'Content-Length': fileSize,
            'Content-Type': mime,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'public, max-age=86400',
          });

          if (req.method === 'HEAD') {
            res.end();
          } else {
            const stream = fs.createReadStream(decodedPath, { highWaterMark: 2 * 1024 * 1024 });
            const closeStream = () => stream.destroy();
            req.on('aborted', closeStream);
            res.on('close', closeStream);
            stream.on('error', (err) => {
              if (!res.headersSent) {
                res.writeHead(500);
              }
              res.destroy(err);
            });
            stream.pipe(res);
          }
        }
      } catch (err: any) {
        res.writeHead(500);
        res.end(`Internal Server Error: ${err.message}`);
      }
    });

    this.localServer.listen(0, '127.0.0.1', () => {
      const addr = this.localServer?.address();
      if (addr && typeof addr !== 'string') {
        this.localServerPort = addr.port;
      }
    });
  }

  /**
   * Generates a streaming URL for a given lesson
   */
  public async getPlaybackUrl(params: {
    sourceType: 'local' | 'gdrive' | 'telegram';
    localPath?: string;
    remotePath?: string;
    sourceRoot: string;
    remoteName?: string;
  }): Promise<{ url: string; subtitles?: Array<{ label: string; src: string; srclang: string }>; error?: string }> {
    try {
      let subtitles: Array<{ label: string; src: string; srclang: string }> = [];

      // 1. If local path exists, prioritize local playback
      if (params.localPath && fs.existsSync(params.localPath)) {
        const encoded = encodeURIComponent(params.localPath);
        const token = crypto.randomBytes(24).toString('hex');
        this.playbackTokens.set(token, Date.now() + 30 * 60 * 1000);
        this.prunePlaybackTokens();

        // Discover matching subtitle files (.srt, .vtt)
        try {
          const dir = path.dirname(params.localPath);
          const baseName = path.basename(params.localPath, path.extname(params.localPath)).toLowerCase();
          const candidateDirs = [dir, path.join(dir, 'subs'), path.join(dir, 'subtitles')];

          for (const cDir of candidateDirs) {
            if (fs.existsSync(cDir)) {
              const files = fs.readdirSync(cDir);
              for (const f of files) {
                const fLower = f.toLowerCase();
                if (fLower.endsWith('.srt') || fLower.endsWith('.vtt')) {
                  const fBase = f.slice(0, f.lastIndexOf('.')).toLowerCase();
                  if (fBase.includes(baseName) || baseName.includes(fBase) || files.filter(x => x.toLowerCase().endsWith('.mp4')).length <= 1) {
                    const subPath = path.join(cDir, f);
                    const encodedSub = encodeURIComponent(subPath);
                    const isEn = fLower.includes('en') || fLower.includes('eng');
                    const isEs = fLower.includes('es') || fLower.includes('esp');
                    const langLabel = isEn ? 'Inglês' : isEs ? 'Espanhol' : 'Português';
                    subtitles.push({
                      label: `${langLabel} (${f})`,
                      src: `http://127.0.0.1:${this.localServerPort}/sub?file=${encodedSub}&token=${token}`,
                      srclang: isEn ? 'en' : isEs ? 'es' : 'pt'
                    });
                  }
                }
              }
            }
          }
        } catch (subErr: any) {
          this.logger.warn('Subtitle scan notice', { error: subErr?.message || String(subErr) });
        }

        return {
          url: `http://127.0.0.1:${this.localServerPort}/video?file=${encoded}&token=${token}`,
          subtitles
        };
      }

      // 2. If it's a Telegram source (tg://<chatId>/<msgId>)
      if ((params.sourceType === 'telegram' || params.remotePath?.startsWith('tg://')) && params.remotePath) {
        const match = params.remotePath.match(/^tg:\/\/([^/]+)\/(\d+)$/);
        if (!match) {
          return { url: '', error: 'Identificador de mensagem Telegram inválido' };
        }
        const [, chatId, msgId] = match;
        const token = crypto.randomBytes(24).toString('hex');
        this.playbackTokens.set(token, Date.now() + 60 * 60 * 1000);
        this.prunePlaybackTokens();
        return {
          url: `http://127.0.0.1:${this.localServerPort}/telegram?chatId=${encodeURIComponent(chatId)}&msgId=${msgId}&token=${token}`,
          subtitles
        };
      }

      // 3. If it's a remote Google Drive source
      if (params.sourceType === 'gdrive' && params.remotePath) {
        const settings = this.settingsRepo.getAll();
        const rclonePath = settings.rclonePath || 'rclone';

        // Start rclone serve http on the remote root with configured VFS cache options
        const remoteRoot = params.sourceRoot; // e.g. "gdrive:Cursos"
        const serverInfo = await this.rcloneService.startHttpServer(rclonePath, remoteRoot, {
          vfsCacheMode: settings.rcloneVfsCacheMode,
          vfsCacheMaxSize: settings.rcloneVfsCacheMaxSize,
          vfsCacheMaxAge: settings.rcloneVfsCacheMaxAge,
          vfsReadChunkSize: settings.rcloneVfsReadChunkSize,
          vfsReadChunkStreams: settings.rcloneBufferChunkStreams,
          dirCacheTime: settings.rcloneDirCacheTime,
          bandwidthLimit: settings.rcloneBandwidthLimit
        });

        // Compute relative path from remoteRoot
        let relative = params.remotePath;
        if (relative.startsWith(remoteRoot)) {
          relative = relative.substring(remoteRoot.length);
        }
        if (relative.startsWith('/') || relative.startsWith('\\')) {
          relative = relative.substring(1);
        }

        // Encode URI path components safely
        const encodedPath = relative.split(/[/\\]/).map(segment => encodeURIComponent(segment)).join('/');
        const fullUrl = `${serverInfo.url}/${encodedPath}`;

        return { url: fullUrl, subtitles };
      }

      return { url: '', error: 'Arquivo não encontrado nem localmente nem remotamente' };
    } catch (err: any) {
      return { url: '', error: err.message };
    }
  }

  /**
   * Generates a streaming/viewable URL for a course material (PDF, etc.)
   */
  public async getMaterialUrl(params: {
    materialId?: string;
    sourceType: 'local' | 'gdrive' | 'telegram';
    filePath: string;
    sourceRoot: string;
    pdfPassword?: string;
  }): Promise<{ url: string; error?: string }> {
    try {
      // If course has a PDF password and unlock engine is available, serve decrypted temp PDF
      if (params.pdfPassword && params.materialId) {
        const unlockSvc = PdfUnlockService.getInstance();
        if (unlockSvc.getStatus().available) {
          try {
            const unlockedPath = await unlockSvc.getOrCreateUnlockedTempPdf(
              params.materialId,
              params.filePath,
              params.sourceType,
              params.pdfPassword
            );
            const encoded = encodeURIComponent(unlockedPath);
            const token = crypto.randomBytes(24).toString('hex');
            this.playbackTokens.set(token, Date.now() + 60 * 60 * 1000);
            this.prunePlaybackTokens();
            return {
              url: `http://127.0.0.1:${this.localServerPort}/material?file=${encoded}&token=${token}`
            };
          } catch (unlockErr: any) {
            this.logger.warn('On-the-fly PDF unlock notice', { error: unlockErr?.message || String(unlockErr) });
          }
        }
      }

      if ((params.sourceType === 'telegram' || params.filePath.startsWith('tg://'))) {
        const match = params.filePath.match(/^tg:\/\/([^/]+)\/(\d+)$/);
        if (!match) return { url: '', error: 'Caminho Telegram inválido' };
        const [, chatId, msgId] = match;
        const token = crypto.randomBytes(24).toString('hex');
        this.playbackTokens.set(token, Date.now() + 60 * 60 * 1000);
        this.prunePlaybackTokens();
        return {
          url: `http://127.0.0.1:${this.localServerPort}/telegram?chatId=${encodeURIComponent(chatId)}&msgId=${msgId}&token=${token}`
        };
      }
      if (params.sourceType === 'local' || (!params.filePath.includes(':') && fs.existsSync(params.filePath))) {
        if (!fs.existsSync(params.filePath)) {
          return { url: '', error: 'Arquivo PDF não encontrado no disco local' };
        }
        const encoded = encodeURIComponent(params.filePath);
        const token = crypto.randomBytes(24).toString('hex');
        this.playbackTokens.set(token, Date.now() + 60 * 60 * 1000);
        this.prunePlaybackTokens();
        return {
          url: `http://127.0.0.1:${this.localServerPort}/material?file=${encoded}&token=${token}`
        };
      }

      if (params.sourceType === 'gdrive' && params.filePath) {
        const settings = this.settingsRepo.getAll();
        const rclonePath = settings.rclonePath || 'rclone';
        const remoteRoot = params.sourceRoot;
        const serverInfo = await this.rcloneService.startHttpServer(rclonePath, remoteRoot, {
          vfsCacheMode: settings.rcloneVfsCacheMode,
          vfsCacheMaxSize: settings.rcloneVfsCacheMaxSize,
          vfsCacheMaxAge: settings.rcloneVfsCacheMaxAge,
          vfsReadChunkSize: settings.rcloneVfsReadChunkSize,
          vfsReadChunkStreams: settings.rcloneBufferChunkStreams,
          dirCacheTime: settings.rcloneDirCacheTime,
          bandwidthLimit: settings.rcloneBandwidthLimit
        });

        let relative = params.filePath;
        if (relative.startsWith(remoteRoot)) {
          relative = relative.substring(remoteRoot.length);
        }
        if (relative.startsWith('/') || relative.startsWith('\\')) {
          relative = relative.substring(1);
        }

        const encodedPath = relative.split(/[/\\]/).map(segment => encodeURIComponent(segment)).join('/');
        return { url: `${serverInfo.url}/${encodedPath}` };
      }

      return { url: '', error: 'Material indisponível para visualização integrada' };
    } catch (err: any) {
      return { url: '', error: err.message };
    }
  }

  /**
   * Silently prefetches initial bytes of a video URL into local cache in the background
   */
  public prefetchChunk(url: string, bytesToFetch: number = 16 * 1024 * 1024): void {
    try {
      if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) return;
      const prefetchKey = `${url}|${bytesToFetch}`;
      if (this.activePrefetches.has(prefetchKey)) return;

      const parsed = new URL(url);
      const isHttps = parsed.protocol === 'https:';
      const client = isHttps ? https : http;

      const options = {
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: parsed.pathname + parsed.search,
        method: 'GET',
        headers: {
          Range: `bytes=0-${bytesToFetch - 1}`,
          'User-Agent': 'StudyStream-Prefetch/1.0'
        }
      };

      const req = client.request(options, (res) => {
        // Drain incoming stream into void to populate Rclone VFS cache
        res.on('data', () => {});
        res.on('end', () => {
          this.activePrefetches.delete(prefetchKey);
        });
        res.on('close', () => {
          this.activePrefetches.delete(prefetchKey);
        });
      });

      this.activePrefetches.set(prefetchKey, req);
      req.on('error', () => {
        this.activePrefetches.delete(prefetchKey);
      });
      req.setTimeout(25000, () => req.destroy());
      req.end();
    } catch {
      // Ignore background errors
    }
  }

  /**
   * Opens the given stream URL or local video in VLC, MPV, PotPlayer or system default video player
   */
  public async openInExternalPlayer(
    url: string,
    localPath?: string,
    title?: string
  ): Promise<{ success: boolean; player?: string; error?: string }> {
    try {
      const target = localPath && fs.existsSync(localPath) ? localPath : url;
      if (!target) {
        return { success: false, error: 'Caminho ou URL do vídeo indisponível' };
      }

      // Check common VLC locations on Windows
      const vlcPaths = [
        'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe',
        'C:\\Program Files (x86)\\VideoLAN\\VLC\\vlc.exe'
      ];
      for (const vPath of vlcPaths) {
        if (fs.existsSync(vPath)) {
          const args = [target, '--play-and-exit'];
          if (title) args.push('--meta-title', title);
          spawn(vPath, args, { detached: true, stdio: 'ignore' }).unref();
          return { success: true, player: 'VLC Media Player' };
        }
      }

      // Check MPV location on Windows
      const mpvPaths = [
        'C:\\Program Files\\mpv\\mpv.exe',
        'C:\\Program Files (x86)\\mpv\\mpv.exe'
      ];
      for (const mPath of mpvPaths) {
        if (fs.existsSync(mPath)) {
          const args = [target];
          if (title) args.push(`--title=${title}`);
          spawn(mPath, args, { detached: true, stdio: 'ignore' }).unref();
          return { success: true, player: 'MPV Player' };
        }
      }

      // Check PotPlayer on Windows
      const potPaths = [
        'C:\\Program Files\\DAUM\\PotPlayer\\PotPlayer64.exe',
        'C:\\Program Files (x86)\\DAUM\\PotPlayer\\PotPlayer.exe'
      ];
      for (const pPath of potPaths) {
        if (fs.existsSync(pPath)) {
          spawn(pPath, [target], { detached: true, stdio: 'ignore' }).unref();
          return { success: true, player: 'PotPlayer' };
        }
      }

      // Fallback: If local file, open with Windows default registered app
      if (localPath && fs.existsSync(localPath)) {
        await shell.openPath(localPath);
        return { success: true, player: 'Reprodutor Padrão do Windows' };
      }

      // Fallback for remote URL: open via default system handler
      await shell.openExternal(url);
      return { success: true, player: 'Navegador / Reprodutor do Sistema' };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public stop(): void {
    this.playbackTokens.clear();
    for (const request of this.activePrefetches.values()) {
      request.destroy();
    }
    this.activePrefetches.clear();
    if (this.localServer) {
      this.localServer.close();
      this.localServer = null;
    }
    this.rcloneService.stopHttpServer();
  }

  private prunePlaybackTokens(): void {
    const now = Date.now();
    for (const [token, expiresAt] of this.playbackTokens) {
      if (expiresAt < now) this.playbackTokens.delete(token);
    }
  }
}

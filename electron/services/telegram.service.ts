import fs from 'node:fs';
import path from 'node:path';
import { TelegramClient, Api } from 'telegram';
import { StringSession } from 'telegram/sessions';
import bigInt from 'big-integer';
import { SettingsRepository } from '../database/repositories/settings.repo';
import { DatabaseService } from '../database/connection';
import { AppLogger } from './app-logger';
import { TelegramAuthStatus, TelegramDialogInfo } from '../types';

export interface TelegramMediaEntry {
  msgId: number;
  chatId: string;
  title: string;
  caption: string;
  topicTitle?: string;
  fileName: string;
  fileSize: number;
  durationSeconds: number;
  mimeType: string;
  isPdf: boolean;
  isVideo: boolean;
  remotePath: string; // tg://<chatId>/<msgId>
}

interface CachedTelegramMedia {
  msg: Api.Message;
  size: number;
  mimeType: string;
  cachedAt: number;
}

export class TelegramService {
  private static instance: TelegramService | null = null;
  private settingsRepo = new SettingsRepository();
  private client: TelegramClient | null = null;
  private pendingPhoneCodeHash: string | null = null;
  private pendingPhone: string | null = null;
  private pendingApiId: number | null = null;
  private pendingApiHash: string | null = null;
  private mediaCache = new Map<string, CachedTelegramMedia>();
  private uploadCancelled = false;
  private logger = AppLogger.getInstance();

  public cancelUpload(): void {
    this.uploadCancelled = true;
  }

  public isUploadCancelled(): boolean {
    return this.uploadCancelled;
  }

  public resetUploadCancel(): void {
    this.uploadCancelled = false;
  }

  private constructor() {}

  public static getInstance(): TelegramService {
    if (!TelegramService.instance) {
      TelegramService.instance = new TelegramService();
    }
    return TelegramService.instance;
  }

  private async getOrCreateClient(overrideApiId?: number, overrideApiHash?: string, overrideSession?: string): Promise<TelegramClient> {
    const settings = this.settingsRepo.getAll();
    const apiId = overrideApiId || Number(settings.telegramApiId || 0);
    const apiHash = (overrideApiHash || settings.telegramApiHash || '').trim();
    const sessionStr = overrideSession !== undefined ? overrideSession : (settings.telegramSession || '');

    if (!apiId || !apiHash) {
      throw new Error('Configure o API ID e API Hash do Telegram (obtidos em my.telegram.org).');
    }

    if (this.client && overrideApiId === undefined && overrideSession === undefined) {
      if (!this.client.connected) {
        await this.client.connect();
      }
      return this.client;
    }

    if (this.client) {
      try {
        await this.client.disconnect();
      } catch {
        // ignore
      }
      this.client = null;
    }

    const client = new TelegramClient(new StringSession(sessionStr), apiId, apiHash, {
      connectionRetries: 5
    });
    await client.connect();
    this.client = client;
    return client;
  }

  public async getAuthStatus(): Promise<TelegramAuthStatus> {
    const settings = this.settingsRepo.getAll();
    const apiId = Number(settings.telegramApiId || 0);
    const apiHash = (settings.telegramApiHash || '').trim();
    const session = (settings.telegramSession || '').trim();

    if (!apiId || !apiHash) {
      return { configured: false, connected: false, authorized: false };
    }

    if (!session) {
      return { configured: true, connected: false, authorized: false };
    }

    try {
      const client = await this.getOrCreateClient();
      const authorized = await client.isUserAuthorized();
      if (!authorized) {
        return { configured: true, connected: true, authorized: false };
      }
      const me = (await client.getMe()) as Api.User;
      return {
        configured: true,
        connected: true,
        authorized: true,
        user: {
          id: String(me.id),
          firstName: me.firstName,
          username: me.username,
          phone: me.phone
        }
      };
    } catch (err: any) {
      return {
        configured: true,
        connected: false,
        authorized: false,
        error: err?.message || 'Falha ao conectar no Telegram'
      };
    }
  }

  public async sendCode(apiId: number, apiHash: string, phoneNumber: string): Promise<{ success: boolean; error?: string }> {
    try {
      const cleanHash = apiHash.trim();
      const cleanPhone = phoneNumber.trim();
      const client = await this.getOrCreateClient(apiId, cleanHash, '');

      const res = await client.sendCode({ apiId, apiHash: cleanHash }, cleanPhone);
      this.pendingPhoneCodeHash = res.phoneCodeHash;
      this.pendingPhone = cleanPhone;
      this.pendingApiId = apiId;
      this.pendingApiHash = cleanHash;

      this.settingsRepo.updateMany({
        telegramApiId: String(apiId),
        telegramApiHash: cleanHash
      });

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Erro ao enviar código SMS/Telegram' };
    }
  }

  public async verifyCode(code: string, password2FA?: string): Promise<{ success: boolean; needsPassword?: boolean; error?: string }> {
    try {
      if (!this.client || !this.pendingPhone || !this.pendingPhoneCodeHash || !this.pendingApiId || !this.pendingApiHash) {
        return { success: false, error: 'Sessão de login expirada. Solicite o código novamente.' };
      }

      try {
        if (password2FA) {
          await this.client.signInWithPassword(
            { apiId: this.pendingApiId, apiHash: this.pendingApiHash },
            {
              password: async () => password2FA,
              onError: (err) => {
                throw err;
              }
            }
          );
        } else {
          await this.client.invoke(
            new Api.auth.SignIn({
              phoneNumber: this.pendingPhone,
              phoneCodeHash: this.pendingPhoneCodeHash,
              phoneCode: code.trim()
            })
          );
        }
      } catch (err: any) {
        const msg = String(err?.errorMessage || err?.message || '');
        if (msg.includes('SESSION_PASSWORD_NEEDED')) {
          return { success: false, needsPassword: true };
        }
        throw err;
      }

      const rawSession = (this.client.session as StringSession).save();
      const savedSession = typeof rawSession === 'string' ? rawSession : '';
      this.settingsRepo.updateMany({
        telegramApiId: String(this.pendingApiId),
        telegramApiHash: this.pendingApiHash,
        telegramSession: savedSession
      });
      DatabaseService.getInstance().saveImmediate();
      this.pendingPhoneCodeHash = null;
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Código inválido ou erro na autenticação' };
    }
  }

  public async logout(): Promise<void> {
    if (this.client) {
      try {
        await this.client.disconnect();
      } catch {
        // ignore
      }
      this.client = null;
    }
    this.settingsRepo.set('telegramSession', '');
  }

  public async listDialogs(): Promise<TelegramDialogInfo[]> {
    const client = await this.getOrCreateClient();
    if (!(await client.isUserAuthorized())) {
      throw new Error('Faça login no Telegram nas Configurações antes de listar canais.');
    }

    const dialogs = await client.getDialogs({ limit: 150 });
    const result: TelegramDialogInfo[] = [];

    for (const d of dialogs) {
      if (!d.id) continue;
      const type: 'channel' | 'group' | 'user' = d.isChannel ? 'channel' : d.isGroup ? 'group' : 'user';
      const entity = d.entity as any;
      result.push({
        id: String(d.id),
        title: d.title || entity?.firstName || `Chat ${d.id}`,
        username: entity?.username,
        type,
        participantsCount: entity?.participantsCount
      });
    }

    return result;
  }

  public async listChannelMedia(chatId: string, limit: number = 600): Promise<TelegramMediaEntry[]> {
    const client = await this.getOrCreateClient();
    const entity = await client.getEntity(chatId);
    const items: TelegramMediaEntry[] = [];

    // Resolve forum topics map if this supergroup has Forum Topics enabled
    const topicMap = new Map<number, string>();
    try {
      if (entity instanceof Api.Channel && entity.forum) {
        const topicsRes = await client.invoke(
          new Api.channels.GetForumTopics({
            channel: entity,
            offsetDate: 0,
            offsetId: 0,
            offsetTopic: 0,
            limit: 100
          })
        );
        for (const t of (topicsRes as any).topics || []) {
          if (t?.id && t?.title) {
            topicMap.set(Number(t.id), String(t.title));
          }
        }
      }
    } catch (err: any) {
      this.logger.warn('Forum topics lookup notice', { error: err?.message || String(err) });
    }

    for await (const msg of client.iterMessages(entity, { limit })) {
      if (!msg || !msg.media || !(msg.media instanceof Api.MessageMediaDocument)) continue;
      const doc = msg.media.document;
      if (!(doc instanceof Api.Document)) continue;

      const mimeType = doc.mimeType || 'application/octet-stream';
      let fileName = '';
      let durationSeconds = 0;

      for (const attr of doc.attributes || []) {
        if (attr instanceof Api.DocumentAttributeFilename) {
          fileName = attr.fileName;
        } else if (attr instanceof Api.DocumentAttributeVideo) {
          durationSeconds = Math.round(attr.duration || 0);
        }
      }

      const lowerName = fileName.toLowerCase();
      const isVideo = mimeType.startsWith('video/') || /\.(mp4|mkv|webm|mov|avi|m4v)$/i.test(lowerName);
      const isPdf = mimeType === 'application/pdf' || lowerName.endsWith('.pdf');

      if (!isVideo && !isPdf) continue;

      const caption = (msg.message || '').trim();
      const firstLine = caption.split('\n')[0]?.trim();
      const cleanName = fileName ? path.parse(fileName).name : `Aula ${msg.id}`;
      const title = firstLine && firstLine.length <= 140 ? firstLine : cleanName;

      const replyHeader = msg.replyTo as any;
      const topicId = Number(replyHeader?.replyToTopId || replyHeader?.replyToMsgId || 0);
      const topicTitle = topicId && topicMap.has(topicId) ? topicMap.get(topicId) : undefined;

      items.push({
        msgId: msg.id,
        chatId: String(chatId),
        title,
        caption,
        topicTitle,
        fileName: fileName || `${cleanName}${isPdf ? '.pdf' : '.mp4'}`,
        fileSize: Number(doc.size || 0),
        durationSeconds,
        mimeType: isPdf ? 'application/pdf' : mimeType,
        isPdf,
        isVideo,
        remotePath: `tg://${chatId}/${msg.id}`
      });
    }

    // Channel messages arrive newest-first; reverse so Aula 01 -> Aula N is chronological
    return items.reverse();
  }

  public async getMediaEntry(chatId: string, msgId: number): Promise<CachedTelegramMedia> {
    const key = `${chatId}:${msgId}`;
    const existing = this.mediaCache.get(key);
    if (existing && Date.now() - existing.cachedAt < 10 * 60 * 1000) {
      return existing;
    }

    const client = await this.getOrCreateClient();
    const entity = await client.getEntity(chatId);
    const msgs = await client.getMessages(entity, { ids: [msgId] });
    const msg = msgs?.[0];
    if (!msg || !(msg.media instanceof Api.MessageMediaDocument) || !(msg.media.document instanceof Api.Document)) {
      throw new Error('Mídia não encontrada nesta mensagem do Telegram');
    }

    const doc = msg.media.document;
    const entry: CachedTelegramMedia = {
      msg,
      size: Number(doc.size || 0),
      mimeType: doc.mimeType || 'video/mp4',
      cachedAt: Date.now()
    };
    this.mediaCache.set(key, entry);
    return entry;
  }

  public async *streamRange(chatId: string, msgId: number, start: number, end: number): AsyncGenerator<Buffer> {
    const client = await this.getOrCreateClient();
    const { msg } = await this.getMediaEntry(chatId, msgId);
    const bytesNeeded = end - start + 1;
    let bytesSent = 0;

    for await (const chunk of client.iterDownload({
      file: msg.media!,
      offset: bigInt(start),
      limit: bytesNeeded,
      requestSize: 512 * 1024
    })) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (bytesSent + buf.length > bytesNeeded) {
        yield buf.subarray(0, bytesNeeded - bytesSent);
        break;
      }
      bytesSent += buf.length;
      yield buf;
      if (bytesSent >= bytesNeeded) break;
    }
  }

  public async downloadMessage(
    chatId: string,
    msgId: number,
    localDestPath: string,
    onProgress: (percent: number, speedBps: number, downloaded: number, total: number) => void,
    abortSignal?: AbortSignal
  ): Promise<void> {
    const client = await this.getOrCreateClient();
    const { msg, size } = await this.getMediaEntry(chatId, msgId);

    fs.mkdirSync(path.dirname(localDestPath), { recursive: true });
    const writeStream = fs.createWriteStream(localDestPath);
    let downloaded = 0;
    const startedAt = Date.now();

    try {
      for await (const chunk of client.iterDownload({
        file: msg.media!,
        requestSize: 512 * 1024
      })) {
        if (abortSignal?.aborted) {
          throw new Error('Download cancelado/pausado');
        }
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        await new Promise<void>((resolve, reject) => {
          writeStream.write(buf, (err) => (err ? reject(err) : resolve()));
        });
        downloaded += buf.length;
        const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
        const speed = Math.round(downloaded / elapsedSec);
        const pct = size > 0 ? Math.min(100, Math.round((downloaded / size) * 100)) : 0;
        onProgress(pct, speed, downloaded, size);
      }
    } finally {
      writeStream.end();
    }
  }

  public async uploadFileToChannel(
    chatId: string,
    localFilePath: string,
    caption?: string,
    onProgress?: (percent: number) => void
  ): Promise<{ msgId: number }> {
    if (!fs.existsSync(localFilePath)) {
      throw new Error(`Arquivo não encontrado para envio: ${localFilePath}`);
    }
    const client = await this.getOrCreateClient();
    const entity = await client.getEntity(chatId);
    const sent = await client.sendFile(entity, {
      file: localFilePath,
      caption: caption || path.basename(localFilePath),
      supportsStreaming: true,
      progressCallback: (progress) => {
        if (onProgress) onProgress(Math.round(progress * 100));
      }
    });
    return { msgId: sent.id };
  }
}

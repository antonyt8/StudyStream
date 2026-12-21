import { app, BrowserWindow, shell, session } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseService } from './database/connection';
import { registerLibraryIpc } from './ipc/library.ipc';
import { registerCoursesIpc } from './ipc/courses.ipc';
import { registerPlaybackIpc } from './ipc/playback.ipc';
import { registerNotesAndBookmarksIpc } from './ipc/notes.ipc';
import { registerGoalsIpc } from './ipc/goals.ipc';
import { registerTasksAndListsIpc } from './ipc/tasks.ipc';
import { registerDownloadsIpc } from './ipc/downloads.ipc';
import { registerRcloneIpc } from './ipc/rclone.ipc';
import { registerSettingsIpc } from './ipc/settings.ipc';
import { registerExplorerIpc } from './ipc/explorer.ipc';
import { registerFlashcardsIpc } from './ipc/flashcards.ipc';
import { registerWhisperIpc } from './ipc/whisper.ipc';
import { registerTelegramIpc } from './ipc/telegram.ipc';
import { registerStudyCycleIpc } from './ipc/study-cycle.ipc';
import { PlaybackService } from './services/playback.service';
import { CloudBackupService } from './services/cloud-backup.service';
import { AppLogger } from './services/app-logger';

// Dirname resolution (works in both CJS and ESM builds)
const resolvedDirname = typeof __dirname !== 'undefined'
  ? __dirname
  : path.dirname(fileURLToPath(import.meta.url));
const logger = AppLogger.getInstance();

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
  logger.error('Uncaught exception', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
  logger.error('Unhandled promise rejection', reason);
});

// Hardware-accelerated video decoding & GPU rasterization switches
app.commandLine.appendSwitch('enable-accelerated-video-decode');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('enable-features', 'PlatformHEVCDecoderSupport');

let mainWindow: BrowserWindow | null = null;

async function createWindow() {
  const preloadCjs = path.join(resolvedDirname, 'preload.cjs');
  const preloadMjs = path.join(resolvedDirname, 'preload.mjs');
  const preloadJs = path.join(resolvedDirname, 'preload.js');
  const preloadPath = fs.existsSync(preloadCjs)
    ? preloadCjs
    : (fs.existsSync(preloadMjs) ? preloadMjs : preloadJs);

  console.log('Preload path resolved:', preloadPath, 'exists:', fs.existsSync(preloadPath));

  const iconCandidates = [
    path.join(resolvedDirname, '../assets/icon.ico'),
    path.join(process.resourcesPath || '', 'assets/icon.ico')
  ];
  const iconPath = iconCandidates.find((p) => p && fs.existsSync(p));

  mainWindow = new BrowserWindow({
    title: 'StudyStream Desktop',
    icon: iconPath,
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0a0d14',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: true,
      plugins: true
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // Fallback to guarantee window visibility
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
    }
  }, 1000);

  // Handle external links safely
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Register all IPC modules
  registerLibraryIpc(mainWindow);
  registerCoursesIpc(mainWindow);
  registerPlaybackIpc();
  registerNotesAndBookmarksIpc();
  registerGoalsIpc();
  registerTasksAndListsIpc();
  registerDownloadsIpc(mainWindow);
  registerRcloneIpc();
  registerSettingsIpc(mainWindow);
  registerExplorerIpc();
  registerFlashcardsIpc();
  registerWhisperIpc(mainWindow);
  registerTelegramIpc(mainWindow);
  registerStudyCycleIpc();

  // Load URL or File
  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    const indexPath = path.join(resolvedDirname, '../dist/index.html');
    mainWindow.loadFile(indexPath);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Single instance lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      await DatabaseService.getInstance().initialize();
    } catch (err) {
      console.error('Falha ao inicializar o banco de dados SQLite:', err);
    }

    try {
      PlaybackService.getInstance();
    } catch (err) {
      console.error('Falha ao inicializar serviço de playback:', err);
    }

    // Ensure loopback streaming servers (Rclone & PlaybackService) expose CORS headers for Web Audio API & Canvas
    session.defaultSession.webRequest.onHeadersReceived(
      { urls: ['http://127.0.0.1:*/*'] },
      (details, callback) => {
        const headers = { ...(details.responseHeaders || {}) };
        const hasCors = Object.keys(headers).some((k) => k.toLowerCase() === 'access-control-allow-origin');
        if (!hasCors) {
          headers['Access-Control-Allow-Origin'] = ['*'];
          headers['Access-Control-Allow-Methods'] = ['GET, HEAD, OPTIONS'];
          headers['Access-Control-Allow-Headers'] = ['Range, Authorization'];
        }
        callback({ responseHeaders: headers });
      }
    );

    await createWindow();
    CloudBackupService.getInstance().startScheduler();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    try {
      PlaybackService.getInstance().stop();
      DatabaseService.getInstance().close();
    } catch {
      // ignore
    }
    app.quit();
  }
});

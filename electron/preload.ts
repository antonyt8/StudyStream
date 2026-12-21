import { contextBridge, ipcRenderer } from 'electron';
import { CourseFilter } from './database/repositories/courses.repo';
import { SourceType, AppSettings, TaskStatus } from '../src/types';

const api = {
  // Library
  selectFolder: () => ipcRenderer.invoke('library:select-folder'),
  addSource: (data: { name: string; sourceType: SourceType; rootPath: string; remoteName?: string; scanMode?: 'single_course' | 'multi_course' }) => 
    ipcRenderer.invoke('library:add-source', data),
  listSources: () => ipcRenderer.invoke('library:list-sources'),
  deleteSource: (id: string) => ipcRenderer.invoke('library:delete-source', id),
  scanSource: (sourceId: string) => ipcRenderer.invoke('library:scan-source', sourceId),
  cancelScan: (sourceId: string) => ipcRenderer.invoke('library:cancel-scan', sourceId),
  onScanProgress: (callback: (progress: any) => void) => {
    const handler = (_: any, progress: any) => callback(progress);
    ipcRenderer.on('library:scan-progress', handler);
    return () => ipcRenderer.removeListener('library:scan-progress', handler);
  },

  // Courses
  listCourses: (filter?: CourseFilter) => ipcRenderer.invoke('courses:list', filter),
  getCourseDetails: (id: string) => ipcRenderer.invoke('courses:get-details', id),
  toggleFavorite: (id: string) => ipcRenderer.invoke('courses:toggle-favorite', id),
  updateCourse: (id: string, updates: any) => ipcRenderer.invoke('courses:update', id, updates),
  deleteCourse: (id: string) => ipcRenderer.invoke('courses:delete', id),
  resetCourseProgress: (id: string) => ipcRenderer.invoke('courses:reset-progress', id),
  globalSearch: (query: string) => ipcRenderer.invoke('courses:global-search', query),
  getPdfUnlockStatus: () => ipcRenderer.invoke('courses:pdf-unlock-status'),
  installPdfUnlockEngine: () => ipcRenderer.invoke('courses:pdf-unlock-install'),
  unlockCoursePdfs: (data: { courseId: string; password: string }) =>
    ipcRenderer.invoke('courses:unlock-pdfs', data),
  onUnlockPdfsProgress: (callback: (data: any) => void) => {
    const handler = (_: any, data: any) => callback(data);
    ipcRenderer.on('courses:unlock-pdfs-progress', handler);
    return () => ipcRenderer.removeListener('courses:unlock-pdfs-progress', handler);
  },

  // Playback
  getPlaybackUrl: (lessonId: string) => ipcRenderer.invoke('playback:get-url', lessonId),
  getMaterialUrl: (materialId: string) => ipcRenderer.invoke('playback:get-material-url', materialId),
  saveProgress: (data: {
    lessonId: string;
    courseId: string;
    positionSeconds: number;
    durationSeconds: number;
    completed?: boolean;
    autoCompleteThreshold?: number;
  }) => ipcRenderer.invoke('playback:save-progress', data),
  markCompleted: (data: { lessonId: string; courseId: string; completed: boolean }) =>
    ipcRenderer.invoke('playback:mark-completed', data),
  recordSession: (data: {
    courseId: string;
    lessonId: string;
    startedAt: string;
    endedAt: string;
    elapsedSeconds: number;
  }) => ipcRenderer.invoke('playback:record-session', data),
  getLessonProgress: (lessonId: string) => ipcRenderer.invoke('playback:get-lesson-progress', lessonId),
  prefetchLesson: (lessonId: string) => ipcRenderer.invoke('playback:prefetch', lessonId),
  openInExternalPlayer: (lessonId: string) => ipcRenderer.invoke('playback:open-external', lessonId),

  // Notes & Bookmarks
  listNotes: (filter?: { courseId?: string; lessonId?: string; search?: string }) =>
    ipcRenderer.invoke('notes:list', filter),
  createNote: (data: { courseId: string; lessonId?: string; title: string; content: string; timestampSeconds?: number; snapshotData?: string }) =>
    ipcRenderer.invoke('notes:create', data),
  exportNotesToMarkdown: (params: { defaultFileName: string; markdownContent: string }) =>
    ipcRenderer.invoke('notes:export-markdown', params),
  updateNote: (id: string, data: { title?: string; content?: string; isPinned?: boolean }) =>
    ipcRenderer.invoke('notes:update', id, data),
  deleteNote: (id: string) => ipcRenderer.invoke('notes:delete', id),
  listBookmarks: (lessonId: string) => ipcRenderer.invoke('bookmarks:list', lessonId),
  createBookmark: (data: { courseId: string; lessonId: string; timestampSeconds: number; title: string; note?: string }) =>
    ipcRenderer.invoke('bookmarks:create', data),
  deleteBookmark: (id: string) => ipcRenderer.invoke('bookmarks:delete', id),

  // Goals & Dashboard
  listGoals: () => ipcRenderer.invoke('goals:list'),
  updateGoal: (type: string, targetValue: number) => ipcRenderer.invoke('goals:update', type, targetValue),
  getDashboardStats: () => ipcRenderer.invoke('goals:get-dashboard-stats'),
  getStudyHistory: (courseId?: string) => ipcRenderer.invoke('goals:get-history', courseId),

  // Tasks
  listTasks: () => ipcRenderer.invoke('tasks:list'),
  createTask: (data: { courseId?: string; lessonId?: string; title: string; description?: string; dueDate?: string }) =>
    ipcRenderer.invoke('tasks:create', data),
  updateTaskStatus: (id: string, status: TaskStatus) => ipcRenderer.invoke('tasks:update-status', id, status),
  deleteTask: (id: string) => ipcRenderer.invoke('tasks:delete', id),

  // Custom Lists
  listCustomLists: () => ipcRenderer.invoke('lists:list'),
  createCustomList: (name: string, description?: string, icon?: string) =>
    ipcRenderer.invoke('lists:create', name, description, icon),
  addCourseToList: (listId: string, courseId: string) => ipcRenderer.invoke('lists:add-course', listId, courseId),
  removeCourseFromList: (listId: string, courseId: string) => ipcRenderer.invoke('lists:remove-course', listId, courseId),
  getCoursesInList: (listId: string) => ipcRenderer.invoke('lists:get-courses', listId),
  deleteCustomList: (id: string) => ipcRenderer.invoke('lists:delete', id),

  // Downloads
  listDownloads: () => ipcRenderer.invoke('downloads:list'),
  startDownload: (lessonId: string) => ipcRenderer.invoke('downloads:start', lessonId),
  startBatchDownload: (lessonIds: string[]) => ipcRenderer.invoke('downloads:start-batch', lessonIds),
  startCourseDownload: (courseId: string) => ipcRenderer.invoke('downloads:start-course', courseId),
  startMaterialsDownload: (courseId: string) => ipcRenderer.invoke('downloads:start-materials', courseId),
  onMaterialsDownloadProgress: (callback: (data: { courseId: string; current: number; total: number; title: string }) => void) => {
    const handler = (_: any, data: any) => callback(data);
    ipcRenderer.on('downloads:materials-progress', handler);
    return () => ipcRenderer.removeListener('downloads:materials-progress', handler);
  },
  pauseAllDownloads: () => ipcRenderer.invoke('downloads:pause-all'),
  clearCompletedDownloads: () => ipcRenderer.invoke('downloads:clear-completed'),
  cancelDownload: (id: string) => ipcRenderer.invoke('downloads:cancel', id),
  deleteDownload: (id: string) => ipcRenderer.invoke('downloads:delete', id),
  onDownloadProgress: (callback: (progress: any) => void) => {
    const handler = (_: any, data: any) => callback(data);
    ipcRenderer.on('downloads:progress', handler);
    return () => ipcRenderer.removeListener('downloads:progress', handler);
  },
  onDownloadCompleted: (callback: (data: any) => void) => {
    const handler = (_: any, data: any) => callback(data);
    ipcRenderer.on('downloads:completed', handler);
    return () => ipcRenderer.removeListener('downloads:completed', handler);
  },
  onDownloadError: (callback: (data: any) => void) => {
    const handler = (_: any, data: any) => callback(data);
    ipcRenderer.on('downloads:error', handler);
    return () => ipcRenderer.removeListener('downloads:error', handler);
  },

  // Rclone
  checkRcloneStatus: (customPath?: string) => ipcRenderer.invoke('rclone:check-status', customPath),
  listRcloneRemotes: (customPath?: string) => ipcRenderer.invoke('rclone:list-remotes', customPath),
  testRcloneRemote: (remotePath: string) => ipcRenderer.invoke('rclone:test-remote', remotePath),
  listRcloneFolders: (remotePath: string) => ipcRenderer.invoke('rclone:list-folders', remotePath),
  getRcloneDiagnostics: (customPath?: string, remotePath?: string) => ipcRenderer.invoke('rclone:diagnostics', customPath, remotePath),

  // Settings & DB
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings: Partial<AppSettings>) => ipcRenderer.invoke('settings:save', settings),
  selectDownloadDir: () => ipcRenderer.invoke('settings:select-download-dir'),
  backupDatabase: () => ipcRenderer.invoke('settings:backup'),
  restoreDatabase: () => ipcRenderer.invoke('settings:restore'),
  checkDbIntegrity: () => ipcRenderer.invoke('settings:check-integrity'),
  openPath: (targetPath: string) => ipcRenderer.invoke('settings:open-path', targetPath),
  exportUserDataJson: () => ipcRenderer.invoke('settings:export-json'),
  clearCache: () => ipcRenderer.invoke('settings:clear-cache'),
  getDiskUsage: () => ipcRenderer.invoke('settings:disk-usage'),
  clearDiskBucket: (bucket: 'offline' | 'unlocked-pdfs' | 'temp') =>
    ipcRenderer.invoke('settings:clear-disk-bucket', bucket),
  checkUpdates: () => ipcRenderer.invoke('settings:check-updates'),
  downloadUpdate: (url: string) => ipcRenderer.invoke('settings:download-update', url),
  vacuumDatabase: () => ipcRenderer.invoke('settings:vacuum-db'),
  getDiagnostics: () => ipcRenderer.invoke('settings:get-diagnostics'),
  openLogs: () => ipcRenderer.invoke('settings:open-logs'),
  resetLocalData: () => ipcRenderer.invoke('settings:reset-local-data'),

  // Folder Explorer
  explorerListRemote: (remoteName: string, subfolder?: string) =>
    ipcRenderer.invoke('explorer:list-remote', { remoteName, subfolder }),
  explorerListLocal: (folderPath?: string) =>
    ipcRenderer.invoke('explorer:list-local', folderPath),

  // Flashcards SRS
  listFlashcards: (filter?: { courseId?: string; dueOnly?: boolean }) =>
    ipcRenderer.invoke('flashcards:list', filter),
  getFlashcardsDueCount: () => ipcRenderer.invoke('flashcards:due-count'),
  createFlashcard: (data: { courseId: string; lessonId?: string; frontText: string; backText: string; imageData?: string }) =>
    ipcRenderer.invoke('flashcards:create', data),
  reviewFlashcard: (data: { id: string; rating: 'again' | 'hard' | 'good' | 'easy' }) =>
    ipcRenderer.invoke('flashcards:review', data),
  updateFlashcard: (data: { id: string; frontText: string; backText: string }) =>
    ipcRenderer.invoke('flashcards:update', data),
  deleteFlashcard: (id: string) => ipcRenderer.invoke('flashcards:delete', id),

  // Cloud Backup (Google Drive)
  getCloudBackupStatus: () => ipcRenderer.invoke('settings:cloud-backup-status'),
  backupToCloudNow: () => ipcRenderer.invoke('settings:cloud-backup-now'),
  restoreFromCloud: () => ipcRenderer.invoke('settings:cloud-restore'),

  // Local Whisper Transcription
  getWhisperStatus: () => ipcRenderer.invoke('whisper:status'),
  getLessonTranscript: (lessonId: string) => ipcRenderer.invoke('whisper:get-transcript', lessonId),
  transcribeLesson: (lessonId: string) => ipcRenderer.invoke('whisper:transcribe-lesson', lessonId),
  onWhisperLessonProgress: (callback: (data: { lessonId: string; stage: string }) => void) => {
    const handler = (_: any, data: any) => callback(data);
    ipcRenderer.on('whisper:lesson-progress', handler);
    return () => ipcRenderer.removeListener('whisper:lesson-progress', handler);
  },
  searchTranscripts: (courseId: string, query: string) => ipcRenderer.invoke('whisper:search', courseId, query),
  downloadWhisperModel: () => ipcRenderer.invoke('whisper:download-model'),
  installFfmpegWinget: () => ipcRenderer.invoke('whisper:install-ffmpeg'),
  installWhisperPip: () => ipcRenderer.invoke('whisper:install-pip'),
  transcribeModule: (moduleId: string) => ipcRenderer.invoke('whisper:transcribe-module', moduleId),
  onWhisperBatchProgress: (callback: (data: { moduleId: string; current: number; total: number; title: string }) => void) => {
    const handler = (_: any, data: any) => callback(data);
    ipcRenderer.on('whisper:batch-progress', handler);
    return () => ipcRenderer.removeListener('whisper:batch-progress', handler);
  },

  // Local AI (Ollama)
  getOllamaStatus: () => ipcRenderer.invoke('ollama:status'),
  summarizeTranscriptOllama: (data: { transcriptText: string; lessonTitle: string; model?: string }) =>
    ipcRenderer.invoke('ollama:summarize', data),
  generateFlashcardsOllama: (data: { transcriptText: string; lessonTitle: string; model?: string }) =>
    ipcRenderer.invoke('ollama:flashcards', data),
  generateQuizOllama: (data: { transcriptText: string; lessonTitle: string; model?: string }) =>
    ipcRenderer.invoke('ollama:quiz', data),

  // Study Cycle Planner
  listStudyCycle: () => ipcRenderer.invoke('study-cycle:list'),
  getSuggestedCycleNext: () => ipcRenderer.invoke('study-cycle:suggested'),
  addStudyCycleItem: (data: { courseId: string; moduleId?: string; subjectName: string; targetMinutesWeek: number }) =>
    ipcRenderer.invoke('study-cycle:add', data),
  logStudyCycleMinutes: (id: string, minutes: number) =>
    ipcRenderer.invoke('study-cycle:log-minutes', id, minutes),
  resetStudyCycleWeek: () => ipcRenderer.invoke('study-cycle:reset-week'),
  deleteStudyCycleItem: (id: string) => ipcRenderer.invoke('study-cycle:delete', id),

  // Telegram MTProto
  getTelegramAuthStatus: () => ipcRenderer.invoke('telegram:auth-status'),
  sendTelegramCode: (data: { apiId: number; apiHash: string; phoneNumber: string }) =>
    ipcRenderer.invoke('telegram:send-code', data),
  verifyTelegramCode: (data: { code: string; password2FA?: string }) =>
    ipcRenderer.invoke('telegram:verify-code', data),
  logoutTelegram: () => ipcRenderer.invoke('telegram:logout'),
  listTelegramDialogs: () => ipcRenderer.invoke('telegram:list-dialogs'),
  uploadFileToTelegram: (data: { chatId: string; caption?: string }) =>
    ipcRenderer.invoke('telegram:upload-file', data),
  uploadCourseToTelegram: (data: { courseId: string; chatId: string }) =>
    ipcRenderer.invoke('telegram:upload-course', data),
  cancelTelegramUpload: () => ipcRenderer.invoke('telegram:cancel-upload'),
  onTelegramUploadProgress: (callback: (data: any) => void) => {
    const handler = (_: any, data: any) => callback(data);
    ipcRenderer.on('telegram:upload-progress', handler);
    return () => ipcRenderer.removeListener('telegram:upload-progress', handler);
  },
};

export type WindowApi = typeof api;

contextBridge.exposeInMainWorld('api', api);

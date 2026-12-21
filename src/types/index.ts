export type SourceType = 'local' | 'gdrive' | 'telegram';

export interface Source {
  id: string;
  name: string;
  source_type: SourceType;
  root_path: string;
  remote_name?: string;
  enabled: number;
  scan_mode?: 'single_course' | 'multi_course';
  last_scan_at?: string;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  created_at: string;
}

export type CourseStatus = 'not_started' | 'in_progress' | 'completed';

export interface Course {
  id: string;
  source_id: string;
  title: string;
  description?: string;
  instructor?: string;
  category_id?: string;
  category_name?: string;
  cover_path?: string;
  total_duration_seconds: number;
  status: CourseStatus;
  is_favorite: number;
  root_folder: string;
  pdf_password?: string;
  created_at: string;
  updated_at: string;
  // Computed / aggregated fields
  total_lessons?: number;
  completed_lessons?: number;
  progress_percent?: number;
  source_name?: string;
  source_type?: SourceType;
  availability?: 'available' | 'unavailable';
}

export interface CourseModule {
  id: string;
  course_id: string;
  title: string;
  position: number;
  relative_path: string;
  created_at: string;
  updated_at: string;
  lessons?: Lesson[];
}

export interface Lesson {
  id: string;
  module_id: string;
  course_id: string;
  title: string;
  original_path: string;
  local_path?: string;
  remote_path?: string;
  duration_seconds: number;
  position: number;
  media_type: string;
  file_size: number;
  is_available: number;
  created_at: string;
  updated_at: string;
  // Progress joined fields
  progress?: LessonProgress;
}

export interface LessonProgress {
  id: string;
  lesson_id: string;
  course_id: string;
  position_seconds: number;
  duration_seconds: number;
  progress_percent: number;
  completed: number;
  last_watched_at: string;
  updated_at: string;
}

export interface StudySession {
  id: string;
  course_id: string;
  lesson_id: string;
  started_at: string;
  ended_at: string;
  elapsed_seconds: number;
  session_status: 'completed' | 'interrupted';
  course_title?: string;
  lesson_title?: string;
}

export interface Note {
  id: string;
  course_id: string;
  lesson_id?: string;
  title: string;
  content: string;
  timestamp_seconds?: number;
  snapshot_data?: string;
  is_pinned: number;
  created_at: string;
  updated_at: string;
  course_title?: string;
  lesson_title?: string;
}

export interface Bookmark {
  id: string;
  course_id: string;
  lesson_id: string;
  timestamp_seconds: number;
  title: string;
  note?: string;
  created_at: string;
  course_title?: string;
  lesson_title?: string;
}

export type GoalType = 'daily_minutes' | 'weekly_minutes' | 'daily_lessons';

export interface StudyGoal {
  id: string;
  goal_type: GoalType;
  target_value: number;
  active: number;
  created_at: string;
  updated_at: string;
}

export type TaskStatus = 'pending' | 'in_progress' | 'completed';

export interface StudyTask {
  id: string;
  course_id?: string;
  lesson_id?: string;
  title: string;
  description?: string;
  status: TaskStatus;
  due_date?: string;
  completed_at?: string;
  created_at: string;
  updated_at: string;
  course_title?: string;
}

export interface CustomList {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  created_at: string;
  course_count?: number;
}

export type DownloadStatus = 'pending' | 'downloading' | 'paused' | 'completed' | 'error';

export interface DownloadItem {
  id: string;
  lesson_id: string;
  course_id: string;
  remote_path: string;
  destination_path: string;
  status: DownloadStatus;
  total_bytes: number;
  downloaded_bytes: number;
  speed: number;
  error_message?: string;
  created_at: string;
  updated_at: string;
  lesson_title?: string;
  course_title?: string;
}

export interface RcloneRemote {
  name: string;
  type: string;
}

export interface RcloneStatus {
  installed: boolean;
  version?: string;
  path?: string;
  remotes: RcloneRemote[];
  error?: string;
}

export interface RcloneItem {
  Path: string;
  Name: string;
  Size: number;
  MimeType: string;
  ModTime: string;
  IsDir: boolean;
  ID?: string;
}

export interface ScanProgress {
  sourceId: string;
  status: 'scanning' | 'indexing' | 'completed' | 'error' | 'cancelled';
  filesExamined: number;
  videosFound: number;
  currentFolder?: string;
  error?: string;
}

export interface RcloneRemoteDetail {
  name: string;
  type: string;
  parameters: Record<string, string>;
}

export interface RcloneDiagnostics {
  installed: boolean;
  version: string;
  configPath: string;
  remotesCount: number;
  latencyMs?: number;
  canConnectDrive: boolean;
  message: string;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  language: string;
  defaultDownloadPath: string;
  defaultPlaybackSpeed: number;
  autoResume: boolean;
  autoCompleteThreshold: number; // e.g. 0.9 (90%)
  rclonePath: string;
  selectedRemote: string;
  remoteFolderPath: string;
  startWithWindows: boolean;
  dbPath?: string;
  // Advanced Rclone VFS & Performance Tuning
  rcloneVfsCacheMode?: 'off' | 'minimal' | 'writes' | 'full';
  rcloneVfsCacheMaxSize?: string; // e.g. '10G'
  rcloneVfsCacheMaxAge?: string; // e.g. '24h'
  rcloneVfsReadChunkSize?: string; // e.g. '128M'
  rcloneDirCacheTime?: string; // e.g. '5m'
  rcloneBandwidthLimit?: string; // e.g. 'off'
  rcloneBufferChunkStreams?: number; // e.g. 4
  // Cloud Backup & Local Whisper
  autoCloudBackup?: boolean;
  lastCloudBackupAt?: string;
  whisperPath?: string;
  whisperModelPath?: string;
  // Telegram MTProto integration
  telegramApiId?: string;
  telegramApiHash?: string;
  telegramSession?: string;
}

export interface PdfUnlockStatus {
  available: boolean;
  engine?: 'qpdf' | 'pypdf';
  message: string;
}

export interface TelegramDialogInfo {
  id: string;
  title: string;
  username?: string;
  type: 'channel' | 'group' | 'user';
  participantsCount?: number;
}

export interface TelegramAuthStatus {
  configured: boolean;
  connected: boolean;
  authorized: boolean;
  user?: {
    id: string;
    firstName?: string;
    username?: string;
    phone?: string;
  };
  error?: string;
}

export interface Flashcard {
  id: string;
  course_id: string;
  lesson_id?: string;
  front_text: string;
  back_text: string;
  image_data?: string;
  interval_days: number;
  ease_factor: number;
  repetitions: number;
  next_review_at: string;
  last_reviewed_at?: string;
  created_at: string;
  updated_at: string;
  course_title?: string;
  lesson_title?: string;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface LessonTranscript {
  id: string;
  lesson_id: string;
  course_id: string;
  language: string;
  vtt_content: string;
  plain_text: string;
  segments_json: string;
  model_name?: string;
  created_at: string;
}

export interface CloudBackupStatus {
  configured: boolean;
  remotePath: string;
  exists: boolean;
  sizeBytes?: number;
  remoteModTime?: string;
  lastBackupAt?: string;
  autoBackupEnabled: boolean;
  error?: string;
}

export interface WhisperStatus {
  available: boolean;
  whisperInstalled: boolean;
  ffmpegInstalled: boolean;
  whisperPath?: string;
  ffmpegPath?: string;
  message: string;
}

export interface DashboardStats {
  todayStudySeconds: number;
  weekStudySeconds: number;
  totalCourses: number;
  completedCourses: number;
  inProgressCourses: number;
  totalLessons: number;
  completedLessons: number;
  recentCourses: Course[];
  continueWatching: {
    course: Course;
    lesson: Lesson;
    progress: LessonProgress;
  }[];
  studyStreakDays: number;
  dailyGoalMinutes: number;
  dailyGoalProgressMinutes: number;
  heatmap?: Array<{
    date: string;
    seconds: number;
    sessions: number;
  }>;
  weeklyChart?: Array<{
    date: string;
    dayLabel: string;
    minutes: number;
  }>;
}

export interface CourseMaterial {
  id: string;
  course_id: string;
  module_id?: string;
  title: string;
  file_path: string;
  file_type: 'pdf' | 'txt' | 'markdown' | 'docx' | 'zip' | 'other';
  file_size: number;
  created_at: string;
}

export interface GlobalSearchResult {
  courses: Array<{
    id: string;
    title: string;
    instructor?: string;
    category_name?: string;
    source_type: string;
    total_lessons: number;
    progress_percent: number;
  }>;
  lessons: Array<{
    id: string;
    course_id: string;
    course_title: string;
    module_title: string;
    title: string;
    duration_seconds: number;
    completed: number;
  }>;
  notes: Array<{
    id: string;
    course_id: string;
    lesson_id?: string;
    course_title: string;
    lesson_title?: string;
    title: string;
    content: string;
    timestamp_seconds?: number;
  }>;
  materials?: Array<{
    id: string;
    course_id: string;
    course_title: string;
    title: string;
    file_path: string;
    file_type: string;
  }>;
  transcripts?: Array<{
    lesson_id: string;
    course_id: string;
    course_title: string;
    lesson_title: string;
    snippet: string;
  }>;
  flashcards?: Array<{
    id: string;
    course_id: string;
    course_title: string;
    front_text: string;
    back_text: string;
  }>;
}

export interface ExplorerFolderItem {
  name: string;
  path: string;
}

export interface ExplorerFileItem {
  name: string;
  path: string;
  size: number;
  isVideo: boolean;
  isPdf: boolean;
  ext: string;
}

export interface ExplorerListing {
  success: boolean;
  error?: string;
  isRoot?: boolean;
  currentPath: string;
  fullRemotePath?: string;
  parentPath?: string;
  breadcrumbs: Array<{ name: string; path: string }>;
  folders: ExplorerFolderItem[];
  files: ExplorerFileItem[];
  videoCount: number;
  pdfCount: number;
}


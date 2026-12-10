export type TaskSource = 'lms' | 'manual' | 'drl' | 'mail';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';
export type CampusPresetId = 'nha_be' | 'ly_thuong_kiet' | 'custom';
export type GCalSyncStatus = 'pending' | 'synced' | 'deleted';

export interface CustomScheduleHours {
  morningStart: string; // HH:mm (Tiết 1)
  morningEnd: string; // HH:mm (Hết Tiết 5)
  afternoonStart: string; // HH:mm (Tiết 7)
  afternoonEnd: string; // HH:mm (Hết Tiết 11)
}

export interface TaskItem {
  id: string;
  externalId?: string | null;
  title: string;
  description?: string;
  courseCode?: string;
  source: TaskSource;
  status: TaskStatus;
  progress: number; // 0..100
  priority: TaskPriority;
  dueAt: string; // ISO 8601
  sourceUrl?: string;
  reminderOffsets: number[]; // minutes before dueAt
  sentReminders: number[];
  googleEventId?: string | null;
  updatedAt: string;
  deletedAt?: string | null;
  dirty?: boolean;
}

export interface ClassSession {
  id: string;
  semesterKey: string;
  courseCode: string;
  courseName: string;
  groupCode: string;
  credits: number;
  className: string;
  dayOfWeek: number; // 2=Mon .. 7=Sat, 8=Sun
  startPeriod: number;
  periodCount: number;
  date: string; // YYYY-MM-DD
  startAt: string; // ISO 8601 with +07:00
  endAt: string; // ISO 8601 with +07:00
  room: string;
  isOnline: boolean;
  lecturer: string;
  campusPreset: CampusPresetId;
  googleEventId?: string | null;
  gcalSyncStatus: GCalSyncStatus;
  updatedAt: string;
  deletedAt?: string | null;
  dirty?: boolean;
}

export interface SyncLogItem {
  id: string;
  source: string;
  status: 'ok' | 'error';
  summary: string;
  details?: string;
  createdAt: string;
}

export interface AppSettings {
  id: 'default';
  campusPreset: CampusPresetId;
  customHours: CustomScheduleHours;
  defaultReminderOffsets: number[];
  semesterKey: string;
  alertEmailLabel: string;
  lmsIcsUrl?: string;
  settingsDirty?: boolean;
  lastSyncedAt?: string | null;
  pushEnabled: boolean;
}

export interface SkippedExcelRow {
  rowNumber: number;
  courseCode: string;
  courseName: string;
  reason: string;
}

export interface CourseSummary {
  courseCode: string;
  courseName: string;
  credits: number;
  className: string;
  lecturer: string;
  totalSessions: number;
  onlineSessions: number;
  offlineSessions: number;
}

export interface ParsedOuExcelResult {
  sessions: ClassSession[];
  courses: CourseSummary[];
  skippedRows: SkippedExcelRow[];
  warnings: string[];
  semesterKey: string;
}

export interface ParsedIcsEvent {
  uid: string;
  summary: string;
  description: string;
  courseCode: string;
  startAt: string;
  endAt: string;
  dueAt: string;
  url?: string;
  lastModified?: string;
}

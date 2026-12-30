export type TaskSource = 'lms' | 'manual' | 'drl' | 'mail';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';
export type CampusPresetId = 'nha_be' | 'ly_thuong_kiet' | 'custom' | (string & {});
export type GCalSyncStatus = 'pending' | 'synced' | 'deleted';
export type ThemeMode = 'dark' | 'light' | 'system';

export interface CustomScheduleHours {
  morningStart: string; // HH:mm (Tiết 1)
  morningEnd: string; // HH:mm (Hết Tiết 5)
  afternoonStart: string; // HH:mm (Tiết 7)
  afternoonEnd: string; // HH:mm (Hết Tiết 11)
}

export interface CustomCampus extends CustomScheduleHours {
  id: string;
  name: string;
  /** Optional room prefixes (e.g. ["VTT", "ML"]) to auto-apply this campus's hours when importing mixed-campus TKB */
  roomPrefixes?: string[];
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

export interface TimetablePalette {
  mode: 'default' | 'custom';
  presetId?: string;
  courses: string[]; // 6 hex codes (#RRGGBB)
  lab: string; // Lab / PM* room hex code
  online: string; // Online session hex code
  perCourse?: Record<string, string>; // Optional override by courseCode -> #RRGGBB
}

export interface AppSettings {
  id: 'default';
  campusPreset: CampusPresetId;
  customHours: CustomScheduleHours;
  customCampuses?: CustomCampus[];
  defaultReminderOffsets: number[];
  semesterKey: string;
  alertEmailLabel: string;
  lmsIcsUrl?: string;
  courseLinks?: Record<string, string>; // courseCode -> Meet/Teams/Zoom/LMS URL
  timetablePalette?: TimetablePalette;
  theme?: ThemeMode;
  eveningReportEnabled?: boolean;
  eveningReportTime?: string; // HH:mm in GMT+7 (default "21:00")
  eveningReportEmail?: boolean;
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

export interface ScheduleSemesterGroup {
  groupId: string;
  suggestedSemesterKey: string;
  startDate: string;
  endDate: string;
  courseCodes: string[];
  sessionCount: number;
  isJanuaryAmbiguous: boolean;
  reason: string;
}

export interface ParsedOuExcelResult {
  sessions: ClassSession[];
  courses: CourseSummary[];
  skippedRows: SkippedExcelRow[];
  warnings: string[];
  semesterKey: string;
  semesterGroups?: ScheduleSemesterGroup[];
  hasRowErrors?: boolean;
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

export type LetterGrade = 'A+' | 'A' | 'B+' | 'B' | 'C+' | 'C' | 'D+' | 'D' | 'F' | 'M' | '';

export interface GradeRecord {
  id: string;
  semesterName: string; // e.g., "Học kỳ 3 - Năm học 2025 - 2026" or "Bảo lưu"
  semesterOrder: number; // chronological sort index (e.g., 20241, 20242, 20243, 20251...)
  courseCode: string;
  groupCode: string;
  courseName: string;
  credits: number;
  processScore: number | null; // Quá trình
  examScore: number | null; // Điểm thi
  score10: number | null; // Điểm TK (10)
  score4: number | null; // Điểm TK (4)
  letterGrade: LetterGrade;
  isExempt: boolean; // M (Miễn học / Bảo lưu)
  isExcludedFromGpa: boolean; // DEDU*, PEDU*, _BHYT*, TEST*, credits<=0
  inProgress: boolean; // Hiện đang học kỳ này (chưa có điểm)
  updatedAt: string;
  deletedAt?: string | null;
  dirty?: boolean;
}

export interface SemesterSummary {
  id: string; // deterministic from semesterOrder/name
  semesterName: string;
  semesterOrder: number;
  termGpa4: number | null;
  termCredits: number | null;
  cumGpa4: number | null;
  cumCredits: number | null;
  drlScore: number | null;
  drlRank: string;
  cumDrlScore: number | null;
  academicRank: string;
  updatedAt: string;
  dirty?: boolean;
}

export type DrlEventType =
  | 'Cuộc thi'
  | 'Chuyên đề'
  | 'Workshop'
  | 'Tọa đàm'
  | 'Minigame'
  | 'Khác';

export type DrlFormat = 'online' | 'offline';
export type DrlActivityStatus = 'earned' | 'upcoming';
export type DrlActivityOrigin = 'pdf' | 'paste' | 'manual';

export interface DrlActivity {
  id: string;
  semesterKey: string; // e.g., "20261"
  article: number; // 1..6 (Điều 1 .. Điều 6)
  eventName: string;
  /** Raw unmodified event name extracted from PDF/text before any display normalization or manual edits */
  rawEventName?: string;
  /** Canonical normalized match key for near-duplicate detection & re-import reconciliation */
  matchKey?: string;
  /** Source origin so PDF absent-item checks & batch undo never touch manual entries */
  origin?: DrlActivityOrigin;
  /** True when user manually edited eventName so subsequent imports preserve the custom title */
  manualTitleEdited?: boolean;
  /** Occurrence index within same (article, normalized name) group so real same-name activities stay distinct */
  occurrenceIndex?: number;
  /** ID of the import batch that created or last updated this record */
  lastImportBatchId?: string;
  evidenceDetail: string; // e.g., "Tham gia ngày 11/10/2026", "Đúng từ 30/40 câu trở lên"
  score: number; // Điểm SV đạt (hoặc điểm dự kiến nếu upcoming)
  maxScore: number; // Điểm tối đa của hoạt động
  status: DrlActivityStatus;
  eventType: DrlEventType;
  format: DrlFormat;
  campus: string; // Nhà Bè, Lý Thường Kiệt, Võ Văn Tần, Hồ Hảo Hớn, Mai Thị Lựu, Online
  registerDeadline?: string | null; // ISO 8601 (dành cho upcoming để tạo nhắc săn slot)
  sourceUrl?: string;
  updatedAt: string;
  deletedAt?: string | null;
  dirty?: boolean;
}

export interface InvalidTranscriptRow {
  rowNumber: number;
  courseCode: string;
  courseName: string;
  column: string;
  value: string;
  reason: string;
}

export interface TranscriptRowConflict {
  key: string;
  courseCode: string;
  courseName: string;
  semesterName: string;
  semesterOrder: number;
  rowNumbers: number[];
  kept: GradeRecord;
  alternate: GradeRecord;
  requiresManualChoice: boolean;
  reason: string;
}

export interface EmptyTranscriptSemester {
  semesterOrder: number;
  semesterName: string;
  status: 'planned_empty';
}

export interface ParsedTranscriptResult {
  grades: GradeRecord[];
  semesters: SemesterSummary[];
  emptySemesters?: EmptyTranscriptSemester[];
  skippedRows: SkippedExcelRow[];
  invalidRows?: InvalidTranscriptRow[];
  duplicateCount?: number;
  conflicts?: TranscriptRowConflict[];
  hasUnresolvedSemester?: boolean;
  unresolvedSemesterCount?: number;
}

export interface ParsedDrlArticleSummary {
  article: number;
  title: string;
  earnedScore: number;
  maxScore: number;
}

export type DrlRegulationEra = 'new_2026' | 'legacy_2025' | 'ambiguous' | 'insufficient';

export interface DrlArticleMismatch {
  article: number;
  printedEarned: number;
  summedActivities: number;
}

export interface DrlParseDiagnostics {
  pdfReportedTotal: number | null;
  computedCappedTotal: number;
  rawActivityTotal: number;
  articleMismatches: DrlArticleMismatch[];
  totalMismatch: boolean;
  pageCount?: number;
  extractedCharCount?: number;
  isLikelyScannedOrEmpty?: boolean;
  repairedMidWordBreaks?: { before: string; after: string }[];
}

export interface DrlRegulationSignalReport {
  detectedEra: DrlRegulationEra;
  evidence: string[];
  hasExplicitSemesterField: boolean;
  explicitSemesterKey: string | null;
  suggestedSemesterFromFileName: string | null;
}

export interface ParsedDrlResult {
  studentId?: string;
  studentName?: string;
  semesterKey: string;
  origin?: DrlActivityOrigin;
  sourceFileName?: string;
  articles: ParsedDrlArticleSummary[];
  activities: DrlActivity[];
  totalScore: number;
  regulationSignals?: DrlRegulationSignalReport;
  diagnostics?: DrlParseDiagnostics;
}

import { db, ensureDefaultSettings } from '../db/localDb';
import type {
  AppSettings,
  ClassSession,
  DrlActivity,
  GradeRecord,
  SemesterSummary,
  TaskItem,
  TimetablePalette,
} from '../types/models';
import { loadHomeAddress, saveHomeAddress } from './campusWeather';
import {
  loadPersistedSimState,
  savePersistedSimState,
  type PersistedSimState,
} from './gradeSimStorage';
import { loadLmsUrlUpdatedAt, saveLmsUrlUpdatedAt } from './lmsLinkHealth';
import { loadExams, saveExams, type ExamRecord } from './ouExamParser';
import {
  loadPersonalizationConfig,
  savePersonalizationConfig,
  type PersonalizationConfig,
} from './personalization';
import {
  loadPersistedPlannerState,
  savePersistedPlannerState,
  sanitizePersistedPlannerState,
  type PersistedPlannerState,
} from './plannerStorage';
import {
  loadAttendanceMap,
  loadCourseNotes,
  loadSessionMarkers,
  saveAttendanceMap,
  saveCourseNotesMap,
  saveSessionMarkersMap,
  touchExtrasSyncMeta,
  type AttendanceRecord,
  type CourseNote,
  type SessionMarker,
} from './studyExtras';
import {
  loadPlannerPalette,
  sanitizeTimetablePalette,
  savePlannerPalette,
} from './timetablePalette';

export interface OumateBackupDkmhPlanner {
  schemaVersion: 1;
  state: PersistedPlannerState;
  plannerPalette?: TimetablePalette;
}

export interface OumateBackupPayload {
  app: 'OUMate';
  version: 1;
  exportedAt: string;
  db: {
    tasks: TaskItem[];
    classSessions: ClassSession[];
    gradeRecords: GradeRecord[];
    semesterSummaries: SemesterSummary[];
    drlActivities: DrlActivity[];
    settings: AppSettings;
  };
  extras: {
    exams: ExamRecord[];
    sessionMarkers: Record<string, SessionMarker>;
    attendance: Record<string, AttendanceRecord>;
    courseNotes?: Record<string, CourseNote>;
    gradeSim?: PersistedSimState;
    lmsUrlUpdatedAt?: string;
    homeAddress: string;
    personalization: PersonalizationConfig;
    /** Versioned optional DKMH planner + independent planner palette block (QA03). Excludes device-local UI view preference. */
    dkmhPlanner?: OumateBackupDkmhPlanner;
  };
}

export async function exportOumateBackup(): Promise<OumateBackupPayload> {
  const [tasks, classSessions, gradeRecords, semesterSummaries, drlActivities, settings] =
    await Promise.all([
      db.tasks.toArray(),
      db.classSessions.toArray(),
      db.gradeRecords.toArray(),
      db.semesterSummaries.toArray(),
      db.drlActivities.toArray(),
      ensureDefaultSettings(),
    ]);

  // QA03 / B1#5: Never export private credentials / secret auth tokens (such as LMS ICS authtoken URL)
  const sanitizedSettings: AppSettings = {
    ...settings,
    lmsIcsUrl: '',
  };

  const plannerState = loadPersistedPlannerState();
  const plannerPalette = loadPlannerPalette();

  return {
    app: 'OUMate',
    version: 1,
    exportedAt: new Date().toISOString(),
    db: {
      tasks,
      classSessions,
      gradeRecords,
      semesterSummaries,
      drlActivities,
      settings: sanitizedSettings,
    },
    extras: {
      exams: loadExams(),
      sessionMarkers: loadSessionMarkers(),
      attendance: loadAttendanceMap(),
      courseNotes: loadCourseNotes(),
      gradeSim: loadPersistedSimState(),
      lmsUrlUpdatedAt: loadLmsUrlUpdatedAt(),
      homeAddress: loadHomeAddress(),
      personalization: loadPersonalizationConfig(),
      dkmhPlanner: {
        schemaVersion: 1,
        state: plannerState,
        plannerPalette,
      },
    },
  };
}

export function validateOumateBackup(raw: unknown): OumateBackupPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<OumateBackupPayload>;
  if (obj.app !== 'OUMate' || obj.version !== 1 || !obj.db || typeof obj.db !== 'object') {
    return null;
  }
  if (
    !Array.isArray(obj.db.tasks) ||
    !Array.isArray(obj.db.classSessions) ||
    !Array.isArray(obj.db.gradeRecords) ||
    !Array.isArray(obj.db.semesterSummaries) ||
    !Array.isArray(obj.db.drlActivities)
  ) {
    return null;
  }
  return obj as OumateBackupPayload;
}

export async function restoreOumateBackup(payload: OumateBackupPayload): Promise<{
  tasks: number;
  sessions: number;
  grades: number;
  drl: number;
  exams: number;
  plannerGroups: number;
  plannerPlans: number;
}> {
  const existingSettings = await ensureDefaultSettings();

  await db.transaction(
    'rw',
    [
      db.tasks,
      db.classSessions,
      db.gradeRecords,
      db.semesterSummaries,
      db.drlActivities,
      db.settings,
    ],
    async () => {
      if (payload.db.tasks.length > 0) await db.tasks.bulkPut(payload.db.tasks);
      if (payload.db.classSessions.length > 0) {
        await db.classSessions.bulkPut(payload.db.classSessions);
      }
      if (payload.db.gradeRecords.length > 0) {
        await db.gradeRecords.bulkPut(payload.db.gradeRecords);
      }
      if (payload.db.semesterSummaries.length > 0) {
        await db.semesterSummaries.bulkPut(payload.db.semesterSummaries);
      }
      if (payload.db.drlActivities.length > 0) {
        await db.drlActivities.bulkPut(payload.db.drlActivities);
      }
      if (payload.db.settings) {
        // Preserve target's private lmsIcsUrl if the backup intentionally omitted it (QA03)
        const incomingLmsUrl = (payload.db.settings.lmsIcsUrl ?? '').trim();
        await db.settings.put({
          ...payload.db.settings,
          id: 'default',
          lmsIcsUrl: incomingLmsUrl || existingSettings.lmsIcsUrl || '',
        });
      }
    },
  );

  const exams = Array.isArray(payload.extras?.exams) ? payload.extras.exams : [];
  if (exams.length > 0) saveExams(exams);
  if (payload.extras?.sessionMarkers) {
    saveSessionMarkersMap(payload.extras.sessionMarkers);
    if (Object.keys(payload.extras.sessionMarkers).length > 0) touchExtrasSyncMeta('markers');
  }
  if (payload.extras?.attendance) {
    saveAttendanceMap(payload.extras.attendance);
    if (Object.keys(payload.extras.attendance).length > 0) touchExtrasSyncMeta('attendance');
  }
  if (payload.extras?.courseNotes) {
    saveCourseNotesMap(payload.extras.courseNotes);
    if (Object.keys(payload.extras.courseNotes).length > 0) touchExtrasSyncMeta('notes');
  }
  if (payload.extras?.gradeSim) {
    savePersistedSimState(payload.extras.gradeSim);
  }
  if (typeof payload.extras?.lmsUrlUpdatedAt === 'string') {
    saveLmsUrlUpdatedAt(payload.extras.lmsUrlUpdatedAt);
  }
  if (typeof payload.extras?.homeAddress === 'string') {
    saveHomeAddress(payload.extras.homeAddress);
  }
  if (payload.extras?.personalization) {
    // Keep bgEnabled safe on restore (local wallpaper blob is per-device)
    savePersonalizationConfig({
      ...payload.extras.personalization,
      bgEnabled: false,
    });
  }

  // QA03: Restore versioned DKMH planner + independent planner palette ONLY when present in payload.
  // Older backup files lacking `extras.dkmhPlanner` MUST preserve existing target planner data untouched!
  let plannerGroups = 0;
  let plannerPlans = 0;
  const incomingPlanner = payload.extras?.dkmhPlanner;
  if (incomingPlanner && typeof incomingPlanner === 'object') {
    if (incomingPlanner.state && typeof incomingPlanner.state === 'object') {
      const sanitized = sanitizePersistedPlannerState(incomingPlanner.state);
      savePersistedPlannerState(sanitized);
      plannerGroups = sanitized.catalog.length;
      plannerPlans = sanitized.plans.filter(
        (p) => (p.groups?.length ?? p.groupIds.length) > 0,
      ).length;
    }
    if (incomingPlanner.plannerPalette && typeof incomingPlanner.plannerPalette === 'object') {
      savePlannerPalette(sanitizeTimetablePalette(incomingPlanner.plannerPalette));
    }
  }

  return {
    tasks: payload.db.tasks.filter((t) => !t.deletedAt).length,
    sessions: payload.db.classSessions.filter((s) => !s.deletedAt).length,
    grades: payload.db.gradeRecords.filter((g) => !g.deletedAt).length,
    drl: payload.db.drlActivities.filter((d) => !d.deletedAt).length,
    exams: exams.length,
    plannerGroups,
    plannerPlans,
  };
}

import { db, DEFAULT_APP_SETTINGS, ensureDefaultSettings } from '../db/localDb';
import {
  exportOumateBackup,
  restoreOumateBackup,
  validateOumateBackup,
  type OumateBackupPayload,
} from './backupRestore';
import { saveHomeAddress } from './campusWeather';
import {
  clearPersistedSimState,
  hasSimMeaningfulData,
  loadPersistedSimState,
  savePersistedSimState,
  type PersistedSimState,
} from './gradeSimStorage';
import { saveLmsUrlUpdatedAt, saveLmsVerifyState } from './lmsLinkHealth';
import { saveReadNotificationIds } from './notifications';
import { loadExams, saveExams } from './ouExamParser';
import {
  createEmptyPlannerState,
  hasPersistedPlannerData,
  savePersistedPlannerState,
} from './plannerStorage';
import {
  loadAttendanceMap,
  loadCourseNotes,
  loadExtrasSyncMeta,
  loadSessionMarkers,
  saveAttendanceMap,
  saveCourseNotesMap,
  saveExtrasSyncMeta,
  saveSessionMarkersMap,
} from './studyExtras';
import {
  DEFAULT_TIMETABLE_PALETTE,
  loadPlannerPalette,
  savePlannerPalette,
} from './timetablePalette';

export const PROFILE_OWNER_KEY = 'ou-track-profile-owner-v1';
const VAULT_PREFIX = 'ou-track-vault-v1:';

interface ProfileVaultEntry {
  ownerId: string;
  savedAt: string;
  backup: OumateBackupPayload;
  simState: PersistedSimState;
  lmsUrlUpdatedAt?: string;
}

export interface WorkspaceSummary {
  ownerId: string;
  activeTasks: number;
  activeSessions: number;
  activeGrades: number;
  activeDrl: number;
  exams: number;
  dirtyTotal: number;
  hasAnyData: boolean;
}

export function getActiveProfileOwner(): string {
  if (typeof window === 'undefined') return 'guest';
  try {
    return window.localStorage.getItem(PROFILE_OWNER_KEY) || 'guest';
  } catch {
    return 'guest';
  }
}

export function setActiveProfileOwner(ownerId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROFILE_OWNER_KEY, ownerId || 'guest');
  } catch {
    // Ignore storage quota errors
  }
}

export async function inspectWorkspaceData(): Promise<WorkspaceSummary> {
  const [tasks, sessions, grades, drl] = await Promise.all([
    db.tasks.toArray(),
    db.classSessions.toArray(),
    db.gradeRecords.toArray(),
    db.drlActivities.toArray(),
  ]);
  const exams = loadExams();
  const extrasMeta = loadExtrasSyncMeta();

  const activeTasks = tasks.filter((t) => !t.deletedAt).length;
  const activeSessions = sessions.filter((s) => !s.deletedAt).length;
  const activeGrades = grades.filter((g) => !g.deletedAt).length;
  const activeDrl = drl.filter((d) => !d.deletedAt).length;
  const dirtyTotal =
    tasks.filter((t) => t.dirty).length +
    sessions.filter((s) => s.dirty).length +
    grades.filter((g) => g.dirty).length +
    drl.filter((d) => d.dirty).length +
    (extrasMeta.dirty ? 1 : 0);

  const hasAnyData =
    activeTasks > 0 ||
    activeSessions > 0 ||
    activeGrades > 0 ||
    activeDrl > 0 ||
    exams.length > 0 ||
    hasPersistedPlannerData() ||
    loadPlannerPalette().mode !== 'default' ||
    hasSimMeaningfulData(loadPersistedSimState()) ||
    Object.keys(loadCourseNotes()).length > 0 ||
    Object.keys(loadSessionMarkers()).length > 0 ||
    Object.keys(loadAttendanceMap()).length > 0;

  return {
    ownerId: getActiveProfileOwner(),
    activeTasks,
    activeSessions,
    activeGrades,
    activeDrl,
    exams: exams.length,
    dirtyTotal,
    hasAnyData,
  };
}

/**
 * Safely stashes the current active workspace (IndexedDB + extras + simulator)
 * under an owner-scoped local vault key before switching profiles so unsynced
 * local changes are NEVER permanently lost.
 */
export async function stashWorkspaceToVault(ownerId: string): Promise<boolean> {
  if (typeof window === 'undefined' || !ownerId) return false;
  try {
    const backup = await exportOumateBackup();
    // Never stash secret LMS URLs into unencrypted shared vault if not needed — keep non-secret workspace items
    const sanitizedBackup: OumateBackupPayload = {
      ...backup,
      db: {
        ...backup.db,
        settings: {
          ...backup.db.settings,
          lmsIcsUrl: '',
        },
      },
    };
    const entry: ProfileVaultEntry = {
      ownerId,
      savedAt: new Date().toISOString(),
      backup: sanitizedBackup,
      simState: loadPersistedSimState(),
    };
    window.localStorage.setItem(`${VAULT_PREFIX}${ownerId}`, JSON.stringify(entry));
    return true;
  } catch {
    return false;
  }
}

export function hasStashedVault(ownerId: string): boolean {
  if (typeof window === 'undefined' || !ownerId) return false;
  try {
    return Boolean(window.localStorage.getItem(`${VAULT_PREFIX}${ownerId}`));
  } catch {
    return false;
  }
}

export async function restoreWorkspaceFromVault(ownerId: string): Promise<boolean> {
  if (typeof window === 'undefined' || !ownerId) return false;
  try {
    const raw = window.localStorage.getItem(`${VAULT_PREFIX}${ownerId}`);
    if (!raw) return false;
    const entry = JSON.parse(raw) as Partial<ProfileVaultEntry>;
    const valid = validateOumateBackup(entry.backup);
    if (!valid) return false;
    await restoreOumateBackup(valid);
    if (entry.simState) {
      savePersistedSimState(entry.simState);
    }
    window.localStorage.removeItem(`${VAULT_PREFIX}${ownerId}`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Clears all account-owned business data from the active IndexedDB & localStorage
 * and switches cleanly to an empty Guest workspace (C02, X02).
 * Preserves purely cosmetic theme preference (`theme`) so UI doesn't flash.
 */
export async function clearActiveWorkspaceToGuest(): Promise<void> {
  const currentSettings = await ensureDefaultSettings();
  const preservedTheme = currentSettings.theme ?? 'dark';

  await db.transaction(
    'rw',
    [
      db.tasks,
      db.classSessions,
      db.gradeRecords,
      db.semesterSummaries,
      db.drlActivities,
      db.syncLogs,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.tasks.clear(),
        db.classSessions.clear(),
        db.gradeRecords.clear(),
        db.semesterSummaries.clear(),
        db.drlActivities.clear(),
        db.syncLogs.clear(),
      ]);
      await db.settings.put({
        ...DEFAULT_APP_SETTINGS,
        theme: preservedTheme,
      });
    },
  );

  // Clear localStorage business data & notify active React subscribers immediately
  saveExams([], { fromCloud: true });
  clearPersistedSimState({ fromCloud: true });
  savePersistedPlannerState(createEmptyPlannerState(), { fromCloud: true });
  savePlannerPalette(DEFAULT_TIMETABLE_PALETTE, { fromCloud: true });
  saveSessionMarkersMap({});
  saveAttendanceMap({});
  saveCourseNotesMap({});
  saveExtrasSyncMeta({
    examsUpdatedAt: '',
    markersUpdatedAt: '',
    attendanceUpdatedAt: '',
    notesUpdatedAt: '',
    lmsUrlUpdatedAt: '',
    plannerUpdatedAt: '',
    plannerPaletteUpdatedAt: '',
    gradeSimUpdatedAt: '',
    lastSyncedAt: '',
    dirty: false,
  });
  saveLmsUrlUpdatedAt('');
  saveLmsVerifyState(null);
  saveHomeAddress('');
  saveReadNotificationIds(new Set());
  setActiveProfileOwner('guest');
}

/**
 * Isolates workspace on Logout (C02):
 * - By default (`keepLocalData: false`), stashes any unsynced dirty records into
 *   the logging-out user's private vault, then resets active workspace to clean Guest.
 * - If user explicitly opted in on a personal device (`keepLocalData: true`), keeps local data
 *   tagged as `'guest'`.
 */
export async function handleProfileLogoutCleanup(
  userId: string | null | undefined,
  options?: { keepLocalData?: boolean },
): Promise<{ stashedUnsynced: boolean; clearedWorkspace: boolean }> {
  if (options?.keepLocalData) {
    setActiveProfileOwner('guest');
    return { stashedUnsynced: false, clearedWorkspace: false };
  }

  const summary = await inspectWorkspaceData();
  let stashedUnsynced = false;
  if (userId && summary.dirtyTotal > 0) {
    stashedUnsynced = await stashWorkspaceToVault(userId);
  }

  await clearActiveWorkspaceToGuest();
  return { stashedUnsynced, clearedWorkspace: true };
}

/**
 * Prepares the local workspace when a user signs in (X02):
 * - Same user re-authenticating: preserves active workspace & restores any stashed vault.
 * - Different user (Account A -> Account B on shared device): stashes A's unsynced changes
 *   in A's vault, clears active workspace completely so A's data NEVER leaks into B, then
 *   restores B's vault (if any) before Cloud Sync pulls B's data.
 * - Guest -> Signed-in user: supports `'merge_guest'` (keeps Guest local data to sync) or
 *   `'separate_guest'` (stashes Guest data cleanly in `'guest'` vault & starts fresh for user).
 */
export async function prepareWorkspaceForLogin(
  nextUserId: string,
  guestPolicy: 'merge_guest' | 'separate_guest' = 'separate_guest',
): Promise<{
  switchedAccount: boolean;
  stashedPrevOwner: string | null;
  restoredVault: boolean;
}> {
  const prevOwner = getActiveProfileOwner();
  const summary = await inspectWorkspaceData();

  // Case 1: Same user (or empty workspace)
  if (prevOwner === nextUserId) {
    const restoredVault = await restoreWorkspaceFromVault(nextUserId);
    setActiveProfileOwner(nextUserId);
    return { switchedAccount: false, stashedPrevOwner: null, restoredVault };
  }

  // Case 2: Different signed-in user previously owned this workspace (Account A -> Account B)
  if (prevOwner && prevOwner !== 'guest' && prevOwner !== nextUserId) {
    let stashedPrevOwner: string | null = null;
    if (summary.dirtyTotal > 0) {
      const ok = await stashWorkspaceToVault(prevOwner);
      if (ok) stashedPrevOwner = prevOwner;
    }
    await clearActiveWorkspaceToGuest();
    const restoredVault = await restoreWorkspaceFromVault(nextUserId);
    setActiveProfileOwner(nextUserId);
    return { switchedAccount: true, stashedPrevOwner, restoredVault };
  }

  // Case 3: Previous owner is 'guest'
  if (summary.hasAnyData && guestPolicy === 'separate_guest') {
    const ok = await stashWorkspaceToVault('guest');
    await clearActiveWorkspaceToGuest();
    const restoredVault = await restoreWorkspaceFromVault(nextUserId);
    setActiveProfileOwner(nextUserId);
    return {
      switchedAccount: true,
      stashedPrevOwner: ok ? 'guest' : null,
      restoredVault,
    };
  }

  // Guest empty OR user explicitly chose 'merge_guest'
  const restoredVault = await restoreWorkspaceFromVault(nextUserId);
  setActiveProfileOwner(nextUserId);
  return { switchedAccount: false, stashedPrevOwner: null, restoredVault };
}

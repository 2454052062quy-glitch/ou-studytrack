import { db, ensureDefaultSettings, updateSettings } from '../db/localDb';
import { sanitizeCustomCampuses } from './campusPresets';
import { sanitizeTimetablePalette } from './timetablePalette';
import type {
  ClassSession,
  DrlActivity,
  GradeRecord,
  SemesterSummary,
  SyncLogItem,
  TaskItem,
} from '../types/models';
import { getAccessToken, getCurrentUser, supabase } from './supabaseClient';

export interface SyncResult {
  ok: boolean;
  message: string;
  pushedTasks: number;
  pulledTasks: number;
  pushedSessions: number;
  pulledSessions: number;
}

interface RemoteTaskRow {
  id: string;
  user_id: string;
  external_id: string | null;
  title: string;
  description: string | null;
  course_code: string | null;
  source: TaskItem['source'];
  status: TaskItem['status'];
  progress: number;
  priority: TaskItem['priority'];
  due_at: string;
  source_url: string | null;
  reminder_offsets: number[] | null;
  sent_reminders: number[] | null;
  google_event_id: string | null;
  updated_at: string;
  deleted_at: string | null;
}

interface RemoteSessionRow {
  id: string;
  user_id: string;
  semester_key: string;
  course_code: string;
  course_name: string;
  group_code: string | null;
  credits: number;
  class_name: string | null;
  day_of_week: number;
  start_period: number;
  period_count: number;
  date: string;
  start_at: string;
  end_at: string;
  room: string | null;
  is_online: boolean;
  lecturer: string | null;
  campus_preset: ClassSession['campusPreset'];
  google_event_id: string | null;
  gcal_sync_status: ClassSession['gcalSyncStatus'];
  updated_at: string;
  deleted_at: string | null;
}

interface RemoteSyncLogRow {
  id: string;
  source: string;
  status: 'ok' | 'error';
  summary: string;
  details: string | null;
  created_at: string;
}

function toRemoteTask(task: TaskItem, userId: string): RemoteTaskRow {
  return {
    id: task.id,
    user_id: userId,
    external_id: task.externalId ?? null,
    title: task.title,
    description: task.description ?? null,
    course_code: task.courseCode ?? null,
    source: task.source,
    status: task.status,
    progress: task.progress,
    priority: task.priority,
    due_at: task.dueAt,
    source_url: task.sourceUrl ?? null,
    reminder_offsets: task.reminderOffsets,
    sent_reminders: task.sentReminders,
    google_event_id: task.googleEventId ?? null,
    updated_at: task.updatedAt,
    deleted_at: task.deletedAt ?? null,
  };
}

function fromRemoteTask(row: RemoteTaskRow): TaskItem {
  return {
    id: row.id,
    externalId: row.external_id,
    title: row.title,
    description: row.description ?? '',
    courseCode: row.course_code ?? '',
    source: row.source,
    status: row.status,
    progress: row.progress ?? 0,
    priority: row.priority ?? 'medium',
    dueAt: row.due_at,
    sourceUrl: row.source_url ?? undefined,
    reminderOffsets: row.reminder_offsets ?? [1440, 360, 120, 30],
    sentReminders: row.sent_reminders ?? [],
    googleEventId: row.google_event_id,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    dirty: false,
  };
}

function toRemoteSession(session: ClassSession, userId: string): RemoteSessionRow {
  return {
    id: session.id,
    user_id: userId,
    semester_key: session.semesterKey,
    course_code: session.courseCode,
    course_name: session.courseName,
    group_code: session.groupCode || null,
    credits: session.credits,
    class_name: session.className || null,
    day_of_week: session.dayOfWeek,
    start_period: session.startPeriod,
    period_count: session.periodCount,
    date: session.date,
    start_at: session.startAt,
    end_at: session.endAt,
    room: session.room || null,
    is_online: session.isOnline,
    lecturer: session.lecturer || null,
    campus_preset: session.campusPreset,
    google_event_id: session.googleEventId ?? null,
    gcal_sync_status: session.gcalSyncStatus,
    updated_at: session.updatedAt,
    deleted_at: session.deletedAt ?? null,
  };
}

function fromRemoteSession(row: RemoteSessionRow): ClassSession {
  return {
    id: row.id,
    semesterKey: row.semester_key,
    courseCode: row.course_code,
    courseName: row.course_name,
    groupCode: row.group_code ?? '',
    credits: row.credits ?? 0,
    className: row.class_name ?? '',
    dayOfWeek: row.day_of_week,
    startPeriod: row.start_period,
    periodCount: row.period_count,
    date: row.date,
    startAt: row.start_at,
    endAt: row.end_at,
    room: row.room ?? '',
    isOnline: Boolean(row.is_online),
    lecturer: row.lecturer ?? '',
    campusPreset: row.campus_preset ?? 'nha_be',
    googleEventId: row.google_event_id,
    gcalSyncStatus: row.gcal_sync_status ?? 'pending',
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    dirty: false,
  };
}

function isRemoteNewerOrEqual(remoteIso: string, localIso: string): boolean {
  const r = Date.parse(remoteIso);
  const l = Date.parse(localIso);
  if (Number.isNaN(r) || Number.isNaN(l)) return remoteIso >= localIso;
  return r >= l;
}

/**
 * Bidirectional Local-First Sync between IndexedDB (Dexie) and Supabase.
 */
export async function syncWithCloud(): Promise<SyncResult> {
  if (!supabase) {
    return {
      ok: false,
      message: 'Đang chạy ở chế độ Offline cục bộ (chưa cấu hình Supabase).',
      pushedTasks: 0,
      pulledTasks: 0,
      pushedSessions: 0,
      pulledSessions: 0,
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      message: 'Đang mất mạng — mọi thay đổi đã lưu an toàn trên máy.',
      pushedTasks: 0,
      pulledTasks: 0,
      pushedSessions: 0,
      pulledSessions: 0,
    };
  }

  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      message: 'Chưa đăng nhập Cloud Sync. Vào Cài đặt để đăng nhập.',
      pushedTasks: 0,
      pulledTasks: 0,
      pushedSessions: 0,
      pulledSessions: 0,
    };
  }

  let pushedTasks = 0;
  let pulledTasks = 0;
  let pushedSessions = 0;
  let pulledSessions = 0;
  let pushedGrades = 0;
  let pulledGrades = 0;
  let pushedDrl = 0;
  let pulledDrl = 0;
  let extraTableWarning = '';

  try {
    // 1. Push dirty local tasks
    const dirtyTasks = await db.tasks.filter((t) => Boolean(t.dirty)).toArray();
    if (dirtyTasks.length > 0) {
      const payload = dirtyTasks.map((t) => toRemoteTask(t, user.id));
      const { error } = await supabase
        .from('tasks')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;
      pushedTasks = dirtyTasks.length;
      await db.tasks.bulkPut(dirtyTasks.map((t) => ({ ...t, dirty: false })));
    }

    // 2. Fetch existing remote class sessions BEFORE pushing dirty ones so we never wipe google_event_id / 'synced' set by Apps Script!
    const { data: existingRemoteSessions, error: preSessErr } = await supabase
      .from('class_sessions')
      .select('*')
      .eq('user_id', user.id);
    if (preSessErr) throw preSessErr;

    const remoteSessMap = new Map(
      ((existingRemoteSessions ?? []) as RemoteSessionRow[]).map((r) => [r.id, r]),
    );

    const dirtySessions = await db.classSessions
      .filter((s) => Boolean(s.dirty))
      .toArray();
    if (dirtySessions.length > 0) {
      const preserved: ClassSession[] = dirtySessions.map((local) => {
        const remote = remoteSessMap.get(local.id);
        if (
          remote &&
          !local.deletedAt &&
          remote.gcal_sync_status === 'synced' &&
          Date.parse(remote.start_at) === Date.parse(local.startAt) &&
          Date.parse(remote.end_at) === Date.parse(local.endAt) &&
          (remote.room ?? '') === local.room
        ) {
          return {
            ...local,
            googleEventId: remote.google_event_id,
            gcalSyncStatus: 'synced' as const,
          };
        }
        return local;
      });

      const payload = preserved.map((s) => toRemoteSession(s, user.id));
      const { error } = await supabase
        .from('class_sessions')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;
      pushedSessions = preserved.length;
      await db.classSessions.bulkPut(
        preserved.map((s) => ({ ...s, dirty: false })),
      );
    }

    // 3. Pull remote tasks
    const { data: remoteTasks, error: taskErr } = await supabase
      .from('tasks')
      .select('*')
      .eq('user_id', user.id);
    if (taskErr) throw taskErr;

    if (remoteTasks) {
      const mergedTasks: TaskItem[] = [];
      for (const row of remoteTasks as RemoteTaskRow[]) {
        const local = await db.tasks.get(row.id);
        const remote = fromRemoteTask(row);
        if (!local || (!local.dirty && isRemoteNewerOrEqual(remote.updatedAt, local.updatedAt))) {
          mergedTasks.push(remote);
        }
      }
      if (mergedTasks.length > 0) {
        await db.tasks.bulkPut(mergedTasks);
        pulledTasks = mergedTasks.length;
      }
    }

    // 4. Pull remote class sessions (picks up google_event_id & gcal_sync_status from Apps Script)
    const { data: remoteSessions, error: sessErr } = await supabase
      .from('class_sessions')
      .select('*')
      .eq('user_id', user.id);
    if (sessErr) throw sessErr;

    if (remoteSessions) {
      const mergedSessions: ClassSession[] = [];
      for (const row of remoteSessions as RemoteSessionRow[]) {
        const local = await db.classSessions.get(row.id);
        const remote = fromRemoteSession(row);
        if (
          !local ||
          (!local.dirty &&
            (isRemoteNewerOrEqual(remote.updatedAt, local.updatedAt) ||
              (local.gcalSyncStatus === 'pending' && remote.gcalSyncStatus === 'synced')))
        ) {
          mergedSessions.push(remote);
        }
      }
      if (mergedSessions.length > 0) {
        await db.classSessions.bulkPut(mergedSessions);
        pulledSessions = mergedSessions.length;
      }
    }

    // 5. Sync user_settings (LMS .ics URL, campus preset, semester key, online course links, evening report config)
    const localSettings = await ensureDefaultSettings();
    if (localSettings.settingsDirty) {
      const basePayload = {
        user_id: user.id,
        lms_ics_url: (localSettings.lmsIcsUrl ?? '').trim(),
        campus_preset: localSettings.campusPreset,
        semester_key: localSettings.semesterKey,
        updated_at: new Date().toISOString(),
      };
      const extendedPayload = {
        ...basePayload,
        course_links: localSettings.courseLinks ?? {},
        evening_report_enabled: localSettings.eveningReportEnabled ?? true,
        evening_report_time: localSettings.eveningReportTime ?? '21:00',
        evening_report_email: localSettings.eveningReportEmail ?? false,
        timetable_palette: localSettings.timetablePalette ?? null,
        custom_campuses: localSettings.customCampuses ?? [],
      };
      const { error: settingsPushErr } = await supabase
        .from('user_settings')
        .upsert(extendedPayload, { onConflict: 'user_id' });
      if (!settingsPushErr) {
        await updateSettings({ settingsDirty: false });
      } else {
        // Fallback if custom_campuses / timetable_palette / evening_report_* / course_links columns haven't been added on Supabase yet
        const { error: paletteErr } = await supabase
          .from('user_settings')
          .upsert(
            {
              ...basePayload,
              course_links: localSettings.courseLinks ?? {},
              evening_report_enabled: localSettings.eveningReportEnabled ?? true,
              evening_report_time: localSettings.eveningReportTime ?? '21:00',
              evening_report_email: localSettings.eveningReportEmail ?? false,
              timetable_palette: localSettings.timetablePalette ?? null,
            },
            { onConflict: 'user_id' },
          );
        if (!paletteErr) {
          await updateSettings({ settingsDirty: false });
        } else {
          const { error: eveningOnlyErr } = await supabase
            .from('user_settings')
            .upsert(
              {
                ...basePayload,
                course_links: localSettings.courseLinks ?? {},
                evening_report_enabled: localSettings.eveningReportEnabled ?? true,
                evening_report_time: localSettings.eveningReportTime ?? '21:00',
                evening_report_email: localSettings.eveningReportEmail ?? false,
              },
              { onConflict: 'user_id' },
            );
          if (!eveningOnlyErr) {
            await updateSettings({ settingsDirty: false });
          } else {
            const { error: midErr } = await supabase
              .from('user_settings')
              .upsert(
                { ...basePayload, course_links: localSettings.courseLinks ?? {} },
                { onConflict: 'user_id' },
              );
            if (!midErr) {
              await updateSettings({ settingsDirty: false });
            } else {
              const { error: fallbackErr } = await supabase
                .from('user_settings')
                .upsert(basePayload, { onConflict: 'user_id' });
              if (!fallbackErr) await updateSettings({ settingsDirty: false });
            }
          }
        }
      }
    } else {
      const { data: remoteSettings } = await supabase
        .from('user_settings')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();
      if (remoteSettings) {
        const patch: Partial<typeof localSettings> = {};
        if (
          typeof remoteSettings.lms_ics_url === 'string' &&
          remoteSettings.lms_ics_url.trim() &&
          remoteSettings.lms_ics_url.trim() !== (localSettings.lmsIcsUrl ?? '').trim()
        ) {
          patch.lmsIcsUrl = remoteSettings.lms_ics_url.trim();
        }
        if (
          remoteSettings.course_links &&
          typeof remoteSettings.course_links === 'object'
        ) {
          patch.courseLinks = {
            ...(remoteSettings.course_links as Record<string, string>),
            ...(localSettings.courseLinks ?? {}),
          };
        }
        if (typeof remoteSettings.evening_report_enabled === 'boolean') {
          patch.eveningReportEnabled = remoteSettings.evening_report_enabled;
        }
        if (typeof remoteSettings.evening_report_time === 'string' && remoteSettings.evening_report_time) {
          patch.eveningReportTime = remoteSettings.evening_report_time;
        }
        if (typeof remoteSettings.evening_report_email === 'boolean') {
          patch.eveningReportEmail = remoteSettings.evening_report_email;
        }
        if (
          remoteSettings.timetable_palette &&
          typeof remoteSettings.timetable_palette === 'object'
        ) {
          patch.timetablePalette = sanitizeTimetablePalette(
            remoteSettings.timetable_palette as Partial<
              NonNullable<typeof localSettings.timetablePalette>
            >,
          );
        }
        if (Array.isArray(remoteSettings.custom_campuses)) {
          patch.customCampuses = sanitizeCustomCampuses(remoteSettings.custom_campuses);
        }
        if (Object.keys(patch).length > 0) {
          await updateSettings({ ...patch, settingsDirty: false });
        }
      }
    }

    // 6. Sync grade_records, semester_summaries & drl_activities (graceful if tables not yet created in Supabase)
    try {
      const dirtyGrades = await db.gradeRecords.filter((g) => Boolean(g.dirty)).toArray();
      if (dirtyGrades.length > 0) {
        const { error: gPushErr } = await supabase.from('grade_records').upsert(
          dirtyGrades.map((g) => ({
            id: g.id,
            user_id: user.id,
            semester_name: g.semesterName,
            semester_order: g.semesterOrder,
            course_code: g.courseCode,
            group_code: g.groupCode,
            course_name: g.courseName,
            credits: g.credits,
            process_score: g.processScore,
            exam_score: g.examScore,
            score_10: g.score10,
            score_4: g.score4,
            letter_grade: g.letterGrade,
            is_exempt: g.isExempt,
            is_excluded_from_gpa: g.isExcludedFromGpa,
            in_progress: g.inProgress,
            updated_at: g.updatedAt,
            deleted_at: g.deletedAt ?? null,
          })),
          { onConflict: 'id' },
        );
        if (!gPushErr) {
          pushedGrades = dirtyGrades.length;
          await db.gradeRecords.bulkPut(dirtyGrades.map((g) => ({ ...g, dirty: false })));
        } else if (!extraTableWarning) {
          extraTableWarning = `GPA chưa sync (${gPushErr.message})`;
        }
      }

      const { data: remoteGrades, error: gPullErr } = await supabase
        .from('grade_records')
        .select('*')
        .eq('user_id', user.id);
      if (gPullErr && !extraTableWarning) {
        extraTableWarning = `GPA chưa sync (${gPullErr.message})`;
      }
      if (!gPullErr && remoteGrades) {
        const merged: GradeRecord[] = [];
        for (const r of remoteGrades) {
          const local = await db.gradeRecords.get(r.id as string);
          const remote: GradeRecord = {
            id: r.id as string,
            semesterName: r.semester_name as string,
            semesterOrder: Number(r.semester_order),
            courseCode: r.course_code as string,
            groupCode: (r.group_code as string) ?? '',
            courseName: r.course_name as string,
            credits: Number(r.credits),
            processScore: r.process_score !== null ? Number(r.process_score) : null,
            examScore: r.exam_score !== null ? Number(r.exam_score) : null,
            score10: r.score_10 !== null ? Number(r.score_10) : null,
            score4: r.score_4 !== null ? Number(r.score_4) : null,
            letterGrade: (r.letter_grade as GradeRecord['letterGrade']) ?? '',
            isExempt: Boolean(r.is_exempt),
            isExcludedFromGpa: Boolean(r.is_excluded_from_gpa),
            inProgress: Boolean(r.in_progress),
            updatedAt: r.updated_at as string,
            deletedAt: (r.deleted_at as string | null) ?? null,
            dirty: false,
          };
          if (!local || (!local.dirty && isRemoteNewerOrEqual(remote.updatedAt, local.updatedAt))) {
            merged.push(remote);
          }
        }
        if (merged.length > 0) {
          await db.gradeRecords.bulkPut(merged);
          pulledGrades = merged.length;
        }
      }

      const dirtySummaries = await db.semesterSummaries.filter((s) => Boolean(s.dirty)).toArray();
      if (dirtySummaries.length > 0) {
        const { error: sPushErr } = await supabase.from('semester_summaries').upsert(
          dirtySummaries.map((s) => ({
            id: s.id,
            user_id: user.id,
            semester_name: s.semesterName,
            semester_order: s.semesterOrder,
            term_gpa_4: s.termGpa4,
            term_credits: s.termCredits,
            cum_gpa_4: s.cumGpa4,
            cum_credits: s.cumCredits,
            drl_score: s.drlScore,
            drl_rank: s.drlRank,
            cum_drl_score: s.cumDrlScore,
            academic_rank: s.academicRank,
            updated_at: s.updatedAt,
          })),
          { onConflict: 'id' },
        );
        if (!sPushErr) {
          await db.semesterSummaries.bulkPut(dirtySummaries.map((s) => ({ ...s, dirty: false })));
        }
      }

      const { data: remoteSummaries, error: sPullErr } = await supabase
        .from('semester_summaries')
        .select('*')
        .eq('user_id', user.id);
      if (!sPullErr && remoteSummaries) {
        const merged: SemesterSummary[] = [];
        for (const r of remoteSummaries) {
          const local = await db.semesterSummaries.get(r.id as string);
          const remote: SemesterSummary = {
            id: r.id as string,
            semesterName: r.semester_name as string,
            semesterOrder: Number(r.semester_order),
            termGpa4: r.term_gpa_4 !== null ? Number(r.term_gpa_4) : null,
            termCredits: r.term_credits !== null ? Number(r.term_credits) : null,
            cumGpa4: r.cum_gpa_4 !== null ? Number(r.cum_gpa_4) : null,
            cumCredits: r.cum_credits !== null ? Number(r.cum_credits) : null,
            drlScore: r.drl_score !== null ? Number(r.drl_score) : null,
            drlRank: (r.drl_rank as string) ?? '',
            cumDrlScore: r.cum_drl_score !== null ? Number(r.cum_drl_score) : null,
            academicRank: (r.academic_rank as string) ?? '',
            updatedAt: r.updated_at as string,
            dirty: false,
          };
          if (!local || (!local.dirty && isRemoteNewerOrEqual(remote.updatedAt, local.updatedAt))) {
            merged.push(remote);
          }
        }
        if (merged.length > 0) await db.semesterSummaries.bulkPut(merged);
      }

      const dirtyDrl = await db.drlActivities.filter((d) => Boolean(d.dirty)).toArray();
      if (dirtyDrl.length > 0) {
        const { error: dPushErr } = await supabase.from('drl_activities').upsert(
          dirtyDrl.map((d) => ({
            id: d.id,
            user_id: user.id,
            semester_key: d.semesterKey,
            article: d.article,
            event_name: d.eventName,
            evidence_detail: d.evidenceDetail,
            score: d.score,
            max_score: d.maxScore,
            status: d.status,
            event_type: d.eventType,
            format: d.format,
            campus: d.campus,
            register_deadline: d.registerDeadline ?? null,
            source_url: d.sourceUrl ?? null,
            updated_at: d.updatedAt,
            deleted_at: d.deletedAt ?? null,
          })),
          { onConflict: 'id' },
        );
        if (!dPushErr) {
          pushedDrl = dirtyDrl.length;
          await db.drlActivities.bulkPut(dirtyDrl.map((d) => ({ ...d, dirty: false })));
        } else if (!extraTableWarning) {
          extraTableWarning = `ĐRL chưa sync (${dPushErr.message})`;
        }
      }

      const { data: remoteDrl, error: dPullErr } = await supabase
        .from('drl_activities')
        .select('*')
        .eq('user_id', user.id);
      if (dPullErr && !extraTableWarning) {
        extraTableWarning = `ĐRL chưa sync (${dPullErr.message})`;
      }
      if (!dPullErr && remoteDrl) {
        const merged: DrlActivity[] = [];
        for (const r of remoteDrl) {
          const local = await db.drlActivities.get(r.id as string);
          const remote: DrlActivity = {
            id: r.id as string,
            semesterKey: r.semester_key as string,
            article: Number(r.article),
            eventName: r.event_name as string,
            evidenceDetail: (r.evidence_detail as string) ?? '',
            score: Number(r.score),
            maxScore: Number(r.max_score),
            status: r.status as DrlActivity['status'],
            eventType: (r.event_type as DrlActivity['eventType']) ?? 'Khác',
            format: (r.format as DrlActivity['format']) ?? 'online',
            campus: (r.campus as string) ?? 'Online',
            registerDeadline: (r.register_deadline as string | null) ?? null,
            sourceUrl: (r.source_url as string | null) ?? undefined,
            updatedAt: r.updated_at as string,
            deletedAt: (r.deleted_at as string | null) ?? null,
            dirty: false,
          };
          if (!local || (!local.dirty && isRemoteNewerOrEqual(remote.updatedAt, local.updatedAt))) {
            merged.push(remote);
          }
        }
        if (merged.length > 0) {
          await db.drlActivities.bulkPut(merged);
          pulledDrl = merged.length;
        }
      }
    } catch (extraErr) {
      if (!extraTableWarning) {
        extraTableWarning =
          extraErr instanceof Error ? extraErr.message : 'Chưa chạy SQL tạo bảng GPA/ĐRL trên Supabase';
      }
    }

    // 7. Pull recent Apps Script sync logs
    const { data: remoteLogs } = await supabase
      .from('sync_logs')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(20);

    if (remoteLogs) {
      const mappedLogs: SyncLogItem[] = (remoteLogs as RemoteSyncLogRow[]).map((l) => ({
        id: l.id,
        source: l.source,
        status: l.status,
        summary: l.summary,
        details: l.details ?? undefined,
        createdAt: l.created_at,
      }));
      await db.syncLogs.clear();
      await db.syncLogs.bulkPut(mappedLogs);
    }

    await updateSettings({ lastSyncedAt: new Date().toISOString() });

    const statsParts: string[] = [];
    if (pushedTasks + pulledTasks > 0) {
      statsParts.push(`Task ↑${pushedTasks}/↓${pulledTasks}`);
    }
    if (pushedSessions + pulledSessions > 0) {
      statsParts.push(`TKB ↑${pushedSessions}/↓${pulledSessions}`);
    }
    if (pushedGrades + pulledGrades > 0) {
      statsParts.push(`GPA ↑${pushedGrades}/↓${pulledGrades}`);
    }
    if (pushedDrl + pulledDrl > 0) {
      statsParts.push(`ĐRL ↑${pushedDrl}/↓${pulledDrl}`);
    }
    const baseMsg =
      statsParts.length > 0
        ? `Đồng bộ xong (${statsParts.join(' • ')}).`
        : 'Đã đồng bộ Cloud mới nhất.';

    return {
      ok: true,
      message: extraTableWarning
        ? `${baseMsg} Lưu ý: ${extraTableWarning}`
        : baseMsg,
      pushedTasks,
      pulledTasks,
      pushedSessions,
      pulledSessions,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Lỗi không xác định khi đồng bộ Cloud.';
    return {
      ok: false,
      message: msg,
      pushedTasks,
      pulledTasks,
      pushedSessions,
      pulledSessions,
    };
  }
}

/**
 * Saves the Moodle LMS .ics export URL locally and syncs it to Supabase user_settings
 * so both Vercel API and Google Apps Script immediately pick up new semesters.
 */
export async function saveLmsIcsUrl(rawUrl: string): Promise<{
  ok: boolean;
  message: string;
}> {
  const trimmed = rawUrl.trim();
  if (trimmed) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        return { ok: false, message: 'Link LMS .ics phải bắt đầu bằng https://' };
      }
    } catch {
      return { ok: false, message: 'Link không đúng định dạng URL hợp lệ.' };
    }
  }

  await updateSettings({ lmsIcsUrl: trimmed, settingsDirty: true });

  if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return {
      ok: true,
      message: 'Đã lưu tạm trên máy — sẽ tự đẩy lên Cloud khi có mạng & đăng nhập.',
    };
  }

  const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(label)), ms);
      promise.then(
        (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        (err) => {
          clearTimeout(timer);
          reject(err);
        },
      );
    });

  try {
    const user = await withTimeout(
      getCurrentUser(),
      12_000,
      'Kết nối Supabase quá lâu (mạng chậm hoặc bị chặn). Link đã lưu trên máy — thử bấm lại khi mạng ổn định hơn.',
    );
    if (!user) {
      return {
        ok: true,
        message: 'Đã lưu trên máy — hãy đăng nhập Cloud Sync để đồng bộ sang Apps Script.',
      };
    }

    const current = await ensureDefaultSettings();
    const { error } = await withTimeout(
      Promise.resolve(
        supabase.from('user_settings').upsert(
          {
            user_id: user.id,
            lms_ics_url: trimmed,
            campus_preset: current.campusPreset,
            semester_key: current.semesterKey,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' },
        ),
      ),
      12_000,
      'Lưu lên Cloud quá 12 giây (mạng yếu). Link đã được lưu tạm trên máy — thử lại bằng 4G hoặc Wi-Fi khác nhé.',
    );

    if (error) {
      return {
        ok: false,
        message: `Lưu lên Supabase thất bại (${error.message}). Hãy chắc chắn đã chạy bảng user_settings trong schema.sql.`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Không thể kết nối Cloud (timeout). Link đã lưu trên máy — vui lòng thử lại.',
    };
  }

  await updateSettings({ settingsDirty: false });
  return {
    ok: true,
    message: trimmed
      ? 'Đã lưu link LMS lên Cloud! Cả Vercel lẫn Google Apps Script sẽ tự dùng link mới này.'
      : 'Đã xóa link LMS trong Cài đặt Cloud (sẽ quay lại dùng biến dự phòng nếu có).',
  };
}

/**
 * Triggers immediate server-side LMS .ics sync via Vercel API (/api/lms-sync)
 * and pulls the freshly synced deadlines into IndexedDB.
 */
export async function triggerImmediateLmsSync(): Promise<{
  ok: boolean;
  message: string;
}> {
  const token = await getAccessToken();
  if (!token) {
    return {
      ok: false,
      message: 'Cần đăng nhập Cloud Sync trước khi quét LMS từ server.',
    };
  }

  try {
    const res = await fetch('/api/lms-sync', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    const rawText = await res.text();
    let data: { ok?: boolean; message?: string; error?: string } = {};
    try {
      data = rawText ? (JSON.parse(rawText) as typeof data) : {};
    } catch {
      return {
        ok: false,
        message: `Server trả lỗi (HTTP ${res.status}): ${rawText.slice(0, 140)}`,
      };
    }
    if (!res.ok) {
      return { ok: false, message: data.error || data.message || `HTTP ${res.status}` };
    }
    await syncWithCloud();
    return { ok: true, message: data.message || 'Đã quét xong LMS OU!' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Không thể gọi /api/lms-sync (kiểm tra triển khai Vercel).',
    };
  }
}

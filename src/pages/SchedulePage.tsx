import { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  Wifi,
} from 'lucide-react';
import type { ClassSession } from '../types/models';
import {
  formatDateShortVN,
  formatTimeHHMM,
  getWeekDates,
  toLocalDateKey,
} from '../lib/dateUtils';
import { downloadTextFile, exportScheduleToIcs } from '../lib/icsExporter';

interface SchedulePageProps {
  sessions: ClassSession[];
  onOpenImport: () => void;
}

export function SchedulePage({ sessions, onOpenImport }: SchedulePageProps) {
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [modeFilter, setModeFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [viewMode, setViewMode] = useState<'week' | 'courses'>('week');

  const activeSessions = useMemo(
    () => sessions.filter((s) => !s.deletedAt),
    [sessions],
  );

  const filteredSessions = useMemo(
    () =>
      activeSessions.filter((s) => {
        if (modeFilter === 'online') return s.isOnline;
        if (modeFilter === 'offline') return !s.isOnline;
        return true;
      }),
    [activeSessions, modeFilter],
  );

  const weekInfo = useMemo(() => getWeekDates(anchorDate), [anchorDate]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, ClassSession[]>();
    for (const s of filteredSessions) {
      const list = map.get(s.date) ?? [];
      list.push(s);
      map.set(s.date, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.startAt.localeCompare(b.startAt));
    }
    return map;
  }, [filteredSessions]);

  const weekSessionCount = useMemo(
    () =>
      weekInfo.days.reduce(
        (acc, d) => acc + (sessionsByDate.get(d.dateKey)?.length ?? 0),
        0,
      ),
    [weekInfo, sessionsByDate],
  );

  const courseGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        courseCode: string;
        courseName: string;
        credits: number;
        lecturer: string;
        className: string;
        sessions: ClassSession[];
      }
    >();
    for (const s of activeSessions) {
      const existing = map.get(s.courseCode);
      if (!existing) {
        map.set(s.courseCode, {
          courseCode: s.courseCode,
          courseName: s.courseName,
          credits: s.credits,
          lecturer: s.lecturer,
          className: s.className,
          sessions: [s],
        });
      } else {
        existing.sessions.push(s);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.courseCode.localeCompare(b.courseCode),
    );
  }, [activeSessions]);

  const shiftWeek = (deltaWeeks: number) => {
    setAnchorDate((prev) => {
      const next = new Date(prev);
      next.setDate(prev.getDate() + deltaWeeks * 7);
      return next;
    });
  };

  const jumpToNearestSessionWeek = () => {
    if (activeSessions.length === 0) return;
    const todayKey = toLocalDateKey(new Date());
    const upcoming = activeSessions
      .map((s) => s.date)
      .sort()
      .find((d) => d >= todayKey);
    const targetDateStr = upcoming ?? activeSessions[0].date;
    const [y, m, d] = targetDateStr.split('-').map(Number);
    setAnchorDate(new Date(y, m - 1, d));
  };

  const handleExportIcs = () => {
    if (activeSessions.length === 0) return;
    const ics = exportScheduleToIcs(activeSessions, 'TKB OU');
    downloadTextFile('TKB-OU.ics', ics);
  };

  const pendingGcalCount = activeSessions.filter(
    (s) => s.gcalSyncStatus === 'pending',
  ).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Thời khóa biểu (TKB OU)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            {activeSessions.length > 0
              ? `${courseGroups.length} môn • ${activeSessions.length} buổi học${
                  pendingGcalCount > 0
                    ? ` • ${pendingGcalCount} buổi chờ Apps Script đồng bộ Google Calendar`
                    : ' • Đã đồng bộ Google Calendar'
                }`
              : 'Nhập file Excel .xlsx từ tienichsv.ou.edu.vn để lưu offline & đồng bộ Google Calendar.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeSessions.length > 0 && (
            <button
              type="button"
              onClick={handleExportIcs}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700/80 transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất .ics
            </button>
          )}
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Import TKB .xlsx
          </button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-slate-900/70 border border-slate-800">
        <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setViewMode('week')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              viewMode === 'week'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Theo tuần
          </button>
          <button
            type="button"
            onClick={() => setViewMode('courses')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              viewMode === 'courses'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Theo môn ({courseGroups.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {(['all', 'offline', 'online'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setModeFilter(m)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                modeFilter === m
                  ? 'bg-slate-800 text-sky-300 ring-1 ring-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {m === 'all' ? 'Tất cả' : m === 'online' ? 'Online' : 'Tại phòng'}
            </button>
          ))}
        </div>
      </div>

      {activeSessions.length === 0 ? (
        <div className="p-10 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center space-y-3">
          <Calendar className="w-10 h-10 text-slate-600 mx-auto" />
          <div className="text-base font-semibold text-slate-200">
            Chưa có dữ liệu thời khóa biểu
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Chọn file Excel TKB tải từ cổng sinh viên OU (hỗ trợ cả khung giờ Nhà Bè &amp; 283 Lý Thường Kiệt, tự lọc bỏ dòng BHYT).
          </p>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Import file TKB (.xlsx)
          </button>
        </div>
      ) : viewMode === 'week' ? (
        <div className="space-y-4">
          {/* Week navigation */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftWeek(-1)}
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Tuần trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="text-center">
              <div className="text-sm font-bold text-white">
                {weekInfo.days[0].shortDate} – {weekInfo.days[6].shortDate}/
                {weekInfo.monday.getFullYear()}
              </div>
              <div className="flex items-center justify-center gap-2 mt-0.5">
                <button
                  type="button"
                  onClick={() => setAnchorDate(new Date())}
                  className="text-[11px] font-medium text-sky-400 hover:underline cursor-pointer"
                >
                  Về tuần này
                </button>
                {weekSessionCount === 0 && (
                  <>
                    <span className="text-slate-600">•</span>
                    <button
                      type="button"
                      onClick={jumpToNearestSessionWeek}
                      className="text-[11px] font-medium text-emerald-400 hover:underline cursor-pointer"
                    >
                      Tới tuần có lịch học
                    </button>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => shiftWeek(1)}
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Tuần sau"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 7-day stacked / responsive grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {weekInfo.days.map((day) => {
              const daySessions = sessionsByDate.get(day.dateKey) ?? [];
              return (
                <div
                  key={day.dateKey}
                  className={`rounded-2xl border p-3.5 ${
                    day.isToday
                      ? 'bg-sky-950/20 border-sky-500/40'
                      : 'bg-slate-900/60 border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-800/70">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                          day.isToday
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {day.label}
                      </span>
                      <span className="text-xs font-medium text-slate-300">
                        {day.shortDate}
                      </span>
                      {day.isToday && (
                        <span className="text-[11px] font-semibold text-sky-400">
                          Hôm nay
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {daySessions.length} buổi
                    </span>
                  </div>

                  {daySessions.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">Trống lịch</p>
                  ) : (
                    <div className="space-y-2.5">
                      {daySessions.map((s) => (
                        <div
                          key={s.id}
                          className="p-3 rounded-xl bg-slate-950/90 border border-slate-800/80 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                s.isOnline
                                  ? 'bg-cyan-500/15 text-cyan-300'
                                  : 'bg-emerald-500/15 text-emerald-300'
                              }`}
                            >
                              {s.isOnline ? (
                                <Wifi className="w-3 h-3" />
                              ) : (
                                <Building2 className="w-3 h-3" />
                              )}
                              {s.isOnline ? `ONLINE • ${s.room}` : s.room}
                            </span>

                            <span className="font-mono text-xs font-semibold text-sky-300">
                              {formatTimeHHMM(s.startAt)} – {formatTimeHHMM(s.endAt)}
                            </span>
                          </div>

                          <div className="font-semibold text-sm text-white">
                            {s.courseName}
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span>
                              {s.courseCode} • Tiết {s.startPeriod}–
                              {s.startPeriod + s.periodCount - 1} • GV: {s.lecturer || '—'}
                            </span>
                            {s.gcalSyncStatus === 'synced' ? (
                              <span
                                title="Đã đồng bộ Google Calendar"
                                className="inline-flex items-center gap-1 text-emerald-400"
                              >
                                <CheckCircle2 className="w-3 h-3" /> GCal
                              </span>
                            ) : (
                              <span
                                title="Chờ Apps Script đồng bộ lên Google Calendar"
                                className="inline-flex items-center gap-1 text-slate-500"
                              >
                                <Clock className="w-3 h-3" /> Chờ GCal
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Courses Overview */
        <div className="space-y-3">
          {courseGroups.map((course) => {
            const sorted = [...course.sessions].sort((a, b) =>
              a.date.localeCompare(b.date),
            );
            const onlineCnt = sorted.filter((s) => s.isOnline).length;
            const offlineCnt = sorted.length - onlineCnt;
            return (
              <div
                key={course.courseCode}
                className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-mono text-sky-400">
                      {course.courseCode} • {course.className} • {course.credits} TC
                    </span>
                    <h3 className="text-base font-bold text-white mt-0.5">
                      {course.courseName}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Giảng viên: {course.lecturer || 'Đang cập nhật'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    {onlineCnt > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 text-cyan-300 font-medium">
                        {onlineCnt} Online
                      </span>
                    )}
                    {offlineCnt > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 font-medium">
                        {offlineCnt} Tại phòng
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-800/70">
                  {sorted.map((s) => (
                    <span
                      key={s.id}
                      className={`px-2 py-1 rounded-lg text-[11px] font-mono ${
                        s.isOnline
                          ? 'bg-cyan-950/60 text-cyan-300 border border-cyan-500/25'
                          : 'bg-slate-950 text-slate-300 border border-slate-800'
                      }`}
                    >
                      T{s.dayOfWeek} {formatDateShortVN(s.date)} ({formatTimeHHMM(s.startAt)})
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

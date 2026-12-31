import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  BarChart3,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Link2,
  RefreshCw,
  Repeat2,
  Send,
  Smartphone,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  fetchOwnerUsageStats,
  triggerWeeklyDigestTest,
  type DailyActivityBucket,
  type OwnerUsageStats,
} from '../lib/usageClient';

interface OwnerStatsSectionProps {
  expanded: boolean;
  onToggle: () => void;
  sectionRef?: RefObject<HTMLElement | null>;
  userId?: string | null;
}

/**
 * Owner-only anonymous Usage Stats & Weekly Digest panel.
 * Completely hidden (`return null`) for guests and non-owner student accounts!
 */
export function OwnerStatsSection({
  expanded,
  onToggle,
  sectionRef,
  userId,
}: OwnerStatsSectionProps) {
  const [isAdmin, setIsAdmin] = useState(false);
  const [stats, setStats] = useState<OwnerUsageStats | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [digestBusy, setDigestBusy] = useState(false);
  const [digestMsg, setDigestMsg] = useState<{ ok: boolean; msg: string } | null>(null);

  // Monotonic request ID prevents stale out-of-order responses from overwriting newer counts
  const fetchSeqRef = useRef(0);
  const prevExpandedRef = useRef(expanded);

  const loadStats = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    if (!userId) {
      setIsAdmin(false);
      setStats(null);
      setSelectedDayKey(null);
      setError(null);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchOwnerUsageStats();
      if (seq !== fetchSeqRef.current) return;
      if (res.error) {
        setError(res.error);
      } else {
        setError(null);
        setIsAdmin(res.isAdmin);
        setStats(res.stats);
        if (res.stats) {
          setSelectedDayKey((prev) =>
            prev && res.stats?.dailyTrend.some((d) => d.dayKey === prev)
              ? prev
              : res.stats?.todayKey ?? null,
          );
        }
      }
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [userId]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  // Refresh ONLY when transitioning from collapsed -> expanded (avoids double concurrent fetch on mount!)
  useEffect(() => {
    const wasExpanded = prevExpandedRef.current;
    prevExpandedRef.current = expanded;
    if (!wasExpanded && expanded && userId && isAdmin) {
      void loadStats();
    }
  }, [expanded, userId, isAdmin, loadStats]);

  if (!isAdmin) return null;

  const handleSendWeeklyTest = async () => {
    setDigestBusy(true);
    setDigestMsg(null);
    try {
      const res = await triggerWeeklyDigestTest();
      setDigestMsg({ ok: res.ok, msg: res.message });
    } finally {
      setDigestBusy(false);
    }
  };

  const dailyTrend: DailyActivityBucket[] = stats?.dailyTrend ?? [];
  const rawMax = Math.max(1, ...dailyTrend.map((d) => d.devices));
  // Nice rounded upper grid bound (e.g., 5, 10, 20, 50, ...) for cleaner visual proportions
  const niceMax =
    rawMax <= 5
      ? Math.max(4, rawMax)
      : rawMax <= 20
        ? Math.ceil(rawMax / 5) * 5
        : Math.ceil(rawMax / 10) * 10;
  const midTick = Math.round(niceMax / 2);

  const selectedDay =
    dailyTrend.find((d) => d.dayKey === selectedDayKey) ??
    dailyTrend[dailyTrend.length - 1] ??
    null;
  const selectedDayIdx = selectedDay
    ? dailyTrend.findIndex((d) => d.dayKey === selectedDay.dayKey)
    : -1;
  const prevOfSelectedDay = selectedDayIdx > 0 ? dailyTrend[selectedDayIdx - 1] : null;
  const isSelectedToday = Boolean(selectedDay && stats && selectedDay.dayKey === stats.todayKey);

  const todayNew = stats?.devices.todayNew ?? 0;
  const todayReturning = stats?.devices.todayReturning ?? 0;
  const yesterdayUnique = stats?.devices.yesterdayUnique ?? 0;
  const returnedFromYesterday = stats?.devices.returnedFromYesterday ?? 0;
  const retentionFromYesterdayPct =
    yesterdayUnique > 0
      ? Math.round((returnedFromYesterday / yesterdayUnique) * 100)
      : null;

  const updatedTimeLabel = stats?.generatedAt
    ? new Date(stats.generatedAt).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <section
      ref={sectionRef}
      className="rounded-2xl bg-slate-900/80 border border-indigo-500/30 overflow-hidden"
    >
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                Thống kê người dùng OUMate
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/15 text-indigo-300 shrink-0">
                Chủ dự án
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              {stats
                ? `${stats.accounts.total} tài khoản • Hôm nay ${stats.devices.todayUnique} (${todayNew} mới, ${todayReturning} quay lại)`
                : 'Theo dõi người mới, người quay lại & báo cáo Push tuần'}
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-slate-800/80 space-y-4">
          {error && (
            <p className="text-xs p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300">
              {error}
            </p>
          )}

          {stats && (
            <>
              {/* 4 KPI Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Users className="w-3 h-3 text-sky-400 shrink-0" />
                    Tài khoản
                  </div>
                  <div className="text-xl font-bold text-white mt-0.5 tabular-nums">
                    {stats.accounts.total}
                  </div>
                  <div className="text-[10.5px] text-emerald-400 mt-0.5 leading-snug">
                    +{stats.accounts.newLast7Days} tuần này
                    {stats.accounts.newToday > 0 ? ` (+${stats.accounts.newToday} hôm nay)` : ''}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Hôm nay</div>
                  <div className="text-xl font-bold text-emerald-400 mt-0.5 tabular-nums">
                    {stats.devices.todayUnique}
                  </div>
                  <div className="text-[10.5px] text-slate-400 mt-0.5 leading-snug">
                    <span className="text-emerald-400 font-semibold">{todayNew} mới</span> •{' '}
                    <span className="text-sky-400 font-semibold">{todayReturning} quay lại</span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Hoạt động 7 ngày</div>
                  <div className="text-xl font-bold text-indigo-300 mt-0.5 tabular-nums">
                    {stats.devices.last7DaysUnique}
                  </div>
                  <div className="text-[10.5px] text-slate-400 mt-0.5 leading-snug">
                    {stats.devices.last7DaysSignedIn} TK • {stats.devices.last7DaysGuests} khách
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Smartphone className="w-3 h-3 text-amber-400 shrink-0" />
                    Tổng thiết bị
                  </div>
                  <div className="text-xl font-bold text-amber-300 mt-0.5 tabular-nums">
                    {stats.devices.totalUnique}
                  </div>
                  <div className="text-[10.5px] text-slate-400 mt-0.5 leading-snug">
                    {stats.devices.mobileSharePct}% di động • {stats.devices.pwaInstalledUnique} PWA
                  </div>
                </div>
              </div>

              {/* Yesterday -> Today Retention Summary Banner */}
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                <div className="flex items-start sm:items-center gap-2 min-w-0">
                  <Repeat2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5 sm:mt-0" />
                  <div className="text-slate-300 leading-snug">
                    <strong>Giữ chân qua ngày:</strong>{' '}
                    {yesterdayUnique > 0 ? (
                      <>
                        Trong <strong>{yesterdayUnique}</strong> thiết bị hôm qua, có{' '}
                        <strong className="text-sky-400">
                          {returnedFromYesterday} thiết bị quay lại hôm nay
                        </strong>{' '}
                        ({retentionFromYesterdayPct}%), cộng thêm{' '}
                        <strong className="text-emerald-400">{todayNew} người mới</strong>
                        {todayReturning > returnedFromYesterday
                          ? ` và ${todayReturning - returnedFromYesterday} người cũ từ các ngày trước quay lại.`
                          : '.'}
                      </>
                    ) : (
                      <>
                        Hôm nay có <strong className="text-emerald-400">{todayNew} người mới</strong>{' '}
                        và <strong className="text-sky-400">{todayReturning} người cũ quay lại</strong>.
                      </>
                    )}
                  </div>
                </div>
                {updatedTimeLabel && (
                  <span className="text-[10.5px] text-slate-500 font-mono whitespace-nowrap shrink-0">
                    Cập nhật {updatedTimeLabel}
                  </span>
                )}
              </div>

              {/* Upgraded 7-Day Stacked Bar Chart (New vs Returning, with Y-gridlines & Interactive Day Inspector) */}
              <div className="p-3.5 sm:p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-100">
                      Người dùng hoạt động 7 ngày gần nhất (giờ VN)
                    </div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">
                      Chạm vào từng cột ngày để xem chi tiết số người mới và số người quay lại.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-300">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 shrink-0" />
                      Người mới
                    </span>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className="w-2.5 h-2.5 rounded-sm bg-sky-500 shrink-0" />
                      Quay lại
                    </span>
                  </div>
                </div>

                {/* Plot Area with Left Y-Axis Scale & Horizontal Gridlines */}
                <div className="relative flex gap-2 pt-2">
                  {/* Y-axis labels */}
                  <div className="flex flex-col justify-between text-[10px] font-mono text-slate-500 pb-9 pr-1 text-right w-7 shrink-0 select-none">
                    <span>{niceMax}</span>
                    <span>{midTick}</span>
                    <span>0</span>
                  </div>

                  {/* Bars + Horizontal Guide Lines */}
                  <div className="relative flex-1 min-w-0">
                    {/* Horizontal guide lines aligned to plot zone (above the 36px date label footer) */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-5 bottom-9 flex flex-col justify-between"
                    >
                      <div className="border-t border-dashed border-slate-800/90" />
                      <div className="border-t border-dashed border-slate-800/70" />
                      <div className="border-t border-slate-700/80" />
                    </div>

                    <div className="relative grid grid-cols-7 gap-1 sm:gap-2">
                      {dailyTrend.map((day) => {
                        const isToday = day.dayKey === stats.todayKey;
                        const isSelected = selectedDay?.dayKey === day.dayKey;
                        const newCnt = day.newDevices ?? 0;
                        const retCnt = day.returningDevices ?? Math.max(0, day.devices - newCnt);
                        const totalHeightPct =
                          day.devices > 0
                            ? Math.max(8, Math.round((day.devices / niceMax) * 100))
                            : 0;
                        const newSharePct =
                          day.devices > 0 ? Math.round((newCnt / day.devices) * 100) : 0;
                        const retSharePct = day.devices > 0 ? 100 - newSharePct : 0;

                        return (
                          <button
                            key={day.dayKey}
                            type="button"
                            onClick={() => setSelectedDayKey(day.dayKey)}
                            title={`${day.weekdayLabel ? `${day.weekdayLabel} ` : ''}${day.label}: ${day.devices} thiết bị (${newCnt} mới, ${retCnt} quay lại • ${day.signedIn} TK, ${day.guests} khách)`}
                            className={`group flex flex-col items-center rounded-xl py-1 px-0.5 transition cursor-pointer ${
                              isSelected
                                ? 'bg-sky-500/12 ring-1 ring-sky-500/45'
                                : 'hover:bg-slate-800/50'
                            }`}
                          >
                            {/* Total count label above bar */}
                            <span
                              className={`text-[11px] font-mono font-bold leading-4 h-4 tabular-nums ${
                                isSelected || isToday
                                  ? 'text-white'
                                  : day.devices > 0
                                    ? 'text-slate-300'
                                    : 'text-slate-600'
                              }`}
                            >
                              {day.devices}
                            </span>

                            {/* 140px bar plot track */}
                            <div className="w-full max-w-[30px] h-32 flex items-end justify-center pt-1">
                              {day.devices > 0 ? (
                                <div
                                  style={{ height: `${totalHeightPct}%` }}
                                  className="w-full rounded-t-lg overflow-hidden flex flex-col justify-end shadow-sm"
                                >
                                  {newCnt > 0 && (
                                    <div
                                      style={{ height: `${newSharePct}%` }}
                                      className="w-full bg-emerald-500 min-h-[3px]"
                                    />
                                  )}
                                  {retCnt > 0 && (
                                    <div
                                      style={{ height: `${retSharePct}%` }}
                                      className="w-full bg-sky-500 min-h-[3px]"
                                    />
                                  )}
                                </div>
                              ) : (
                                <div className="w-full h-[3px] rounded-full bg-slate-800" />
                              )}
                            </div>

                            {/* Weekday + DD/MM date labels */}
                            <div className="mt-1.5 flex flex-col items-center leading-tight h-7 justify-center">
                              <span
                                className={`text-[10px] font-semibold ${
                                  isToday
                                    ? 'text-sky-400'
                                    : isSelected
                                      ? 'text-slate-200'
                                      : 'text-slate-400'
                                }`}
                              >
                                {isToday ? 'Nay' : day.weekdayLabel || ''}
                              </span>
                              <span
                                className={`text-[9.5px] font-mono tabular-nums ${
                                  isSelected || isToday ? 'text-slate-200 font-semibold' : 'text-slate-500'
                                }`}
                              >
                                {day.label}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Selected Day Interactive Breakdown */}
                {selectedDay && (
                  <div className="pt-2.5 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11.5px]">
                    <div className="font-semibold text-white">
                      {selectedDay.weekdayLabel ? `${selectedDay.weekdayLabel}, ` : ''}
                      {selectedDay.label}
                      {isSelectedToday ? ' (Hôm nay)' : ''}:{' '}
                      <span className="text-sky-400">{selectedDay.devices} thiết bị</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 font-semibold">
                        <UserPlus className="w-3 h-3 shrink-0" />
                        {selectedDay.newDevices ?? 0} mới
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 font-semibold">
                        <Repeat2 className="w-3 h-3 shrink-0" />
                        {selectedDay.returningDevices ??
                          Math.max(0, selectedDay.devices - (selectedDay.newDevices ?? 0))}{' '}
                        quay lại
                        {prevOfSelectedDay && prevOfSelectedDay.devices > 0
                          ? ` (${selectedDay.returnedFromPrevDay ?? 0} từ ${prevOfSelectedDay.label})`
                          : ''}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                        {selectedDay.signedIn} TK • {selectedDay.guests} khách
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Anonymous Feature Adoption Counters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400 inline-flex items-center gap-1">
                    <CalendarDays className="w-3.5 h-3.5 text-emerald-400" /> TKB
                  </span>
                  <strong className="text-white font-mono">{stats.adoption.withSchedule}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400 inline-flex items-center gap-1">
                    <GraduationCap className="w-3.5 h-3.5 text-sky-400" /> GPA
                  </span>
                  <strong className="text-white font-mono">{stats.adoption.withGrades}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400 inline-flex items-center gap-1">
                    <Bell className="w-3.5 h-3.5 text-amber-400" /> Push
                  </span>
                  <strong className="text-white font-mono">{stats.adoption.withPush}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400 inline-flex items-center gap-1">
                    <Link2 className="w-3.5 h-3.5 text-indigo-400" /> LMS
                  </span>
                  <strong className="text-white font-mono">{stats.adoption.withLms}</strong>
                </div>
              </div>
            </>
          )}

          {/* Automated Notification Info + Manual Actions */}
          <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-[11.5px] text-slate-300 leading-relaxed space-y-1">
            <div className="font-semibold text-indigo-300">
              Thông báo tự động dành riêng cho bạn
            </div>
            <p className="text-slate-400">
              • <strong>Gom đăng ký mỗi 10 phút:</strong> Tự gộp các lượt đăng ký mới thành 1 thông báo Push duy nhất mỗi 10 phút và im lặng trong giờ ngủ (22:30–07:00).<br />
              • <strong>Tổng kết tuần:</strong> Tự gửi 1 bản tin Push vào <strong>20:00 tối Chủ Nhật</strong> hằng tuần (chỉ đếm số liệu ẩn danh, không đọc dữ liệu riêng tư của sinh viên).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadStats()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Đang tải...' : 'Làm mới số liệu'}
            </button>
            <button
              type="button"
              disabled={digestBusy}
              onClick={() => void handleSendWeeklyTest()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {digestBusy ? 'Đang gửi...' : 'Gửi thử Push tổng kết tuần'}
            </button>
          </div>

          {digestMsg && (
            <p
              className={`text-xs p-2.5 rounded-xl border ${
                digestMsg.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {digestMsg.msg}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

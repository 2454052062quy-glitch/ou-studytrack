import { useCallback, useEffect, useState, type RefObject } from 'react';
import {
  BarChart3,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Link2,
  RefreshCw,
  Send,
  Smartphone,
  Users,
} from 'lucide-react';
import {
  fetchOwnerUsageStats,
  triggerWeeklyDigestTest,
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [digestBusy, setDigestBusy] = useState(false);
  const [digestMsg, setDigestMsg] = useState<{ ok: boolean; msg: string } | null>(null);

  const loadStats = useCallback(async () => {
    if (!userId) {
      setIsAdmin(false);
      setStats(null);
      setError(null);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchOwnerUsageStats();
      if (res.error) {
        setError(res.error);
      } else {
        setError(null);
        setIsAdmin(res.isAdmin);
        setStats(res.stats);
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    if (expanded && userId && isAdmin) {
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

  const maxDaily = Math.max(1, ...(stats?.dailyTrend.map((d) => d.devices) ?? [1]));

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
                ? `${stats.accounts.total} tài khoản • ${stats.devices.last7DaysUnique} thiết bị 7 ngày qua (ẩn danh)`
                : 'Theo dõi tài khoản, khách ghé app & báo cáo Push tuần'}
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
                  <div className="text-xl font-bold text-white mt-0.5">
                    {stats.accounts.total}
                  </div>
                  <div className="text-[10.5px] text-emerald-400 mt-0.5">
                    +{stats.accounts.newLast7Days} tuần này
                    {stats.accounts.newToday > 0 ? ` (+${stats.accounts.newToday} hôm nay)` : ''}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Hoạt động 7 ngày</div>
                  <div className="text-xl font-bold text-indigo-300 mt-0.5">
                    {stats.devices.last7DaysUnique}
                  </div>
                  <div className="text-[10.5px] text-slate-400 mt-0.5">
                    {stats.devices.last7DaysSignedIn} TK • {stats.devices.last7DaysGuests} khách
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Hôm nay</div>
                  <div className="text-xl font-bold text-emerald-400 mt-0.5">
                    {stats.devices.todayUnique}
                  </div>
                  <div className="text-[10.5px] text-slate-400 mt-0.5">
                    {stats.devices.todaySignedIn} TK • {stats.devices.todayGuests} khách
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Smartphone className="w-3 h-3 text-amber-400 shrink-0" />
                    Tổng thiết bị
                  </div>
                  <div className="text-xl font-bold text-amber-300 mt-0.5">
                    {stats.devices.totalUnique}
                  </div>
                  <div className="text-[10.5px] text-slate-400 mt-0.5">
                    {stats.devices.mobileSharePct}% di động • {stats.devices.pwaInstalledUnique} PWA
                  </div>
                </div>
              </div>

              {/* 7-Day Mini Bar Chart */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-200">
                    Thiết bị hoạt động 7 ngày gần nhất (giờ VN)
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    Khách + Đã đăng nhập
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5 items-end h-20 pt-2">
                  {stats.dailyTrend.map((day) => {
                    const heightPct =
                      day.devices > 0 ? Math.max(14, Math.round((day.devices / maxDaily) * 100)) : 6;
                    return (
                      <div key={day.dayKey} className="flex flex-col items-center gap-1 h-full justify-end">
                        <span className="text-[10px] font-mono text-slate-300">
                          {day.devices}
                        </span>
                        <div className="w-full max-w-[26px] flex-1 flex items-end">
                          <div
                            style={{ height: `${heightPct}%` }}
                            title={`${day.label}: ${day.devices} thiết bị (${day.signedIn} đã đăng nhập, ${day.guests} khách)`}
                            className={`w-full rounded-t-md transition-all ${
                              day.devices > 0
                                ? 'bg-gradient-to-t from-indigo-600 to-sky-400'
                                : 'bg-slate-800/80'
                            }`}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-slate-500">
                          {day.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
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
              • <strong>Gom đăng ký mỗi 10 phút:</strong> Tự gộp các lượt đăng ký mới thành 1 thông báo Push duy nhất mỗi 10 phút (chống báo liên tục khi đông sinh viên vào cùng lúc).<br />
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

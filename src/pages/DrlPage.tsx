import { useMemo, useState } from 'react';
import {
  Award,
  Bell,
  Building2,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Filter,
  Plus,
  Search,
  Trash2,
  Wifi,
} from 'lucide-react';
import type {
  DrlActivity,
  DrlEventType,
  DrlFormat,
  SemesterSummary,
} from '../types/models';
import {
  classifyDrlScore,
  OU_DRL_ARTICLES,
  OU_DRL_CAMPUSES,
  OU_DRL_EVENT_TYPES,
} from '../lib/ouDrlParser';
import { formatDateTimeVN } from '../lib/dateUtils';

interface DrlPageProps {
  semesterKey: string;
  activities: DrlActivity[];
  summaries: SemesterSummary[];
  onOpenImport: () => void;
  onOpenAddEvent: (status: 'upcoming' | 'earned') => void;
  onMarkEventEarned: (activity: DrlActivity) => Promise<void>;
  onCreateReminderForEvent: (activity: DrlActivity) => Promise<void>;
  onDeleteActivity: (id: string) => Promise<void>;
}

export function DrlPage({
  semesterKey,
  activities,
  summaries,
  onOpenImport,
  onOpenAddEvent,
  onMarkEventEarned,
  onCreateReminderForEvent,
  onDeleteActivity,
}: DrlPageProps) {
  const [subTab, setSubTab] = useState<'progress' | 'events'>('progress');
  // Base score estimate for automatic Điều 1 (GPA/chuyên cần) + Điều 6 (nội quy) so student can estimate final semester score
  const [estimatedBaseScore, setEstimatedBaseScore] = useState<number>(65);

  // Filters inspired by OU SmartGrade (/diem-ren-luyen)
  const [search, setSearch] = useState('');
  const [articleFilter, setArticleFilter] = useState<number | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<DrlEventType | 'all'>('all');
  const [formatFilter, setFormatFilter] = useState<DrlFormat | 'all'>('all');
  const [campusFilter, setCampusFilter] = useState<string>('all');

  const activeItems = useMemo(
    () => activities.filter((a) => !a.deletedAt),
    [activities],
  );

  const earnedItems = useMemo(
    () =>
      activeItems
        .filter((a) => a.status === 'earned' && a.semesterKey === semesterKey)
        .sort((a, b) => a.article - b.article),
    [activeItems, semesterKey],
  );

  const upcomingItems = useMemo(
    () => activeItems.filter((a) => a.status === 'upcoming'),
    [activeItems],
  );

  const articleBreakdown = useMemo(() => {
    return OU_DRL_ARTICLES.map((meta) => {
      const items = earnedItems.filter((a) => a.article === meta.article);
      const rawEarned = items.reduce((acc, i) => acc + i.score, 0);
      const cappedEarned = Math.min(meta.maxScore, rawEarned);
      return {
        ...meta,
        items,
        rawEarned,
        cappedEarned,
        remainingCap: Math.max(0, meta.maxScore - cappedEarned),
      };
    });
  }, [earnedItems]);

  const earnedActivityTotal = useMemo(
    () => articleBreakdown.reduce((acc, a) => acc + a.cappedEarned, 0),
    [articleBreakdown],
  );

  const projectedTotal = Math.min(100, estimatedBaseScore + earnedActivityTotal);
  const projectedRank = classifyDrlScore(projectedTotal);

  const drlHistory = useMemo(
    () =>
      summaries
        .filter((s) => s.drlScore !== null)
        .sort((a, b) => a.semesterOrder - b.semesterOrder),
    [summaries],
  );

  const latestCumDrl = useMemo(() => {
    const withCum = [...summaries]
      .filter((s) => s.cumDrlScore !== null)
      .sort((a, b) => b.semesterOrder - a.semesterOrder);
    return withCum[0]?.cumDrlScore ?? null;
  }, [summaries]);

  const filteredUpcoming = useMemo(() => {
    const q = search.trim().toLowerCase();
    return upcomingItems
      .filter((item) => {
        if (articleFilter !== 'all' && item.article !== articleFilter) return false;
        if (typeFilter !== 'all' && item.eventType !== typeFilter) return false;
        if (formatFilter !== 'all' && item.format !== formatFilter) return false;
        if (campusFilter !== 'all' && item.campus !== campusFilter) return false;
        if (q) {
          const hay = `${item.eventName} ${item.evidenceDetail} ${item.campus}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        (a.registerDeadline ?? '9999').localeCompare(b.registerDeadline ?? '9999'),
      );
  }, [upcomingItems, search, articleFilter, typeFilter, formatFilter, campusFilter]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Điểm rèn luyện (ĐRL OU)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Nhập minh chứng từ file PDF / Paste trang{' '}
            <a
              href="https://renluyensv.ou.edu.vn/"
              target="_blank"
              rel="noreferrer"
              className="text-violet-400 hover:underline"
            >
              renluyensv.ou.edu.vn
            </a>
            , theo dõi Điều 1–6 và đặt nhắc săn slot sự kiện.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-violet-600 hover:bg-violet-500 text-white transition cursor-pointer"
          >
            <FileUp className="w-4 h-4" />
            Import PDF / Paste ĐRL
          </button>
          <button
            type="button"
            onClick={() => onOpenAddEvent(subTab === 'events' ? 'upcoming' : 'earned')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700/80 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm sự kiện
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
          <div className="text-xs text-slate-400">Điểm hoạt động HK {semesterKey}</div>
          <div className="text-2xl font-bold text-violet-400 mt-1.5">
            +{earnedActivityTotal}
            <span className="text-sm font-normal text-slate-500"> đ</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {earnedItems.length} minh chứng đã ghi nhận
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
          <div className="text-xs text-slate-400">Ước tính cuối kỳ</div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className={`text-2xl font-bold ${projectedRank.color}`}>
              {projectedTotal}
            </span>
            <span className="text-xs font-semibold text-slate-300">
              {projectedRank.label}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {projectedTotal < 80
              ? `Thiếu ${80 - projectedTotal}đ đạt Tốt`
              : projectedTotal < 90
                ? `Thiếu ${90 - projectedTotal}đ đạt Xuất sắc`
                : 'Đã chạm mốc Xuất sắc!'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
          <div className="text-xs text-slate-400">ĐRL tích lũy (từ Bảng điểm)</div>
          <div className="text-2xl font-bold text-amber-300 mt-1.5">
            {latestCumDrl ?? '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {drlHistory.length > 0
              ? `Trung bình ${drlHistory.length} kỳ trước`
              : 'Import bảng điểm .xlsx để hiện'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
          <div className="text-xs text-slate-400">Sự kiện đang săn slot</div>
          <div className="text-2xl font-bold text-sky-400 mt-1.5">
            {upcomingItems.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            sự kiện sắp mở đăng ký
          </div>
        </div>
      </div>

      {/* Sub-tab switch */}
      <div className="flex gap-1.5 p-1.5 rounded-2xl bg-slate-900/80 border border-slate-800">
        <button
          type="button"
          onClick={() => setSubTab('progress')}
          className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold transition cursor-pointer ${
            subTab === 'progress'
              ? 'bg-violet-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Award className="w-4 h-4" />
          Tiến độ Điều 1–6 &amp; Minh chứng ({earnedItems.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('events')}
          className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold transition cursor-pointer ${
            subTab === 'events'
              ? 'bg-violet-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <CalendarClock className="w-4 h-4" />
          Săn sự kiện ĐRL ({upcomingItems.length})
        </button>
      </div>

      {subTab === 'progress' ? (
        <div className="space-y-5">
          {/* Estimator Slider */}
          <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs">
              <div className="font-semibold text-slate-200">
                Điểm nền tự động cuối kỳ (học tập + chấp hành nội quy):{' '}
                <strong className="text-sky-300">{estimatedBaseScore} điểm</strong>
              </div>
              <p className="text-[11px] text-slate-400">
                Kéo để ước lượng mức điểm cố định của trường cộng thêm với +{earnedActivityTotal}đ minh chứng hoạt động bạn đã tham gia.
              </p>
            </div>
            <input
              type="range"
              min={45}
              max={75}
              step={1}
              value={estimatedBaseScore}
              onChange={(e) => setEstimatedBaseScore(Number(e.target.value))}
              className="w-full sm:w-44 progress-slider cursor-pointer"
            />
          </div>

          {/* Điều 1 -> Điều 6 Progress Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {articleBreakdown.map((a) => {
              const pct = Math.min(100, Math.round((a.cappedEarned / a.maxScore) * 100));
              return (
                <div
                  key={a.article}
                  className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-white">{a.shortTitle}</div>
                      <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                        {a.fullTitle}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-bold text-violet-300 shrink-0">
                      {a.cappedEarned}/{a.maxScore}
                    </span>
                  </div>

                  <div className="h-2 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-violet-600 to-sky-400 transition-all"
                    />
                  </div>

                  {a.items.length > 0 ? (
                    <div className="space-y-1.5 pt-1">
                      {a.items.map((item) => (
                        <div
                          key={item.id}
                          className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800/80 flex items-start justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-200 leading-snug">
                              {item.eventName}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {item.evidenceDetail} • {item.eventType}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 font-mono font-bold text-[11px]">
                              +{item.score}
                            </span>
                            <button
                              type="button"
                              onClick={() => void onDeleteActivity(item.id)}
                              title="Xóa minh chứng"
                              className="p-1 rounded text-slate-500 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Chưa có minh chứng hoạt động trong Điều này (còn trống {a.remainingCap}đ).
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Historical DRL Timeline (extracted from OU Transcript .xlsx!) */}
          {drlHistory.length > 0 && (
            <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  Lịch sử Điểm rèn luyện các học kỳ trước
                </h3>
                <p className="text-xs text-slate-400">
                  Tự động trích xuất từ file Bảng điểm OU (.xlsx) bạn đã nhập.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                {drlHistory.map((h) => {
                  const score = h.drlScore ?? 0;
                  const cls = classifyDrlScore(score);
                  const year = Math.floor(h.semesterOrder / 10);
                  const term = h.semesterOrder % 10;
                  return (
                    <div
                      key={h.id}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1"
                    >
                      <div className="text-[11px] text-slate-400">
                        HK{term} {String(year).slice(-2)}-{String(year + 1).slice(-2)}
                      </div>
                      <div className={`text-2xl font-bold ${cls.color}`}>{score}</div>
                      <div className="text-[11px] font-semibold text-slate-300">
                        {h.drlRank || cls.label}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* SUBTAB 2: UPCOMING DRL EVENTS WITH OU SMARTGRADE-STYLE FILTERS */
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm sự kiện ĐRL (Workshop, Cuộc thi, Minigame, Chuyên đề...)"
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select
                value={articleFilter === 'all' ? 'all' : String(articleFilter)}
                onChange={(e) =>
                  setArticleFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="all">Tất cả Điều (1–6)</option>
                {OU_DRL_ARTICLES.map((a) => (
                  <option key={a.article} value={a.article}>
                    Điều {a.article}
                  </option>
                ))}
              </select>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as DrlEventType | 'all')}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="all">Mọi loại sự kiện</option>
                {OU_DRL_EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={formatFilter}
                onChange={(e) => setFormatFilter(e.target.value as DrlFormat | 'all')}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="all">Online &amp; Offline</option>
                <option value="online">Online</option>
                <option value="offline">Offline</option>
              </select>

              <select
                value={campusFilter}
                onChange={(e) => setCampusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                <option value="all">Mọi cơ sở</option>
                {OU_DRL_CAMPUSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredUpcoming.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center space-y-2.5">
              <Filter className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-200">
                Chưa có sự kiện ĐRL nào trong danh sách săn slot
              </div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Khi thấy bài đăng ĐRL trên Facebook Đoàn–Hội hoặc <code className="text-slate-200">renluyensv.ou.edu.vn</code>, bấm <strong>&ldquo;Thêm sự kiện&rdquo;</strong> để lưu lại và tự động đặt nhắc <strong>Email + Push Notification</strong> trước giờ mở đăng ký!
              </p>
              <button
                type="button"
                onClick={() => onOpenAddEvent('upcoming')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Thêm sự kiện ĐRL mới
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredUpcoming.map((ev) => (
                <div
                  key={ev.id}
                  className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-violet-500/15 text-violet-300">
                        Điều {ev.article} • +{ev.score}đ
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] bg-slate-800 text-slate-300">
                        {ev.eventType}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${
                          ev.format === 'online'
                            ? 'bg-cyan-500/15 text-cyan-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {ev.format === 'online' ? (
                          <Wifi className="w-3 h-3" />
                        ) : (
                          <Building2 className="w-3 h-3" />
                        )}
                        {ev.campus}
                      </span>
                    </div>

                    <div className="font-semibold text-sm text-white">{ev.eventName}</div>

                    {ev.registerDeadline && (
                      <div className="text-xs text-amber-300">
                        Mở / Hạn đăng ký: <strong>{formatDateTimeVN(ev.registerDeadline)}</strong>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {ev.sourceUrl && (
                      <a
                        href={ev.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-sky-300"
                        title="Mở link đăng ký"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void onCreateReminderForEvent(ev)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/30 cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      Đặt nhắc
                    </button>
                    <button
                      type="button"
                      onClick={() => void onMarkEventEarned(ev)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Đã tham gia
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteActivity(ev.id)}
                      title="Xóa"
                      className="p-2 rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

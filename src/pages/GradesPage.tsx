import { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  GraduationCap,
  RotateCcw,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { GradeRecord, LetterGrade, SemesterSummary } from '../types/models';
import {
  computeGpaAnalytics,
  OU_GRADE_SCALE,
  planGpaGoal,
  simulateGpa,
} from '../lib/ouTranscriptParser';

interface GradesPageProps {
  grades: GradeRecord[];
  summaries: SemesterSummary[];
  onOpenImport: () => void;
}

type GradesSubTab = 'overview' | 'stats' | 'simulator' | 'goal';

const SIM_GRADE_CHOICES = [
  { label: 'A / A+ (4.0)', score4: 4.0 },
  { label: 'B+ (3.5)', score4: 3.5 },
  { label: 'B (3.0)', score4: 3.0 },
  { label: 'C+ (2.5)', score4: 2.5 },
  { label: 'C (2.0)', score4: 2.0 },
  { label: 'D+ (1.5)', score4: 1.5 },
  { label: 'D (1.0)', score4: 1.0 },
];

function getLetterBadgeClass(letter: LetterGrade, isExcluded: boolean, inProgress: boolean): string {
  if (inProgress) return 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30';
  if (letter === 'M') return 'bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30';
  if (isExcluded) return 'bg-slate-800 text-slate-300 ring-1 ring-slate-700';
  if (letter === 'A+' || letter === 'A') return 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30';
  if (letter === 'B+') return 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30';
  if (letter === 'B') return 'bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30';
  if (letter === 'C+' || letter === 'C') return 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30';
  if (letter === 'D+' || letter === 'D' || letter === 'F') {
    return 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30';
  }
  return 'bg-slate-800 text-slate-400';
}

export function GradesPage({ grades, summaries, onOpenImport }: GradesPageProps) {
  const [subTab, setSubTab] = useState<GradesSubTab>('overview');
  const [collapsedSemesters, setCollapsedSemesters] = useState<Record<string, boolean>>({});
  const [simOverrides, setSimOverrides] = useState<Record<string, number>>({});
  const [targetGpa, setTargetGpa] = useState<number>(3.85);
  const [totalProgramCredits, setTotalProgramCredits] = useState<number>(125);

  const activeGrades = useMemo(
    () => grades.filter((g) => !g.deletedAt),
    [grades],
  );

  const analytics = useMemo(
    () => computeGpaAnalytics(activeGrades, summaries),
    [activeGrades, summaries],
  );

  const simulation = useMemo(
    () => simulateGpa(activeGrades, simOverrides),
    [activeGrades, simOverrides],
  );

  const goalPlan = useMemo(
    () => planGpaGoal(activeGrades, targetGpa, totalProgramCredits),
    [activeGrades, targetGpa, totalProgramCredits],
  );

  const groupedSemesters = useMemo(() => {
    const map = new Map<
      string,
      { name: string; order: number; courses: GradeRecord[]; summary?: SemesterSummary }
    >();
    const summaryMap = new Map(summaries.map((s) => [s.semesterName, s]));

    for (const g of activeGrades) {
      let group = map.get(g.semesterName);
      if (!group) {
        group = {
          name: g.semesterName,
          order: g.semesterOrder,
          courses: [],
          summary: summaryMap.get(g.semesterName),
        };
        map.set(g.semesterName, group);
      }
      group.courses.push(g);
    }

    return Array.from(map.values()).sort((a, b) => b.order - a.order);
  }, [activeGrades, summaries]);

  const inProgressCourses = useMemo(
    () => activeGrades.filter((g) => g.inProgress && !g.isExcludedFromGpa),
    [activeGrades],
  );

  const improvableCourses = useMemo(
    () =>
      activeGrades
        .filter(
          (g) =>
            !g.inProgress &&
            !g.isExcludedFromGpa &&
            !g.isExempt &&
            (g.score4 ?? 4) < 4.0,
        )
        .sort((a, b) => (a.score4 ?? 0) - (b.score4 ?? 0) || b.credits - a.credits),
    [activeGrades],
  );

  const toggleSemester = (name: string) => {
    setCollapsedSemesters((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const setOverride = (id: string, score4: number | null) => {
    setSimOverrides((prev) => {
      const next = { ...prev };
      if (score4 === null) delete next[id];
      else next[id] = score4;
      return next;
    });
  };

  const trendPoints = analytics.semesterTrends.filter((t) => t.termGpa4 !== null);
  const maxLetterCount = Math.max(
    1,
    ...Object.values(analytics.letterCounts),
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Bảng điểm &amp; Phân tích GPA
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Phân tích chuẩn quy chế OU (tự loại GDQP/GDTC/Bảo lưu), giả lập cải thiện &amp; lộ trình mục tiêu GPA.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenImport}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-sky-600 hover:bg-sky-500 text-white shadow-lg shadow-sky-900/30 transition cursor-pointer"
        >
          <FileSpreadsheet className="w-4 h-4" />
          Import Bảng điểm .xlsx
        </button>
      </div>

      {activeGrades.length === 0 ? (
        <div className="p-10 rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 text-center space-y-3">
          <GraduationCap className="w-11 h-11 text-sky-400/70 mx-auto" />
          <div className="text-base font-bold text-white">
            Chưa có dữ liệu bảng điểm
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            Vào <code className="text-slate-200">tienichsv.ou.edu.vn</code> -&gt; <strong>Xem điểm</strong> -&gt; <strong>Xuất Excel</strong>, sau đó tải file <code className="text-slate-200">.xlsx</code> lên để phân tích GPA, biểu đồ tiến trình, giả lập cải thiện và tự động lấy luôn lịch sử ĐRL!
          </p>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-sky-600 hover:bg-sky-500 text-white cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Import file Bảng điểm OU (.xlsx)
          </button>
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>GPA tích lũy (Hệ 4)</span>
                <GraduationCap className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="flex items-baseline gap-2 mt-1.5">
                <span className="text-2xl font-bold text-emerald-400">
                  {analytics.gpa4.toFixed(2)}
                </span>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-300">
                  {analytics.academicRank}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Hệ 10: <strong className="text-slate-300">{analytics.gpa10.toFixed(2)}</strong>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Tín chỉ tích lũy</span>
                <BookOpen className="w-4 h-4 text-sky-400" />
              </div>
              <div className="text-2xl font-bold text-white mt-1.5">
                {analytics.accumulatedCredits}
                <span className="text-sm font-normal text-slate-500"> / {totalProgramCredits}</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {analytics.inProgressCredits > 0
                  ? `+${analytics.inProgressCredits} TC đang học kỳ này`
                  : 'Đã đồng bộ chuẩn OU'}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Tỷ lệ điểm A / A+</span>
                <TrendingUp className="w-4 h-4 text-indigo-400" />
              </div>
              {(() => {
                const totalGraded = Object.values(analytics.letterCounts).reduce((a, b) => a + b, 0);
                const aTotal = analytics.letterCounts['A+'] + analytics.letterCounts.A;
                const pct = totalGraded > 0 ? Math.round((aTotal / totalGraded) * 100) : 0;
                return (
                  <>
                    <div className="text-2xl font-bold text-white mt-1.5">{pct}%</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {analytics.letterCounts['A+']} A+ • {analytics.letterCounts.A} A / {totalGraded} môn
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>ĐRL tích lũy</span>
                <Award className="w-4 h-4 text-amber-400" />
              </div>
              <div className="text-2xl font-bold text-amber-300 mt-1.5">
                {analytics.latestCumDrl ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Miễn học: {analytics.exemptCredits} TC • ĐK: {analytics.conditionCredits} TC
              </div>
            </div>
          </div>

          {/* Sub-tab bar */}
          <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-slate-900/80 border border-slate-800">
            {(
              [
                ['overview', 'Tổng quan', BookOpen],
                ['stats', 'Thống kê & Biểu đồ', BarChart3],
                ['simulator', 'Giả lập điểm', Calculator],
                ['goal', 'Mục tiêu GPA', Target],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  subTab === id
                    ? 'bg-sky-600 text-white shadow'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          {/* SUBTAB 1: OVERVIEW */}
          {subTab === 'overview' && (
            <div className="space-y-3">
              {groupedSemesters.map((sem) => {
                const isCollapsed = Boolean(collapsedSemesters[sem.name]);
                const isExemptGroup = sem.order === 0;
                return (
                  <div
                    key={sem.name}
                    className="rounded-2xl bg-slate-900/70 border border-slate-800 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSemester(sem.name)}
                      className="w-full px-4 py-3.5 flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 hover:bg-slate-800/70 transition text-left cursor-pointer"
                    >
                      <div>
                        <div className="text-sm font-bold text-white flex items-center gap-2">
                          {sem.name}
                          {isExemptGroup && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-violet-500/15 text-violet-300">
                              Miễn học (M)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>{sem.courses.length} môn</span>
                          {sem.summary?.termGpa4 !== null && sem.summary?.termGpa4 !== undefined && (
                            <span>
                              GPA HK: <strong className="text-emerald-400">{sem.summary.termGpa4.toFixed(2)}</strong>
                            </span>
                          )}
                          {sem.summary?.termCredits !== null && sem.summary?.termCredits !== undefined && (
                            <span>TC đạt: {sem.summary.termCredits}</span>
                          )}
                          {sem.summary?.drlScore !== null && sem.summary?.drlScore !== undefined && (
                            <span>
                              ĐRL: <strong className="text-amber-300">{sem.summary.drlScore}</strong>
                              {sem.summary.drlRank ? ` (${sem.summary.drlRank})` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                      {isCollapsed ? (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      )}
                    </button>

                    {!isCollapsed && (
                      <div className="overflow-x-auto border-t border-slate-800/80">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800/80">
                            <tr>
                              <th className="py-2.5 px-4 font-semibold">Môn học</th>
                              <th className="py-2.5 px-2 font-semibold text-center">TC</th>
                              <th className="py-2.5 px-2 font-semibold text-center hidden sm:table-cell">QT</th>
                              <th className="py-2.5 px-2 font-semibold text-center hidden sm:table-cell">Thi</th>
                              <th className="py-2.5 px-2 font-semibold text-center">Hệ 10</th>
                              <th className="py-2.5 px-2 font-semibold text-center">Hệ 4</th>
                              <th className="py-2.5 px-4 font-semibold text-right">Điểm chữ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60">
                            {sem.courses.map((c) => (
                              <tr key={c.id} className="hover:bg-slate-800/30">
                                <td className="py-2.5 px-4">
                                  <div className="font-medium text-slate-100">{c.courseName}</div>
                                  <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1.5 mt-0.5">
                                    <span>{c.courseCode}</span>
                                    {c.isExcludedFromGpa && !c.isExempt && (
                                      <span className="font-sans px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 text-[10px]">
                                        Không tính GPA
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2.5 px-2 text-center font-mono text-slate-300">
                                  {c.credits}
                                </td>
                                <td className="py-2.5 px-2 text-center font-mono text-slate-400 hidden sm:table-cell">
                                  {c.processScore ?? '—'}
                                </td>
                                <td className="py-2.5 px-2 text-center font-mono text-slate-400 hidden sm:table-cell">
                                  {c.examScore ?? '—'}
                                </td>
                                <td className="py-2.5 px-2 text-center font-mono font-semibold text-slate-200">
                                  {c.isExempt ? 'M' : c.score10 ?? '—'}
                                </td>
                                <td className="py-2.5 px-2 text-center font-mono font-semibold text-sky-300">
                                  {c.isExempt ? '—' : c.score4 !== null ? c.score4.toFixed(1) : '—'}
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold ${getLetterBadgeClass(
                                      c.letterGrade,
                                      c.isExcludedFromGpa,
                                      c.inProgress,
                                    )}`}
                                  >
                                    {c.inProgress ? 'Đang học' : c.letterGrade || '—'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* SUBTAB 2: STATS & CHARTS */}
          {subTab === 'stats' && (
            <div className="space-y-5">
              {/* GPA Trend SVG Line Chart */}
              <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Xu hướng GPA qua từng học kỳ
                    </h3>
                    <p className="text-xs text-slate-400">
                      So sánh GPA học kỳ (xanh dương) và GPA tích lũy (xanh ngọc)
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-sky-300">
                      <span className="w-2.5 h-2.5 rounded-full bg-sky-400" /> GPA học kỳ
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-emerald-300">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" /> GPA tích lũy
                    </span>
                  </div>
                </div>

                {trendPoints.length >= 2 ? (
                  <div className="overflow-x-auto">
                    {(() => {
                      const width = Math.max(480, trendPoints.length * 95);
                      const height = 220;
                      const padL = 36;
                      const padR = 24;
                      const padT = 26;
                      const padB = 38;
                      const minVal = Math.max(
                        0,
                        Math.floor(
                          Math.min(
                            ...trendPoints.map((p) => p.termGpa4 ?? 4),
                            ...trendPoints.map((p) => p.cumGpa4 ?? 4),
                          ) * 2 - 0.5,
                        ) / 2,
                      );
                      const maxVal = 4.0;
                      const yScale = (v: number) =>
                        padT + ((maxVal - v) / Math.max(0.2, maxVal - minVal)) * (height - padT - padB);
                      const xScale = (idx: number) =>
                        padL +
                        (idx / Math.max(1, trendPoints.length - 1)) * (width - padL - padR);

                      const termPath = trendPoints
                        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i)} ${yScale(p.termGpa4 ?? 0)}`)
                        .join(' ');
                      const cumPath = trendPoints
                        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i)} ${yScale(p.cumGpa4 ?? p.termGpa4 ?? 0)}`)
                        .join(' ');

                      return (
                        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-56 min-w-[440px]">
                          {[minVal, (minVal + maxVal) / 2, maxVal].map((tick) => (
                            <g key={tick}>
                              <line
                                x1={padL}
                                x2={width - padR}
                                y1={yScale(tick)}
                                y2={yScale(tick)}
                                stroke="rgba(148,163,184,0.15)"
                                strokeDasharray="4 4"
                              />
                              <text
                                x={padL - 8}
                                y={yScale(tick) + 4}
                                textAnchor="end"
                                className="fill-slate-500 text-[10px]"
                              >
                                {tick.toFixed(1)}
                              </text>
                            </g>
                          ))}

                          <path d={cumPath} fill="none" stroke="#34d399" strokeWidth="2.5" strokeDasharray="5 3" />
                          <path d={termPath} fill="none" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />

                          {trendPoints.map((p, i) => {
                            const cx = xScale(i);
                            const ty = yScale(p.termGpa4 ?? 0);
                            const cy = yScale(p.cumGpa4 ?? p.termGpa4 ?? 0);
                            return (
                              <g key={p.semesterOrder}>
                                <circle cx={cx} cy={cy} r="4" className="fill-emerald-400" />
                                <circle cx={cx} cy={ty} r="5" className="fill-sky-400 stroke-slate-950 stroke-2" />
                                <text
                                  x={cx}
                                  y={ty - 10}
                                  textAnchor="middle"
                                  className="fill-sky-200 text-[11px] font-bold"
                                >
                                  {(p.termGpa4 ?? 0).toFixed(2)}
                                </text>
                                <text
                                  x={cx}
                                  y={height - 10}
                                  textAnchor="middle"
                                  className="fill-slate-400 text-[10px]"
                                >
                                  {p.shortLabel}
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      );
                    })()}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">Cần ít nhất 2 học kỳ có điểm để vẽ biểu đồ xu hướng.</p>
                )}
              </div>

              {/* Letter Grade Distribution */}
              <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
                <h3 className="text-base font-bold text-white">Phân bố điểm chữ (Các môn tính GPA)</h3>
                <div className="space-y-2.5">
                  {OU_GRADE_SCALE.map((entry) => {
                    const count = analytics.letterCounts[entry.letter] ?? 0;
                    const widthPct = Math.round((count / maxLetterCount) * 100);
                    return (
                      <div key={entry.letter} className="flex items-center gap-3 text-xs">
                        <span className="w-8 font-bold font-mono text-slate-200">
                          {entry.letter}
                        </span>
                        <div className="flex-1 h-5 rounded-lg bg-slate-950 overflow-hidden border border-slate-800/80">
                          <div
                            style={{ width: `${widthPct}%` }}
                            className={`h-full rounded-lg transition-all ${
                              entry.score4 >= 4.0
                                ? 'bg-gradient-to-r from-emerald-600 to-emerald-400'
                                : entry.score4 >= 3.5
                                  ? 'bg-gradient-to-r from-sky-600 to-sky-400'
                                  : entry.score4 >= 3.0
                                    ? 'bg-gradient-to-r from-indigo-600 to-indigo-400'
                                    : entry.score4 >= 2.0
                                      ? 'bg-gradient-to-r from-amber-600 to-amber-400'
                                      : 'bg-gradient-to-r from-rose-600 to-rose-400'
                            }`}
                          />
                        </div>
                        <span className="w-14 text-right font-mono text-slate-300">
                          {count} môn
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* SUBTAB 3: WHAT-IF SIMULATOR */}
          {subTab === 'simulator' && (
            <div className="space-y-5">
              {/* Live Simulation Summary Banner */}
              <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950/50 border border-sky-500/30 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-6">
                  <div>
                    <div className="text-xs text-slate-400">GPA hiện tại</div>
                    <div className="text-2xl font-bold text-slate-200 mt-0.5">
                      {simulation.baseGpa4.toFixed(2)}{' '}
                      <span className="text-xs font-medium text-slate-400">
                        ({simulation.baseCredits} TC)
                      </span>
                    </div>
                  </div>
                  <div className="text-xl text-slate-500">→</div>
                  <div>
                    <div className="text-xs text-sky-300 font-semibold">GPA sau giả lập</div>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="text-3xl font-extrabold text-sky-400">
                        {simulation.simulatedGpa4.toFixed(2)}
                      </span>
                      {simulation.delta !== 0 && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                            simulation.delta > 0
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {simulation.delta > 0 ? `+${simulation.delta.toFixed(2)}` : simulation.delta.toFixed(2)}
                        </span>
                      )}
                      <span className="text-xs font-semibold text-emerald-300">
                        {simulation.simulatedRank}
                      </span>
                    </div>
                  </div>
                </div>

                {Object.keys(simOverrides).length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSimOverrides({})}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Đặt lại ({Object.keys(simOverrides).length})
                  </button>
                )}
              </div>

              {/* A. Current In-Progress Semester Courses */}
              {inProgressCourses.length > 0 && (
                <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Dự đoán điểm các môn đang học kỳ này ({inProgressCourses.length} môn)
                    </h3>
                    <p className="text-xs text-slate-400">
                      Chọn mức điểm mục tiêu bạn dự kiến đạt trong học kỳ này để xem tác động lên GPA tích lũy.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {inProgressCourses.map((c) => {
                      const chosen = simOverrides[c.id];
                      return (
                        <div
                          key={c.id}
                          className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div>
                            <div className="text-sm font-semibold text-white">{c.courseName}</div>
                            <div className="text-[11px] font-mono text-slate-400">
                              {c.courseCode} • {c.credits} TC
                            </div>
                          </div>
                          <select
                            value={chosen !== undefined ? String(chosen) : ''}
                            onChange={(e) =>
                              setOverride(c.id, e.target.value === '' ? null : Number(e.target.value))
                            }
                            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
                          >
                            <option value="">-- Chưa tính --</option>
                            {SIM_GRADE_CHOICES.map((opt) => (
                              <option key={opt.score4} value={opt.score4}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* B. Past Courses < 4.0 for Retake Simulation */}
              <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Giả lập học cải thiện các môn dưới 4.0 ({improvableCourses.length} môn)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Môn được sắp xếp theo điểm thấp nhất &amp; số tín chỉ cao nhất lên đầu để tối ưu tốc độ tăng GPA.
                  </p>
                </div>

                {improvableCourses.length === 0 ? (
                  <p className="text-xs text-emerald-400">
                    Tuyệt vời! Bạn chưa có môn nào dưới 4.0.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {improvableCourses.map((c) => {
                      const chosen = simOverrides[c.id];
                      return (
                        <div
                          key={c.id}
                          className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div>
                            <div className="text-sm font-medium text-slate-100">{c.courseName}</div>
                            <div className="text-[11px] text-slate-400">
                              <span className="font-mono">{c.courseCode}</span> • {c.credits} TC • Hiện tại:{' '}
                              <strong className="text-amber-300">
                                {c.letterGrade} ({c.score4?.toFixed(1)})
                              </strong>
                            </div>
                          </div>
                          <select
                            value={chosen !== undefined ? String(chosen) : ''}
                            onChange={(e) =>
                              setOverride(c.id, e.target.value === '' ? null : Number(e.target.value))
                            }
                            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                          >
                            <option value="">Giữ nguyên ({c.letterGrade})</option>
                            {SIM_GRADE_CHOICES.filter((opt) => opt.score4 > (c.score4 ?? 0)).map(
                              (opt) => (
                                <option key={opt.score4} value={opt.score4}>
                                  Cải thiện lên {opt.label}
                                </option>
                              ),
                            )}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUBTAB 4: GOAL PLANNER */}
          {subTab === 'goal' && (
            <div className="space-y-5">
              <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
                <h3 className="text-base font-bold text-white">Thiết lập mục tiêu tốt nghiệp</h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      GPA mục tiêu (Hệ 4.0)
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min="2.0"
                      max="4.0"
                      value={targetGpa}
                      onChange={(e) => setTargetGpa(Math.min(4, Math.max(0, Number(e.target.value))))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm font-bold text-sky-300"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {[
                        { label: '3.20 Giỏi', val: 3.2 },
                        { label: '3.60 Xuất sắc', val: 3.6 },
                        { label: '3.85', val: 3.85 },
                        { label: '3.90', val: 3.9 },
                      ].map((p) => (
                        <button
                          key={p.val}
                          type="button"
                          onClick={() => setTargetGpa(p.val)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                            targetGpa === p.val
                              ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/50'
                              : 'bg-slate-950 text-slate-400 border border-slate-800'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Tổng số tín chỉ toàn khóa (không tính GDQP/GDTC/Miễn)
                    </label>
                    <input
                      type="number"
                      min={Math.max(10, goalPlan.currentCredits)}
                      max={200}
                      value={totalProgramCredits}
                      onChange={(e) => setTotalProgramCredits(Math.max(1, Number(e.target.value)))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm font-bold text-white"
                    />
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      Bạn đã tích lũy <strong>{goalPlan.currentCredits} TC</strong> • Còn lại{' '}
                      <strong className="text-sky-300">{goalPlan.remainingCredits} TC</strong>.
                    </p>
                  </div>
                </div>

                {/* Goal Result Card */}
                <div
                  className={`p-4 rounded-xl border text-sm ${
                    goalPlan.status === 'achieved' || goalPlan.status === 'comfortable'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : goalPlan.status === 'challenging'
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                  }`}
                >
                  {goalPlan.status === 'achieved' ? (
                    <div>
                      <strong>Chúc mừng!</strong> Ngay cả khi các tín chỉ còn lại đạt mức trung bình tối thiểu, bạn vẫn chắc chắn giữ vững mục tiêu <strong>{targetGpa.toFixed(2)}</strong>!
                    </div>
                  ) : goalPlan.status === 'needs_retake' ? (
                    <div>
                      <strong>Cần học cải thiện môn cũ:</strong> Với {goalPlan.remainingCredits} TC còn lại, kể cả đạt toàn bộ <strong>4.0</strong> cũng chưa đủ chạm <strong>{targetGpa.toFixed(2)}</strong> (cần TB {goalPlan.requiredAvgGpa4?.toFixed(2)}). Hãy xem danh sách môn cải thiện hiệu quả nhất bên dưới!
                    </div>
                  ) : (
                    <div>
                      Để tốt nghiệp đạt GPA <strong>{targetGpa.toFixed(2)}</strong> với{' '}
                      <strong>{goalPlan.remainingCredits} TC còn lại</strong>, bạn cần đạt trung bình tối thiểu{' '}
                      <strong className="text-lg underline">{goalPlan.requiredAvgGpa4?.toFixed(2)} / 4.00</strong>{' '}
                      cho các môn sắp tới.
                    </div>
                  )}
                </div>
              </div>

              {/* Optimal Retake List */}
              {goalPlan.retakeRecommendations.length > 0 && (
                <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-3">
                  <h3 className="text-base font-bold text-white">
                    Gợi ý môn cải thiện giúp tăng GPA nhanh nhất (nếu cần)
                  </h3>
                  <div className="space-y-2">
                    {goalPlan.retakeRecommendations.slice(0, 8).map((rec, idx) => (
                      <div
                        key={rec.courseCode}
                        className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-slate-800 text-slate-300 font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-100 truncate">
                              {rec.courseName}
                            </div>
                            <div className="text-slate-400">
                              <span className="font-mono">{rec.courseCode}</span> • {rec.credits} TC • Đang đạt{' '}
                              <strong className="text-amber-300">
                                {rec.letterGrade} ({rec.currentScore4.toFixed(1)})
                              </strong>
                            </div>
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 font-mono font-bold shrink-0">
                          +{rec.gpaBoostIfA.toFixed(3)} GPA nếu A
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

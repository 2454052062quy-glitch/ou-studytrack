import type {
  DrlActivity,
  DrlEventType,
  DrlFormat,
  ParsedDrlArticleSummary,
  ParsedDrlResult,
} from '../types/models';

export interface OuDrlArticleMeta {
  article: number;
  shortTitle: string;
  fullTitle: string;
  maxScore: number;
}

/**
 * Official HCMCOU DRL Regulation — NEW ERA from HK1 2026-2027 (261+) per Thông tư 40/2026/BGDĐT.
 * 5 Articles totaling 100 points (no Article 6):
 * Điều 1 (25đ) • Điều 2 (20đ) • Điều 3 (20đ) • Điều 4 (15đ) • Điều 5 (20đ).
 */
export const OU_DRL_ARTICLES_NEW: OuDrlArticleMeta[] = [
  {
    article: 1,
    shortTitle: 'Điều 1 — Pháp luật & Nội quy',
    fullTitle: 'Chấp hành pháp luật và nội quy, quy chế của nhà trường',
    maxScore: 25,
  },
  {
    article: 2,
    shortTitle: 'Điều 2 — Tinh thần & Thái độ học tập',
    fullTitle: 'Tinh thần và thái độ trong học tập (GPA, cuộc thi học thuật, NCKH, học bổng)',
    maxScore: 20,
  },
  {
    article: 3,
    shortTitle: 'Điều 3 — Chính trị, Văn-Thể-Mỹ & PVCĐ',
    fullTitle: 'Các hoạt động chính trị - xã hội, Văn - Thể - Mỹ, phòng chống tệ nạn xã hội, tình nguyện / PVCĐ',
    maxScore: 20,
  },
  {
    article: 4,
    shortTitle: 'Điều 4 — Công dân & Tuyên truyền PL',
    fullTitle: 'Trách nhiệm công dân trong quan hệ cộng đồng (tuyên truyền, chấp hành pháp luật)',
    maxScore: 15,
  },
  {
    article: 5,
    shortTitle: 'Điều 5 — Cán bộ lớp, Đoàn-Hội & Giải thưởng',
    fullTitle: 'Ban cán sự lớp, BCH Đoàn-Hội, tổ chức nhà trường hoặc giải thưởng cấp Trường trở lên',
    maxScore: 20,
  },
];

/**
 * Legacy HCMCOU DRL Regulation — up to HK3 2025-2026 (<= 20253).
 * Điều 1 (20đ) • Điều 2 (25đ) • Điều 3 (20đ) • Điều 4 (25đ) • Điều 5 (10đ).
 */
export const OU_DRL_ARTICLES_LEGACY: OuDrlArticleMeta[] = [
  {
    article: 1,
    shortTitle: 'Điều 1 — Ý thức học tập',
    fullTitle: 'Đánh giá về ý thức học tập (GPA, hội thảo, cuộc thi học thuật)',
    maxScore: 20,
  },
  {
    article: 2,
    shortTitle: 'Điều 2 — Chấp hành nội quy, quy định',
    fullTitle: 'Đánh giá về ý thức, kết quả chấp hành nội quy, quy định của nhà trường',
    maxScore: 25,
  },
  {
    article: 3,
    shortTitle: 'Điều 3 — Chính trị, Văn hóa, Thể thao',
    fullTitle: 'Hoạt động chính trị - xã hội, văn hóa, văn nghệ, thể thao, phòng chống tệ nạn xã hội',
    maxScore: 20,
  },
  {
    article: 4,
    shortTitle: 'Điều 4 — Phẩm chất công dân & Cộng đồng',
    fullTitle: 'Đánh giá về phẩm chất công dân, tình nguyện, hiến máu và quan hệ với cộng đồng',
    maxScore: 25,
  },
  {
    article: 5,
    shortTitle: 'Điều 5 — Cán bộ lớp, Đoàn - Hội',
    fullTitle: 'Tham gia công tác cán bộ lớp, đoàn thể, tổ chức hoặc thành tích đặc biệt',
    maxScore: 10,
  },
];

/** Default exported list points to current regulation (TT 40/2026/BGDĐT, 5 Articles). */
export const OU_DRL_ARTICLES: OuDrlArticleMeta[] = OU_DRL_ARTICLES_NEW;

export function isNewDrlRegulation(rawSemesterKey: string): boolean {
  const norm = normalizeOuSemesterKey(rawSemesterKey);
  const num = Number(norm);
  if (!Number.isFinite(num) || num <= 0) return true;
  return num >= 20261;
}

export function getOuDrlArticlesForSemester(
  rawSemesterKey: string,
  includeLegacyArticle6 = false,
): OuDrlArticleMeta[] {
  if (isNewDrlRegulation(rawSemesterKey)) {
    return OU_DRL_ARTICLES_NEW;
  }
  if (includeLegacyArticle6) {
    return [
      ...OU_DRL_ARTICLES_LEGACY,
      {
        article: 6,
        shortTitle: 'Điều 6 — Thành tích đặc biệt (cũ)',
        fullTitle: 'Khen thưởng / thành tích đặc biệt theo quy chế cũ',
        maxScore: 10,
      },
    ];
  }
  return OU_DRL_ARTICLES_LEGACY;
}

export function computeCappedDrlTotal(
  activities: Pick<DrlActivity, 'article' | 'score'>[],
  rawSemesterKey: string,
): number {
  const hasArt6 = activities.some((a) => a.article === 6);
  const metas = getOuDrlArticlesForSemester(rawSemesterKey, hasArt6);
  let total = 0;
  for (const m of metas) {
    const raw = activities
      .filter((a) => a.article === m.article)
      .reduce((acc, a) => acc + a.score, 0);
    total += Math.min(m.maxScore, raw);
  }
  return Math.min(100, Math.round(total * 10) / 10);
}

export const OU_DRL_CAMPUSES = [
  'Online',
  'Nhà Bè',
  '283 Lý Thường Kiệt',
  'Võ Văn Tần',
  'Hồ Hảo Hớn',
  'Mai Thị Lựu',
  'Khác',
];

export const OU_DRL_EVENT_TYPES: DrlEventType[] = [
  'Cuộc thi',
  'Chuyên đề',
  'Workshop',
  'Tọa đàm',
  'Minigame',
  'Khác',
];

/**
 * Normalizes OU semester codes so 3-digit portal codes ("253", "261") and 5-digit codes ("20253", "20261")
 * map to one canonical 5-digit academic key ("20253" = HK3 2025-2026, "20261" = HK1 2026-2027).
 */
export function normalizeOuSemesterKey(raw: string): string {
  const cleaned = String(raw ?? '').trim();
  if (!cleaned) return '20261';
  if (/^\d{5}$/.test(cleaned)) return cleaned;
  if (/^\d{3}$/.test(cleaned)) return `20${cleaned}`;
  const hkMatch = cleaned.match(/hk\s*([1-3])\D*(\d{4})/i);
  if (hkMatch) return `${hkMatch[2]}${hkMatch[1]}`;
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 5) return digits;
  if (digits.length === 3) return `20${digits}`;
  return cleaned;
}

export function formatOuSemesterLabel(rawKey: string): string {
  const key = normalizeOuSemesterKey(rawKey);
  if (/^\d{5}$/.test(key)) {
    const startYear = Number(key.slice(0, 4));
    const term = key.slice(4);
    const shortCode = key.slice(2);
    return `HK${term} (${startYear}–${startYear + 1}) • ${shortCode}`;
  }
  return `HK ${key}`;
}

export function formatOuSemesterShort(rawKey: string): string {
  const key = normalizeOuSemesterKey(rawKey);
  if (/^\d{5}$/.test(key)) {
    const startYear = Number(key.slice(0, 4));
    const term = key.slice(4);
    return `HK${term} ${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
  }
  return `HK ${key}`;
}

export function buildCommonOuSemesterKeys(currentKey: string): string[] {
  const norm = normalizeOuSemesterKey(currentKey);
  const baseYear = /^\d{5}$/.test(norm) ? Number(norm.slice(0, 4)) : new Date().getFullYear();
  const keys: string[] = [];
  for (let y = baseYear; y >= baseYear - 2; y--) {
    for (let t = 3; t >= 1; t--) {
      keys.push(`${y}${t}`);
    }
  }
  if (!keys.includes(norm)) keys.unshift(norm);
  const maxOrder = /^\d{5}$/.test(norm) ? Number(norm) + 2 : baseYear * 10 + 3;
  return Array.from(new Set(keys))
    .filter((k) => Number(k) <= maxOrder)
    .sort((a, b) => b.localeCompare(a));
}

export function rekeyDrlActivities(
  activities: DrlActivity[],
  rawSemesterKey: string,
): DrlActivity[] {
  const sem = normalizeOuSemesterKey(rawSemesterKey);
  return activities.map((a) => ({
    ...a,
    semesterKey: sem,
    id: deterministicDrlId(sem, a.article, a.eventName, a.evidenceDetail),
  }));
}

export function classifyDrlScore(
  score: number,
  rawSemesterKey = '20261',
): { label: string; color: string } {
  const isNew = isNewDrlRegulation(rawSemesterKey);
  if (score >= 90) return { label: 'Xuất sắc', color: 'text-emerald-400' };
  if (score >= 80) return { label: 'Tốt', color: 'text-sky-400' };
  if (isNew) {
    // TT 40/2026/BGDĐT (từ HK1 26-27): Khá 70-79, Trung bình 50-69, Yếu < 50
    if (score >= 70) return { label: 'Khá', color: 'text-indigo-400' };
    if (score >= 50) return { label: 'Trung bình', color: 'text-amber-400' };
    return { label: 'Yếu', color: 'text-rose-400' };
  }
  // Quy chế cũ (<= HK3 25-26): Khá 65-79, Trung bình 50-64, Yếu 35-49, Kém < 35
  if (score >= 65) return { label: 'Khá', color: 'text-indigo-400' };
  if (score >= 50) return { label: 'Trung bình', color: 'text-amber-400' };
  if (score >= 35) return { label: 'Yếu', color: 'text-orange-400' };
  return { label: 'Kém', color: 'text-rose-400' };
}

function detectEventType(title: string): DrlEventType {
  const low = title.toLowerCase();
  if (low.includes('minigame') || low.includes('mini game')) return 'Minigame';
  if (low.includes('workshop')) return 'Workshop';
  if (low.includes('tọa đàm') || low.includes('toạ đàm') || low.includes('talkshow')) return 'Tọa đàm';
  if (low.includes('chuyên đề') || low.includes('chuyển đề') || low.includes('hội thảo') || low.includes('báo cáo')) {
    return 'Chuyên đề';
  }
  if (low.includes('cuộc thi') || low.includes('thi ')) return 'Cuộc thi';
  return 'Khác';
}

function detectFormat(title: string, detail: string): DrlFormat {
  const combined = `${title} ${detail}`.toLowerCase();
  if (
    combined.includes('trực tuyến') ||
    combined.includes('online') ||
    combined.includes('minigame') ||
    combined.includes('câu trở lên')
  ) {
    return 'online';
  }
  return 'offline';
}

function deterministicDrlId(
  semesterKey: string,
  article: number,
  eventName: string,
  evidenceDetail: string,
): string {
  const seed = `drl|${semesterKey}|${article}|${eventName}|${evidenceDetail}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x41c6ce57;
  let h3 = 0x9e3779b9;
  let h4 = 0x85ebca6b;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619);
    h2 = Math.imul(h2 ^ ch, 1597334677);
    h3 = Math.imul(h3 ^ ch, 2246822519);
    h4 = Math.imul(h4 ^ ch, 3266489917);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  const raw = `${hex(h1)}${hex(h2)}${hex(h3)}${hex(h4)}`;
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-4${raw.slice(13, 16)}-9${raw.slice(17, 20)}-${raw.slice(20, 32)}`;
}

function isNoiseLine(line: string): boolean {
  const l = line.trim();
  if (!l) return true;
  if (/^KẾT QUẢ RÈN LUYỆN/i.test(l)) return true;
  if (/^STT\s+MINH CHỨNG/i.test(l)) return true;
  if (/^Tổng cộng\s*:/i.test(l)) return true;
  if (/^about:blank/i.test(l)) return true;
  if (/^\d{1,2}:\d{2}\s+\d{1,2}\/\d{1,2}\/\d{2,4}/i.test(l)) return true;
  if (/^In Kết Quả Rèn Luyện$/i.test(l)) return true;
  if (/^(Ngày sinh|Giới tính|Niên khóa|Khoa|Ngành|Bậc\/Hệ ĐT)\s*:/i.test(l)) return true;
  if (/^\d+\/\d+$/.test(l)) return true;
  return false;
}

/**
 * Pure parser for BOTH:
 * 1) Extracted lines from OU "In Kết Quả Rèn Luyện" PDF
 * 2) Direct Copy-Paste text from https://renluyensv.ou.edu.vn/
 */
export function parseOuDrlText(
  rawText: string,
  semesterKey = '20261',
): ParsedDrlResult {
  const normalizedSem = normalizeOuSemesterKey(semesterKey);
  const normalized = rawText.normalize('NFC').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const idMatch = normalized.match(/Mã số sinh viên\s*:\s*([A-Z0-9]+)/i);
  const nameMatch = normalized.match(/Họ tên\s*:\s*([^\n]+)/i);
  const studentId = idMatch?.[1]?.trim();
  const studentName = nameMatch?.[1]?.trim();

  const lines = normalized
    .split('\n')
    .map((l) => l.replace(/\t+/g, ' ').replace(/\s{2,}/g, ' ').trim())
    .filter(Boolean);

  const articlesMap = new Map<number, ParsedDrlArticleSummary>();
  const activities: DrlActivity[] = [];
  const nowIso = new Date().toISOString();
  const semesterMetas = getOuDrlArticlesForSemester(normalizedSem, true);

  // Extract explicit "Tổng cộng: 85" printed by renluyensv.ou.edu.vn if present
  const pdfTotalMatch = normalized.match(/Tổng cộng\s*:\s*(\d+(?:[.,]\d+)?)/i);
  const pdfReportedTotal = pdfTotalMatch
    ? Number(pdfTotalMatch[1].replace(',', '.'))
    : null;

  let currentArticle = 0;
  let readingArticleHeader = false;
  let justClosedArticleHeader = false;
  let pendingEventParts: string[] = [];
  let pendingEventMax = 0;
  let pendingEvidenceStt: number | null = null;
  let pendingEvidenceParts: string[] = [];
  let lastStt = 0;

  const pushParsedActivity = (detail: string, score: number) => {
    const cleanDetail = detail.replace(/\s+/g, ' ').trim();
    const eventName =
      pendingEventParts.join(' ').replace(/\s+/g, ' ').trim() || cleanDetail;
    const maxScore = pendingEventMax > 0 ? pendingEventMax : score;
    const format = detectFormat(eventName, cleanDetail);

    activities.push({
      id: deterministicDrlId(normalizedSem, currentArticle, eventName, cleanDetail),
      semesterKey: normalizedSem,
      article: currentArticle,
      eventName,
      evidenceDetail: cleanDetail,
      score,
      maxScore,
      status: 'earned',
      eventType: detectEventType(eventName),
      format,
      campus: format === 'online' ? 'Online' : 'Nhà Bè',
      registerDeadline: null,
      updatedAt: nowIso,
      deletedAt: null,
      dirty: true,
    });

    pendingEventParts = [];
    pendingEventMax = 0;
    pendingEvidenceStt = null;
    pendingEvidenceParts = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Skip metadata / print header-footer noise
    if (isNoiseLine(line)) continue;
    if (/^Mã số sinh viên\s*:/i.test(line)) continue;

    // 1. Regulation header: "Điều 2: Trách nhiệm..." (may have trailing "4 20" or on next line!)
    const articleStart = line.match(/^Điều\s+([1-6])\s*:\s*(.*)$/i);
    if (articleStart) {
      currentArticle = Number(articleStart[1]);
      readingArticleHeader = true;
      justClosedArticleHeader = false;
      pendingEventParts = [];
      pendingEventMax = 0;
      pendingEvidenceStt = null;
      pendingEvidenceParts = [];

      let titleRest = articleStart[2].trim();
      let earnedScore = 0;
      let maxScore =
        semesterMetas.find((a) => a.article === currentArticle)?.maxScore ?? 20;

      // Check if trailing "earned max" sits on the same line (e.g. "... học tập 4 20")
      const trailingTwo = titleRest.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)$/);
      if (trailingTwo) {
        titleRest = trailingTwo[1].trim();
        earnedScore = Number(trailingTwo[2].replace(',', '.'));
        maxScore = Number(trailingTwo[3].replace(',', '.'));
        readingArticleHeader = false;
        justClosedArticleHeader = true;
      }

      articlesMap.set(currentArticle, {
        article: currentArticle,
        title: titleRest || `Điều ${currentArticle}`,
        earnedScore,
        maxScore,
      });
      continue;
    }

    if (currentArticle === 0) continue;

    // Continuation of multi-line Điều header (e.g. "4 20" centered before wrapped "tập" / "chống tội phạm...")
    if (justClosedArticleHeader && pendingEventParts.length === 0) {
      const startsLowercaseVietnamese = /^[a-zàáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/.test(
        line,
      );
      if (startsLowercaseVietnamese && !/^\d/.test(line)) {
        const entry = articlesMap.get(currentArticle)!;
        entry.title = `${entry.title} ${line}`.trim();
        continue;
      }
      justClosedArticleHeader = false;
    }

    if (readingArticleHeader) {
      const twoNums = line.match(/^(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)$/);
      if (twoNums) {
        const entry = articlesMap.get(currentArticle)!;
        entry.earnedScore = Number(twoNums[1].replace(',', '.'));
        entry.maxScore = Number(twoNums[2].replace(',', '.'));
        readingArticleHeader = false;
        justClosedArticleHeader = true;
        continue;
      }

      const textPlusTwoNums = line.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)$/);
      if (textPlusTwoNums && !/^\d+\s+/.test(line)) {
        const entry = articlesMap.get(currentArticle)!;
        entry.title = `${entry.title} ${textPlusTwoNums[1].trim()}`.trim();
        entry.earnedScore = Number(textPlusTwoNums[2].replace(',', '.'));
        entry.maxScore = Number(textPlusTwoNums[3].replace(',', '.'));
        readingArticleHeader = false;
        justClosedArticleHeader = true;
        continue;
      }

      // Short wrapped fragment of Điều title (not starting with a new activity keyword)
      if (
        line.length <= 75 &&
        !/^(Sinh viên|Cuộc thi|Báo cáo|Chuyên đề|Chuyển đề|Minigame|Workshop|Tọa đàm|Hội thảo|Chương trình|Hoạt động|Khảo sát|Hiến máu|Ngày hội|Lễ |Đóng học phí|Thực hiện|Chấp hành|\d+\s+)/i.test(
          line,
        )
      ) {
        const entry = articlesMap.get(currentArticle)!;
        entry.title = `${entry.title} ${line}`.trim();
        continue;
      }

      readingArticleHeader = false;
    }

    // 2A. If currently accumulating a multi-line evidence row (like wrapped STT 15!)
    if (pendingEvidenceStt !== null) {
      const soloScore = line.match(/^(\d+(?:[.,]\d+)?)$/);
      if (soloScore && pendingEvidenceParts.length > 0) {
        pushParsedActivity(
          pendingEvidenceParts.join(' '),
          Number(soloScore[1].replace(',', '.')),
        );
        continue;
      }
      const tailScore = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)$/);
      if (tailScore && Number(tailScore[2].replace(',', '.')) <= 25) {
        pendingEvidenceParts.push(tailScore[1].trim());
        pushParsedActivity(
          pendingEvidenceParts.join(' '),
          Number(tailScore[2].replace(',', '.')),
        );
        continue;
      }
      pendingEvidenceParts.push(line);
      continue;
    }

    // 2B. Single-line numbered evidence row: "<STT> <Minh chứng> <Điểm SV>"
    const evidenceMatch = line.match(/^(\d{1,3})\s+(.+?)\s+(\d+(?:[.,]\d+)?)$/);
    if (evidenceMatch) {
      const stt = Number(evidenceMatch[1]);
      if (stt >= 1 && stt <= 200) {
        lastStt = stt;
        pushParsedActivity(
          evidenceMatch[2].trim(),
          Number(evidenceMatch[3].replace(',', '.')),
        );
        continue;
      }
    }

    // 2C. Start of a multi-line wrapped evidence row: standalone STT ("15") or "<STT> <first line without trailing score>"
    const soloStt = line.match(/^(\d{1,3})$/);
    if (soloStt) {
      const num = Number(soloStt[1]);
      // Distinguish sequential STT (e.g. 15 right after 14) from standalone maxScore number!
      if (lastStt > 0 && num === lastStt + 1 && pendingEventMax > 0) {
        lastStt = num;
        pendingEvidenceStt = num;
        pendingEvidenceParts = [];
        continue;
      }
      if (pendingEventParts.length > 0 && num <= 50) {
        pendingEventMax = num;
        continue;
      }
    }

    const sttTextNoScore = line.match(/^(\d{1,3})\s+(.+)$/);
    if (sttTextNoScore) {
      const num = Number(sttTextNoScore[1]);
      if (num === lastStt + 1 || (lastStt === 0 && num === 1)) {
        lastStt = num;
        pendingEvidenceStt = num;
        pendingEvidenceParts = [sttTextNoScore[2].trim()];
        continue;
      }
    }

    // 3. Standalone decimal maxScore belonging to buffered event title (<= 50 so years like "2026" stay in title!)
    const soloNum = line.match(/^(\d+(?:[.,]\d+)?)$/);
    if (soloNum && pendingEventParts.length > 0) {
      const val = Number(soloNum[1].replace(',', '.'));
      if (val <= 50) {
        pendingEventMax = val;
        continue;
      }
    }

    // 4. Activity title line (optionally ending with maxScore number, e.g. "...phụ trách 35" or "...“Find the beat” 2")
    const titleWithMax = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)$/);
    if (titleWithMax && Number(titleWithMax[2].replace(',', '.')) <= 50) {
      pendingEventParts.push(titleWithMax[1].trim());
      pendingEventMax = Number(titleWithMax[2].replace(',', '.'));
    } else {
      pendingEventParts.push(line);
    }
  }

  // Reconcile per-article totals from parsed activities if header score was missing
  for (const act of activities) {
    const existing = articlesMap.get(act.article);
    if (!existing) {
      const meta = semesterMetas.find((a) => a.article === act.article);
      articlesMap.set(act.article, {
        article: act.article,
        title: meta?.shortTitle ?? `Điều ${act.article}`,
        earnedScore: act.score,
        maxScore: meta?.maxScore ?? 20,
      });
    }
  }

  // Ensure each article earnedScore reflects summed activities when header had 0
  for (const summary of articlesMap.values()) {
    const sum = activities
      .filter((a) => a.article === summary.article)
      .reduce((acc, a) => acc + a.score, 0);
    if (sum > 0 && summary.earnedScore === 0) {
      summary.earnedScore = sum;
    }
  }

  const articles = Array.from(articlesMap.values()).sort(
    (a, b) => a.article - b.article,
  );
  const cappedTotal = computeCappedDrlTotal(activities, normalizedSem);
  const totalScore =
    pdfReportedTotal !== null && Math.abs(pdfReportedTotal - cappedTotal) <= 1
      ? pdfReportedTotal
      : cappedTotal;

  return {
    studentId,
    studentName,
    semesterKey: normalizedSem,
    articles,
    activities,
    totalScore,
  };
}

export interface PdfTextRun {
  x: number;
  y: number;
  w: number;
  str: string;
}

/**
 * Reconstructs one visual row of PDF text runs using real horizontal gaps (x + width)
 * so Vietnamese diacritic runs like "Đúng t" + "ừ" (gap 0px) merge cleanly into "Đúng từ"
 * instead of breaking into "Đúng t ừ".
 */
export function joinPdfRowRuns(runs: Pick<PdfTextRun, 'x' | 'w' | 'str'>[]): string {
  const sorted = [...runs].sort((a, b) => a.x - b.x);
  let text = '';
  let prevEnd: number | null = null;

  for (const it of sorted) {
    if (it.str.trim() === '') {
      if (text && !text.endsWith(' ')) text += ' ';
      prevEnd = prevEnd === null ? it.x + it.w : Math.max(prevEnd, it.x + it.w);
      continue;
    }
    if (prevEnd !== null && it.x - prevEnd > 1.8 && !text.endsWith(' ')) {
      text += ' ';
    }
    text += it.str;
    prevEnd = it.x + it.w;
  }

  return text.normalize('NFC').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Converts geometry-tagged PDF rows (from OU's "In Kết Quả Rèn Luyện" PDF) into clean
 * logical lines where:
 *  - Multi-line Điều headers (left margin x ≈ 51) never bleed into the first activity name
 *  - Multi-line Minh chứng evidence cells (indented x ≈ 119) attach strictly to their STT row
 *  - Vertically centered score columns merge cleanly back onto their parent row
 */
export function buildCleanLinesFromPdfRows(
  rows: { minX: number; text: string }[],
): string[] {
  const out: string[] = [];
  let inTable = false;
  let sttColX = 64;
  let scoreColX = 370;

  // Buffered multi-line Điều header
  let articleTextParts: string[] = [];
  let articleScores: string | null = null;

  // Buffered pre-STT & active multi-line evidence detail (e.g. 3-line wrapped STT 15)
  let preSttEvidence: string[] = [];
  let activeEvidence: { stt: string; parts: string[]; score: string } | null = null;

  const flushArticle = () => {
    if (articleTextParts.length === 0) return;
    const merged = articleTextParts.join(' ').replace(/\s{2,}/g, ' ').trim();
    out.push(articleScores ? `${merged} ${articleScores}` : merged);
    articleTextParts = [];
    articleScores = null;
  };

  const flushEvidence = () => {
    if (!activeEvidence) return;
    const detail = activeEvidence.parts.join(' ').replace(/\s{2,}/g, ' ').trim();
    out.push(`${activeEvidence.stt} ${detail} ${activeEvidence.score}`.trim());
    activeEvidence = null;
  };

  for (const row of rows) {
    const text = row.text.trim();
    if (!text) continue;

    // Detect table header row to calibrate column X boundaries dynamically
    if (/^STT\s+MINH CHỨNG/i.test(text)) {
      flushArticle();
      flushEvidence();
      inTable = true;
      sttColX = row.minX;
      continue;
    }

    if (!inTable) {
      out.push(text);
      continue;
    }

    // Footer / total lines always flush buffers and pass through
    if (isNoiseLine(text)) {
      flushArticle();
      flushEvidence();
      if (/^Tổng cộng\s*:/i.test(text)) out.push(text);
      continue;
    }

    // 1. Start of a Điều header ("Điều 2: ...")
    if (/^Điều\s+[1-6]\s*:/i.test(text)) {
      flushArticle();
      flushEvidence();
      preSttEvidence = [];
      const trail = text.match(/^(.*?)\s+(\d+(?:[.,]\d+)?\s+\d+(?:[.,]\d+)?)$/);
      if (trail) {
        articleTextParts = [trail[1].trim()];
        articleScores = trail[2].trim();
      } else {
        articleTextParts = [text];
        articleScores = null;
      }
      continue;
    }

    // 2. Continuation of a multi-line Điều header:
    //    - Either centered "earned max" score row (x >= scoreColX - 30)
    //    - Or wrapped text at the Điều left margin (minX <= sttColX - 6, e.g. x = 51)
    if (articleTextParts.length > 0) {
      const twoNumsOnly = text.match(/^(\d+(?:[.,]\d+)?\s+\d+(?:[.,]\d+)?)$/);
      if (twoNumsOnly && row.minX >= scoreColX - 30) {
        articleScores = twoNumsOnly[1].trim();
        continue;
      }
      if (row.minX <= sttColX - 6) {
        const trail = text.match(/^(.*?)\s+(\d+(?:[.,]\d+)?\s+\d+(?:[.,]\d+)?)$/);
        if (trail) {
          articleTextParts.push(trail[1].trim());
          articleScores = trail[2].trim();
        } else {
          articleTextParts.push(text);
        }
        continue;
      }
      flushArticle();
    }

    // 3. Indented evidence-column continuation line (x ≈ 119, well right of activity title x ≈ 73.5)
    const isIndentedEvidenceCol =
      row.minX >= sttColX + 32 && row.minX < scoreColX - 35;

    if (isIndentedEvidenceCol) {
      if (activeEvidence) {
        activeEvidence.parts.push(text);
      } else {
        preSttEvidence.push(text);
      }
      continue;
    }

    // 4. Numbered evidence row "<STT> <text> <score>" at STT column (x ≈ 67-71)
    const numberedRow = text.match(/^(\d{1,3})\s+(.+?)\s+(\d+(?:[.,]\d+)?)$/);
    if (numberedRow && row.minX <= sttColX + 10) {
      flushEvidence();
      activeEvidence = {
        stt: numberedRow[1],
        parts: [...preSttEvidence, numberedRow[2].trim()],
        score: numberedRow[3],
      };
      preSttEvidence = [];
      continue;
    }

    // Anything else (new activity title at x ≈ 73.5 or centered maxScore at x ≈ 497)
    flushEvidence();
    if (preSttEvidence.length > 0) {
      // Defensive fallback if an indented line wasn't followed by an STT row
      out.push(...preSttEvidence);
      preSttEvidence = [];
    }
    out.push(text);
  }

  flushArticle();
  flushEvidence();
  return out;
}

/**
 * Extracts visually ordered lines from an OU "In Kết Quả Rèn Luyện" PDF completely offline
 * using pdfjs-dist and parses it via parseOuDrlText().
 */
export async function parseOuDrlPdfFile(
  file: File,
  semesterKey = '20261',
): Promise<ParsedDrlResult> {
  const [pdfjsLib, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const allRows: { minX: number; text: string }[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    // Group PDF text runs into horizontal visual rows using Y coordinate (±3.5px tolerance)
    const rowBuckets: { y: number; items: PdfTextRun[] }[] = [];

    for (const rawItem of content.items) {
      if (!('str' in rawItem) || rawItem.str === '') continue;
      const tx = rawItem.transform;
      const x = tx[4];
      const y = tx[5];
      const w = typeof rawItem.width === 'number' ? rawItem.width : 0;

      let bucket = rowBuckets.find((b) => Math.abs(b.y - y) <= 3.5);
      if (!bucket) {
        bucket = { y, items: [] };
        rowBuckets.push(bucket);
      }
      bucket.items.push({ x, y, w, str: rawItem.str });
    }

    // PDF Y increases bottom-to-top -> sort descending Y
    rowBuckets.sort((a, b) => b.y - a.y);
    for (const bucket of rowBuckets) {
      const nonSpace = bucket.items.filter((it) => it.str.trim() !== '');
      if (nonSpace.length === 0) continue;
      const minX = Math.min(...nonSpace.map((it) => it.x));
      const text = joinPdfRowRuns(bucket.items);
      if (text) allRows.push({ minX, text });
    }
  }

  const cleanLines = buildCleanLinesFromPdfRows(allRows);
  return parseOuDrlText(cleanLines.join('\n'), semesterKey);
}

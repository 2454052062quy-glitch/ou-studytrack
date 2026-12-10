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
 * Official HCMCOU DRL Regulation Articles (Điều 1 -> Điều 6, total 100 points).
 */
export const OU_DRL_ARTICLES: OuDrlArticleMeta[] = [
  {
    article: 1,
    shortTitle: 'Điều 1 — Học tập & Ý thức',
    fullTitle: 'Ý thức tham gia học tập và kết quả học tập (chấm theo GPA cuối kỳ)',
    maxScore: 20,
  },
  {
    article: 2,
    shortTitle: 'Điều 2 — Học thuật & Nghiên cứu',
    fullTitle: 'Trách nhiệm, tinh thần và thái độ trong học tập (cuộc thi học thuật, NCKH)',
    maxScore: 20,
  },
  {
    article: 3,
    shortTitle: 'Điều 3 — Chính trị, Văn hóa, Thể thao',
    fullTitle: 'Tham gia hoạt động chính trị - xã hội, văn hóa, văn nghệ, thể thao, phòng chống tệ nạn',
    maxScore: 20,
  },
  {
    article: 4,
    shortTitle: 'Điều 4 — Công dân & Cộng đồng',
    fullTitle: 'Trách nhiệm công dân trong quan hệ cộng đồng, tình nguyện, pháp luật',
    maxScore: 15,
  },
  {
    article: 5,
    shortTitle: 'Điều 5 — Cán bộ lớp, Đoàn - Hội',
    fullTitle: 'Tham gia công tác cán bộ lớp, tổ chức Đoàn - Hội, CLB',
    maxScore: 10,
  },
  {
    article: 6,
    shortTitle: 'Điều 6 — Nội quy & Khen thưởng',
    fullTitle: 'Ý thức chấp hành nội quy, quy chế và thành tích đặc biệt',
    maxScore: 15,
  },
];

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

export function classifyDrlScore(score: number): { label: string; color: string } {
  if (score >= 90) return { label: 'Xuất sắc', color: 'text-emerald-400' };
  if (score >= 80) return { label: 'Tốt', color: 'text-sky-400' };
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

  let currentArticle = 0;
  let readingArticleHeader = false;
  let pendingEventParts: string[] = [];
  let pendingEventMax = 0;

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
      pendingEventParts = [];
      pendingEventMax = 0;

      let titleRest = articleStart[2].trim();
      let earnedScore = 0;
      let maxScore =
        OU_DRL_ARTICLES.find((a) => a.article === currentArticle)?.maxScore ?? 20;

      // Check if trailing "earned max" sits on the same line (e.g. "... học tập 4 20")
      const trailingTwo = titleRest.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)$/);
      if (trailingTwo) {
        titleRest = trailingTwo[1].trim();
        earnedScore = Number(trailingTwo[2].replace(',', '.'));
        maxScore = Number(trailingTwo[3].replace(',', '.'));
        readingArticleHeader = false;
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

    // Continuation of multi-line Điều header (e.g. "tập", then "4 20")
    if (readingArticleHeader) {
      const twoNums = line.match(/^(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)$/);
      if (twoNums) {
        const entry = articlesMap.get(currentArticle)!;
        entry.earnedScore = Number(twoNums[1].replace(',', '.'));
        entry.maxScore = Number(twoNums[2].replace(',', '.'));
        readingArticleHeader = false;
        continue;
      }

      const textPlusTwoNums = line.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)$/);
      if (textPlusTwoNums && !/^\d+\s+/.test(line)) {
        const entry = articlesMap.get(currentArticle)!;
        entry.title = `${entry.title} ${textPlusTwoNums[1].trim()}`.trim();
        entry.earnedScore = Number(textPlusTwoNums[2].replace(',', '.'));
        entry.maxScore = Number(textPlusTwoNums[3].replace(',', '.'));
        readingArticleHeader = false;
        continue;
      }

      // Short wrapped fragment of Điều title (not starting with a new activity keyword)
      if (
        line.length <= 75 &&
        !/^(Cuộc thi|Báo cáo|Chuyên đề|Chuyển đề|Minigame|Workshop|Tọa đàm|Hội thảo|Chương trình|Hoạt động|\d+\s+)/i.test(
          line,
        )
      ) {
        const entry = articlesMap.get(currentArticle)!;
        entry.title = `${entry.title} ${line}`.trim();
        continue;
      }

      readingArticleHeader = false;
    }

    // 2. Numbered evidence row: "<STT> <Minh chứng> <Điểm SV>"
    const evidenceMatch = line.match(/^(\d{1,3})\s+(.+?)\s+(\d+(?:[.,]\d+)?)$/);
    if (evidenceMatch) {
      const detail = evidenceMatch[2].trim();
      const score = Number(evidenceMatch[3].replace(',', '.'));
      const eventName =
        pendingEventParts.join(' ').replace(/\s+/g, ' ').trim() || detail;
      const maxScore = pendingEventMax > 0 ? pendingEventMax : score;
      const format = detectFormat(eventName, detail);

      activities.push({
        id: deterministicDrlId(normalizedSem, currentArticle, eventName, detail),
        semesterKey: normalizedSem,
        article: currentArticle,
        eventName,
        evidenceDetail: detail,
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

      // Reset pending event buffer for the next activity
      pendingEventParts = [];
      pendingEventMax = 0;
      continue;
    }

    // 3. Standalone number line = maxScore belonging to the buffered event title
    const soloNum = line.match(/^(\d+(?:[.,]\d+)?)$/);
    if (soloNum && pendingEventParts.length > 0) {
      pendingEventMax = Number(soloNum[1].replace(',', '.'));
      continue;
    }

    // 4. Activity title line (optionally ending with maxScore number, e.g. "...“Find the beat” 2")
    const titleWithMax = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)$/);
    if (titleWithMax && Number(titleWithMax[2]) <= 20) {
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
      const meta = OU_DRL_ARTICLES.find((a) => a.article === act.article);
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
  const totalScore = activities.reduce((acc, a) => acc + a.score, 0);

  return {
    studentId,
    studentName,
    semesterKey: normalizedSem,
    articles,
    activities,
    totalScore,
  };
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
  const pageLines: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    // Group PDF text runs into horizontal visual rows using Y coordinate (±3px tolerance)
    const rowBuckets: { y: number; items: { x: number; str: string }[] }[] = [];

    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str.trim()) continue;
      const tx = rawItem.transform;
      const x = tx[4];
      const y = tx[5];

      let bucket = rowBuckets.find((b) => Math.abs(b.y - y) <= 3.5);
      if (!bucket) {
        bucket = { y, items: [] };
        rowBuckets.push(bucket);
      }
      bucket.items.push({ x, str: rawItem.str.trim() });
    }

    // PDF Y increases bottom-to-top -> sort descending Y, then ascending X
    rowBuckets.sort((a, b) => b.y - a.y);
    for (const bucket of rowBuckets) {
      bucket.items.sort((a, b) => a.x - b.x);
      const joined = bucket.items.map((it) => it.str).join(' ').trim();
      if (joined) pageLines.push(joined);
    }
  }

  return parseOuDrlText(pageLines.join('\n'), semesterKey);
}

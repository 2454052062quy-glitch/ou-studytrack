import type {
  DrlActivity,
  DrlActivityOrigin,
  DrlArticleMismatch,
  DrlEventType,
  DrlFormat,
  DrlParseDiagnostics,
  DrlRegulationEra,
  DrlRegulationSignalReport,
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
    shortTitle: 'Điều 1: Pháp luật & Nội quy',
    fullTitle: 'Chấp hành pháp luật và nội quy, quy chế của nhà trường',
    maxScore: 25,
  },
  {
    article: 2,
    shortTitle: 'Điều 2: Tinh thần & Thái độ học tập',
    fullTitle: 'Tinh thần và thái độ trong học tập (GPA, cuộc thi học thuật, NCKH, học bổng)',
    maxScore: 20,
  },
  {
    article: 3,
    shortTitle: 'Điều 3: Chính trị, Văn-Thể-Mỹ & PVCĐ',
    fullTitle: 'Các hoạt động chính trị - xã hội, Văn - Thể - Mỹ, phòng chống tệ nạn xã hội, tình nguyện / PVCĐ',
    maxScore: 20,
  },
  {
    article: 4,
    shortTitle: 'Điều 4: Công dân & Tuyên truyền PL',
    fullTitle: 'Trách nhiệm công dân trong quan hệ cộng đồng (tuyên truyền, chấp hành pháp luật)',
    maxScore: 15,
  },
  {
    article: 5,
    shortTitle: 'Điều 5: Cán bộ lớp, Đoàn-Hội & Giải thưởng',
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
    shortTitle: 'Điều 1: Ý thức học tập',
    fullTitle: 'Đánh giá về ý thức học tập (GPA, hội thảo, cuộc thi học thuật)',
    maxScore: 20,
  },
  {
    article: 2,
    shortTitle: 'Điều 2: Chấp hành nội quy, quy định',
    fullTitle: 'Đánh giá về ý thức, kết quả chấp hành nội quy, quy định của nhà trường',
    maxScore: 25,
  },
  {
    article: 3,
    shortTitle: 'Điều 3: Chính trị, Văn hóa, Thể thao',
    fullTitle: 'Hoạt động chính trị - xã hội, văn hóa, văn nghệ, thể thao, phòng chống tệ nạn xã hội',
    maxScore: 20,
  },
  {
    article: 4,
    shortTitle: 'Điều 4: Phẩm chất công dân & Cộng đồng',
    fullTitle: 'Đánh giá về phẩm chất công dân, tình nguyện, hiến máu và quan hệ với cộng đồng',
    maxScore: 25,
  },
  {
    article: 5,
    shortTitle: 'Điều 5: Cán bộ lớp, Đoàn - Hội',
    fullTitle: 'Tham gia công tác cán bộ lớp, đoàn thể, tổ chức hoặc thành tích đặc biệt',
    maxScore: 10,
  },
];

/** Default exported list points to current regulation (TT 40/2026/BGDĐT, 5 Articles). */
export const OU_DRL_ARTICLES: OuDrlArticleMeta[] = OU_DRL_ARTICLES_NEW;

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

// ============================================================================
// Semester Validation, Canonical Normalization & Academic-Year Stepping (DR10, DR11)
// ============================================================================

export interface OuSemesterValidationResult {
  valid: boolean;
  normalized: string | null;
  reason?: string;
}

const MIN_OU_YEAR = 2015;
const MAX_OU_YEAR = 2040;

/**
 * Strictly validates an OU semester code (DR11):
 * - Accepts canonical 5-digit `YYYYT` (e.g. 20253, 20261) or 3-digit `YYT` (253, 261)
 *   where `YYYY ∈ [2015..2040]` and `T ∈ {1, 2, 3}`.
 * - Accepts explicit full strings like `HK1 2026-2027` or `HK3 2025` only when the whole string matches.
 * - Rejects empty strings, `269`, `abc`, `261abc`, out-of-range years, etc.
 */
export function validateOuSemesterKey(raw: string): OuSemesterValidationResult {
  const cleaned = String(raw ?? '').normalize('NFC').trim();
  if (!cleaned) {
    return {
      valid: false,
      normalized: null,
      reason: 'Mã học kỳ không được để trống (VD hợp lệ: 253, 261, 20261).',
    };
  }

  if (/^\d{5}$/.test(cleaned)) {
    const year = Number(cleaned.slice(0, 4));
    const term = Number(cleaned.slice(4));
    if (year < MIN_OU_YEAR || year > MAX_OU_YEAR) {
      return {
        valid: false,
        normalized: null,
        reason: `Năm học ${year} nằm ngoài khoảng hợp lệ (${MIN_OU_YEAR}–${MAX_OU_YEAR}).`,
      };
    }
    if (term < 1 || term > 3) {
      return {
        valid: false,
        normalized: null,
        reason: `Số học kỳ "${term}" không hợp lệ (OU chỉ có học kỳ 1, 2 hoặc 3).`,
      };
    }
    return { valid: true, normalized: cleaned };
  }

  if (/^\d{3}$/.test(cleaned)) {
    const year = Number(`20${cleaned.slice(0, 2)}`);
    const term = Number(cleaned.slice(2));
    if (year < MIN_OU_YEAR || year > MAX_OU_YEAR) {
      return {
        valid: false,
        normalized: null,
        reason: `Năm học ${year} nằm ngoài khoảng hợp lệ (${MIN_OU_YEAR}–${MAX_OU_YEAR}).`,
      };
    }
    if (term < 1 || term > 3) {
      return {
        valid: false,
        normalized: null,
        reason: `Mã "${cleaned}" có học kỳ "${term}" không hợp lệ (chỉ nhận 1, 2 hoặc 3).`,
      };
    }
    return { valid: true, normalized: `20${cleaned}` };
  }

  const hkFull = cleaned.match(
    /^(?:học\s*kỳ|hoc\s*ky|hk)\s*([1-3])\s*(?:[-–/:]\s*)?(?:năm\s*học\s*|nam\s*hoc\s*)?(\d{4})(?:\s*[-–/]\s*\d{4})?$/i,
  );
  if (hkFull) {
    const term = Number(hkFull[1]);
    const year = Number(hkFull[2]);
    if (year < MIN_OU_YEAR || year > MAX_OU_YEAR) {
      return {
        valid: false,
        normalized: null,
        reason: `Năm học ${year} nằm ngoài khoảng hợp lệ (${MIN_OU_YEAR}–${MAX_OU_YEAR}).`,
      };
    }
    return { valid: true, normalized: `${year}${term}` };
  }

  return {
    valid: false,
    normalized: null,
    reason: `Mã học kỳ "${cleaned}" không đúng định dạng OU (chỉ nhập dạng 253, 261 hoặc 20261).`,
  };
}

export function isValidOuSemesterKey(raw: string): boolean {
  return validateOuSemesterKey(raw).valid;
}

/**
 * Normalizes valid 3-digit ("253", "261") and 5-digit ("20253", "20261") OU semester keys to canonical 5-digit keys.
 * Preserves legacy abnormal keys untouched (NEVER silently coerces invalid keys like "269" or "abc" into "20261"!).
 */
export function normalizeOuSemesterKey(raw: string, fallback = ''): string {
  const cleaned = String(raw ?? '').normalize('NFC').trim();
  if (!cleaned) return fallback;
  const check = validateOuSemesterKey(cleaned);
  if (check.valid && check.normalized) return check.normalized;
  // Preserve abnormal legacy key as-is so users can inspect/reconcile it without losing data (DR11)
  return cleaned;
}

export function isNewDrlRegulation(rawSemesterKey: string): boolean {
  const check = validateOuSemesterKey(rawSemesterKey);
  if (!check.valid || !check.normalized) return true;
  return Number(check.normalized) >= 20261;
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
        shortTitle: 'Điều 6: Thành tích đặc biệt (cũ)',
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

/**
 * Steps cleanly across OU academic years without raw integer arithmetic on semester codes (DR10):
 * e.g. stepOuSemesterKey('20253', +1) === '20261'; stepOuSemesterKey('20261', -1) === '20253'.
 */
export function stepOuSemesterKey(rawKey: string, deltaTerms: number): string {
  const check = validateOuSemesterKey(rawKey);
  const base = check.valid && check.normalized ? check.normalized : '20261';
  let year = Number(base.slice(0, 4));
  let term = Number(base.slice(4)); // 1..3
  const linear = year * 3 + (term - 1) + deltaTerms;
  year = Math.floor(linear / 3);
  term = ((linear % 3) + 3) % 3 + 1;
  year = Math.max(MIN_OU_YEAR, Math.min(MAX_OU_YEAR, year));
  return `${year}${term}`;
}

export function formatOuSemesterLabel(rawKey: string): string {
  const check = validateOuSemesterKey(rawKey);
  if (check.valid && check.normalized) {
    const key = check.normalized;
    const startYear = Number(key.slice(0, 4));
    const term = key.slice(4);
    const shortCode = key.slice(2);
    return `HK${term} (${startYear}–${startYear + 1}) • ${shortCode}`;
  }
  const trimmed = String(rawKey ?? '').trim();
  return trimmed ? `Mã bất thường: ${trimmed}` : 'Chưa chọn học kỳ';
}

export function formatOuSemesterShort(rawKey: string): string {
  const check = validateOuSemesterKey(rawKey);
  if (check.valid && check.normalized) {
    const key = check.normalized;
    const startYear = Number(key.slice(0, 4));
    const term = key.slice(4);
    return `HK${term} ${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
  }
  const trimmed = String(rawKey ?? '').trim();
  return trimmed ? `Mã "${trimmed}"` : 'Chưa rõ kỳ';
}

/**
 * Builds selectable OU semesters including:
 * - Viewed semester, settings/TKB semesters, transcript semesters, DRL history semesters
 * - Proper academic-year neighbors forward (+3 terms across year boundaries, e.g. 20253 -> 20261, 20262!) and backward (-6 terms)
 * Fixes DR10: from 20253, 20261 and 20262 are ALWAYS immediately selectable!
 */
export function buildCommonOuSemesterKeys(
  anchorKey: string,
  extraContextKeys: string[] = [],
): string[] {
  const validSet = new Set<string>();
  const addValid = (raw: string) => {
    const check = validateOuSemesterKey(raw);
    if (check.valid && check.normalized) validSet.add(check.normalized);
  };

  addValid(anchorKey);
  for (const k of extraContextKeys) addValid(k);

  const anchorValid = validateOuSemesterKey(anchorKey).normalized ?? '20261';
  const sortedSeeds = Array.from(validSet).sort((a, b) => b.localeCompare(a));
  const highestKnown = sortedSeeds[0] ?? anchorValid;

  // Step forward +3 and backward -6 across academic years from BOTH anchor and highest known semester
  for (const pivot of [anchorValid, highestKnown]) {
    for (let d = -6; d <= 3; d++) {
      addValid(stepOuSemesterKey(pivot, d));
    }
  }

  return Array.from(validSet).sort((a, b) => b.localeCompare(a));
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

// ============================================================================
// Text Normalization, Mid-Word Vietnamese Wrap Repair & Event Classification
// ============================================================================

const INVISIBLE_CHARS_RE = /[\u200B-\u200D\uFEFF]/g;

/**
 * Valid standalone Vietnamese vowel-initial syllables (must NOT be glued to the previous word).
 * Syllables NOT in this set (such as "ệp", "iệp", "uyển", "uyết", "ường", "ương") when appearing
 * lowercase at the start of a wrapped PDF line after a partial syllable indicate a mid-word break!
 */
const STANDALONE_VI_VOWEL_WORDS = new Set([
  'a', 'à', 'á', 'ả', 'ã', 'ạ', 'ai', 'ái', 'ải', 'ãi', 'ại', 'am', 'ám', 'ảm', 'ạm',
  'an', 'àn', 'án', 'ản', 'ạn', 'ang', 'àng', 'áng', 'ảng', 'ạng', 'anh', 'ành', 'ánh', 'ảnh', 'ạnh',
  'ao', 'ào', 'áo', 'ảo', 'ạo', 'áp', 'ạp', 'át', 'ạt',
  'ăm', 'ằm', 'ắm', 'ẳm', 'ẵm', 'ặm', 'ăn', 'ằn', 'ắn', 'ẳn', 'ẵn', 'ặn',
  'ăng', 'ằng', 'ắng', 'ẳng', 'ẵng', 'ặng', 'ắp', 'ặp', 'ắt', 'ặt',
  'âm', 'ầm', 'ấm', 'ẩm', 'ẫm', 'ậm', 'ân', 'ần', 'ấn', 'ẩn', 'ẫn', 'ận',
  'ấp', 'ập', 'ất', 'ật', 'âu', 'ầu', 'ấu', 'ẩu', 'ẫu', 'ậu', 'ây', 'ầy', 'ấy', 'ẩy', 'ẫy', 'ậy',
  'e', 'è', 'é', 'ẻ', 'ẽ', 'ẹ', 'em', 'èm', 'ém', 'ẻm', 'ẹm', 'en', 'èn', 'én', 'ẻn', 'ẹn',
  'eng', 'eo', 'èo', 'éo', 'ẻo', 'ẹo', 'ép', 'ẹp', 'ét', 'ẹt',
  'ê', 'ề', 'ế', 'ể', 'ễ', 'ệ', 'êm', 'ềm', 'ếm', 'ênh', 'ếch', 'ếp', 'ết', 'êu', 'ều',
  'i', 'ì', 'í', 'ỉ', 'ĩ', 'ị', 'ia', 'ích', 'ịch', 'im', 'ìm', 'ím', 'ỉm', 'ịm',
  'in', 'ìn', 'ín', 'ỉn', 'ịn', 'inh', 'ình', 'ính', 'ỉnh', 'ịnh', 'ít', 'ịt', 'iu', 'ìu',
  'o', 'ò', 'ó', 'ỏ', 'õ', 'ọ', 'oa', 'oai', 'oan', 'oán', 'oang', 'oanh', 'oắt', 'óc', 'ọc',
  'oi', 'òi', 'ói', 'ỏi', 'õi', 'ọi', 'om', 'òm', 'óm', 'ỏm', 'ọm', 'on', 'òn', 'ón', 'ỏn', 'ọn',
  'ong', 'òng', 'óng', 'ỏng', 'ọng', 'óp', 'ọp', 'ót', 'ọt',
  'ô', 'ồ', 'ố', 'ổ', 'ỗ', 'ộ', 'ốc', 'ộc', 'ôi', 'ồi', 'ối', 'ổi', 'ỗi', 'ội',
  'ôm', 'ồm', 'ốm', 'ổm', 'ộm', 'ôn', 'ồn', 'ốn', 'ổn', 'ỗn', 'ộn',
  'ông', 'ồng', 'ống', 'ổng', 'ỗng', 'ộng', 'ốp', 'ộp', 'ốt', 'ột',
  'ơ', 'ờ', 'ớ', 'ở', 'ỡ', 'ợ', 'ơi', 'ời', 'ới', 'ởi', 'ợi', 'ơm', 'ờm', 'ớm', 'ởm', 'ợm',
  'ơn', 'ờn', 'ớn', 'ởn', 'ợn', 'ớp', 'ợp', 'ớt', 'ợt',
  'u', 'ù', 'ú', 'ủ', 'ũ', 'ụ', 'ua', 'ùa', 'úa', 'ủa', 'ụa', 'úc', 'ục',
  'ui', 'ùi', 'úi', 'ủi', 'ũi', 'ụi', 'um', 'ùm', 'úm', 'ủm', 'ụm', 'un', 'ùn', 'ún', 'ủn', 'ụn',
  'ung', 'ùng', 'úng', 'ủng', 'ũng', 'ụng', 'úp', 'ụp', 'út', 'ụt', 'uy', 'ùy', 'úy', 'ủy', 'ụy', 'uý',
  'ư', 'ừ', 'ứ', 'ử', 'ữ', 'ự', 'ưa', 'ừa', 'ứa', 'ửa', 'ữa', 'ựa', 'ức', 'ực',
  'ưng', 'ừng', 'ứng', 'ửng', 'ững', 'ựng', 'ướp', 'ướt', 'ưu', 'ừu', 'ứu',
  'y', 'ỳ', 'ý', 'ỷ', 'ỹ', 'ỵ', 'yên', 'yến', 'yểm', 'yếm', 'yếu', 'yểu', 'yêu', 'yết',
]);

const VI_BARE_ONSET_RE = /^(ngh|ng|ch|gh|gi|kh|nh|ph|qu|th|tr|[bcdfghklmnpqrstvwxzđ])$/i;
const VI_VOWEL_START_RE = /^[aàáạảãăằắặẳẵâầấậẩẫeèéẹẻẽêềếệểễiìíịỉĩoòóọỏõôồốộổỗơờớợởỡuùúụủũưừứựửữyỳýỵỷỹ]/;
const VI_CODA_ONLY_RE = /^(ng|nh|ch|p|t|c|m|n)$/;
const VI_VALID_SYLLABLE_RE =
  /^(?:ngh|ng|ch|gh|gi|kh|nh|ph|qu|th|tr|[bcdfghklmnpqrstvwxzđ])?[aàáạảãăằắặẳẵâầấậẩẫeèéẹẻẽêềếệểễiìíịỉĩoòóọỏõôồốộổỗơờớợởỡuùúụủũưừứựửữyỳýỵỷỹ]{1,3}(?:ng|nh|ch|[ptcmniuyo])?$/i;

/**
 * Joins wrapped PDF text lines intelligently (DR13):
 * - Strips zero-width invisible characters and joins soft-hyphens (`\u00AD`) without inserting spaces.
 * - Joins unambiguous Vietnamese mid-syllable line breaks (e.g. "nghi" + "ệp" -> "nghiệp", "phư" + "ơng" -> "phương")
 *   while NEVER gluing normal inter-word wraps (e.g. "hướng" + "nghiệp" or "học" + "ở").
 */
export function smartJoinWrappedText(
  parts: string[],
  repairedLog?: { before: string; after: string }[],
): { display: string; raw: string } {
  const cleanedParts = parts
    .map((p) => p.normalize('NFC').replace(INVISIBLE_CHARS_RE, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (cleanedParts.length === 0) return { display: '', raw: '' };

  const raw = cleanedParts.join(' ').replace(/\u00AD/g, '').replace(/\s{2,}/g, ' ').trim();
  let acc = cleanedParts[0];

  for (let i = 1; i < cleanedParts.length; i++) {
    const next = cleanedParts[i];

    // 1. Explicit soft hyphen at line break
    if (acc.endsWith('\u00AD')) {
      acc = acc.slice(0, -1) + next;
      continue;
    }

    // Extract boundary tokens (last word of `acc`, first word of `next`)
    const prevMatch = acc.match(/([^\s"'“”‘’()[\],.;:!?]+)$/);
    const nextMatch = next.match(/^([^\s"'“”‘’()[\],.;:!?]+)/);
    const prevTok = prevMatch?.[1] ?? '';
    const nextTok = nextMatch?.[1] ?? '';

    const nextIsLowercaseLetters =
      nextTok.length > 0 &&
      nextTok === nextTok.toLowerCase() &&
      /^[a-zàáạảãăằắặẳẵâầấậẩẫeèéẹẻẽêềếệểễiìíịỉĩoòóọỏõôồốộổỗơờớợởỡuùúụủũưừứựửữyỳýỵỷỹđ]+$/.test(
        nextTok,
      );
    const prevIsLetters =
      prevTok.length > 0 &&
      /^[a-zA-ZÀÁẠẢÃĂẰẮẶẲẴÂẦẤẬẨẪÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐàáạảãăằắặẳẵâầấậẩẫeèéẹẻẽêềếệểễiìíịỉĩoòóọỏõôồốộổỗơờớợởỡuùúụủũưừứựửữyỳýỵỷỹđ]+$/.test(
        prevTok,
      );

    let shouldGlue = false;
    if (prevIsLetters && nextIsLowercaseLetters) {
      const combined = `${prevTok}${nextTok}`;
      const isBareOnsetSplit =
        VI_BARE_ONSET_RE.test(prevTok) &&
        VI_VOWEL_START_RE.test(nextTok) &&
        VI_VALID_SYLLABLE_RE.test(combined);
      const isNonStandaloneVowelRime =
        VI_VOWEL_START_RE.test(nextTok) &&
        !STANDALONE_VI_VOWEL_WORDS.has(nextTok) &&
        VI_VALID_SYLLABLE_RE.test(combined);
      const isCodaTailSplit =
        VI_CODA_ONLY_RE.test(nextTok) &&
        /[aàáạảãăằắặẳẵâầấậẩẫeèéẹẻẽêềếệểễiìíịỉĩoòóọỏõôồốộổỗơờớợởỡuùúụủũưừứựửữyỳýỵỷỹ]$/.test(
          prevTok.toLowerCase(),
        ) &&
        VI_VALID_SYLLABLE_RE.test(combined);

      shouldGlue = isBareOnsetSplit || isNonStandaloneVowelRime || isCodaTailSplit;
      if (shouldGlue && repairedLog) {
        repairedLog.push({ before: `${prevTok} ${nextTok}`, after: combined });
      }
    }

    acc = shouldGlue ? `${acc}${next}` : `${acc} ${next}`;
  }

  return {
    display: acc.replace(/\u00AD/g, '').replace(/\s{2,}/g, ' ').trim(),
    raw,
  };
}

/**
 * Contextual event classification (fixes "Sinh viên chấp hành quy chế thi tại trường" being misclassified as "Cuộc thi"!).
 */
export function detectDrlEventType(title: string): DrlEventType {
  const low = title.normalize('NFC').toLowerCase();
  if (/\b(minigame|mini\s*game)\b/.test(low)) return 'Minigame';
  if (/\bworkshop\b/.test(low)) return 'Workshop';
  if (/\b(tọa đàm|toạ đàm|talkshow|talk\s*show)\b/.test(low)) return 'Tọa đàm';
  if (/\b(chuyên đề|chuyển đề|hội thảo|seminar|báo cáo)\b/.test(low)) {
    return 'Chuyên đề';
  }

  // Strip compliance / exam-regulation / non-competition uses of "thi" before checking competition keywords
  const sanitized = low.replace(
    /\b(quy chế thi|phòng thi|lịch thi|cấm thi|vắng thi|coi thi|chấm thi|thi hành|thực thi|thi đua)\b/g,
    ' ',
  );
  if (
    /\b(cuộc thi|hội thi|kỳ thi|thi trực tuyến|thi học thuật|thi tìm hiểu|thi viết|thi ảnh|thi hùng biện|dự thi|olympic|challenge|hackathon)\b/.test(
      sanitized,
    )
  ) {
    return 'Cuộc thi';
  }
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

/**
 * Canonical normalized text for matching activities across minor punctuation/quote/whitespace variations (DR12, DR13).
 */
export function normalizeDrlComparisonText(raw: string): string {
  return String(raw ?? '')
    .normalize('NFC')
    .replace(INVISIBLE_CHARS_RE, '')
    .replace(/\u00AD/g, '')
    .toLowerCase()
    .replace(/[“”„‟]/g, '"')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/[!?.,;:()[\]"'`~•·]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compact space-stripped form used ONLY as a secondary near-duplicate detector for ambiguous mid-word breaks (DR13).
 */
export function normalizeDrlCompactText(raw: string): string {
  return normalizeDrlComparisonText(raw).replace(/\s+/g, '');
}

export function buildDrlActivityMatchKey(
  a: Pick<DrlActivity, 'article' | 'eventName' | 'evidenceDetail' | 'occurrenceIndex'>,
): string {
  const nameKey = normalizeDrlComparisonText(a.eventName);
  const detailKey = normalizeDrlComparisonText(a.evidenceDetail);
  const occ = a.occurrenceIndex ?? 0;
  return `${a.article}|${nameKey}|${detailKey}|${occ}`;
}

export function deterministicDrlId(
  semesterKey: string,
  article: number,
  eventName: string,
  evidenceDetail: string,
  occurrenceIndex = 0,
): string {
  const occSuffix = occurrenceIndex > 0 ? `|occ:${occurrenceIndex}` : '';
  const seed = `drl|${semesterKey}|${article}|${eventName}|${evidenceDetail}${occSuffix}`;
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

export function rekeyDrlActivities(
  activities: DrlActivity[],
  rawSemesterKey: string,
): DrlActivity[] {
  const sem = normalizeOuSemesterKey(rawSemesterKey);
  return activities.map((a) => ({
    ...a,
    semesterKey: sem,
    id: deterministicDrlId(
      sem,
      a.article,
      a.eventName,
      a.evidenceDetail,
      a.occurrenceIndex ?? 0,
    ),
  }));
}

// ============================================================================
// Regulation Signal Detection & Semester Compatibility (DR06, DR07, DR08, DR09)
// ============================================================================

/**
 * Extracts a semester HINT from a filename like `R00_253.pdf` or `DRL_20261.pdf`.
 * Strictly advisory — NEVER overrides user choice without explicit confirmation!
 */
export function extractSemesterHintFromFileName(fileName?: string): string | null {
  if (!fileName) return null;
  const base = fileName.replace(/\.[^.]+$/, '');
  const m5 = base.match(/(?:^|[^0-9])(20[1-3]\d[1-3])(?:[^0-9]|$)/);
  if (m5) {
    const chk = validateOuSemesterKey(m5[1]);
    if (chk.valid && chk.normalized) return chk.normalized;
  }
  const m3 = base.match(/(?:^|[^0-9])([1-3]\d[1-3])(?:[^0-9]|$)/);
  if (m3) {
    const chk = validateOuSemesterKey(m3[1]);
    if (chk.valid && chk.normalized) return chk.normalized;
  }
  return null;
}

/**
 * Extracts an explicit structured semester header ONLY from dedicated top metadata lines
 * (NEVER from print dates, Niên khóa, or activity names containing "HK3"!).
 */
function extractExplicitSemesterFromHeader(rawText: string): string | null {
  const headerBlock = rawText.split(/STT\s+MINH CHỨNG/i)[0] ?? '';
  const lines = headerBlock.split('\n').slice(0, 12);
  for (const line of lines) {
    const m = line.match(/^(?:Học kỳ|Mã học kỳ)\s*:\s*([^\n]+)$/i);
    if (!m) continue;
    const candidate = m[1].trim();
    const chk = validateOuSemesterKey(candidate);
    if (chk.valid && chk.normalized) return chk.normalized;
  }
  return null;
}

/**
 * Inspects article caps and regulation wording in a parsed DRL report to detect whether the document
 * belongs to Legacy (<= 253: 20/25/20/25/10) or New TT 40/2026 (>= 261: 25/20/20/15/20).
 * Reports `insufficient` when only shared-cap articles (e.g. Điều 3 = 20) exist without distinguishing titles!
 */
export function detectDrlRegulationSignals(
  articles: ParsedDrlArticleSummary[],
  rawText: string,
  fileName?: string,
): DrlRegulationSignalReport {
  const legacyEvidence: string[] = [];
  const newEvidence: string[] = [];

  for (const art of articles) {
    const titleLow = art.title.normalize('NFC').toLowerCase();
    if (art.article === 1) {
      if (art.maxScore === 20) legacyEvidence.push('Điều 1 trần 20đ (quy chế cũ ≤ HK3 25-26)');
      else if (art.maxScore === 25) newEvidence.push('Điều 1 trần 25đ (quy chế mới TT 40/2026 ≥ HK1 26-27)');
      if (titleLow.includes('ý thức học tập')) legacyEvidence.push('Điều 1: “Ý thức học tập” (quy chế cũ)');
      else if (titleLow.includes('pháp luật') || titleLow.includes('nội quy')) {
        newEvidence.push('Điều 1: “Pháp luật / Nội quy” (quy chế mới)');
      }
    } else if (art.article === 2) {
      if (art.maxScore === 25) legacyEvidence.push('Điều 2 trần 25đ (quy chế cũ ≤ HK3 25-26)');
      else if (art.maxScore === 20) newEvidence.push('Điều 2 trần 20đ (quy chế mới TT 40/2026 ≥ HK1 26-27)');
      if (titleLow.includes('chấp hành nội quy') || titleLow.includes('quy định của nhà trường')) {
        legacyEvidence.push('Điều 2: “Chấp hành nội quy” (quy chế cũ)');
      } else if (titleLow.includes('tinh thần') || titleLow.includes('thái độ trong học tập')) {
        newEvidence.push('Điều 2: “Tinh thần và thái độ trong học tập” (quy chế mới)');
      }
    } else if (art.article === 4) {
      if (art.maxScore === 25) legacyEvidence.push('Điều 4 trần 25đ (quy chế cũ ≤ HK3 25-26)');
      else if (art.maxScore === 15) newEvidence.push('Điều 4 trần 15đ (quy chế mới TT 40/2026 ≥ HK1 26-27)');
      if (titleLow.includes('phẩm chất công dân')) legacyEvidence.push('Điều 4: “Phẩm chất công dân” (quy chế cũ)');
      else if (titleLow.includes('trách nhiệm công dân')) {
        newEvidence.push('Điều 4: “Trách nhiệm công dân” (quy chế mới)');
      }
    } else if (art.article === 5) {
      if (art.maxScore === 10) legacyEvidence.push('Điều 5 trần 10đ (quy chế cũ ≤ HK3 25-26)');
      else if (art.maxScore === 20) newEvidence.push('Điều 5 trần 20đ (quy chế mới TT 40/2026 ≥ HK1 26-27)');
    } else if (art.article === 6) {
      legacyEvidence.push('Có Điều 6 (quy chế cũ)');
    }
  }

  let detectedEra: DrlRegulationEra = 'insufficient';
  let evidence: string[] = [];
  if (legacyEvidence.length > 0 && newEvidence.length > 0) {
    detectedEra = 'ambiguous';
    evidence = [...legacyEvidence, ...newEvidence];
  } else if (legacyEvidence.length > 0) {
    detectedEra = 'legacy_2025';
    evidence = legacyEvidence;
  } else if (newEvidence.length > 0) {
    detectedEra = 'new_2026';
    evidence = newEvidence;
  } else {
    detectedEra = 'insufficient';
    evidence = ['File chỉ chứa các Điều có điểm trần giống nhau giữa hai quy chế, cần kiểm tra kỹ học kỳ đích'];
  }

  const explicitSemesterKey = extractExplicitSemesterFromHeader(rawText);
  return {
    detectedEra,
    evidence,
    hasExplicitSemesterField: Boolean(explicitSemesterKey),
    explicitSemesterKey,
    suggestedSemesterFromFileName: extractSemesterHintFromFileName(fileName),
  };
}

export interface DrlRegulationCompatibility {
  compatible: boolean;
  severity: 'ok' | 'warning' | 'conflict';
  message: string;
  mismatchedArticles: { article: number; pdfMax: number; targetMax: number }[];
}

/**
 * Checks whether a parsed PDF's regulation structure conflicts with the chosen `targetSemesterKey` (DR06, DR07).
 */
export function checkDrlRegulationCompatibility(
  parsed: ParsedDrlResult,
  targetSemesterKey: string,
): DrlRegulationCompatibility {
  const semCheck = validateOuSemesterKey(targetSemesterKey);
  if (!semCheck.valid || !semCheck.normalized) {
    return {
      compatible: false,
      severity: 'conflict',
      message: semCheck.reason || 'Mã học kỳ đích không hợp lệ.',
      mismatchedArticles: [],
    };
  }

  const targetIsNew = isNewDrlRegulation(semCheck.normalized);
  const targetMetas = getOuDrlArticlesForSemester(semCheck.normalized, false);
  const mismatchedArticles: { article: number; pdfMax: number; targetMax: number }[] = [];

  for (const art of parsed.articles) {
    const expected = targetMetas.find((m) => m.article === art.article);
    if (!expected) {
      if (art.article === 6 && targetIsNew) {
        mismatchedArticles.push({ article: 6, pdfMax: art.maxScore, targetMax: 0 });
      }
      continue;
    }
    if (art.maxScore > 0 && art.maxScore !== expected.maxScore) {
      mismatchedArticles.push({
        article: art.article,
        pdfMax: art.maxScore,
        targetMax: expected.maxScore,
      });
    }
  }

  const signals = parsed.regulationSignals;
  const eraMismatch =
    (signals?.detectedEra === 'legacy_2025' && targetIsNew) ||
    (signals?.detectedEra === 'new_2026' && !targetIsNew);

  if (eraMismatch || mismatchedArticles.length > 0) {
    const capDesc = mismatchedArticles
      .map((m) => `Điều ${m.article} (file ${m.pdfMax}đ ≠ kỳ chọn ${m.targetMax}đ)`)
      .join(', ');
    const expectedLabel =
      signals?.detectedEra === 'legacy_2025' || (!targetIsNew ? false : mismatchedArticles.length > 0)
        ? 'Quy chế cũ (≤ HK3 25-26 / 20253)'
        : 'Quy chế mới TT 40/2026 (≥ HK1 26-27 / 20261)';
    return {
      compatible: false,
      severity: 'conflict',
      message: `Xung đột quy chế với ${formatOuSemesterShort(semCheck.normalized)}: File mang cấu trúc ${expectedLabel}${capDesc ? ` (lệch trần ${capDesc})` : ''}. Vui lòng chọn đúng học kỳ để tránh trộn nhầm dữ liệu!`,
      mismatchedArticles,
    };
  }

  if (signals?.detectedEra === 'ambiguous') {
    return {
      compatible: false,
      severity: 'conflict',
      message: `Tín hiệu quy chế trong file bị mâu thuẫn (${signals.evidence.join('; ')}). Cần kiểm tra lại file gốc trước khi lưu.`,
      mismatchedArticles: [],
    };
  }

  if (signals?.detectedEra === 'insufficient') {
    return {
      compatible: true,
      severity: 'warning',
      message:
        'File thiếu các Điều phân biệt quy chế (chỉ có Điều dùng chung trần điểm). Hãy kiểm tra kỹ học kỳ đích trước khi lưu.',
      mismatchedArticles: [],
    };
  }

  return {
    compatible: true,
    severity: 'ok',
    message: `Khớp quy chế ${targetIsNew ? 'mới TT 40/2026' : 'cũ (≤ HK3 25-26)'} cho ${formatOuSemesterShort(semCheck.normalized)}.`,
    mismatchedArticles: [],
  };
}

/**
 * Re-computes a parsed DRL result cleanly for a new `targetSemesterKey` (DR09):
 * updates semesterKey, re-caps `totalScore` & `diagnostics` under the new regulation,
 * and re-keys activity IDs — so preview & toast ALWAYS match the actual saved score!
 */
export function rekeyParsedDrlResult(
  parsed: ParsedDrlResult,
  targetSemesterKey: string,
): ParsedDrlResult {
  const normalizedSem = normalizeOuSemesterKey(targetSemesterKey);
  const rekeyedActivities = rekeyDrlActivities(parsed.activities, normalizedSem);
  const cappedTotal = computeCappedDrlTotal(rekeyedActivities, normalizedSem);
  const rawActivityTotal =
    Math.round(rekeyedActivities.reduce((acc, a) => acc + a.score, 0) * 10) / 10;
  const pdfReportedTotal = parsed.diagnostics?.pdfReportedTotal ?? null;
  const totalMismatch =
    pdfReportedTotal !== null && Math.abs(pdfReportedTotal - cappedTotal) > 0.05;

  const diagnostics: DrlParseDiagnostics = {
    ...(parsed.diagnostics ?? {
      pdfReportedTotal,
      computedCappedTotal: cappedTotal,
      rawActivityTotal,
      articleMismatches: [],
      totalMismatch,
    }),
    computedCappedTotal: cappedTotal,
    rawActivityTotal,
    totalMismatch,
  };

  return {
    ...parsed,
    semesterKey: normalizedSem,
    activities: rekeyedActivities,
    totalScore: cappedTotal,
    diagnostics,
  };
}

// ============================================================================
// Pure Text & PDF Parser (Section 3, DR01–DR17)
// ============================================================================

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

const PROTECTED_NUMBER_PREFIX_RE =
  /\b(năm|số|kỳ|học kỳ|hk|lần|lớp|khóa|tháng|ngày|quý|đợt|tập|phần|câu|nhóm|điều|tổ|tuần|chương|bài|mục|mẫu)$/i;

/**
 * Pure parser for BOTH:
 * 1) Extracted lines from OU "In Kết Quả Rèn Luyện" PDF
 * 2) Direct Copy-Paste text from https://renluyensv.ou.edu.vn/
 */
export function parseOuDrlText(
  rawText: string,
  semesterKey = '20261',
  meta?: { origin?: DrlActivityOrigin; fileName?: string; pageCount?: number },
): ParsedDrlResult {
  const normalizedSem = normalizeOuSemesterKey(semesterKey, '20261');
  const origin: DrlActivityOrigin = meta?.origin ?? 'paste';
  const normalized = rawText
    .normalize('NFC')
    .replace(INVISIBLE_CHARS_RE, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const idMatch = normalized.match(/Mã số sinh viên\s*:\s*([A-Z0-9]+)/i);
  const nameMatch = normalized.match(/Họ tên\s*:\s*([^\n]+)/i);
  const studentId = idMatch?.[1]?.trim();
  const studentName = nameMatch?.[1]?.trim();

  const lines = normalized
    .split('\n')
    .map((l) => l.replace(/\t+/g, ' ').replace(/\s{2,}/g, ' ').trim())
    .filter(Boolean);

  const articlesMap = new Map<number, ParsedDrlArticleSummary>();
  const printedArticleEarned = new Map<number, number>();
  const activities: DrlActivity[] = [];
  const repairedMidWordBreaks: { before: string; after: string }[] = [];
  const nowIso = new Date().toISOString();
  const semesterMetas = getOuDrlArticlesForSemester(normalizedSem, true);

  // Count "Tổng cộng: X" ONCE only (ignore repeated print footers on pages 1..N!)
  const pdfTotals = new Set<number>();
  for (const m of normalized.matchAll(/Tổng cộng\s*:\s*(\d+(?:[.,]\d+)?)/gi)) {
    const val = Number(m[1].replace(',', '.'));
    if (Number.isFinite(val)) pdfTotals.add(val);
  }
  const pdfReportedTotal = pdfTotals.size === 1 ? Array.from(pdfTotals)[0] : (pdfTotals.size > 1 ? Math.max(...Array.from(pdfTotals)) : null);

  // Track occurrence count per (article, normalized name, normalized detail) so 2 real identical-name activities stay distinct!
  const occCounter = new Map<string, number>();

  let currentArticle = 0;
  let readingArticleHeader = false;
  let justClosedArticleHeader = false;
  let pendingEventParts: string[] = [];
  let pendingEventMax = 0;
  let pendingEvidenceStt: number | null = null;
  let pendingEvidenceParts: string[] = [];
  let lastStt = 0;

  const pushParsedActivity = (detailParts: string[], score: number) => {
    const joinedDetail = smartJoinWrappedText(detailParts, repairedMidWordBreaks);
    const cleanDetail = joinedDetail.display;
    const joinedEvent = smartJoinWrappedText(pendingEventParts, repairedMidWordBreaks);
    const eventName = joinedEvent.display || cleanDetail;
    const rawEventName = joinedEvent.raw || joinedDetail.raw || cleanDetail;
    const maxScore = pendingEventMax > 0 ? pendingEventMax : score;
    const format = detectFormat(eventName, cleanDetail);

    const occBaseKey = `${currentArticle}|${normalizeDrlComparisonText(eventName)}|${normalizeDrlComparisonText(cleanDetail)}`;
    const occurrenceIndex = occCounter.get(occBaseKey) ?? 0;
    occCounter.set(occBaseKey, occurrenceIndex + 1);

    const matchKey = buildDrlActivityMatchKey({
      article: currentArticle,
      eventName,
      evidenceDetail: cleanDetail,
      occurrenceIndex,
    });

    activities.push({
      id: deterministicDrlId(normalizedSem, currentArticle, eventName, cleanDetail, occurrenceIndex),
      semesterKey: normalizedSem,
      article: currentArticle,
      eventName,
      rawEventName,
      matchKey,
      origin,
      occurrenceIndex,
      evidenceDetail: cleanDetail,
      score,
      maxScore,
      status: 'earned',
      eventType: detectDrlEventType(eventName),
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

      const trailingTwo = titleRest.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)$/);
      if (trailingTwo) {
        titleRest = trailingTwo[1].trim();
        earnedScore = Number(trailingTwo[2].replace(',', '.'));
        maxScore = Number(trailingTwo[3].replace(',', '.'));
        printedArticleEarned.set(currentArticle, earnedScore);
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

    // Continuation of multi-line Điều header
    if (justClosedArticleHeader && pendingEventParts.length === 0) {
      const startsLowercaseVietnamese = /^[a-zàáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/.test(
        line,
      );
      if (startsLowercaseVietnamese && !/^\d/.test(line)) {
        const entry = articlesMap.get(currentArticle)!;
        entry.title = smartJoinWrappedText([entry.title, line]).display;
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
        printedArticleEarned.set(currentArticle, entry.earnedScore);
        readingArticleHeader = false;
        justClosedArticleHeader = true;
        continue;
      }

      const textPlusTwoNums = line.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)$/);
      if (textPlusTwoNums && !/^\d+\s+/.test(line)) {
        const entry = articlesMap.get(currentArticle)!;
        entry.title = smartJoinWrappedText([entry.title, textPlusTwoNums[1].trim()]).display;
        entry.earnedScore = Number(textPlusTwoNums[2].replace(',', '.'));
        entry.maxScore = Number(textPlusTwoNums[3].replace(',', '.'));
        printedArticleEarned.set(currentArticle, entry.earnedScore);
        readingArticleHeader = false;
        justClosedArticleHeader = true;
        continue;
      }

      if (
        line.length <= 75 &&
        !/^(Sinh viên|Cuộc thi|Báo cáo|Chuyên đề|Chuyển đề|Minigame|Workshop|Tọa đàm|Hội thảo|Chương trình|Hoạt động|Khảo sát|Hiến máu|Ngày hội|Lễ |Đóng học phí|Thực hiện|Chấp hành|Điểm học tập|\d+\s+)/i.test(
          line,
        )
      ) {
        const entry = articlesMap.get(currentArticle)!;
        entry.title = smartJoinWrappedText([entry.title, line]).display;
        continue;
      }

      readingArticleHeader = false;
    }

    // 2A. Currently accumulating a multi-line evidence row
    if (pendingEvidenceStt !== null) {
      const soloScore = line.match(/^(\d+(?:[.,]\d+)?)$/);
      if (soloScore && pendingEvidenceParts.length > 0) {
        pushParsedActivity(
          pendingEvidenceParts,
          Number(soloScore[1].replace(',', '.')),
        );
        continue;
      }
      const tailScore = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)$/);
      if (tailScore && Number(tailScore[2].replace(',', '.')) <= 25) {
        pendingEvidenceParts.push(tailScore[1].trim());
        pushParsedActivity(
          pendingEvidenceParts,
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
          [evidenceMatch[2].trim()],
          Number(evidenceMatch[3].replace(',', '.')),
        );
        continue;
      }
    }

    // 2C. Start of a multi-line wrapped evidence row
    const soloStt = line.match(/^(\d{1,3})$/);
    if (soloStt) {
      const num = Number(soloStt[1]);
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

    // 4. Activity title line — protect trailing numbers that belong to the title ("năm 2026", "lần 2", "nhóm 3", "30/40", "100%")!
    const titleWithMax = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)$/);
    if (titleWithMax) {
      const prefix = titleWithMax[1].trim();
      const numVal = Number(titleWithMax[2].replace(',', '.'));
      const prefixEndsWithProtectedKeyword = PROTECTED_NUMBER_PREFIX_RE.test(prefix);
      if (numVal <= 50 && !prefixEndsWithProtectedKeyword) {
        pendingEventParts.push(prefix);
        pendingEventMax = numVal;
        continue;
      }
    }
    pendingEventParts.push(line);
  }

  // Reconcile per-article totals and detect any printed-vs-summed discrepancies (Section 3)
  for (const act of activities) {
    if (!articlesMap.has(act.article)) {
      const meta = semesterMetas.find((a) => a.article === act.article);
      articlesMap.set(act.article, {
        article: act.article,
        title: meta?.shortTitle ?? `Điều ${act.article}`,
        earnedScore: act.score,
        maxScore: meta?.maxScore ?? 20,
      });
    }
  }

  const articleMismatches: DrlArticleMismatch[] = [];
  for (const summary of articlesMap.values()) {
    const sum =
      Math.round(
        activities
          .filter((a) => a.article === summary.article)
          .reduce((acc, a) => acc + a.score, 0) * 10,
      ) / 10;
    const printed = printedArticleEarned.get(summary.article);
    if (printed !== undefined && Math.abs(printed - sum) > 0.05) {
      articleMismatches.push({
        article: summary.article,
        printedEarned: printed,
        summedActivities: sum,
      });
    }
    if (sum > 0 && summary.earnedScore === 0) {
      summary.earnedScore = sum;
    }
  }

  const articles = Array.from(articlesMap.values()).sort(
    (a, b) => a.article - b.article,
  );
  const cappedTotal = computeCappedDrlTotal(activities, normalizedSem);
  const rawActivityTotal =
    Math.round(activities.reduce((acc, a) => acc + a.score, 0) * 10) / 10;
  const totalMismatch =
    pdfReportedTotal !== null && Math.abs(pdfReportedTotal - cappedTotal) > 0.05;

  const regulationSignals = detectDrlRegulationSignals(
    articles,
    normalized,
    meta?.fileName,
  );

  const diagnostics: DrlParseDiagnostics = {
    pdfReportedTotal,
    computedCappedTotal: cappedTotal,
    rawActivityTotal,
    articleMismatches,
    totalMismatch,
    pageCount: meta?.pageCount,
    extractedCharCount: normalized.replace(/\s+/g, '').length,
    isLikelyScannedOrEmpty:
      activities.length === 0 && normalized.replace(/\s+/g, '').length < 40,
    repairedMidWordBreaks: repairedMidWordBreaks.length > 0 ? repairedMidWordBreaks : undefined,
  };

  return {
    studentId,
    studentName,
    semesterKey: normalizedSem,
    origin,
    sourceFileName: meta?.fileName,
    articles,
    activities,
    totalScore: cappedTotal,
    regulationSignals,
    diagnostics,
  };
}

// ============================================================================
// Column-Relative PDF Geometry Extractor (Section 3, DR13)
// ============================================================================

export interface PdfTextRun {
  x: number;
  y: number;
  w: number;
  str: string;
}

export interface PdfRowGeometry {
  minX: number;
  text: string;
  runs?: PdfTextRun[];
}

/**
 * Reconstructs one visual row of PDF text runs using real horizontal gaps (x + width)
 * so Vietnamese diacritic runs like "Đúng t" + "ừ" (gap 0px) merge cleanly into "Đúng từ".
 */
export function joinPdfRowRuns(runs: Pick<PdfTextRun, 'x' | 'w' | 'str'>[]): string {
  const sorted = [...runs].sort((a, b) => a.x - b.x);
  let text = '';
  let prevEnd: number | null = null;

  for (const it of sorted) {
    const cleaned = it.str.replace(INVISIBLE_CHARS_RE, '');
    if (cleaned.trim() === '') {
      if (text && !text.endsWith(' ')) text += ' ';
      prevEnd = prevEnd === null ? it.x + it.w : Math.max(prevEnd, it.x + it.w);
      continue;
    }
    if (prevEnd !== null && it.x - prevEnd > 1.8 && !text.endsWith(' ')) {
      text += ' ';
    }
    text += cleaned;
    prevEnd = it.x + it.w;
  }

  return text.normalize('NFC').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Converts geometry-tagged PDF rows (from OU's "In Kết Quả Rèn Luyện" PDF) into clean
 * logical lines using column boundaries calibrated dynamically from the header row
 * (`STT`, `MINH CHỨNG`, `ĐIỂM SV`, `ĐIỂM TỐI ĐA`) — works across different paper sizes, scales & margins!
 */
export function buildCleanLinesFromPdfRows(rows: PdfRowGeometry[]): string[] {
  const out: string[] = [];
  let inTable = false;
  let sttColX = 64;
  let scoreColX = 370;
  let maxScoreColX = 470;
  let tableWidth = 430;

  let articleTextParts: string[] = [];
  let articleScores: string | null = null;

  let preSttEvidence: string[] = [];
  let activeEvidence: { stt: string; parts: string[]; score: string } | null = null;

  const flushArticle = () => {
    if (articleTextParts.length === 0) return;
    const merged = smartJoinWrappedText(articleTextParts).display;
    out.push(articleScores ? `${merged} ${articleScores}` : merged);
    articleTextParts = [];
    articleScores = null;
  };

  const flushEvidence = () => {
    if (!activeEvidence) return;
    const detail = smartJoinWrappedText(activeEvidence.parts).display;
    out.push(`${activeEvidence.stt} ${detail} ${activeEvidence.score}`.trim());
    activeEvidence = null;
  };

  for (const row of rows) {
    const text = row.text.trim();
    if (!text) continue;

    // Dynamically calibrate column X boundaries from header row
    if (/^STT\s+MINH CHỨNG/i.test(text)) {
      flushArticle();
      flushEvidence();
      inTable = true;
      sttColX = row.minX;
      if (row.runs && row.runs.length > 0) {
        const nonEmpty = row.runs.filter((r) => r.str.trim());
        const svRun = nonEmpty.find((r) => /ĐIỂM\s*SV/i.test(r.str));
        const maxRun = nonEmpty.find((r) => /TỐI\s*ĐA/i.test(r.str));
        if (svRun) scoreColX = svRun.x;
        if (maxRun) maxScoreColX = maxRun.x;
        tableWidth = Math.max(200, maxScoreColX - sttColX);
      }
      continue;
    }

    if (!inTable) {
      out.push(text);
      continue;
    }

    if (isNoiseLine(text)) {
      flushArticle();
      flushEvidence();
      if (/^Tổng cộng\s*:/i.test(text)) out.push(text);
      continue;
    }

    const colSpan = Math.max(200, scoreColX - sttColX);
    const leftMarginTol = Math.max(5, colSpan * 0.02);
    const sttIndentTol = Math.max(8, colSpan * 0.035);
    const evidenceIndentMin = Math.max(28, colSpan * 0.1);
    const scoreBandStart = scoreColX - Math.max(24, tableWidth * 0.07);

    // 1. Start of a Điều header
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

    // 2. Continuation of a multi-line Điều header
    if (articleTextParts.length > 0) {
      const twoNumsOnly = text.match(/^(\d+(?:[.,]\d+)?\s+\d+(?:[.,]\d+)?)$/);
      if (twoNumsOnly && row.minX >= scoreBandStart) {
        articleScores = twoNumsOnly[1].trim();
        continue;
      }
      if (row.minX <= sttColX - leftMarginTol) {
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

    // 3. Indented evidence-column continuation line
    const isIndentedEvidenceCol =
      row.minX >= sttColX + evidenceIndentMin && row.minX < scoreBandStart;

    if (isIndentedEvidenceCol) {
      if (activeEvidence) {
        activeEvidence.parts.push(text);
      } else {
        preSttEvidence.push(text);
      }
      continue;
    }

    // 4. Numbered evidence row "<STT> <text> <score>" at STT column
    const numberedRow = text.match(/^(\d{1,3})\s+(.+?)\s+(\d+(?:[.,]\d+)?)$/);
    if (numberedRow && row.minX <= sttColX + sttIndentTol) {
      flushEvidence();
      activeEvidence = {
        stt: numberedRow[1],
        parts: [...preSttEvidence, numberedRow[2].trim()],
        score: numberedRow[3],
      };
      preSttEvidence = [];
      continue;
    }

    flushEvidence();
    if (preSttEvidence.length > 0) {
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
 * Pure helper converting per-page PDF.js text items into geometry-sorted visual rows
 * (shared between browser `parseOuDrlPdfFile` and Node regression tests!).
 */
export function extractPdfRowsFromPageItems(
  pages: Array<Array<{ str?: unknown; transform?: number[]; width?: number }>>,
): PdfRowGeometry[] {
  const allRows: PdfRowGeometry[] = [];

  for (const items of pages) {
    const rowBuckets: { y: number; items: PdfTextRun[] }[] = [];
    for (const rawItem of items) {
      if (typeof rawItem?.str !== 'string' || rawItem.str === '') continue;
      const tx = rawItem.transform ?? [1, 0, 0, 1, 0, 0];
      const x = Number(tx[4] ?? 0);
      const y = Number(tx[5] ?? 0);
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
      if (text) allRows.push({ minX, text, runs: bucket.items });
    }
  }

  return allRows;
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
  const pages: Array<Array<{ str?: unknown; transform?: number[]; width?: number }>> = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    pages.push(content.items as Array<{ str?: unknown; transform?: number[]; width?: number }>);
  }

  const allRows = extractPdfRowsFromPageItems(pages);
  const cleanLines = buildCleanLinesFromPdfRows(allRows);
  return parseOuDrlText(cleanLines.join('\n'), semesterKey, {
    origin: 'pdf',
    fileName: file.name,
    pageCount: pdf.numPages,
  });
}

// ============================================================================
// Unified DRL Merge Planner (Single Source of Truth — DR03–DR08, DR12–DR14, DR17)
// ============================================================================

export type DrlNearMatchResolution =
  | 'merge_keep_existing'
  | 'merge_use_incoming'
  | 'add_separate';

export interface DrlScoreConflict {
  existingId: string;
  article: number;
  eventName: string;
  evidenceDetail: string;
  existingScore: number;
  incomingScore: number;
  existing: DrlActivity;
  incoming: DrlActivity;
  reason: string;
}

export interface DrlNearMatchConflict {
  key: string;
  article: number;
  existing: DrlActivity;
  incoming: DrlActivity;
  similarity: number;
  diffKind: 'punctuation_or_spacing' | 'evidence_detail' | 'similar_title';
  reason: string;
}

export interface DrlCrossSemesterOverlap {
  otherSemesterKey: string;
  matchedCount: number;
  sampleTitles: string[];
}

export interface DrlMergeOptions {
  /** Existing IDs whose score decrease/conflict the user explicitly accepted (DR05) */
  acceptedScoreConflictIds?: Set<string>;
  /** Resolutions for near-duplicate matches (DR12, DR13), keyed by conflict.key */
  nearMatchChoices?: Record<string, DrlNearMatchResolution>;
  /** Existing PDF-origin IDs absent from the incoming file that user explicitly confirmed removing (DR14) */
  acceptedMissingDeleteIds?: Set<string>;
  /** Optional batch ID stamped onto newly created/updated records for rollback (Section 4) */
  batchId?: string;
  nowIso?: string;
}

export interface DrlMergePlan {
  semesterKey: string;
  regulationCompatibility: DrlRegulationCompatibility;
  crossSemesterOverlaps: DrlCrossSemesterOverlap[];
  addedItems: DrlActivity[];
  updatedItems: { before: DrlActivity; after: DrlActivity; reason: string }[];
  unchangedItems: DrlActivity[];
  skippedSoftDeletedItems: DrlActivity[];
  scoreConflicts: DrlScoreConflict[];
  nearMatchConflicts: DrlNearMatchConflict[];
  missingFromFile: DrlActivity[];
  itemsToWrite: DrlActivity[];
  itemsToSoftDelete: DrlActivity[];
  /** Full post-merge active earned activities in `semesterKey` */
  mergedActiveEarned: DrlActivity[];
  beforeCount: number;
  afterCount: number;
  beforeCappedScore: number;
  afterCappedScore: number;
  beforeRawScore: number;
  afterRawScore: number;
}

function tokenJaccardSimilarity(a: string, b: string): number {
  const tokA = new Set(a.split(' ').filter(Boolean));
  const tokB = new Set(b.split(' ').filter(Boolean));
  if (tokA.size === 0 || tokB.size === 0) return 0;
  let inter = 0;
  for (const t of tokA) if (tokB.has(t)) inter++;
  return inter / (tokA.size + tokB.size - inter);
}

function charLevenshteinRatio(a: string, b: string): number {
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  if (Math.abs(a.length - b.length) / maxLen > 0.35) return 0;
  const dp = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) dp[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return 1 - dp[b.length] / maxLen;
}

function findBestNearMatch(
  inc: DrlActivity,
  candidates: DrlActivity[],
  alreadyMatchedIds: Set<string>,
): {
  candidate: DrlActivity;
  similarity: number;
  diffKind: DrlNearMatchConflict['diffKind'];
} | null {
  const incNormName = normalizeDrlComparisonText(inc.eventName);
  const incCompactName = normalizeDrlCompactText(inc.eventName);
  const incNormDetail = normalizeDrlComparisonText(inc.evidenceDetail);

  let best: {
    candidate: DrlActivity;
    similarity: number;
    diffKind: DrlNearMatchConflict['diffKind'];
  } | null = null;

  for (const ex of candidates) {
    if (alreadyMatchedIds.has(ex.id) || ex.deletedAt) continue;
    if (ex.article !== inc.article) continue;

    const exNames = [ex.eventName, ex.rawEventName].filter(Boolean) as string[];
    const exNormDetail = normalizeDrlComparisonText(ex.evidenceDetail);

    for (const exName of exNames) {
      const exNormName = normalizeDrlComparisonText(exName);
      const exCompactName = normalizeDrlCompactText(exName);

      // 1. Identical normalized name (punctuation difference like "!" in R05) or evidence detail change (R06)
      if (exNormName === incNormName) {
        const diffKind: DrlNearMatchConflict['diffKind'] =
          exNormDetail !== incNormDetail ? 'evidence_detail' : 'punctuation_or_spacing';
        return { candidate: ex, similarity: 1, diffKind };
      }

      // 2. Identical after stripping spaces (catches mid-word PDF wrap splits like "nghi ệp" vs "nghiệp" in R10!)
      if (exCompactName === incCompactName && exCompactName.length >= 8) {
        return { candidate: ex, similarity: 0.99, diffKind: 'punctuation_or_spacing' };
      }

      // 3. High lexical + character similarity (typo / minor punctuation / word wrap variation)
      const jac = tokenJaccardSimilarity(exNormName, incNormName);
      const lev = charLevenshteinRatio(exCompactName, incCompactName);
      const sim = Math.max(jac, lev);
      if (sim >= 0.86 && (!best || sim > best.similarity)) {
        best = {
          candidate: ex,
          similarity: Math.round(sim * 100) / 100,
          diffKind: 'similar_title',
        };
      }
    }
  }

  return best;
}

/**
 * Detects whether incoming activities already exist in OTHER compatible semesters (DR06, DR07, DR08 safeguard!).
 * Filters out false positives from recurring generic names in a different regulation era when the file
 * already matches the target semester's regulation cleanly.
 */
export function findCrossSemesterDrlOverlaps(
  existingAllActivities: DrlActivity[],
  incomingActivities: DrlActivity[],
  targetSemesterKey: string,
  detectedEra?: DrlRegulationEra,
): DrlCrossSemesterOverlap[] {
  const normTarget = normalizeOuSemesterKey(targetSemesterKey);
  const incomingNameKeys = new Set(
    incomingActivities.map((a) => `${a.article}|${normalizeDrlCompactText(a.eventName)}`),
  );

  let targetMatchedCount = 0;
  const byOtherSem = new Map<string, string[]>();
  for (const ex of existingAllActivities) {
    if (ex.deletedAt || ex.status !== 'earned') continue;
    const exSem = normalizeOuSemesterKey(ex.semesterKey);
    const key = `${ex.article}|${normalizeDrlCompactText(ex.eventName)}`;
    if (!incomingNameKeys.has(key)) continue;
    if (exSem === normTarget) {
      targetMatchedCount += 1;
      continue;
    }
    const list = byOtherSem.get(exSem) ?? [];
    list.push(ex.eventName);
    byOtherSem.set(exSem, list);
  }

  return Array.from(byOtherSem.entries())
    .filter(([otherSem, titles]) => {
      // Skip cross-era noise (e.g. recurring names in legacy 20253 when target 20261 already matches the file's TT 40/2026 era)
      if (detectedEra === 'new_2026' && !isNewDrlRegulation(otherSem)) return false;
      if (detectedEra === 'legacy_2025' && isNewDrlRegulation(otherSem)) return false;
      // If target already has strictly more matches than the other semester, target is already the true home
      if (targetMatchedCount > 0 && targetMatchedCount >= titles.length) return false;
      return true;
    })
    .map(([otherSemesterKey, titles]) => ({
      otherSemesterKey,
      matchedCount: titles.length,
      sampleTitles: titles.slice(0, 3),
    }))
    .sort((a, b) => b.matchedCount - a.matchedCount);
}

/**
 * Computes the exact, deterministic DRL merge plan between existing local DB records and an incoming parsed PDF/paste.
 * Single source of truth used by BOTH Preview Modal and Atomic IndexedDB Commit!
 */
export function planDrlImportMerge(
  existingAllActivities: DrlActivity[],
  parsedRaw: ParsedDrlResult,
  targetSemesterKey: string,
  options: DrlMergeOptions = {},
): DrlMergePlan {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const acceptedScoreIds = options.acceptedScoreConflictIds ?? new Set<string>();
  const nearMatchChoices = options.nearMatchChoices ?? {};
  const acceptedMissingDeletes = options.acceptedMissingDeleteIds ?? new Set<string>();

  const parsed = rekeyParsedDrlResult(parsedRaw, targetSemesterKey);
  const normSem = parsed.semesterKey;
  const regulationCompatibility = checkDrlRegulationCompatibility(parsed, normSem);
  const crossSemesterOverlaps = findCrossSemesterDrlOverlaps(
    existingAllActivities,
    parsed.activities,
    normSem,
    parsed.regulationSignals?.detectedEra,
  );

  // Scope existing records strictly to targetSemesterKey & status === 'earned'
  const existingInSemAll = existingAllActivities.filter(
    (a) => a.status === 'earned' && normalizeOuSemesterKey(a.semesterKey) === normSem,
  );
  const existingActive = existingInSemAll.filter((a) => !a.deletedAt);

  const existingById = new Map<string, DrlActivity>(existingInSemAll.map((a) => [a.id, a]));
  const existingByExactStrict = new Map<string, DrlActivity>();
  for (const ex of existingInSemAll) {
    const strictKeys = [
      `${ex.article}|${ex.eventName.trim()}|${ex.evidenceDetail.trim()}|${ex.occurrenceIndex ?? 0}`,
      ...(ex.rawEventName
        ? [`${ex.article}|${ex.rawEventName.trim()}|${ex.evidenceDetail.trim()}|${ex.occurrenceIndex ?? 0}`]
        : []),
    ];
    for (const sk of strictKeys) {
      const cur = existingByExactStrict.get(sk);
      if (!cur || (cur.deletedAt && !ex.deletedAt) || (cur.dirty && !ex.dirty)) {
        existingByExactStrict.set(sk, ex);
      }
    }
  }

  const matchedExistingIds = new Set<string>();
  const addedItems: DrlActivity[] = [];
  const updatedItems: { before: DrlActivity; after: DrlActivity; reason: string }[] = [];
  const unchangedItems: DrlActivity[] = [];
  const skippedSoftDeletedItems: DrlActivity[] = [];
  const scoreConflicts: DrlScoreConflict[] = [];
  const nearMatchConflicts: DrlNearMatchConflict[] = [];
  const itemsToWrite: DrlActivity[] = [];
  const resultMap = new Map<string, DrlActivity>(existingActive.map((a) => [a.id, a]));

  const reconcileMatchedPair = (
    prev: DrlActivity,
    inc: DrlActivity,
    useIncomingTitleAndDetail: boolean,
  ) => {
    matchedExistingIds.add(prev.id);

    // Never auto-resurrect intentionally soft-deleted entries!
    if (prev.deletedAt) {
      skippedSoftDeletedItems.push(prev);
      return;
    }

    // Preserve manual display title edits across subsequent PDF re-imports (Section 3)
    const nextEventName = prev.manualTitleEdited
      ? prev.eventName
      : useIncomingTitleAndDetail
        ? inc.eventName
        : prev.eventName;
    const nextDetail = useIncomingTitleAndDetail ? inc.evidenceDetail : prev.evidenceDetail;
    const nextMaxScore = Math.max(inc.maxScore, prev.maxScore > 0 ? prev.maxScore : inc.maxScore);
    const nextRawName = inc.rawEventName ?? prev.rawEventName;

    // DR05: Score decrease -> flag conflict, KEEP existing score by default unless explicitly confirmed!
    let nextScore = prev.score;
    let scoreChangedReason = '';
    if (inc.score < prev.score) {
      if (acceptedScoreIds.has(prev.id)) {
        nextScore = inc.score;
        scoreChangedReason = `Chấp nhận đính chính giảm điểm (${prev.score} → ${inc.score})`;
      } else {
        scoreConflicts.push({
          existingId: prev.id,
          article: prev.article,
          eventName: prev.eventName,
          evidenceDetail: prev.evidenceDetail,
          existingScore: prev.score,
          incomingScore: inc.score,
          existing: prev,
          incoming: inc,
          reason: `Điểm trong file (${inc.score}đ) thấp hơn điểm đang lưu (${prev.score}đ), mặc định giữ nguyên`,
        });
      }
    } else if (inc.score > prev.score) {
      nextScore = inc.score;
      scoreChangedReason = `Cập nhật điểm (${prev.score} → ${inc.score})`;
    }

    const candidate: DrlActivity = {
      ...prev,
      semesterKey: normSem,
      eventName: nextEventName,
      rawEventName: nextRawName,
      matchKey: buildDrlActivityMatchKey({
        article: prev.article,
        eventName: nextEventName,
        evidenceDetail: nextDetail,
        occurrenceIndex: prev.occurrenceIndex ?? inc.occurrenceIndex ?? 0,
      }),
      evidenceDetail: nextDetail,
      score: nextScore,
      maxScore: inc.maxScore > 0 ? inc.maxScore : nextMaxScore,
      eventType: detectDrlEventType(nextEventName),
      origin: prev.origin ?? inc.origin ?? 'pdf',
      lastImportBatchId: options.batchId ?? prev.lastImportBatchId,
      updatedAt: nowIso,
      deletedAt: null,
      dirty: true,
    };

    const changed =
      candidate.eventName !== prev.eventName ||
      candidate.evidenceDetail !== prev.evidenceDetail ||
      candidate.score !== prev.score ||
      candidate.maxScore !== prev.maxScore ||
      candidate.eventType !== prev.eventType;

    if (!changed) {
      unchangedItems.push(prev);
      return;
    }

    const reason =
      scoreChangedReason ||
      (candidate.eventName !== prev.eventName
        ? 'Cập nhật tên hoạt động'
        : candidate.evidenceDetail !== prev.evidenceDetail
          ? 'Cập nhật chi tiết minh chứng'
          : 'Cập nhật phân loại / điểm tối đa');

    updatedItems.push({ before: prev, after: candidate, reason });
    itemsToWrite.push(candidate);
    resultMap.set(candidate.id, candidate);
  };

  // Pass 1: Exact strict matches first (prevents near-match from stealing exact pairs)
  const unmatchedIncoming: DrlActivity[] = [];
  for (const inc of parsed.activities) {
    const strictKey = `${inc.article}|${inc.eventName.trim()}|${inc.evidenceDetail.trim()}|${inc.occurrenceIndex ?? 0}`;
    const exactPrev = existingById.get(inc.id) ?? existingByExactStrict.get(strictKey);
    if (exactPrev && !matchedExistingIds.has(exactPrev.id)) {
      reconcileMatchedPair(exactPrev, inc, true);
    } else {
      unmatchedIncoming.push(inc);
    }
  }

  // Pass 2: Near-duplicate detection for slight title/punctuation/detail/word-wrap variations (DR12, DR13)
  for (const inc of unmatchedIncoming) {
    const near = findBestNearMatch(inc, existingInSemAll, matchedExistingIds);
    if (near && !near.candidate.deletedAt) {
      const conflictKey = `${inc.article}|${normalizeDrlCompactText(inc.eventName)}|${normalizeDrlCompactText(inc.evidenceDetail)}|${inc.occurrenceIndex ?? 0}`;
      const choice: DrlNearMatchResolution =
        nearMatchChoices[conflictKey] ?? 'merge_keep_existing';

      const diffLabel =
        near.diffKind === 'evidence_detail'
          ? `Khác chi tiết minh chứng (“${near.candidate.evidenceDetail}” ↔ “${inc.evidenceDetail}”)`
          : near.diffKind === 'punctuation_or_spacing'
            ? `Khác dấu câu / khoảng trắng (“${near.candidate.eventName}” ↔ “${inc.eventName}”)`
            : `Tên gần trùng ${Math.round(near.similarity * 100)}%`;

      nearMatchConflicts.push({
        key: conflictKey,
        article: inc.article,
        existing: near.candidate,
        incoming: inc,
        similarity: near.similarity,
        diffKind: near.diffKind,
        reason: diffLabel,
      });

      if (choice === 'add_separate') {
        const sepRec: DrlActivity = {
          ...inc,
          semesterKey: normSem,
          origin: inc.origin ?? parsed.origin ?? 'pdf',
          lastImportBatchId: options.batchId,
          updatedAt: nowIso,
          deletedAt: null,
          dirty: true,
        };
        addedItems.push(sepRec);
        itemsToWrite.push(sepRec);
        resultMap.set(sepRec.id, sepRec);
      } else {
        reconcileMatchedPair(near.candidate, inc, choice === 'merge_use_incoming');
      }
      continue;
    }

    // Check if near match hit a previously soft-deleted identical normalized record (never resurrect!)
    if (near && near.candidate.deletedAt) {
      matchedExistingIds.add(near.candidate.id);
      skippedSoftDeletedItems.push(near.candidate);
      continue;
    }

    // Brand-new activity
    const newRec: DrlActivity = {
      ...inc,
      semesterKey: normSem,
      origin: inc.origin ?? parsed.origin ?? 'pdf',
      lastImportBatchId: options.batchId,
      updatedAt: nowIso,
      deletedAt: null,
      dirty: true,
    };
    addedItems.push(newRec);
    itemsToWrite.push(newRec);
    resultMap.set(newRec.id, newRec);
  }

  // Pass 3: Absent PDF-sourced items in targetSemesterKey (DR14 — NEVER touches manual or upcoming items!)
  const missingFromFile: DrlActivity[] = [];
  const itemsToSoftDelete: DrlActivity[] = [];
  for (const ex of existingActive) {
    if (matchedExistingIds.has(ex.id)) continue;
    if (ex.origin === 'manual') continue; // Protect manually added activities!
    missingFromFile.push(ex);
    if (acceptedMissingDeletes.has(ex.id)) {
      const deletedCopy: DrlActivity = {
        ...ex,
        deletedAt: nowIso,
        updatedAt: nowIso,
        lastImportBatchId: options.batchId ?? ex.lastImportBatchId,
        dirty: true,
      };
      itemsToSoftDelete.push(deletedCopy);
      resultMap.delete(ex.id);
    }
  }

  const mergedActiveEarned = Array.from(resultMap.values());
  const beforeRawScore =
    Math.round(existingActive.reduce((acc, a) => acc + a.score, 0) * 10) / 10;
  const afterRawScore =
    Math.round(mergedActiveEarned.reduce((acc, a) => acc + a.score, 0) * 10) / 10;

  return {
    semesterKey: normSem,
    regulationCompatibility,
    crossSemesterOverlaps,
    addedItems,
    updatedItems,
    unchangedItems,
    skippedSoftDeletedItems,
    scoreConflicts,
    nearMatchConflicts,
    missingFromFile,
    itemsToWrite,
    itemsToSoftDelete,
    mergedActiveEarned,
    beforeCount: existingActive.length,
    afterCount: mergedActiveEarned.length,
    beforeCappedScore: computeCappedDrlTotal(existingActive, normSem),
    afterCappedScore: computeCappedDrlTotal(mergedActiveEarned, normSem),
    beforeRawScore,
    afterRawScore,
  };
}

// ============================================================================
// Per-Article Score Breakdown & Missing-Base Estimator (DR15, DR16, Section 5)
// ============================================================================

export interface DrlArticleBreakdownItem extends OuDrlArticleMeta {
  items: DrlActivity[];
  rawEarned: number;
  cappedEarned: number;
  remainingCap: number;
}

export interface DrlSemesterScoreBreakdown {
  semesterKey: string;
  isNewReg: boolean;
  articles: DrlArticleBreakdownItem[];
  rawActivityTotal: number;
  activityCappedTotal: number;
  /** Whether base conduct (nội quy) points are already present in the relevant article */
  hasConductBase: boolean;
  /** Whether base academic/GPA points are already present in the relevant article */
  hasAcademicBase: boolean;
  /** True only when BOTH conduct and academic base components are confirmed */
  hasCompleteBase: boolean;
  missingConductEstimate: number;
  missingAcademicEstimate: number;
  /** Per-article capped projection (R02: 15 -> 55, R08: 40 -> 55, R09: 55 -> 55 — NEVER 80!) */
  projectedTotal: number;
  explanation: string;
}

const CONDUCT_ITEM_RE = /\b(nội quy|quy chế|pháp luật|thư viện|học phí|ngoại trú|sinh hoạt lớp|chấp hành)\b/i;
const ACADEMIC_ITEM_RE = /\b(điểm học tập|điểm trung bình|trung bình tích lu|tích lũy|gpa|học lực|kết quả học tập|xếp loại học)\b/i;

/**
 * Computes exact per-article DRL breakdown and monotonic per-article missing-base projection (DR15).
 * - Never relies on a crude `hasArt1 && total >= 45` threshold!
 * - Caps missing base points right inside their respective article (`Điều 1` / `Điều 2`) before summing.
 * - Default base assumptions: New era (TT 40/2026) = 25đ nội quy (Điều 1) + 15đ học tập (Điều 2);
 *   Legacy era (≤ 253) = 14đ học tập (Điều 1) + 25đ nội quy (Điều 2).
 */
export function computeDrlSemesterBreakdown(
  earnedItems: DrlActivity[],
  rawSemesterKey: string,
  options?: {
    expectedConductScore?: number;
    expectedAcademicScore?: number;
  },
): DrlSemesterScoreBreakdown {
  const normSem = normalizeOuSemesterKey(rawSemesterKey, '20261');
  const isNewReg = isNewDrlRegulation(normSem);
  const includeArt6 = !isNewReg && earnedItems.some((a) => a.article === 6);
  const metas = getOuDrlArticlesForSemester(normSem, includeArt6);

  const articles: DrlArticleBreakdownItem[] = metas.map((meta) => {
    const items = earnedItems.filter((a) => a.article === meta.article);
    const rawEarned = Math.round(items.reduce((acc, i) => acc + i.score, 0) * 10) / 10;
    const cappedEarned = Math.min(meta.maxScore, rawEarned);
    return {
      ...meta,
      items,
      rawEarned,
      cappedEarned,
      remainingCap: Math.max(0, Math.round((meta.maxScore - cappedEarned) * 10) / 10),
    };
  });

  const rawActivityTotal =
    Math.round(articles.reduce((acc, a) => acc + a.rawEarned, 0) * 10) / 10;
  const activityCappedTotal = Math.min(
    100,
    Math.round(articles.reduce((acc, a) => acc + a.cappedEarned, 0) * 10) / 10,
  );

  // Identify conduct & academic articles by regulation era
  const conductArtNum = isNewReg ? 1 : 2;
  const academicArtNum = isNewReg ? 2 : 1;
  const conductArt = articles.find((a) => a.article === conductArtNum);
  const academicArt = articles.find((a) => a.article === academicArtNum);

  const defaultConduct = 25;
  const defaultAcademic = isNewReg ? 15 : 14;
  const expectedConduct = Math.max(
    0,
    Math.min(conductArt?.maxScore ?? 25, options?.expectedConductScore ?? defaultConduct),
  );
  const expectedAcademic = Math.max(
    0,
    Math.min(academicArt?.maxScore ?? 20, options?.expectedAcademicScore ?? defaultAcademic),
  );

  // Has conduct points already appeared in the conduct article?
  const hasConductBase = Boolean(
    conductArt &&
      (conductArt.cappedEarned >= 20 ||
        conductArt.items.some((i) => i.score >= 15 || CONDUCT_ITEM_RE.test(i.eventName))),
  );

  // Has academic/GPA points already appeared in the academic article?
  const hasAcademicBase = Boolean(
    academicArt &&
      (academicArt.cappedEarned >= academicArt.maxScore ||
        academicArt.items.some((i) => i.score >= 10 || ACADEMIC_ITEM_RE.test(i.eventName))),
  );

  const missingConductEstimate =
    conductArt && !hasConductBase
      ? Math.min(conductArt.remainingCap, Math.max(0, expectedConduct - conductArt.cappedEarned))
      : 0;

  const missingAcademicEstimate =
    academicArt && !hasAcademicBase
      ? Math.min(academicArt.remainingCap, expectedAcademic)
      : 0;

  const projectedTotal = Math.min(
    100,
    Math.round((activityCappedTotal + missingConductEstimate + missingAcademicEstimate) * 10) / 10,
  );

  const hasCompleteBase = hasConductBase && hasAcademicBase;

  let explanation: string;
  if (earnedItems.length === 0) {
    explanation = `Chưa có minh chứng hoạt động; ước tính tạm gồm ${missingConductEstimate}đ nội quy (Điều ${conductArtNum}) + ${missingAcademicEstimate}đ học tập (Điều ${academicArtNum}).`;
  } else if (hasCompleteBase) {
    explanation = `Đã ghi nhận đủ điểm nền (Điều ${conductArtNum} nội quy và Điều ${academicArtNum} học tập) trong dữ liệu minh chứng.`;
  } else if (hasConductBase && !hasAcademicBase) {
    explanation = `Đã có điểm nội quy Điều ${conductArtNum} (${conductArt?.cappedEarned}đ); dự báo chỉ cộng thêm phần học tập Điều ${academicArtNum} còn thiếu (+${missingAcademicEstimate}đ, áp trần ${academicArt?.maxScore}đ).`;
  } else if (!hasConductBase && hasAcademicBase) {
    explanation = `Đã có điểm học tập Điều ${academicArtNum} (${academicArt?.cappedEarned}đ); dự báo chỉ cộng thêm phần nội quy Điều ${conductArtNum} còn thiếu (+${missingConductEstimate}đ).`;
  } else {
    explanation = `Dự báo cộng phần nền chưa lên phiếu: +${missingConductEstimate}đ nội quy (Điều ${conductArtNum}) và +${missingAcademicEstimate}đ học tập (Điều ${academicArtNum}, áp trần từng Điều).`;
  }

  return {
    semesterKey: normSem,
    isNewReg,
    articles,
    rawActivityTotal,
    activityCappedTotal,
    hasConductBase,
    hasAcademicBase,
    hasCompleteBase,
    missingConductEstimate,
    missingAcademicEstimate,
    projectedTotal,
    explanation,
  };
}

// ============================================================================
// QA02: Safe Compatible Semester Suggestion (Never Auto-Guess Future Year 271)
// ============================================================================

export interface CompatibleDrlSemesterChoice {
  semesterKey: string;
  isActiveTkb: boolean;
  isInUserContext: boolean;
}

export interface DrlSemesterSuggestionResult {
  /** Direct 1-click suggestion ONLY when strong semester evidence exists (explicit header, overlap, or filename). */
  directSuggestion: { semesterKey: string; reason: string } | null;
  /** Ordered list of compatible semesters for the user to actively pick when only regulation era is known. */
  compatibleChoices: CompatibleDrlSemesterChoice[];
  /** True when regulation era conflicts with current target and no explicit semester exists -> user must choose manually. */
  requiresManualChoice: boolean;
}

export function resolveDrlSemesterSuggestions(params: {
  parsed: ParsedDrlResult;
  mergePlan: DrlMergePlan;
  targetSemesterKey: string;
  commonSemesters: string[];
  availableContextSemesters?: string[];
  activeTkbSemesterKey?: string | null;
  fileName?: string | null;
}): DrlSemesterSuggestionResult {
  const {
    parsed,
    mergePlan,
    targetSemesterKey,
    commonSemesters,
    availableContextSemesters = [],
    activeTkbSemesterKey = null,
    fileName = null,
  } = params;

  const normTarget = validateOuSemesterKey(targetSemesterKey).normalized ?? targetSemesterKey;
  const activeTkbNorm = activeTkbSemesterKey
    ? validateOuSemesterKey(activeTkbSemesterKey).normalized
    : null;
  const contextSet = new Set<string>();
  if (activeTkbNorm) contextSet.add(activeTkbNorm);
  for (const raw of availableContextSemesters) {
    const check = validateOuSemesterKey(raw);
    if (check.valid && check.normalized) contextSet.add(check.normalized);
  }

  // 1. Explicit structured semester field inside the PDF
  const explicitSem = parsed.regulationSignals?.hasExplicitSemesterField
    ? validateOuSemesterKey(parsed.regulationSignals.explicitSemesterKey ?? '').normalized
    : null;
  if (explicitSem && explicitSem !== normTarget) {
    return {
      directSuggestion: {
        semesterKey: explicitSem,
        reason: 'Học kỳ được in trực tiếp trong phiếu PDF',
      },
      compatibleChoices: [],
      requiresManualChoice: false,
    };
  }

  // 2. Strongest practical hint: exact activity overlap with another existing semester (DR08)
  if (mergePlan.crossSemesterOverlaps.length > 0) {
    const topOverlap = mergePlan.crossSemesterOverlaps[0];
    const normOverlap = validateOuSemesterKey(topOverlap.otherSemesterKey).normalized;
    if (normOverlap && normOverlap !== normTarget) {
      return {
        directSuggestion: {
          semesterKey: normOverlap,
          reason: `Trùng ${topOverlap.matchedCount} minh chứng đã có ở kỳ này`,
        },
        compatibleChoices: [],
        requiresManualChoice: false,
      };
    }
  }

  // 3. Compatible filename hint (e.g. R02_261.pdf)
  const fileHint = parsed.regulationSignals?.suggestedSemesterFromFileName
    ? validateOuSemesterKey(parsed.regulationSignals.suggestedSemesterFromFileName).normalized
    : null;
  const era = parsed.regulationSignals?.detectedEra ?? 'insufficient';
  if (fileHint && fileHint !== normTarget) {
    const hintIsNew = isNewDrlRegulation(fileHint);
    const matchesEra =
      (era === 'legacy_2025' && !hintIsNew) ||
      (era === 'new_2026' && hintIsNew) ||
      era === 'insufficient';
    if (matchesEra) {
      return {
        directSuggestion: {
          semesterKey: fileHint,
          reason: `Gợi ý từ tên tệp "${fileName ?? ''}"`,
        },
        compatibleChoices: [],
        requiresManualChoice: false,
      };
    }
  }

  // 4. QA02: When ONLY regulation era is known and conflicts with target semester,
  // NEVER auto-pick the highest descending semester (e.g. 271)!
  // Instead return an ordered list of compatible semesters (active TKB first) requiring active user selection.
  if (
    mergePlan.regulationCompatibility.severity === 'conflict' &&
    (era === 'new_2026' || era === 'legacy_2025')
  ) {
    const wantNew = era === 'new_2026';
    const ordered: string[] = [];
    const pushUnique = (k: string | null | undefined) => {
      if (!k || k === normTarget) return;
      const check = validateOuSemesterKey(k);
      if (!check.valid || !check.normalized) return;
      if (isNewDrlRegulation(check.normalized) !== wantNew) return;
      if (!ordered.includes(check.normalized)) ordered.push(check.normalized);
    };

    // Prioritize active TKB semester at top (e.g. 20261) without auto-selecting it
    if (activeTkbNorm) pushUnique(activeTkbNorm);

    // Then real user context semesters matching the detected regulation
    const contextMatching = Array.from(contextSet)
      .filter((k) => isNewDrlRegulation(k) === wantNew)
      .sort((a, b) => (wantNew ? a.localeCompare(b) : b.localeCompare(a)));
    for (const k of contextMatching) pushUnique(k);

    // Then sensible baseline semesters for that regulation era (NO speculative future year like 20271!)
    if (wantNew) {
      for (const baseline of ['20261', '20262', '20263']) {
        pushUnique(baseline);
      }
    } else {
      const legacyPool = [...commonSemesters]
        .filter((k) => !isNewDrlRegulation(k))
        .sort((a, b) => b.localeCompare(a));
      for (const k of legacyPool) {
        if (ordered.length >= 4) break;
        pushUnique(k);
      }
    }

    const compatibleChoices: CompatibleDrlSemesterChoice[] = ordered.slice(0, 4).map((k) => ({
      semesterKey: k,
      isActiveTkb: k === activeTkbNorm,
      isInUserContext: contextSet.has(k),
    }));

    return {
      directSuggestion: null,
      compatibleChoices,
      requiresManualChoice: true,
    };
  }

  return {
    directSuggestion: null,
    compatibleChoices: [],
    requiresManualChoice: false,
  };
}

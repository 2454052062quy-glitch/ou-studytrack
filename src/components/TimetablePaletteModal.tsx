import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Check, Palette, RotateCcw, Sparkles, X } from 'lucide-react';
import type { TimetablePalette } from '../types/models';
import {
  DEFAULT_TIMETABLE_PALETTE,
  TIMETABLE_PALETTE_PRESETS,
  buildCustomSlotStyle,
  getContrastInk,
  normalizeHexColor,
  parseHexPaletteDetailed,
  sanitizeTimetablePalette,
} from '../lib/timetablePalette';

interface TimetablePaletteModalProps {
  open: boolean;
  palette?: TimetablePalette;
  courses: { courseCode: string; courseName: string }[];
  scopeTitle?: string;
  scopeSubtitle?: string;
  onClose: () => void;
  onSave: (palette: TimetablePalette) => Promise<void> | void;
}

function buildPaletteFromColors(
  found: string[],
  base: TimetablePalette,
): TimetablePalette {
  const nextCourses = Array.from({ length: 6 }, (_, i) => found[i % found.length]);
  const nextLab = found.length >= 7 ? found[6] : base.lab;
  const nextOnline = found.length >= 8 ? found[7] : base.online;
  return {
    mode: 'custom',
    presetId: 'custom',
    courses: nextCourses,
    lab: nextLab,
    online: nextOnline,
    perCourse: {},
  };
}

function formatInvalidTokenList(tokens: string[]): string {
  const shown = tokens.slice(0, 4).join(', ');
  return tokens.length > 4 ? `${shown} (+${tokens.length - 4})` : shown;
}

export function TimetablePaletteModal({
  open,
  palette,
  courses,
  scopeTitle,
  scopeSubtitle,
  onClose,
  onSave,
}: TimetablePaletteModalProps) {
  const initialClean = useMemo(() => sanitizeTimetablePalette(palette), [palette]);
  const [draft, setDraft] = useState<TimetablePalette>(() => initialClean);
  const [hexInputs, setHexInputs] = useState<string[]>(() => [...initialClean.courses]);
  const [labInput, setLabInput] = useState(() => initialClean.lab);
  const [onlineInput, setOnlineInput] = useState(() => initialClean.online);
  const [bulkInput, setBulkInput] = useState('');
  const [appliedBulkRaw, setAppliedBulkRaw] = useState('');
  const [bulkMsg, setBulkMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Only re-initialize draft when modal transitions from closed -> open,
  // so background cloud sync never wipes in-progress user edits!
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const clean = sanitizeTimetablePalette(palette);
      setDraft(clean);
      setHexInputs([...clean.courses]);
      setLabInput(clean.lab);
      setOnlineInput(clean.online);
      setBulkInput('');
      setAppliedBulkRaw('');
      setBulkMsg(null);
      setSubmitError(null);
    }
    wasOpenRef.current = open;
  }, [open, palette]);

  const liveBulk = useMemo(
    () => parseHexPaletteDetailed(bulkInput),
    [bulkInput],
  );

  if (!open) return null;

  const hasInvalidSlotHex =
    hexInputs.some((v) => !normalizeHexColor(v)) ||
    !normalizeHexColor(labInput) ||
    !normalizeHexColor(onlineInput);

  const applyPreset = (presetId: string) => {
    const preset = TIMETABLE_PALETTE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const hadPerCourse = Object.keys(draft.perCourse ?? {}).length > 0;
    const next: TimetablePalette = {
      mode: preset.mode,
      presetId: preset.id,
      courses: [...preset.courses],
      lab: preset.lab,
      online: preset.online,
      perCourse: {},
    };
    setDraft(next);
    setHexInputs([...preset.courses]);
    setLabInput(preset.lab);
    setOnlineInput(preset.online);
    setBulkInput('');
    setAppliedBulkRaw('');
    setSubmitError(null);
    setBulkMsg(
      hadPerCourse
        ? {
            ok: true,
            text: `Đã chọn "${preset.name}" và đặt lại màu riêng từng môn để áp dụng đồng bộ toàn bộ TKB.`,
          }
        : null,
    );
  };

  const handleCourseColorChange = (idx: number, raw: string) => {
    setHexInputs((prev) => prev.map((v, i) => (i === idx ? raw : v)));
    setSubmitError(null);
    const norm = normalizeHexColor(raw);
    if (norm) {
      setDraft((prev) => {
        const nextCourses = [...prev.courses];
        nextCourses[idx] = norm;
        return { ...prev, mode: 'custom', presetId: 'custom', courses: nextCourses };
      });
    }
  };

  const handleCourseColorBlur = (idx: number) => {
    const norm = normalizeHexColor(hexInputs[idx] ?? '');
    if (norm) {
      setHexInputs((prev) => prev.map((v, i) => (i === idx ? norm : v)));
    }
  };

  const handleLabChange = (raw: string) => {
    setLabInput(raw);
    setSubmitError(null);
    const norm = normalizeHexColor(raw);
    if (norm) {
      setDraft((prev) => ({ ...prev, mode: 'custom', presetId: 'custom', lab: norm }));
    }
  };

  const handleLabBlur = () => {
    const norm = normalizeHexColor(labInput);
    if (norm) setLabInput(norm);
  };

  const handleOnlineChange = (raw: string) => {
    setOnlineInput(raw);
    setSubmitError(null);
    const norm = normalizeHexColor(raw);
    if (norm) {
      setDraft((prev) => ({ ...prev, mode: 'custom', presetId: 'custom', online: norm }));
    }
  };

  const handleOnlineBlur = () => {
    const norm = normalizeHexColor(onlineInput);
    if (norm) setOnlineInput(norm);
  };

  const handlePerCourseColor = (courseCode: string, raw: string) => {
    const norm = normalizeHexColor(raw);
    if (!norm) return;
    setSubmitError(null);
    setDraft((prev) => ({
      ...prev,
      perCourse: { ...(prev.perCourse ?? {}), [courseCode]: norm },
    }));
  };

  const clearPerCourseColor = (courseCode: string) => {
    setDraft((prev) => {
      const next = { ...(prev.perCourse ?? {}) };
      delete next[courseCode];
      return { ...prev, perCourse: next };
    });
  };

  const handleApplyBulkHex = (): TimetablePalette | null => {
    setSubmitError(null);
    const parsed = parseHexPaletteDetailed(bulkInput);

    if (parsed.source === 'empty') {
      setBulkMsg({
        ok: false,
        text: 'Vui lòng nhập ít nhất 1 mã màu Hex (VD: #385240, #52735B, #73937A) hoặc dán link coolors.co / colorhunt.co.',
      });
      return null;
    }

    if (parsed.invalidTokens.length > 0) {
      setBulkMsg({
        ok: false,
        text: `Mã màu không hợp lệ: ${formatInvalidTokenList(parsed.invalidTokens)}. Mỗi mã phải đúng dạng #RGB hoặc #RRGGBB (0–9, A–F), ví dụ #385240.`,
      });
      return null;
    }

    if (parsed.colors.length === 0) {
      setBulkMsg({
        ok: false,
        text: 'Không tìm thấy mã màu Hex hợp lệ. Ví dụ: #385240, #52735B, #73937A hoặc link coolors.co/...',
      });
      return null;
    }

    const next = buildPaletteFromColors(parsed.colors, draft);
    setDraft(next);
    setHexInputs(next.courses);
    setLabInput(next.lab);
    setOnlineInput(next.online);
    setAppliedBulkRaw(bulkInput.trim());
    setBulkMsg({
      ok: true,
      text: `Đã áp dụng ${parsed.colors.length} mã màu (${parsed.colors.slice(0, 6).join(', ')}${parsed.colors.length > 6 ? '...' : ''}). Bấm "Lưu bảng màu" để lưu!`,
    });
    return next;
  };

  const handleResetDefault = () => {
    const clean: TimetablePalette = {
      ...DEFAULT_TIMETABLE_PALETTE,
      courses: [...DEFAULT_TIMETABLE_PALETTE.courses],
      perCourse: {},
    };
    setDraft(clean);
    setHexInputs([...clean.courses]);
    setLabInput(clean.lab);
    setOnlineInput(clean.online);
    setBulkInput('');
    setAppliedBulkRaw('');
    setBulkMsg(null);
    setSubmitError(null);
  };

  const handleSubmit = async () => {
    setSubmitError(null);
    let finalPalette = draft;

    // If user typed/pasted into bulk input without pressing "Áp dụng mã màu", validate or auto-apply it!
    const trimmedBulk = bulkInput.trim();
    if (trimmedBulk && trimmedBulk !== appliedBulkRaw) {
      const parsed = parseHexPaletteDetailed(trimmedBulk);
      if (parsed.invalidTokens.length > 0 || parsed.colors.length === 0) {
        const msg =
          parsed.invalidTokens.length > 0
            ? `Dãy mã màu đang có mã sai (${formatInvalidTokenList(parsed.invalidTokens)}). Vui lòng sửa lại hoặc xóa trắng ô nhập nhanh trước khi lưu.`
            : 'Dãy mã màu nhập nhanh chưa đúng định dạng #HEX. Vui lòng kiểm tra lại trước khi lưu.';
        setBulkMsg({ ok: false, text: msg });
        setSubmitError(msg);
        return;
      }
      finalPalette = buildPaletteFromColors(parsed.colors, draft);
      setDraft(finalPalette);
      setHexInputs(finalPalette.courses);
      setLabInput(finalPalette.lab);
      setOnlineInput(finalPalette.online);
      setAppliedBulkRaw(trimmedBulk);
    } else if (hasInvalidSlotHex) {
      // Block saving when user typed an invalid hex in Section 3 instead of silently dropping it
      const badLabels: string[] = [];
      hexInputs.forEach((v, i) => {
        if (!normalizeHexColor(v)) badLabels.push(`Màu môn ${i + 1}`);
      });
      if (!normalizeHexColor(labInput)) badLabels.push('Phòng Lab');
      if (!normalizeHexColor(onlineInput)) badLabels.push('Lớp Online');
      setSubmitError(
        `Mã màu chưa hợp lệ ở mục: ${badLabels.join(', ')}. Hãy nhập đúng dạng #RRGGBB (VD: #385240) trước khi lưu.`,
      );
      return;
    }

    setSaving(true);
    try {
      await onSave(sanitizeTimetablePalette(finalPalette));
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error && err.message
          ? `Không lưu được bảng màu: ${err.message}`
          : 'Không lưu được bảng màu, vui lòng thử lại.',
      );
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-800 flex items-start justify-between gap-2.5 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
              <Palette className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                {scopeTitle || 'Tùy chỉnh bảng màu TKB'}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                {scopeSubtitle ||
                  'Mặc định chuẩn cổng OU (Xanh dương Lý thuyết, Đỏ Thực hành, Xanh ngọc Online). Bạn vẫn có thể chọn preset, dán mã #HEX hoặc gán màu riêng từng môn.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng màu"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* 1. Curated Presets */}
          <div className="space-y-2">
            <div className="font-semibold text-slate-200">1. Bảng màu gợi ý (1 chạm)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {TIMETABLE_PALETTE_PRESETS.map((preset) => {
                const isSelected =
                  (draft.mode === 'default' && preset.mode === 'default') ||
                  (draft.mode === 'custom' && draft.presetId === preset.id);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      isSelected
                        ? 'bg-sky-500/10 border-sky-500/60'
                        : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100">{preset.name}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{preset.subtitle}</div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      {preset.mode === 'default' ? (
                        <>
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md ou-course-0 text-[10px] font-bold">
                            Lý thuyết
                          </span>
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md ou-slot-lab text-[10px] font-bold">
                            Thực hành
                          </span>
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md ou-slot-online text-[10px] font-bold">
                            Online
                          </span>
                        </>
                      ) : (
                        [...preset.courses, preset.lab, preset.online].map((hex, i) => (
                          <span
                            key={`${preset.id}-${i}`}
                            className="w-5 h-5 rounded-md border border-slate-700/60"
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        ))
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Paste Hex Codes / Coolors / ColorHunt URL */}
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div className="font-semibold text-slate-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-sky-400" />
              2. Nhập nhanh dãy mã màu #HEX hoặc dán link Coolors / ColorHunt
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={bulkInput}
                onChange={(e) => {
                  setBulkInput(e.target.value);
                  setBulkMsg(null);
                  setSubmitError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApplyBulkHex();
                  }
                }}
                placeholder="#385240, #52735B, #73937A, #9AB39D hoặc https://coolors.co/..."
                className={`flex-1 px-3 py-2 rounded-xl bg-slate-900 border text-xs font-mono text-white placeholder:text-slate-500 ${
                  liveBulk.invalidTokens.length > 0
                    ? 'border-rose-500/80'
                    : 'border-slate-700'
                }`}
              />
              <button
                type="button"
                onClick={handleApplyBulkHex}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs shrink-0 cursor-pointer"
              >
                Áp dụng mã màu
              </button>
            </div>

            {/* Live validation & swatch feedback while typing */}
            {bulkInput.trim() && !bulkMsg && (
              liveBulk.invalidTokens.length > 0 ? (
                <p className="text-[11px] text-rose-400 flex items-start gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Mã màu không hợp lệ:{' '}
                    <strong className="font-mono">
                      {formatInvalidTokenList(liveBulk.invalidTokens)}
                    </strong>{' '}
                    (phải đúng dạng <code className="font-mono">#RGB</code> hoặc{' '}
                    <code className="font-mono">#RRGGBB</code>, VD:{' '}
                    <code className="font-mono">#385240</code>).
                  </span>
                </p>
              ) : liveBulk.colors.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-emerald-400">
                  <span>Hợp lệ ({liveBulk.colors.length} màu):</span>
                  {liveBulk.colors.slice(0, 8).map((hex) => (
                    <span
                      key={hex}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700/80 font-mono text-[10px] text-slate-200"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm border border-slate-600"
                        style={{ backgroundColor: hex }}
                      />
                      {hex}
                    </span>
                  ))}
                  {bulkInput.trim() !== appliedBulkRaw && (
                    <span className="text-slate-400">
                      (bấm Áp dụng hoặc Lưu bảng màu để cập nhật ngay)
                    </span>
                  )}
                </div>
              ) : null
            )}

            {bulkMsg && (
              <p className={`text-[11px] ${bulkMsg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                {bulkMsg.text}
              </p>
            )}
          </div>

          {/* 3. Fine-tune 6 course slots + Lab + Online */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-200">
                3. Chỉnh tay mã màu từng nhóm (chọn màu hoặc gõ mã #HEX)
              </span>
              <span className="text-[11px] text-slate-400">
                {draft.mode === 'default'
                  ? 'Đang dùng Chuẩn cổng OU (Xanh – Đỏ – Xanh ngọc)'
                  : draft.presetId === 'minimal'
                    ? 'Đang dùng Minimal Workspace'
                    : 'Đang dùng bảng màu tùy chỉnh'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {draft.courses.map((hex, idx) => {
                const rawVal = hexInputs[idx] ?? hex;
                const invalid = !normalizeHexColor(rawVal);
                return (
                  <div
                    key={`slot-${idx}`}
                    className={`p-2.5 rounded-xl bg-slate-950 border space-y-1.5 ${
                      invalid ? 'border-rose-500/70' : 'border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-400">Màu môn {idx + 1}</span>
                      {invalid && <span className="text-[10px] text-rose-400">Sai mã</span>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={hex}
                        onChange={(e) => handleCourseColorChange(idx, e.target.value)}
                        className="w-7 h-7 rounded-lg cursor-pointer bg-transparent border-0 p-0 shrink-0"
                      />
                      <input
                        type="text"
                        value={rawVal}
                        onChange={(e) => handleCourseColorChange(idx, e.target.value)}
                        onBlur={() => handleCourseColorBlur(idx)}
                        maxLength={24}
                        className={`w-full px-2 py-1 rounded-lg bg-slate-900 border text-xs font-mono text-white uppercase ${
                          invalid ? 'border-rose-500' : 'border-slate-700'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}

              {(() => {
                const invalidLab = !normalizeHexColor(labInput);
                return (
                  <div
                    className={`p-2.5 rounded-xl bg-slate-950 border space-y-1.5 ${
                      invalidLab ? 'border-rose-500/70' : 'border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-400">Phòng Lab (PM)</span>
                      {invalidLab && <span className="text-[10px] text-rose-400">Sai mã</span>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={draft.lab}
                        onChange={(e) => handleLabChange(e.target.value)}
                        className="w-7 h-7 rounded-lg cursor-pointer bg-transparent border-0 p-0 shrink-0"
                      />
                      <input
                        type="text"
                        value={labInput}
                        onChange={(e) => handleLabChange(e.target.value)}
                        onBlur={handleLabBlur}
                        maxLength={24}
                        className={`w-full px-2 py-1 rounded-lg bg-slate-900 border text-xs font-mono text-white uppercase ${
                          invalidLab ? 'border-rose-500' : 'border-slate-700'
                        }`}
                      />
                    </div>
                  </div>
                );
              })()}

              {(() => {
                const invalidOnline = !normalizeHexColor(onlineInput);
                return (
                  <div
                    className={`p-2.5 rounded-xl bg-slate-950 border space-y-1.5 ${
                      invalidOnline ? 'border-rose-500/70' : 'border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-400">Lớp Online</span>
                      {invalidOnline && <span className="text-[10px] text-rose-400">Sai mã</span>}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={draft.online}
                        onChange={(e) => handleOnlineChange(e.target.value)}
                        className="w-7 h-7 rounded-lg cursor-pointer bg-transparent border-0 p-0 shrink-0"
                      />
                      <input
                        type="text"
                        value={onlineInput}
                        onChange={(e) => handleOnlineChange(e.target.value)}
                        onBlur={handleOnlineBlur}
                        maxLength={24}
                        className={`w-full px-2 py-1 rounded-lg bg-slate-900 border text-xs font-mono text-white uppercase ${
                          invalidOnline ? 'border-rose-500' : 'border-slate-700'
                        }`}
                      />
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* 4. Optional per-course override */}
          {courses.length > 0 && (
            <div className="space-y-2">
              <div className="font-semibold text-slate-200">
                4. Gán màu cố định cho từng môn kỳ này (tùy chọn)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {courses.map((c, idx) => {
                  const assigned = draft.perCourse?.[c.courseCode];
                  const previewHex = assigned ?? draft.courses[idx % 6];
                  return (
                    <div
                      key={c.courseCode}
                      className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-bold text-sky-400">
                          {c.courseCode}
                        </div>
                        <div className="text-xs text-slate-200 truncate">{c.courseName}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="color"
                          value={previewHex}
                          onChange={(e) => handlePerCourseColor(c.courseCode, e.target.value)}
                          className="w-7 h-7 rounded-lg cursor-pointer bg-transparent border-0 p-0"
                          title={`Chọn màu riêng cho ${c.courseCode}`}
                        />
                        {assigned ? (
                          <button
                            type="button"
                            onClick={() => clearPerCourseColor(c.courseCode)}
                            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300 cursor-pointer"
                          >
                            Tự động
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-500 w-12 text-right">
                            Theo bảng
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Preview Strip (matches ACTUAL timetable classes for both Default & Custom!) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Xem trước trên lưới thời khóa biểu
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                {
                  label: 'Môn lý thuyết',
                  sub: 'Phòng: NB.A209',
                  hex: draft.courses[0],
                  defaultClass: 'ou-course-0',
                },
                {
                  label: 'Thực hành / LAB',
                  sub: 'Phòng: NB.PMA408',
                  hex: draft.lab,
                  defaultClass: 'ou-slot-lab',
                },
                {
                  label: 'Lớp Online',
                  sub: 'Google Meet / LMS',
                  hex: draft.online,
                  defaultClass: 'ou-slot-online',
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className={`p-2.5 rounded-xl ${
                    draft.mode === 'default' ? card.defaultClass : 'ou-custom-slot'
                  }`}
                  style={
                    draft.mode === 'default'
                      ? undefined
                      : buildCustomSlotStyle(card.hex)
                  }
                >
                  <div className="font-bold text-[11px] leading-tight">{card.label}</div>
                  <div className="text-[10px] opacity-85 mt-0.5">{card.sub}</div>
                  <div
                    className="text-[9.5px] font-mono opacity-75 mt-1"
                    style={
                      draft.mode === 'default'
                        ? undefined
                        : { color: getContrastInk(card.hex) }
                    }
                  >
                    {draft.mode === 'default' ? 'Tự đổi Sáng/Tối' : card.hex}
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>

        {/* Sticky Error Banner above footer so Android users always see validation/save errors immediately */}
        {submitError && (
          <div
            role="alert"
            className="mx-5 mb-2 p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-start gap-2 shrink-0"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}

        {/* Footer (always single clean row on 360px+ mobile) */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-slate-900">
          <button
            type="button"
            onClick={handleResetDefault}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">Mặc định</span>
            <span className="hidden sm:inline">Khôi phục mặc định</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3 sm:px-3.5 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white whitespace-nowrap cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white whitespace-nowrap cursor-pointer"
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              {saving ? 'Đang lưu...' : 'Lưu bảng màu'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

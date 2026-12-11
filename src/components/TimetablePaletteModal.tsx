import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Palette, RotateCcw, Sparkles, X } from 'lucide-react';
import type { TimetablePalette } from '../types/models';
import {
  DEFAULT_TIMETABLE_PALETTE,
  TIMETABLE_PALETTE_PRESETS,
  buildCustomSlotStyle,
  getContrastInk,
  normalizeHexColor,
  parseHexPaletteString,
  sanitizeTimetablePalette,
} from '../lib/timetablePalette';

interface TimetablePaletteModalProps {
  open: boolean;
  palette?: TimetablePalette;
  courses: { courseCode: string; courseName: string }[];
  onClose: () => void;
  onSave: (palette: TimetablePalette) => Promise<void> | void;
}

export function TimetablePaletteModal({
  open,
  palette,
  courses,
  onClose,
  onSave,
}: TimetablePaletteModalProps) {
  const [draft, setDraft] = useState<TimetablePalette>(() =>
    sanitizeTimetablePalette(palette),
  );
  const [hexInputs, setHexInputs] = useState<string[]>([]);
  const [labInput, setLabInput] = useState('#090F15');
  const [onlineInput, setOnlineInput] = useState('#E8E9EA');
  const [bulkInput, setBulkInput] = useState('');
  const [bulkMsg, setBulkMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const clean = sanitizeTimetablePalette(palette);
    setDraft(clean);
    setHexInputs([...clean.courses]);
    setLabInput(clean.lab);
    setOnlineInput(clean.online);
    setBulkInput('');
    setBulkMsg(null);
  }, [open, palette]);

  if (!open) return null;

  const applyPreset = (presetId: string) => {
    const preset = TIMETABLE_PALETTE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const next: TimetablePalette = {
      mode: preset.mode,
      presetId: preset.id,
      courses: [...preset.courses],
      lab: preset.lab,
      online: preset.online,
      perCourse: draft.perCourse ?? {},
    };
    setDraft(next);
    setHexInputs([...preset.courses]);
    setLabInput(preset.lab);
    setOnlineInput(preset.online);
    setBulkMsg(null);
  };

  const handleCourseColorChange = (idx: number, raw: string) => {
    setHexInputs((prev) => prev.map((v, i) => (i === idx ? raw : v)));
    const norm = normalizeHexColor(raw);
    if (norm) {
      setDraft((prev) => {
        const nextCourses = [...prev.courses];
        nextCourses[idx] = norm;
        return { ...prev, mode: 'custom', presetId: 'custom', courses: nextCourses };
      });
    }
  };

  const handleLabChange = (raw: string) => {
    setLabInput(raw);
    const norm = normalizeHexColor(raw);
    if (norm) {
      setDraft((prev) => ({ ...prev, mode: 'custom', presetId: 'custom', lab: norm }));
    }
  };

  const handleOnlineChange = (raw: string) => {
    setOnlineInput(raw);
    const norm = normalizeHexColor(raw);
    if (norm) {
      setDraft((prev) => ({ ...prev, mode: 'custom', presetId: 'custom', online: norm }));
    }
  };

  const handlePerCourseColor = (courseCode: string, raw: string) => {
    const norm = normalizeHexColor(raw);
    if (!norm) return;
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

  const handleApplyBulkHex = () => {
    const found = parseHexPaletteString(bulkInput);
    if (found.length === 0) {
      setBulkMsg({
        ok: false,
        text: 'Không tìm thấy mã màu Hex hợp lệ. Ví dụ: #385240, #52735B, #73937A, #9AB39D, #C1D1BE hoặc link coolors.co/...',
      });
      return;
    }

    const nextCourses = Array.from({ length: 6 }, (_, i) => found[i % found.length]);
    const nextLab = found.length >= 7 ? found[6] : draft.lab;
    const nextOnline = found.length >= 8 ? found[7] : draft.online;

    setDraft((prev) => ({
      ...prev,
      mode: 'custom',
      presetId: 'custom',
      courses: nextCourses,
      lab: nextLab,
      online: nextOnline,
    }));
    setHexInputs(nextCourses);
    setLabInput(nextLab);
    setOnlineInput(nextOnline);
    setBulkMsg({
      ok: true,
      text: `Đã nhận ${found.length} mã màu (${found.slice(0, 6).join(', ')}) và tự cân màu chữ tương phản!`,
    });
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
    setBulkMsg(null);
  };

  const handleSubmit = async () => {
    setSaving(true);
    try {
      await onSave(sanitizeTimetablePalette(draft));
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                Tùy chỉnh bảng màu Thời khóa biểu
              </h3>
              <p className="text-[11px] text-slate-400">
                Chọn preset có sẵn, dán dãy mã #HEX / link Coolors hoặc gán màu riêng từng môn (tự tính màu chữ rõ nét).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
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
                    <div className="flex items-center gap-1 mt-2">
                      {[...preset.courses, preset.lab, preset.online].map((hex, i) => (
                        <span
                          key={`${preset.id}-${i}`}
                          className="w-5 h-5 rounded-md border border-slate-700/60"
                          style={{ backgroundColor: hex }}
                          title={hex}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Paste Hex Codes / Coolors URL */}
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div className="font-semibold text-slate-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-sky-400" />
              2. Nhập nhanh dãy mã màu #HEX hoặc dán link Coolors.co
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                placeholder="#385240, #52735B, #73937A, #9AB39D, #C1D1BE hoặc https://coolors.co/..."
                className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={handleApplyBulkHex}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs shrink-0 cursor-pointer"
              >
                Áp dụng mã màu
              </button>
            </div>
            {bulkMsg && (
              <p className={`text-[11px] ${bulkMsg.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                {bulkMsg.text}
              </p>
            )}
          </div>

          {/* 3. Fine-tune 6 course slots + Lab + Online */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-200">
                3. Chỉnh tay mã màu từng nhóm (chọn màu hoặc gõ mã #HEX)
              </span>
              <span className="text-[11px] text-slate-400">
                {draft.mode === 'default' ? 'Đang dùng Minimal tự đổi Sáng/Tối' : 'Đang dùng bảng màu tùy chỉnh'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {draft.courses.map((hex, idx) => (
                <div
                  key={`slot-${idx}`}
                  className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5"
                >
                  <div className="text-[11px] font-medium text-slate-400">Màu môn {idx + 1}</div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={hex}
                      onChange={(e) => handleCourseColorChange(idx, e.target.value)}
                      className="w-7 h-7 rounded-lg cursor-pointer bg-transparent border-0 p-0 shrink-0"
                    />
                    <input
                      type="text"
                      value={hexInputs[idx] ?? hex}
                      onChange={(e) => handleCourseColorChange(idx, e.target.value)}
                      maxLength={7}
                      className="w-full px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white uppercase"
                    />
                  </div>
                </div>
              ))}

              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="text-[11px] font-medium text-slate-400">Phòng Lab (PM)</div>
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
                    maxLength={7}
                    className="w-full px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white uppercase"
                  />
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="text-[11px] font-medium text-slate-400">Lớp Online</div>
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
                    maxLength={7}
                    className="w-full px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white uppercase"
                  />
                </div>
              </div>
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

          {/* Live Preview Strip */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Xem trước trên lưới thời khóa biểu
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Môn lý thuyết', sub: 'Phòng: NB.A209', hex: draft.courses[0] },
                { label: 'Thực hành LAB', sub: 'Phòng: NB.PMA408', hex: draft.lab },
                { label: 'Lớp Online', sub: 'Google Meet / LMS', hex: draft.online },
              ].map((card) => (
                <div
                  key={card.label}
                  className="p-2.5 rounded-xl ou-custom-slot"
                  style={buildCustomSlotStyle(card.hex)}
                >
                  <div className="font-bold text-[11px] leading-tight">{card.label}</div>
                  <div className="text-[10px] opacity-85 mt-0.5">{card.sub}</div>
                  <div
                    className="text-[9.5px] font-mono opacity-75 mt-1"
                    style={{ color: getContrastInk(card.hex) }}
                  >
                    {card.hex}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-slate-900">
          <button
            type="button"
            onClick={handleResetDefault}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Khôi phục Minimal mặc định
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              {saving ? 'Đang lưu...' : 'Lưu bảng màu'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

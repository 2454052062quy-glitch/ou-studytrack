import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, Crop, Move, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface AvatarCropModalProps {
  open: boolean;
  imageUrl: string | null;
  fileName?: string;
  onClose: () => void;
  onConfirm: (croppedBlob: Blob, fileName: string) => Promise<void> | void;
}

const VIEW_SIZE = 240;
const OUTPUT_SIZE = 320;

export function AvatarCropModal({
  open,
  imageUrl,
  fileName = 'avatar.jpg',
  onClose,
  onConfirm,
}: AvatarCropModalProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setNaturalSize(null);
  }, [open, imageUrl]);

  if (!open || !imageUrl) return null;

  const baseScale = naturalSize
    ? VIEW_SIZE / Math.min(naturalSize.w, naturalSize.h)
    : 1;
  const dispW = naturalSize ? naturalSize.w * baseScale * zoom : VIEW_SIZE;
  const dispH = naturalSize ? naturalSize.h * baseScale * zoom : VIEW_SIZE;
  const maxX = Math.max(0, (dispW - VIEW_SIZE) / 2);
  const maxY = Math.max(0, (dispH - VIEW_SIZE) / 2);

  const clampOffset = (x: number, y: number, nextZoom = zoom) => {
    if (!naturalSize) return { x: 0, y: 0 };
    const nextW = naturalSize.w * baseScale * nextZoom;
    const nextH = naturalSize.h * baseScale * nextZoom;
    const limX = Math.max(0, (nextW - VIEW_SIZE) / 2);
    const limY = Math.max(0, (nextH - VIEW_SIZE) / 2);
    return {
      x: Math.max(-limX, Math.min(limX, x)),
      y: Math.max(-limY, Math.min(limY, y)),
    };
  };

  const clampedX = Math.max(-maxX, Math.min(maxX, offset.x));
  const clampedY = Math.max(-maxY, Math.min(maxY, offset.y));
  const imgLeft = (VIEW_SIZE - dispW) / 2 + clampedX;
  const imgTop = (VIEW_SIZE - dispH) / 2 + clampedY;

  const handleZoomChange = (nextZoom: number) => {
    const safeZoom = Math.max(1, Math.min(3, Number(nextZoom.toFixed(2))));
    setZoom(safeZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, safeZoom));
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: clampedX,
      origY: clampedY,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy));
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const handleSaveCrop = async () => {
    const imgEl = imgRef.current;
    if (!imgEl || !naturalSize) return;
    setSaving(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const ratio = OUTPUT_SIZE / VIEW_SIZE;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        imgEl,
        imgLeft * ratio,
        imgTop * ratio,
        dispW * ratio,
        dispH * ratio,
      );

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.9),
      );
      if (blob) {
        await onConfirm(blob, fileName);
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Crop className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-bold text-white">Chỉnh khung Avatar</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-4">
          <p className="text-[11px] text-slate-400 text-center flex items-center gap-1.5">
            <Move className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            Kéo ảnh để căn mặt vào khung, kéo thanh bên dưới để phóng to / thu nhỏ.
          </p>

          {/* Interactive 240x240 Square Crop Viewport */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ width: VIEW_SIZE, height: VIEW_SIZE }}
            className="relative rounded-2xl overflow-hidden bg-slate-950 border-2 border-sky-500/70 shadow-lg touch-none select-none cursor-grab active:cursor-grabbing"
          >
            <img
              ref={imgRef}
              src={imageUrl}
              alt="Xem trước Avatar"
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                if (el.naturalWidth && el.naturalHeight) {
                  setNaturalSize({ w: el.naturalWidth, h: el.naturalHeight });
                }
              }}
              className="pointer-events-none max-w-none absolute"
              style={{
                width: `${dispW}px`,
                height: `${dispH}px`,
                left: `${imgLeft}px`,
                top: `${imgTop}px`,
              }}
            />

            {/* Subtle rule-of-thirds & rounded avatar frame guide */}
            <div className="pointer-events-none absolute inset-0 border border-white/25 rounded-2xl" />
            <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/15" />
            <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/15" />
            <div className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/15" />
            <div className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/15" />
          </div>

          {/* Zoom Controls */}
          <div className="w-full space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleZoomChange(zoom - 0.15)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                aria-label="Thu nhỏ"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                onChange={(e) => handleZoomChange(Number(e.target.value))}
                className="flex-1 progress-slider cursor-pointer"
              />
              <button
                type="button"
                onClick={() => handleZoomChange(zoom + 0.15)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                aria-label="Phóng to"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="font-mono">Thu phóng: {zoom.toFixed(2)}×</span>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                }}
                className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Căn giữa lại
              </button>
            </div>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-slate-800 flex items-center justify-end gap-2 bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={saving || !naturalSize}
            onClick={() => void handleSaveCrop()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            {saving ? 'Đang cắt ảnh...' : 'Lưu khung Avatar'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, RotateCcw, RotateCw, Upload, X, ZoomIn, ZoomOut } from 'lucide-react';

export const PRESET_AVATARS = [
  { id: 'av-me', src: '/assets/av-me.jpg', label: 'آواتار ۱' },
  { id: 'av-1', src: '/assets/av-1.jpg', label: 'آواتار ۲' },
  { id: 'av-2', src: '/assets/av-2.jpg', label: 'آواتار ۳' },
  { id: 'av-3', src: '/assets/av-3.jpg', label: 'آواتار ۴' },
];

interface AvatarCropModalProps {
  open: boolean;
  currentAvatar: string;
  onClose: () => void;
  onSaveAvatar: (avatarUrl: string) => void;
}

const STAGE_SIZE = 272;
const CIRCLE_DIAMETER = 216;

export function AvatarCropModal({
  open,
  currentAvatar,
  onClose,
  onSaveAvatar,
}: AvatarCropModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [step, setStep] = useState<'select' | 'crop'>('select');
  const [selectedPreset, setSelectedPreset] = useState<string>(currentAvatar || '/assets/av-me.jpg');

  // Custom image crop state
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [imgDims, setImgDims] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  useEffect(() => {
    if (open) {
      setStep('select');
      setSelectedPreset(currentAvatar || '/assets/av-me.jpg');
      setRawImageSrc(null);
      setZoom(1);
      setRotation(0);
      setOffset({ x: 0, y: 0 });
    }
  }, [open, currentAvatar]);

  if (!open) return null;

  // Base scale so the shorter side covers the crop circle at zoom=1
  const baseScale = Math.max(CIRCLE_DIAMETER / Math.max(1, imgDims.w), CIRCLE_DIAMETER / Math.max(1, imgDims.h));
  const effectiveScale = baseScale * zoom;
  const renderedW = imgDims.w * effectiveScale;
  const renderedH = imgDims.h * effectiveScale;
  const maxOffsetX = Math.max(0, (renderedW - CIRCLE_DIAMETER) / 2);
  const maxOffsetY = Math.max(0, (renderedH - CIRCLE_DIAMETER) / 2);

  const clampOffset = (x: number, y: number, nextZoom = zoom) => {
    const s = baseScale * nextZoom;
    const rw = imgDims.w * s;
    const rh = imgDims.h * s;
    const mx = Math.max(0, (rw - CIRCLE_DIAMETER) / 2);
    const my = Math.max(0, (rh - CIRCLE_DIAMETER) / 2);
    return {
      x: Math.max(-mx, Math.min(mx, x)),
      y: Math.max(-my, Math.min(my, y)),
    };
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const src = reader.result;
        const img = new Image();
        img.onload = () => {
          setImgDims({ w: img.naturalWidth || 400, h: img.naturalHeight || 400 });
          setRawImageSrc(src);
          setZoom(1);
          setRotation(0);
          setOffset({ x: 0, y: 0 });
          setStep('crop');
        };
        img.src = src;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.max(1, Math.min(3, nextZoom));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom));
  };

  const handleConfirmCrop = () => {
    if (!rawImageSrc) return;
    const img = new Image();
    img.onload = () => {
      const OUT_SIZE = 400;
      const canvas = document.createElement('canvas');
      canvas.width = OUT_SIZE;
      canvas.height = OUT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Map the crop circle region from rendered coordinates back to source image pixels,
      // applying the same pan/zoom/rotation the preview shows.
      ctx.fillStyle = '#071b22';
      ctx.fillRect(0, 0, OUT_SIZE, OUT_SIZE);
      ctx.save();
      ctx.translate(OUT_SIZE / 2, OUT_SIZE / 2);
      ctx.scale(OUT_SIZE / CIRCLE_DIAMETER, OUT_SIZE / CIRCLE_DIAMETER);
      ctx.translate(offset.x, offset.y);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(effectiveScale, effectiveScale);
      ctx.translate(-imgDims.w / 2, -imgDims.h / 2);
      ctx.drawImage(img, 0, 0, imgDims.w, imgDims.h);
      ctx.restore();

      onSaveAvatar(canvas.toDataURL('image/jpeg', 0.9));
      onClose();
    };
    img.src = rawImageSrc;
  };

  return (
    <div className="hsheet open" onClick={onClose}>
      <div
        className="hcard p-4 sm:p-5 space-y-3.5 max-w-[390px]"
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-2.5">
          <h3 className="text-sm font-extrabold text-[#f5d87d]">
            {step === 'select' ? 'انتخاب تصویر پروفایل' : 'برش دایره‌ای تصویر پروفایل'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />

        {step === 'select' ? (
          <div className="space-y-4">
            {/* Step 1A: Ready-made avatars */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#c7d9ea]">
                ابتدا می‌توانید از آواتارهای آماده انتخاب کنید:
              </div>
              <div className="grid grid-cols-4 gap-2.5">
                {PRESET_AVATARS.map((av) => {
                  const active = selectedPreset === av.src;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setSelectedPreset(av.src)}
                      className={`group flex flex-col items-center gap-1.5 p-1.5 rounded-xl border transition cursor-pointer ${
                        active
                          ? 'bg-[#12483c]/80 border-[#f5d87d] shadow-[0_0_12px_rgba(245,216,125,0.28)]'
                          : 'bg-[#061d22]/80 border-[#d4af37]/25 hover:border-[#d4af37]/55'
                      }`}
                    >
                      <div className="relative w-14 h-14 sl-gold-ring p-[2.5px]">
                        <div className="relative w-full h-full rounded-full overflow-hidden border border-[#2e1f0a]/80">
                          <img
                            src={av.src}
                            alt={av.label}
                            className="w-full h-full object-cover"
                          />
                          {active && (
                            <span className="absolute inset-0 bg-[#0b2a22]/45 flex items-center justify-center">
                              <Check className="w-5 h-5 text-[#ffe6ac] stroke-[3]" />
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-[#e8f1fb]">{av.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onSaveAvatar(selectedPreset);
                onClose();
              }}
              className="w-full royal-btn-gold py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
            >
              تایید آواتار انتخاب‌شده
            </button>

            <div className="flex items-center gap-2 text-[11px] text-[#9cb4cf]">
              <span className="flex-1 h-px bg-[#d4af37]/25" />
              <span>یا</span>
              <span className="flex-1 h-px bg-[#d4af37]/25" />
            </div>

            {/* Step 1B: Upload custom photo to open circular crop editor */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full royal-btn-emerald py-2.5 px-4 rounded-xl text-xs font-extrabold text-white flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              بارگذاری عکس دلخواه و برش دایره‌ای
            </button>
          </div>
        ) : (
          <div className="space-y-3.5">
            <p className="text-[11px] text-[#c7d9ea] text-center leading-relaxed">
              تصویر را بکشید و بزرگ‌نمایی کنید؛ بخش داخل{' '}
              <span className="text-[#f5d87d] font-bold">دایره طلایی</span> داخل قاب پروفایل نمایش داده می‌شود.
            </p>

            {/* Interactive Circular Crop Viewport */}
            <div
              className="relative mx-auto rounded-2xl overflow-hidden bg-[#041216] border border-[#d4af37]/40 select-none cursor-grab active:cursor-grabbing"
              style={{ width: STAGE_SIZE, height: STAGE_SIZE, touchAction: 'none' }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              {rawImageSrc && (
                <img
                  src={rawImageSrc}
                  alt="پیش‌نمایش برش"
                  draggable={false}
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: renderedW,
                    height: renderedH,
                    maxWidth: 'none',
                    transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px)) rotate(${rotation}deg)`,
                    pointerEvents: 'none',
                    userSelect: 'none',
                  }}
                />
              )}

              {/* Circular Golden Preview Mask showing exact frame cutout */}
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: CIRCLE_DIAMETER,
                  height: CIRCLE_DIAMETER,
                  transform: 'translate(-50%, -50%)',
                  borderRadius: '9999px',
                  border: '2.5px solid #f5d87d',
                  boxShadow: '0 0 0 999px rgba(3, 14, 18, 0.72), inset 0 0 12px rgba(245, 216, 125, 0.3)',
                  pointerEvents: 'none',
                }}
              />
            </div>

            {/* Zoom & Reset Controls */}
            <div className="flex items-center gap-2.5 bg-[#061d22]/90 border border-[#d4af37]/25 rounded-xl px-3 py-2">
              <button
                type="button"
                onClick={() => handleZoomChange(zoom - 0.15)}
                className="w-7 h-7 rounded-lg bg-[#0c2d31] text-[#f4dda6] flex items-center justify-center cursor-pointer"
                aria-label="کوچک‌نمایی"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={1}
                max={3}
                step={0.02}
                value={zoom}
                onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
                className="flex-1 accent-[#d4af37] cursor-pointer"
                dir="ltr"
              />
              <button
                type="button"
                onClick={() => handleZoomChange(zoom + 0.15)}
                className="w-7 h-7 rounded-lg bg-[#0c2d31] text-[#f4dda6] flex items-center justify-center cursor-pointer"
                aria-label="بزرگ‌نمایی"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => r - 15)}
                className="w-7 h-7 rounded-lg bg-[#0c2d31] text-[#f4dda6] flex items-center justify-center cursor-pointer"
                aria-label="چرخش به چپ"
                title="چرخش به چپ"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => r + 15)}
                className="w-7 h-7 rounded-lg bg-[#0c2d31] text-[#f4dda6] flex items-center justify-center cursor-pointer"
                aria-label="چرخش به راست"
                title="چرخش به راست"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setRotation(0);
                  setOffset({ x: 0, y: 0 });
                }}
                className="w-7 h-7 rounded-lg bg-[#0c2d31] text-[#c7d9ea] flex items-center justify-center cursor-pointer"
                aria-label="بازنشانی"
                title="بازنشانی موقعیت"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep('select')}
                className="px-3 py-2.5 rounded-xl bg-[#072226] border border-[#d4af37]/30 text-xs font-bold text-[#c7d9ea] cursor-pointer flex items-center gap-1"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                آواتارها
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-2.5 rounded-xl bg-[#072226] border border-[#d4af37]/30 text-xs font-bold text-[#f4dda6] cursor-pointer"
              >
                عکس دیگر
              </button>
              <button
                type="button"
                onClick={handleConfirmCrop}
                className="flex-1 royal-btn-gold py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                تایید و ذخیره تصویر
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

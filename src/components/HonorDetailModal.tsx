import React from 'react';
import { Award, CheckCircle2, Gift, Lock, X } from 'lucide-react';
import { HonorDefinition } from '../types/shelem';
import { formatCoins, toFa } from '../utils/formatters';

interface HonorDetailModalProps {
  honor: HonorDefinition | null;
  currentValue: number;
  earned: boolean;
  onClose: () => void;
}

export function HonorDetailModal({
  honor,
  currentValue,
  earned,
  onClose,
}: HonorDetailModalProps) {
  if (!honor) return null;

  const pct = Math.min(100, Math.round((Math.min(honor.target, currentValue) / Math.max(1, honor.target)) * 100));

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      dir="rtl"
    >
      <div
        className="w-full max-w-xs rounded-2xl bg-[#0a231c] border border-[#d4af37]/55 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#d4af37]/25">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#f5d87d]">
            <Award className="w-4 h-4" />
            <span>جزئیات افتخار</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg bg-[#051812] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-center">
          <div className="flex justify-center">
            <img
              src={honor.medalImg}
              alt={honor.title}
              className={`w-20 h-20 object-contain ${earned ? 'drop-shadow-[0_0_16px_rgba(255,215,120,0.55)]' : 'opacity-45 grayscale'}`}
            />
          </div>

          <div className="space-y-1">
            <div className="text-base font-black text-[#ffe7b4]">{honor.title}</div>
            <div
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                earned
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                  : 'bg-white/5 border-white/15 text-[#d9c79b]/75'
              }`}
            >
              {earned ? (
                <>
                  <CheckCircle2 className="w-3 h-3" />
                  <span>دریافت شده</span>
                </>
              ) : (
                <>
                  <Lock className="w-3 h-3" />
                  <span>هنوز قفل است</span>
                </>
              )}
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[#f5eedc]/90">{honor.description}</p>

          <div className="rounded-xl bg-[#041812] border border-[#d4af37]/25 p-3 space-y-1.5 text-right">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#d9c79b]/80">{honor.unitLabel}</span>
              <span className="font-extrabold text-[#f5d87d] tabular-nums" dir="ltr">
                {toFa(Math.min(honor.target, currentValue))}/{toFa(honor.target)}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-black/50 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-[#2dd4bf] to-[#f5d87d] transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {honor.rewardCoins && honor.rewardCoins > 0 && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-3 py-2 flex items-center justify-center gap-1.5 text-xs font-extrabold text-[#ffe7b4]">
              <Gift className="w-4 h-4 text-[#f5d87d]" />
              <span>پاداش ویژه: {formatCoins(honor.rewardCoins)} سکه</span>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full royal-btn-gold py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
          >
            متوجه شدم
          </button>
        </div>
      </div>
    </div>
  );
}

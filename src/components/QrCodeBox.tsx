import React, { useEffect, useRef } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  value: string;
  size?: number;
  label?: string;
  className?: string;
}

/**
 * Renders a crisp, offline QR code on a <canvas> with zero external HTTP calls,
 * protecting user privacy and eliminating third-party availability failures.
 */
export function QrCodeBox({ value, size = 148, label, className = '' }: QrCodeBoxProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current || !value) return;
    void QRCode.toCanvas(canvasRef.current, value, {
      width: size,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#06201a',
        light: '#ffffff',
      },
    }).catch(() => {});
  }, [value, size]);

  if (!value) return null;

  return (
    <div className={`inline-flex flex-col items-center gap-1.5 ${className}`}>
      <div
        className="rounded-xl bg-white p-1.5 shadow-md border border-[#d4af37]/30 flex items-center justify-center"
        style={{ width: size + 12, height: size + 12 }}
      >
        <canvas
          ref={canvasRef}
          aria-label={label || 'کد QR آدرس کیف پول'}
          className="block rounded-md"
        />
      </div>
      {label && <span className="text-[10px] text-[#a9c2dc] text-center">{label}</span>}
    </div>
  );
}

import { VipSkinId } from '../types/shelem';

export interface LandmarkPt {
  x: number;
  y: number;
  z?: number;
}

export interface CanvasProjection {
  width: number;
  height: number;
  videoWidth: number;
  videoHeight: number;
  objX: number;
  objY: number;
}

function projectPoint(lm: LandmarkPt, proj: CanvasProjection): { x: number; y: number } {
  const va = proj.videoWidth / proj.videoHeight;
  const ca = proj.width / proj.height;
  let ux = lm.x;
  let uy = lm.y;

  if (va > ca) {
    const visW = ca / va;
    const leftCrop = (proj.objX / 100) * (1 - visW);
    ux = (lm.x - leftCrop) / visW;
  } else if (va < ca) {
    const visH = va / ca;
    const topCrop = (proj.objY / 100) * (1 - visH);
    uy = (lm.y - topCrop) / visH;
  }

  return { x: ux * proj.width, y: uy * proj.height };
}

function pt(landmarks: LandmarkPt[], idx: number, proj: CanvasProjection) {
  return projectPoint(landmarks[idx] || landmarks[0], proj);
}

function midPt(a: { x: number; y: number }, b: { x: number; y: number }) {
  return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function drawSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  alpha = 0.9
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const next = ang + Math.PI / 4;
    if (i === 0) ctx.moveTo(Math.cos(ang) * radius, Math.sin(ang) * radius);
    else ctx.lineTo(Math.cos(ang) * radius, Math.sin(ang) * radius);
    ctx.lineTo(Math.cos(next) * (radius * 0.24), Math.sin(next) * (radius * 0.24));
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderFaceArFilter(
  ctx: CanvasRenderingContext2D,
  skin: VipSkinId,
  landmarks: LandmarkPt[] | null,
  proj: CanvasProjection,
  nowMs: number
): void {
  ctx.clearRect(0, 0, proj.width, proj.height);
  if (!landmarks || landmarks.length < 468 || skin === 'none') return;

  const leftEyeOuter = pt(landmarks, 33, proj);
  const leftEyeInner = pt(landmarks, 133, proj);
  const rightEyeInner = pt(landmarks, 362, proj);
  const rightEyeOuter = pt(landmarks, 263, proj);

  const leftEye = midPt(leftEyeOuter, leftEyeInner);
  const rightEye = midPt(rightEyeInner, rightEyeOuter);
  const eyesCenter = midPt(leftEye, rightEye);
  const eyeDist = Math.max(16, dist(leftEye, rightEye));
  const roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);

  const leftCheekEdge = pt(landmarks, 234, proj);
  const rightCheekEdge = pt(landmarks, 454, proj);
  const noseTip = pt(landmarks, 4, proj);
  const faceWidth = Math.max(eyeDist * 1.6, dist(leftCheekEdge, rightCheekEdge));
  const yawNorm = clamp(
    (noseTip.x - (leftCheekEdge.x + rightCheekEdge.x) * 0.5) / (faceWidth * 0.5),
    -0.55,
    0.55
  );

  // 1) Iconic Pixel Thug Life Sunglasses
  if (skin === 'thug_glasses') {
    const px = Math.max(2.5, eyeDist * 0.068);
    const frameW = px * 26;
    ctx.save();
    ctx.translate(eyesCenter.x, eyesCenter.y);
    ctx.rotate(roll);
    ctx.scale(1 - Math.abs(yawNorm) * 0.22, 1);

    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(-frameW * 0.5, -px * 2.2, frameW, px * 1.3);

    for (const side of [-1, 1]) {
      const cx = side * px * 7.2;
      ctx.fillStyle = '#0a0a0c';
      ctx.fillRect(cx - px * 5.2, -px * 1.2, px * 10.4, px * 2.2);
      ctx.fillRect(cx - px * 4.2, px * 1.0, px * 8.4, px * 1.1);
      ctx.fillRect(cx - px * 3.0, px * 2.1, px * 6.0, px * 1.0);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - px * 3.6, -px * 0.7, px * 1.2, px * 1.2);
      ctx.fillRect(cx - px * 2.2, px * 0.5, px * 1.1, px * 1.1);
      ctx.fillRect(cx - px * 0.8, -px * 0.7, px * 1.1, px * 1.1);
      ctx.fillRect(cx + px * 0.5, px * 0.5, px * 1.0, px * 1.0);
    }

    ctx.fillStyle = '#18181b';
    ctx.fillRect(-frameW * 0.5 - px * 3, -px * 2.2, px * 3, px * 1.1);
    ctx.fillRect(frameW * 0.5, -px * 2.2, px * 3, px * 1.1);
    ctx.restore();
    return;
  }

  // 2) Trendy Pink Heart Sunglasses
  if (skin === 'heart_glasses') {
    const lensS = eyeDist * 0.58;
    const bridgeOffset = eyeDist * 0.5;
    ctx.save();
    ctx.translate(eyesCenter.x, eyesCenter.y);
    ctx.rotate(roll);

    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = Math.max(2, eyeDist * 0.048);
    ctx.beginPath();
    ctx.moveTo(-bridgeOffset * 0.36, -lensS * 0.14);
    ctx.quadraticCurveTo(0, -lensS * 0.28, bridgeOffset * 0.36, -lensS * 0.14);
    ctx.stroke();

    for (const side of [-1, 1]) {
      const lx = side * bridgeOffset;
      ctx.save();
      ctx.translate(lx, -lensS * 0.44);
      ctx.beginPath();
      ctx.moveTo(0, lensS * 0.28);
      ctx.bezierCurveTo(-lensS * 0.72, -lensS * 0.32, -lensS * 1.05, lensS * 0.36, 0, lensS * 0.98);
      ctx.bezierCurveTo(lensS * 1.05, lensS * 0.36, lensS * 0.72, -lensS * 0.32, 0, lensS * 0.28);
      ctx.closePath();

      const hGrad = ctx.createLinearGradient(0, 0, 0, lensS);
      hGrad.addColorStop(0, 'rgba(244, 114, 182, 0.76)');
      hGrad.addColorStop(1, 'rgba(219, 39, 119, 0.65)');
      ctx.fillStyle = hGrad;
      ctx.fill();

      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = Math.max(2, eyeDist * 0.045);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.beginPath();
      ctx.ellipse(-lensS * 0.28, lensS * 0.24, lensS * 0.15, lensS * 0.07, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    drawSparkle(ctx, leftEyeOuter.x - eyeDist * 0.22, leftEyeOuter.y - eyeDist * 0.25, eyeDist * 0.12, '#fff0f6', 0.92);
    return;
  }

  // 3) Royal Aviator Gold Sunglasses
  if (skin === 'gold_shades') {
    const lensW = eyeDist * 0.66;
    const lensH = eyeDist * 0.48;
    const bridgeOffset = eyeDist * 0.48;
    const glintPhase = ((nowMs % 2800) / 2800) * 2 - 0.5;

    ctx.save();
    ctx.translate(eyesCenter.x, eyesCenter.y + eyeDist * 0.04);
    ctx.rotate(roll);

    ctx.strokeStyle = '#f8df8c';
    ctx.lineWidth = Math.max(2, eyeDist * 0.052);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-eyeDist * 0.16, -lensH * 0.34);
    ctx.quadraticCurveTo(0, -lensH * 0.48, eyeDist * 0.16, -lensH * 0.34);
    ctx.moveTo(-eyeDist * 0.13, -lensH * 0.12);
    ctx.quadraticCurveTo(0, -lensH * 0.2, eyeDist * 0.13, -lensH * 0.12);
    ctx.stroke();

    ctx.lineWidth = Math.max(2, eyeDist * 0.055);
    ctx.beginPath();
    ctx.moveTo(-bridgeOffset - lensW * 0.52, -lensH * 0.28);
    ctx.lineTo(-bridgeOffset - lensW * 0.78, -lensH * 0.34);
    ctx.moveTo(bridgeOffset + lensW * 0.52, -lensH * 0.28);
    ctx.lineTo(bridgeOffset + lensW * 0.78, -lensH * 0.34);
    ctx.stroke();

    for (const side of [-1, 1]) {
      const lx = side * bridgeOffset;
      ctx.save();
      ctx.translate(lx, 0);
      ctx.beginPath();
      ctx.moveTo(-lensW * 0.5, -lensH * 0.42);
      ctx.quadraticCurveTo(0, -lensH * 0.54, lensW * 0.5, -lensH * 0.38);
      ctx.bezierCurveTo(lensW * 0.56, lensH * 0.34, lensW * 0.24, lensH * 0.58, 0, lensH * 0.54);
      ctx.bezierCurveTo(-lensW * 0.28, lensH * 0.58, -lensW * 0.56, lensH * 0.3, -lensW * 0.5, -lensH * 0.42);
      ctx.closePath();

      const lensGrad = ctx.createLinearGradient(-lensW * 0.4, -lensH * 0.5, lensW * 0.4, lensH * 0.5);
      lensGrad.addColorStop(0, 'rgba(26, 18, 6, 0.90)');
      lensGrad.addColorStop(0.55, 'rgba(54, 36, 10, 0.84)');
      lensGrad.addColorStop(1, 'rgba(130, 92, 22, 0.82)');
      ctx.fillStyle = lensGrad;
      ctx.fill();

      ctx.save();
      ctx.clip();
      const sweepX = glintPhase * lensW * 1.4;
      ctx.fillStyle = 'rgba(255, 245, 200, 0.28)';
      ctx.beginPath();
      ctx.moveTo(sweepX - lensW * 0.22, -lensH);
      ctx.lineTo(sweepX + lensW * 0.08, -lensH);
      ctx.lineTo(sweepX - lensW * 0.28, lensH);
      ctx.lineTo(sweepX - lensW * 0.58, lensH);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const rimGrad = ctx.createLinearGradient(0, -lensH * 0.5, 0, lensH * 0.55);
      rimGrad.addColorStop(0, '#fff3bf');
      rimGrad.addColorStop(0.5, '#d4af37');
      rimGrad.addColorStop(1, '#8c6114');
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = Math.max(2.2, eyeDist * 0.055);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  // 4) Cyberpunk Visor
  if (skin === 'cyber_visor') {
    const visorW = eyeDist * 2.25;
    const visorH = eyeDist * 0.56;
    const scanPhase = ((nowMs % 1800) / 1800) * visorW - visorW * 0.5;

    ctx.save();
    ctx.translate(eyesCenter.x, eyesCenter.y);
    ctx.rotate(roll);

    ctx.beginPath();
    ctx.moveTo(-visorW * 0.5, -visorH * 0.42);
    ctx.lineTo(visorW * 0.5, -visorH * 0.42);
    ctx.lineTo(visorW * 0.43, visorH * 0.44);
    ctx.lineTo(eyeDist * 0.14, visorH * 0.22);
    ctx.lineTo(0, visorH * 0.42);
    ctx.lineTo(-eyeDist * 0.14, visorH * 0.22);
    ctx.lineTo(-visorW * 0.43, visorH * 0.44);
    ctx.closePath();

    const vGrad = ctx.createLinearGradient(-visorW * 0.5, 0, visorW * 0.5, 0);
    vGrad.addColorStop(0, 'rgba(45, 212, 191, 0.72)');
    vGrad.addColorStop(0.5, 'rgba(14, 165, 233, 0.62)');
    vGrad.addColorStop(1, 'rgba(45, 212, 191, 0.72)');
    ctx.fillStyle = vGrad;
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(220, 255, 250, 0.45)';
    ctx.fillRect(scanPhase - eyeDist * 0.08, -visorH, eyeDist * 0.16, visorH * 2);
    ctx.restore();

    ctx.strokeStyle = '#99f6e4';
    ctx.lineWidth = Math.max(2, eyeDist * 0.045);
    ctx.stroke();
    ctx.restore();
  }
}

import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { VipSkinId } from '../types/shelem';
import { renderFaceArFilter, type LandmarkPt } from './faceArFilters';

type ClassifyRegionFn = (r: number, c: number, s: number, pixels: Uint8Array, ldim: number) => number;
type PicoDetection = [number, number, number, number]; // [row, col, size, score]

interface FramePose {
  zoom: number;
  tx: number;
  ty: number;
  objX: number;
  objY: number;
}

const DEFAULT_LOWER_FRAME: FramePose = {
  zoom: 1.24,
  tx: 0,
  ty: -6.5,
  objX: 50,
  objY: 62,
};

let cascadeClassifierPromise: Promise<ClassifyRegionFn | null> | null = null;
let faceLandmarkerPromise: Promise<FaceLandmarker | null> | null = null;

async function getFaceLandmarker(): Promise<FaceLandmarker | null> {
  if (typeof window === 'undefined') return null;
  if (!faceLandmarkerPromise) {
    faceLandmarkerPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
        try {
          return await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/mediapipe/face_landmarker.task',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numFaces: 1,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        } catch {
          return await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/mediapipe/face_landmarker.task',
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numFaces: 1,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        }
      } catch {
        return null;
      }
    })();
  }
  return faceLandmarkerPromise;
}

function unpackPicoCascade(bytes: Int8Array): ClassifyRegionFn {
  const dview = new DataView(new ArrayBuffer(4));
  let p = 8;

  for (let k = 0; k < 4; k++) dview.setUint8(k, bytes[p + k]);
  const tdepth = dview.getInt32(0, true);
  p += 4;

  for (let k = 0; k < 4; k++) dview.setUint8(k, bytes[p + k]);
  const ntrees = dview.getInt32(0, true);
  p += 4;

  const pow2tdepth = Math.pow(2, tdepth) >> 0;
  const tcodesArr: number[] = [];
  const tpredsArr: number[] = [];
  const threshArr: number[] = [];

  for (let t = 0; t < ntrees; t++) {
    tcodesArr.push(0, 0, 0, 0);
    const codeSpan = 4 * pow2tdepth - 4;
    for (let k = 0; k < codeSpan; k++) {
      tcodesArr.push(bytes[p + k]);
    }
    p += codeSpan;

    for (let i = 0; i < pow2tdepth; i++) {
      for (let k = 0; k < 4; k++) dview.setUint8(k, bytes[p + k]);
      tpredsArr.push(dview.getFloat32(0, true));
      p += 4;
    }

    for (let k = 0; k < 4; k++) dview.setUint8(k, bytes[p + k]);
    threshArr.push(dview.getFloat32(0, true));
    p += 4;
  }

  const tcodes = new Int8Array(tcodesArr);
  const tpreds = new Float32Array(tpredsArr);
  const thresh = new Float32Array(threshArr);

  return function classifyRegion(
    r: number,
    c: number,
    s: number,
    pixels: Uint8Array,
    ldim: number
  ): number {
    const rFixed = 256 * r;
    const cFixed = 256 * c;
    let root = 0;
    let o = 0.0;

    for (let i = 0; i < ntrees; i++) {
      let idx = 1;
      for (let j = 0; j < tdepth; j++) {
        const y1 = (rFixed + tcodes[root + 4 * idx + 0] * s) >> 8;
        const x1 = (cFixed + tcodes[root + 4 * idx + 1] * s) >> 8;
        const y2 = (rFixed + tcodes[root + 4 * idx + 2] * s) >> 8;
        const x2 = (cFixed + tcodes[root + 4 * idx + 3] * s) >> 8;
        const bit = pixels[y1 * ldim + x1] <= pixels[y2 * ldim + x2] ? 1 : 0;
        idx = 2 * idx + bit;
      }
      o += tpreds[pow2tdepth * i + idx - pow2tdepth];
      if (o <= thresh[i]) return -1;
      root += 4 * pow2tdepth;
    }
    return o - thresh[ntrees - 1];
  };
}

function runPicoCascade(
  pixels: Uint8Array,
  nrows: number,
  ncols: number,
  classify: ClassifyRegionFn
): PicoDetection[] {
  const shiftfactor = 0.09;
  const scalefactor = 1.12;
  const minDim = Math.min(nrows, ncols);
  const minsize = Math.max(16, Math.round(minDim * 0.13));
  const maxsize = Math.round(minDim * 0.94);

  let scale = minsize;
  const detections: PicoDetection[] = [];

  while (scale <= maxsize) {
    const step = Math.max(shiftfactor * scale, 1) >> 0;
    const offset = (scale / 2 + 1) >> 0;
    for (let r = offset; r <= nrows - offset; r += step) {
      for (let c = offset; c <= ncols - offset; c += step) {
        const q = classify(r, c, scale, pixels, ncols);
        if (q > 0.0) detections.push([r, c, scale, q]);
      }
    }
    scale *= scalefactor;
  }
  return detections;
}

function clusterPicoDetections(dets: PicoDetection[], iouThreshold: number): PicoDetection[] {
  const sorted = [...dets].sort((a, b) => b[3] - a[3]);
  const assigned = new Uint8Array(sorted.length);
  const clusters: PicoDetection[] = [];

  const iou = (d1: PicoDetection, d2: PicoDetection) => {
    const [r1, c1, s1] = d1;
    const [r2, c2, s2] = d2;
    const overR = Math.max(0, Math.min(r1 + s1 / 2, r2 + s2 / 2) - Math.max(r1 - s1 / 2, r2 - s2 / 2));
    const overC = Math.max(0, Math.min(c1 + s1 / 2, c2 + s2 / 2) - Math.max(c1 - s1 / 2, c2 - s2 / 2));
    const denom = s1 * s1 + s2 * s2 - overR * overC;
    return denom > 0 ? (overR * overC) / denom : 0;
  };

  for (let i = 0; i < sorted.length; i++) {
    if (assigned[i]) continue;
    let r = 0;
    let c = 0;
    let s = 0;
    let q = 0;
    let n = 0;
    for (let j = i; j < sorted.length; j++) {
      if (!assigned[j] && iou(sorted[i], sorted[j]) > iouThreshold) {
        assigned[j] = 1;
        r += sorted[j][0];
        c += sorted[j][1];
        s += sorted[j][2];
        q += sorted[j][3];
        n += 1;
      }
    }
    if (n > 0) clusters.push([r / n, c / n, s / n, q]);
  }
  return clusters;
}

function detectSkinHeadCentroid(
  rgba: Uint8ClampedArray,
  prevGray: Uint8Array | null,
  gray: Uint8Array,
  w: number,
  h: number
): { cx: number; cy: number; sizeRel: number } | null {
  const rowCount = new Float32Array(h);
  const rowSumX = new Float32Array(h);
  const rowMinX = new Int16Array(h).fill(w);
  const rowMaxX = new Int16Array(h).fill(-1);
  let totalSkin = 0;

  for (let y = 0; y < h; y++) {
    let rCnt = 0;
    let rSumX = 0;
    let rMinX = w;
    let rMaxX = -1;
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const idx = p * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];

      const yVal = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      const isSkin =
        yVal > 35 &&
        cb >= 74 &&
        cb <= 132 &&
        cr >= 130 &&
        cr <= 178 &&
        r > b + 6 &&
        r >= g - 4;

      if (!isSkin) continue;
      totalSkin++;

      const motion = prevGray ? Math.abs(gray[p] - prevGray[p]) : 10;
      const weight = motion > 8 ? 1.8 : 1.0;

      rCnt += weight;
      rSumX += x * weight;
      if (x < rMinX) rMinX = x;
      if (x > rMaxX) rMaxX = x;
    }
    rowCount[y] = rCnt;
    rowSumX[y] = rSumX;
    rowMinX[y] = rMinX;
    rowMaxX[y] = rMaxX;
  }

  const areaFrac = totalSkin / (w * h);
  if (areaFrac < 0.012 || areaFrac > 0.62) return null;

  // Locate strongest compact head-sized vertical band so torso/arms never pull pan off the face
  const minDim = Math.min(w, h);
  const winH = clamp(Math.round(minDim * 0.46), 18, h);
  let bestScore = -1;
  let bestStartY = 0;

  let curSum = 0;
  for (let y = 0; y < h; y++) {
    curSum += rowCount[y];
    if (y >= winH) curSum -= rowCount[y - winH];
    if (y >= winH - 1) {
      const y0 = y - winH + 1;
      // Gentle upper tie-breaker prefers face over lower neck/chest if density is similar
      const topBias = 1.0 - (y0 / Math.max(1, h)) * 0.14;
      const score = curSum * topBias;
      if (score > bestScore) {
        bestScore = score;
        bestStartY = y0;
      }
    }
  }

  if (bestScore <= 0) return null;

  const bestEndY = Math.min(h - 1, bestStartY + winH - 1);
  let sumX = 0;
  let sumY = 0;
  let sumW = 0;
  let minX = w;
  let maxX = 0;
  let minY = bestEndY;
  let maxY = bestStartY;

  for (let y = bestStartY; y <= bestEndY; y++) {
    const cnt = rowCount[y];
    if (cnt <= 0) continue;
    sumX += rowSumX[y];
    sumY += y * cnt;
    sumW += cnt;
    if (rowMinX[y] < minX) minX = rowMinX[y];
    if (rowMaxX[y] > maxX) maxX = rowMaxX[y];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  if (sumW <= 0) return null;

  const spanX = Math.max(0, maxX - minX) / w;
  const spanY = Math.max(0, maxY - minY) / h;
  const cx = clamp(sumX / sumW / w, 0.06, 0.94);
  const cy = clamp(sumY / sumW / h - spanY * 0.06, 0.06, 0.94);
  const sizeRel = clamp(Math.max(spanX * (w / minDim), spanY * 0.85 * (h / minDim)), 0.24, 0.65);
  return { cx, cy, sizeRel };
}

async function loadFaceClassifier(): Promise<ClassifyRegionFn | null> {
  if (!cascadeClassifierPromise) {
    cascadeClassifierPromise = fetch('/models/facefinder.bin')
      .then((res) => {
        if (!res.ok) throw new Error('facefinder_load_failed');
        return res.arrayBuffer();
      })
      .then((buf) => unpackPicoCascade(new Int8Array(buf)))
      .catch(() => null);
  }
  return cascadeClassifierPromise;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function useFaceFramedVideo(
  videoRef: RefObject<HTMLVideoElement | null>,
  active: boolean,
  arCanvasRef?: RefObject<HTMLCanvasElement | null>,
  activeSkin: VipSkinId = 'none'
): { transform: string; objectPosition: string; faceDetected: boolean } {
  const [frame, setFrame] = useState<FramePose>(DEFAULT_LOWER_FRAME);
  const [faceDetected, setFaceDetected] = useState(false);

  useEffect(() => {
    if (!active) {
      setFrame(DEFAULT_LOWER_FRAME);
      setFaceDetected(false);
      const c = arCanvasRef?.current;
      if (c) c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
      return;
    }

    let cancelled = false;
    let classifier: ClassifyRegionFn | null = null;
    let landmarker: FaceLandmarker | null = null;
    let lastVideoTime = -1;

    const scratchCanvas = document.createElement('canvas');
    const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
    const memorySlots: PicoDetection[][] = [[], [], [], [], []];
    let memoryCursor = 0;
    let prevGray: Uint8Array | null = null;
    let lastValidAt = 0;
    let smoothed: FramePose = { ...DEFAULT_LOWER_FRAME };
    let lastPoseStateAt = 0;
    let cachedLandmarks: LandmarkPt[] | null = null;
    let lastTickAt = 0;
    let rafId = 0;

    void getFaceLandmarker().then((lm) => {
      if (!cancelled) landmarker = lm;
    });
    void loadFaceClassifier().then((fn) => {
      if (!cancelled) classifier = fn;
    });

    const stepLoop = (nowPerf: number) => {
      if (cancelled) return;
      rafId = window.requestAnimationFrame(stepLoop);

      const minIntervalMs = activeSkin !== 'none' ? 28 : 48;
      if (nowPerf - lastTickAt < minIntervalMs) return;
      lastTickAt = nowPerf;

      const vid = videoRef.current;
      if (!vid || vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) return;

      const vw = vid.videoWidth;
      const vh = vid.videoHeight;
      let rawCenterX: number | null = null;
      let rawCenterY: number | null = null;
      let rawSizeRel = 0.38;

      // 1) MediaPipe 478-point Face Landmarker (highest precision + enables AR glasses/makeup)
      if (landmarker) {
        if (vid.currentTime !== lastVideoTime) {
          lastVideoTime = vid.currentTime;
          try {
            const res = landmarker.detectForVideo(vid, nowPerf);
            if (res.faceLandmarks && res.faceLandmarks.length > 0) {
              cachedLandmarks = res.faceLandmarks[0];
            } else {
              cachedLandmarks = null;
            }
          } catch {
            cachedLandmarks = null;
          }
        }
        if (cachedLandmarks && cachedLandmarks.length >= 468) {
          let minX = 1;
          let maxX = 0;
          let minY = 1;
          let maxY = 0;
          for (const lm of cachedLandmarks) {
            if (lm.x < minX) minX = lm.x;
            if (lm.x > maxX) maxX = lm.x;
            if (lm.y < minY) minY = lm.y;
            if (lm.y > maxY) maxY = lm.y;
          }
          rawCenterX = (minX + maxX) * 0.5;
          rawCenterY = minY + (maxY - minY) * 0.45;
          rawSizeRel = Math.max((maxX - minX) * (vw / Math.min(vw, vh)), (maxY - minY) * (vh / Math.min(vw, vh)));
        }
      }

      // 2) Instant Pico cascade + Skin/Motion fallback while MediaPipe loads or on heavy angles
      if (rawCenterX === null && scratchCtx) {
        const w = 176;
        const h = Math.max(96, Math.round((176 * vh) / vw));
        if (scratchCanvas.width !== w || scratchCanvas.height !== h) {
          scratchCanvas.width = w;
          scratchCanvas.height = h;
          prevGray = null;
        }
        scratchCtx.drawImage(vid, 0, 0, w, h);
        const rgba = scratchCtx.getImageData(0, 0, w, h).data;
        const gray = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) {
          const idx = i * 4;
          gray[i] = (rgba[idx] * 77 + rgba[idx + 1] * 150 + rgba[idx + 2] * 29) >> 8;
        }

        if (classifier) {
          const rawDets = runPicoCascade(gray, h, w, classifier);
          const clusters = clusterPicoDetections(rawDets, 0.25);

          if (clusters.length > 0 && clusters[0][3] >= 1.2) {
            const [r, c, s] = clusters[0];
            rawCenterX = c / w;
            rawCenterY = clamp((r - s * 0.04) / h, 0.06, 0.94);
            rawSizeRel = s / Math.min(w, h);
          }
        }

        if (rawCenterX === null) {
          const skinHead = detectSkinHeadCentroid(rgba, prevGray, gray, w, h);
          if (skinHead) {
            rawCenterX = skinHead.cx;
            rawCenterY = skinHead.cy;
            rawSizeRel = skinHead.sizeRel;
          }
        }

        prevGray = gray;
      }

      // 3) Compute zero-lag smoothed camera pose
      const now = Date.now();
      let target: FramePose = { ...DEFAULT_LOWER_FRAME };
      let shouldUpdatePose = true;
      const wasValid = now - lastValidAt < 2000 && lastValidAt > 0;

      if (rawCenterX !== null && rawCenterY !== null) {
        lastValidAt = now;
        setFaceDetected(true);

        const cw = vid.clientWidth || 1;
        const ch = vid.clientHeight || 1;
        const va = vw / vh;
        const ca = cw / ch;

        let objX = 50;
        let objY = 50;
        let ux = rawCenterX;
        let uy = rawCenterY;

        if (va > ca) {
          const visW = ca / va;
          const normObjX = clamp((rawCenterX - visW / 2) / Math.max(0.001, 1 - visW), 0, 1);
          objX = normObjX * 100;
          const leftCrop = normObjX * (1 - visW);
          ux = (rawCenterX - leftCrop) / visW;
        } else if (va < ca) {
          const visH = va / ca;
          const normObjY = clamp((rawCenterY - visH / 2) / Math.max(0.001, 1 - visH), 0, 1);
          objY = normObjY * 100;
          const topCrop = normObjY * (1 - visH);
          uy = (rawCenterY - topCrop) / visH;
        }

        const desiredZoom = clamp(0.46 / Math.max(0.18, rawSizeRel), 1.15, 1.85);
        const neededPan = clamp(Math.max(Math.abs(0.5 - ux), Math.abs(0.5 - uy)), 0, 0.31);
        const minPanZoom = neededPan > 0.01 ? 1 / Math.max(0.36, 1 - 2 * neededPan) : 1.15;
        const maxZoomAllowed = rawSizeRel > 0.55 ? 1.55 : 2.25;
        const targetZoom = clamp(Math.max(desiredZoom, minPanZoom), 1.15, maxZoomAllowed);

        const maxShiftPct = ((targetZoom - 1) / (2 * targetZoom)) * 100;
        const txPct = clamp((0.5 - ux) * 100, -maxShiftPct, maxShiftPct);
        const tyPct = clamp((0.5 - uy) * 100, -maxShiftPct, maxShiftPct);

        target = { zoom: targetZoom, tx: txPct, ty: tyPct, objX, objY };
      } else if (now - lastValidAt < 2000) {
        shouldUpdatePose = false;
      } else {
        setFaceDetected(false);
      }

      if (shouldUpdatePose) {
        const jumpDelta = Math.max(
          Math.abs(target.objX - smoothed.objX),
          Math.abs(target.objY - smoothed.objY),
          Math.abs(target.tx - smoothed.tx),
          Math.abs(target.ty - smoothed.ty)
        );
        const alpha = !wasValid || jumpDelta > 8 ? 1.0 : 0.78;
        smoothed = {
          zoom: smoothed.zoom + (target.zoom - smoothed.zoom) * alpha,
          tx: smoothed.tx + (target.tx - smoothed.tx) * alpha,
          ty: smoothed.ty + (target.ty - smoothed.ty) * alpha,
          objX: smoothed.objX + (target.objX - smoothed.objX) * alpha,
          objY: smoothed.objY + (target.objY - smoothed.objY) * alpha,
        };
        if (alpha === 1.0 || now - lastPoseStateAt >= 50) {
          lastPoseStateAt = now;
          setFrame({ ...smoothed });
        }
      }

      // 4) Render AR Instagram filter directly onto overlay canvas locked to video projection
      const arCanvas = arCanvasRef?.current;
      if (arCanvas) {
        const boxW = Math.max(180, Math.round((vid.clientWidth || 180) * 2));
        const boxH = Math.max(180, Math.round((vid.clientHeight || 180) * 2));
        if (arCanvas.width !== boxW || arCanvas.height !== boxH) {
          arCanvas.width = boxW;
          arCanvas.height = boxH;
        }
        const arCtx = arCanvas.getContext('2d');
        if (arCtx) {
          renderFaceArFilter(
            arCtx,
            activeSkin,
            cachedLandmarks,
            {
              width: boxW,
              height: boxH,
              videoWidth: vw,
              videoHeight: vh,
              objX: smoothed.objX,
              objY: smoothed.objY,
            },
            now
          );
        }
      }
    };

    rafId = window.requestAnimationFrame(stepLoop);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [active, activeSkin, arCanvasRef, videoRef]);

  const transform = `scaleX(-1) scale(${frame.zoom.toFixed(3)}) translate(${frame.tx.toFixed(
    2
  )}%, ${frame.ty.toFixed(2)}%)`;
  const objectPosition = `${frame.objX.toFixed(1)}% ${frame.objY.toFixed(1)}%`;

  return { transform, objectPosition, faceDetected };
}

/**
 * Composites raw webcam video into a smoothed, face-focused square canvas stream
 * with the active AR eyewear filter baked directly into the video frames.
 * Using the returned `compositedStream` as the WebRTC `localStream` guarantees
 * that partner and opponents see the exact same face crop and AR skin remotely.
 */
export function useCompositedFaceStream(
  rawStream: MediaStream | null,
  camEnabled: boolean,
  activeSkin: VipSkinId = 'none'
): { compositedStream: MediaStream | null; faceDetected: boolean } {
  const [compositedStream, setCompositedStream] = useState<MediaStream | null>(null);
  const [faceDetected, setFaceDetected] = useState(false);

  const activeSkinRef = useRef<VipSkinId>(activeSkin);
  activeSkinRef.current = activeSkin;
  const camEnabledRef = useRef<boolean>(camEnabled);
  camEnabledRef.current = camEnabled;

  const videoTrackKey =
    rawStream
      ?.getVideoTracks()
      .filter((t) => t.readyState === 'live')
      .map((t) => t.id)
      .join(',') || '';
  const audioTrackKey =
    rawStream
      ?.getAudioTracks()
      .filter((t) => t.readyState === 'live')
      .map((t) => t.id)
      .join(',') || '';

  useEffect(() => {
    if (!rawStream) {
      setCompositedStream(null);
      setFaceDetected(false);
      return;
    }

    const liveVideoTracks = rawStream.getVideoTracks().filter((t) => t.readyState === 'live');
    const liveAudioTracks = rawStream.getAudioTracks().filter((t) => t.readyState === 'live');

    if (liveVideoTracks.length === 0 || !camEnabled) {
      setFaceDetected(false);
      if (liveAudioTracks.length > 0) {
        setCompositedStream(new MediaStream(liveAudioTracks));
      } else {
        setCompositedStream(null);
      }
      return;
    }

    if (typeof document === 'undefined') {
      setCompositedStream(rawStream);
      return;
    }

    const OUT_SIZE = 160;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = OUT_SIZE;
    outCanvas.height = OUT_SIZE;
    const outCtx = outCanvas.getContext('2d');

    if (!outCtx || typeof outCanvas.captureStream !== 'function') {
      setCompositedStream(rawStream);
      return;
    }

    const arScratchCanvas = document.createElement('canvas');
    arScratchCanvas.width = OUT_SIZE;
    arScratchCanvas.height = OUT_SIZE;
    const arScratchCtx = arScratchCanvas.getContext('2d');

    const hiddenVid = document.createElement('video');
    hiddenVid.muted = true;
    hiddenVid.playsInline = true;
    hiddenVid.autoplay = true;
    hiddenVid.srcObject = new MediaStream(liveVideoTracks);
    void hiddenVid.play().catch(() => {});

    const capturedStream = outCanvas.captureStream(10);
    const outStream = new MediaStream([
      ...capturedStream.getVideoTracks(),
      ...liveAudioTracks,
    ]);
    setCompositedStream(outStream);

    let cancelled = false;
    let classifier: ClassifyRegionFn | null = null;
    let landmarker: FaceLandmarker | null = null;
    let lastVideoTime = -1;

    const scratchCanvas = document.createElement('canvas');
    const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
    const memorySlots: PicoDetection[][] = [[], [], [], [], []];
    let memoryCursor = 0;
    let prevGray: Uint8Array | null = null;
    let cachedLandmarks: LandmarkPt[] | null = null;
    let lastValidAt = 0;
    let lastDrawAt = 0;
    let lastDetectAt = 0;
    let rafId = 0;

    let cropX = 0;
    let cropY = 0;
    let cropSize = 0;
    let cropInitialized = false;
    let smoothEyeCx = 0.5;
    let smoothEyeCy = 0.42;
    let smoothEyeDistNorm = 0.22;
    let hasFaceLock = false;

    void getFaceLandmarker().then((lm) => {
      if (!cancelled) landmarker = lm;
    });
    void loadFaceClassifier().then((fn) => {
      if (!cancelled) classifier = fn;
    });

    const stepLoop = (nowPerf: number) => {
      if (cancelled) return;
      rafId = window.requestAnimationFrame(stepLoop);

      if (hiddenVid.readyState < 2 || hiddenVid.videoWidth <= 0 || hiddenVid.videoHeight <= 0) {
        return;
      }

      const vw = hiddenVid.videoWidth;
      const vh = hiddenVid.videoHeight;
      const minDim = Math.min(vw, vh);

      if (!cropInitialized) {
        cropSize = minDim * 0.86;
        cropX = (vw - cropSize) * 0.5;
        cropY = clamp(vh * 0.5 - cropSize * 0.5, 0, Math.max(0, vh - cropSize));
        cropInitialized = true;
      }

      const skin = activeSkinRef.current;
      // Track continuously (~24Hz) independently of the 10fps outgoing frame emitter so panning has zero lag
      const detectIntervalMs = skin !== 'none' ? 32 : 42;
      let rawCenterX: number | null = null;
      let rawCenterY: number | null = null;
      let rawSizeRel = 0.38;

      if (nowPerf - lastDetectAt >= detectIntervalMs) {
        lastDetectAt = nowPerf;

        if (landmarker) {
          if (hiddenVid.currentTime !== lastVideoTime) {
            lastVideoTime = hiddenVid.currentTime;
            try {
              const res = landmarker.detectForVideo(hiddenVid, nowPerf);
              cachedLandmarks =
                res.faceLandmarks && res.faceLandmarks.length > 0
                  ? res.faceLandmarks[0]
                  : null;
            } catch {
              cachedLandmarks = null;
            }
          }
          if (cachedLandmarks && cachedLandmarks.length >= 468) {
            let minX = 1;
            let maxX = 0;
            let minY = 1;
            let maxY = 0;
            for (const lm of cachedLandmarks) {
              if (lm.x < minX) minX = lm.x;
              if (lm.x > maxX) maxX = lm.x;
              if (lm.y < minY) minY = lm.y;
              if (lm.y > maxY) maxY = lm.y;
            }
            rawCenterX = (minX + maxX) * 0.5;
            rawCenterY = minY + (maxY - minY) * 0.45;
            rawSizeRel = Math.max(
              (maxX - minX) * (vw / minDim),
              (maxY - minY) * (vh / minDim)
            );
          }
        }

        if (rawCenterX === null && scratchCtx) {
          const w = 176;
          const h = Math.max(96, Math.round((176 * vh) / vw));
          if (scratchCanvas.width !== w || scratchCanvas.height !== h) {
            scratchCanvas.width = w;
            scratchCanvas.height = h;
            prevGray = null;
          }
          scratchCtx.drawImage(hiddenVid, 0, 0, w, h);
          const rgba = scratchCtx.getImageData(0, 0, w, h).data;
          const gray = new Uint8Array(w * h);
          for (let i = 0; i < w * h; i++) {
            const idx = i * 4;
            gray[i] = (rgba[idx] * 77 + rgba[idx + 1] * 150 + rgba[idx + 2] * 29) >> 8;
          }

          if (classifier) {
            const rawDets = runPicoCascade(gray, h, w, classifier);
            const clusters = clusterPicoDetections(rawDets, 0.25);
            if (clusters.length > 0 && clusters[0][3] >= 1.2) {
              const [r, c, s] = clusters[0];
              rawCenterX = c / w;
              rawCenterY = clamp((r - s * 0.04) / h, 0.06, 0.94);
              rawSizeRel = s / Math.min(w, h);
            }
          }

          if (rawCenterX === null) {
            const skinHead = detectSkinHeadCentroid(rgba, prevGray, gray, w, h);
            if (skinHead) {
              rawCenterX = skinHead.cx;
              rawCenterY = skinHead.cy;
              rawSizeRel = skinHead.sizeRel;
            }
          }
          prevGray = gray;
        }

        const now = Date.now();
        let targetSize = minDim * 0.86;
        let targetX = (vw - targetSize) * 0.5;
        let targetY = clamp(vh * 0.5 - targetSize * 0.5, 0, Math.max(0, vh - targetSize));
        let shouldEase = true;
        const wasLocked = hasFaceLock;

        if (rawCenterX !== null && rawCenterY !== null) {
          lastValidAt = now;
          hasFaceLock = true;
          setFaceDetected(true);
          const estEyeCx = rawCenterX;
          const estEyeCy = clamp(rawCenterY - rawSizeRel * 0.11, 0.06, 0.88);
          const estEyeDist = clamp(rawSizeRel * 0.39, 0.1, 0.38);

          const faceBoxPx = Math.max(minDim * 0.18, rawSizeRel * minDim);
          targetSize = clamp(faceBoxPx * 2.05, minDim * 0.48, minDim * 0.95);
          targetX = clamp(rawCenterX * vw - targetSize * 0.5, 0, Math.max(0, vw - targetSize));
          targetY = clamp(rawCenterY * vh - targetSize * 0.47, 0, Math.max(0, vh - targetSize));

          const jump = Math.max(
            Math.abs(targetX - cropX),
            Math.abs(targetY - cropY),
            Math.abs(targetSize - cropSize)
          );
          if (!wasLocked || jump > minDim * 0.055) {
            // Instant snap on first lock or head move across top/mid/bottom
            cropSize = targetSize;
            cropX = targetX;
            cropY = targetY;
            smoothEyeCx = estEyeCx;
            smoothEyeCy = estEyeCy;
            smoothEyeDistNorm = estEyeDist;
            shouldEase = false;
          } else {
            const eyeAlpha = 0.78;
            smoothEyeCx += (estEyeCx - smoothEyeCx) * eyeAlpha;
            smoothEyeCy += (estEyeCy - smoothEyeCy) * eyeAlpha;
            smoothEyeDistNorm += (estEyeDist - smoothEyeDistNorm) * eyeAlpha;
          }
        } else if (now - lastValidAt < 2000) {
          shouldEase = false;
        } else {
          hasFaceLock = false;
          setFaceDetected(false);
        }

        if (shouldEase) {
          const delta = Math.max(
            Math.abs(targetX - cropX),
            Math.abs(targetY - cropY),
            Math.abs(targetSize - cropSize)
          );
          if (delta > minDim * 0.012) {
            const alpha = 0.78;
            cropSize += (targetSize - cropSize) * alpha;
            cropX += (targetX - cropX) * alpha;
            cropY += (targetY - cropY) * alpha;
          }
        }
      }

      // Emit outgoing composited stream frame at max 10 FPS (~95ms interval); frame 0 draws immediately
      if (lastDrawAt !== 0 && nowPerf - lastDrawAt < 95) return;
      lastDrawAt = nowPerf;

      // Clamp active crop cleanly inside source video bounds
      const safeSize = Math.max(16, Math.min(minDim, cropSize));
      const safeX = clamp(cropX, 0, Math.max(0, vw - safeSize));
      const safeY = clamp(cropY, 0, Math.max(0, vh - safeSize));

      // Draw un-mirrored face-focused square portrait onto compositor canvas
      // (so remote peers see normal orientation while local preview mirrors via CSS)
      outCtx.save();
      outCtx.clearRect(0, 0, OUT_SIZE, OUT_SIZE);
      if (camEnabledRef.current) {
        outCtx.drawImage(hiddenVid, safeX, safeY, safeSize, safeSize, 0, 0, OUT_SIZE, OUT_SIZE);
      }
      outCtx.restore();

      // Draw AR eyewear filter locked to the cropped face (MediaPipe landmarks or fallback pose)
      if (camEnabledRef.current && skin !== 'none' && arScratchCtx) {
        let mappedLandmarks: LandmarkPt[] | null = null;
        if (cachedLandmarks && cachedLandmarks.length >= 468) {
          mappedLandmarks = cachedLandmarks.map((lm) => ({
            x: (lm.x * vw - safeX) / safeSize,
            y: (lm.y * vh - safeY) / safeSize,
            z: lm.z,
          }));
        } else if (hasFaceLock) {
          const ecx = (smoothEyeCx * vw - safeX) / safeSize;
          const ecy = (smoothEyeCy * vh - safeY) / safeSize;
          const ed = (smoothEyeDistNorm * minDim) / safeSize;
          const pts: LandmarkPt[] = new Array(468).fill(null).map(() => ({ x: ecx, y: ecy, z: 0 }));
          pts[33] = { x: ecx - ed * 0.65, y: ecy, z: 0 };
          pts[133] = { x: ecx - ed * 0.35, y: ecy, z: 0 };
          pts[362] = { x: ecx + ed * 0.35, y: ecy, z: 0 };
          pts[263] = { x: ecx + ed * 0.65, y: ecy, z: 0 };
          pts[234] = { x: ecx - ed * 1.15, y: ecy + ed * 0.25, z: 0 };
          pts[454] = { x: ecx + ed * 1.15, y: ecy + ed * 0.25, z: 0 };
          pts[4] = { x: ecx, y: ecy + ed * 0.45, z: 0 };
          mappedLandmarks = pts;
        }
        if (mappedLandmarks) {
          renderFaceArFilter(
            arScratchCtx,
            skin,
            mappedLandmarks,
            {
              width: OUT_SIZE,
              height: OUT_SIZE,
              videoWidth: OUT_SIZE,
              videoHeight: OUT_SIZE,
              objX: 50,
              objY: 50,
            },
            Date.now()
          );
          outCtx.drawImage(arScratchCanvas, 0, 0);
        }
      }
    };

    rafId = window.requestAnimationFrame(stepLoop);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      hiddenVid.srcObject = null;
      capturedStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawStream, camEnabled, videoTrackKey, audioTrackKey]);

  return { compositedStream, faceDetected };
}


'use client';

const processedFrameCache = new Map<string, string>();
const inFlightFrameCache = new Map<string, Promise<string>>();

function isNearWhitePixel(r: number, g: number, b: number): boolean {
  const minC = Math.min(r, g, b);
  const maxC = Math.max(r, g, b);
  return minC >= 242 && maxC - minC <= 14;
}

export interface UniformFrameResult {
  url: string;
  borderPx: number;
}

const uniformFrameCache = new Map<string, UniformFrameResult>();
const inFlightUniformFrameCache = new Map<string, Promise<UniformFrameResult>>();

function knockoutWhiteFrameToCanvas(
  img: HTMLImageElement,
  maxDim = 2200
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;
  if (!origW || !origH) return null;

  const scaleRatio = Math.min(1, maxDim / Math.max(origW, origH));
  const w = Math.max(1, Math.round(origW * scaleRatio));
  const h = Math.max(1, Math.round(origH * scaleRatio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  const seeds: Array<[number, number]> = [];
  const centerFracs = [0.35, 0.42, 0.5, 0.58, 0.65];
  for (const fx of centerFracs) {
    for (const fy of centerFracs) {
      seeds.push([Math.round(w * fx), Math.round(h * fy)]);
    }
  }
  seeds.push([0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]);

  // Add pure-white exterior midpoint edge seeds so pockets beside protruding knots are cleared safely
  const edgeSeedCandidates: Array<[number, number]> = [
    [Math.round(w * 0.25), 0],
    [Math.round(w * 0.5), 0],
    [Math.round(w * 0.75), 0],
    [Math.round(w * 0.25), h - 1],
    [Math.round(w * 0.5), h - 1],
    [Math.round(w * 0.75), h - 1],
    [0, Math.round(h * 0.5)],
    [w - 1, Math.round(h * 0.5)],
  ];
  for (const [ex, ey] of edgeSeedCandidates) {
    const idx = (ey * w + ex) * 4;
    const a = data[idx + 3];
    const minC = Math.min(data[idx], data[idx + 1], data[idx + 2]);
    const maxC = Math.max(data[idx], data[idx + 1], data[idx + 2]);
    if (a <= 15 || (minC >= 248 && maxC - minC <= 8)) {
      seeds.push([ex, ey]);
    }
  }

  let hasOpaqueWhiteSeed = false;
  for (const [sx, sy] of seeds) {
    const idx = (sy * w + sx) * 4;
    const a = data[idx + 3];
    if (a > 20 && isNearWhitePixel(data[idx], data[idx + 1], data[idx + 2])) {
      hasOpaqueWhiteSeed = true;
      break;
    }
  }

  if (!hasOpaqueWhiteSeed) {
    return { canvas, ctx, w, h };
  }

  const total = w * h;
  const visited = new Uint8Array(total);
  const cleared = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x: number, y: number) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const pos = y * w + x;
    if (visited[pos]) return;
    const idx = pos * 4;
    const a = data[idx + 3];
    if (a <= 15 || isNearWhitePixel(data[idx], data[idx + 1], data[idx + 2])) {
      visited[pos] = 1;
      queue[tail++] = pos;
    }
  };

  for (const [sx, sy] of seeds) {
    tryEnqueue(sx, sy);
  }

  while (head < tail) {
    const pos = queue[head++];
    const idx = pos * 4;
    data[idx + 3] = 0;
    cleared[pos] = 1;

    const x = pos % w;
    const y = (pos - x) / w;

    if (x > 0) tryEnqueue(x - 1, y);
    if (x + 1 < w) tryEnqueue(x + 1, y);
    if (y > 0) tryEnqueue(x, y - 1);
    if (y + 1 < h) tryEnqueue(x, y + 1);
  }

  for (let pos = 0; pos < total; pos++) {
    if (cleared[pos]) continue;
    const idx = pos * 4;
    if (data[idx + 3] <= 15) continue;

    const x = pos % w;
    const y = (pos - x) / w;
    const touchesCleared =
      (x > 0 && cleared[pos - 1]) ||
      (x + 1 < w && cleared[pos + 1]) ||
      (y > 0 && cleared[pos - w]) ||
      (y + 1 < h && cleared[pos + w]);

    if (!touchesCleared) continue;

    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    if (minC >= 200 && maxC - minC <= 32) {
      const alphaFactor = Math.max(0, Math.min(1, (240 - minC) / 40));
      data[idx + 3] = Math.round(data[idx + 3] * alphaFactor);
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return { canvas, ctx, w, h };
}

/**
 * Converts the central white area (and any outer white margin connected to corners)
 * of an imported or base certificate frame image into true transparent alpha (0),
 * preserving dark/colored frame ornaments so watermarks behind the frame remain visible
 * in both live preview and PDF/image export (html2canvas).
 */
export function makeFrameCenterTransparent(src: string): Promise<string> {
  if (!src || typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(src);
  }

  const cached = processedFrameCache.get(src);
  if (cached) return Promise.resolve(cached);

  const inFlight = inFlightFrameCache.get(src);
  if (inFlight) return inFlight;

  const task = new Promise<string>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const knocked = knockoutWhiteFrameToCanvas(img, 2200);
        if (!knocked) {
          resolve(src);
          return;
        }
        const resultUrl = knocked.canvas.toDataURL('image/png');
        processedFrameCache.set(src, resultUrl);
        resolve(resultUrl);
      } catch {
        resolve(src);
      }
    };

    img.onerror = () => resolve(src);
    img.src = src;
  }).finally(() => {
    inFlightFrameCache.delete(src);
  });

  inFlightFrameCache.set(src, task);
  return task;
}

export function getCachedTransparentFrameSrc(src: string): string | undefined {
  return processedFrameCache.get(src);
}

function medianNumber(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

function getUniformFrameCacheKey(src: string, targetBoxW: number, targetBoxH: number): string {
  return `v4::${src}::${Math.round(targetBoxW)}x${Math.round(targetBoxH)}`;
}

export function getCachedUniformFrame(
  src: string,
  targetBoxW: number,
  targetBoxH: number
): UniformFrameResult | undefined {
  if (!src) return undefined;
  return uniformFrameCache.get(getUniformFrameCacheKey(src, targetBoxW, targetBoxH));
}

interface DetectedCenterOrnament {
  minX: number;
  maxX: number;
  cleanLeftEndX: number;
  cleanRightStartX: number;
  inwardDepth: number;
  outwardOverhang: number;
}

/**
 * Rebuilds any rectangular frame asset (PNG, JPEG, or SVG data URL) onto an exact
 * 2x-resolution target box using 9-slice reconstruction so that:
 * - Outer whitespace is trimmed cleanly (margins are controlled solely by CSS inset)
 * - Straight borders are measured per-side (ignoring protruding center knots) so all 4
 *   straight borders (top, bottom, left, right) have IDENTICAL thickness and alignment
 * - All 4 corner ornaments keep 1:1 unstretched proportions
 * - Optional protruding center ornaments (like the bottom nautical knot) render 1:1 on top
 *   of a continuous straight border, preventing white notches or bottom clipping/distortion
 * - Works reliably in live preview, print iframe, and html2canvas PDF export
 */
export function buildUniformFrameDataUrl(
  src: string,
  targetBoxW: number,
  targetBoxH: number
): Promise<UniformFrameResult> {
  const safeW = Math.max(100, Math.round(targetBoxW));
  const safeH = Math.max(100, Math.round(targetBoxH));
  const fallbackBorder = Math.max(16, Math.round(Math.min(safeW, safeH) * 0.06));

  if (!src || typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve({ url: src, borderPx: fallbackBorder });
  }

  const cacheKey = getUniformFrameCacheKey(src, safeW, safeH);
  const cached = uniformFrameCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const inFlight = inFlightUniformFrameCache.get(cacheKey);
  if (inFlight) return inFlight;

  const task = new Promise<UniformFrameResult>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const knocked = knockoutWhiteFrameToCanvas(img, 2200);
        if (!knocked) {
          resolve({ url: src, borderPx: fallbackBorder });
          return;
        }
        const { canvas: srcCanvas, ctx: srcCtx, w, h } = knocked;
        const imgData = srcCtx.getImageData(0, 0, w, h);
        const data = imgData.data;

        const alphaAt = (x: number, y: number): number => {
          if (x < 0 || x >= w || y < 0 || y >= h) return 0;
          return data[(y * w + x) * 4 + 3];
        };

        // 1. Tight non-transparent bounding box across all pixels
        let bx0 = w - 1;
        let by0 = h - 1;
        let bx1 = 0;
        let by1 = 0;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (alphaAt(x, y) > 14) {
              if (x < bx0) bx0 = x;
              if (x > bx1) bx1 = x;
              if (y < by0) by0 = y;
              if (y > by1) by1 = y;
            }
          }
        }

        const bw = bx1 - bx0 + 1;
        const bh = by1 - by0 + 1;
        if (bw < 40 || bh < 40) {
          resolve({ url: src, borderPx: fallbackBorder });
          return;
        }

        // 2. Measure BOTH local outer edge AND inner edge on each straight side
        // (away from corners <20% and center ornaments 34%-66%) so an outward-hanging
        // center knot NEVER inflates bBottom or shifts the straight border upward.
        const scanFracs = [0.22, 0.28, 0.72, 0.78];
        const leftOuterSamples: number[] = [];
        const rightOuterSamples: number[] = [];
        const topOuterSamples: number[] = [];
        const bottomOuterSamples: number[] = [];
        const leftThicknessSamples: number[] = [];
        const rightThicknessSamples: number[] = [];
        const topThicknessSamples: number[] = [];
        const bottomThicknessSamples: number[] = [];

        const midXStart = bx0 + Math.floor(bw * 0.42);
        const midXEnd = bx0 + Math.ceil(bw * 0.58);
        const midYStart = by0 + Math.floor(bh * 0.42);
        const midYEnd = by0 + Math.ceil(bh * 0.58);

        for (const f of scanFracs) {
          const sy = by0 + Math.round((bh - 1) * f);
          let ol = -1;
          let il = -1;
          for (let x = bx0; x <= midXStart; x++) {
            if (alphaAt(x, sy) > 20) {
              ol = x;
              break;
            }
          }
          for (let x = midXStart; x >= bx0; x--) {
            if (alphaAt(x, sy) > 20) {
              il = x;
              break;
            }
          }
          if (ol !== -1 && il >= ol) {
            leftOuterSamples.push(ol);
            leftThicknessSamples.push(il - ol + 1);
          }

          let or = -1;
          let ir = -1;
          for (let x = bx1; x >= midXEnd; x--) {
            if (alphaAt(x, sy) > 20) {
              or = x;
              break;
            }
          }
          for (let x = midXEnd; x <= bx1; x++) {
            if (alphaAt(x, sy) > 20) {
              ir = x;
              break;
            }
          }
          if (or !== -1 && or >= ir && ir !== -1) {
            rightOuterSamples.push(or);
            rightThicknessSamples.push(or - ir + 1);
          }

          const sx = bx0 + Math.round((bw - 1) * f);
          let ot = -1;
          let it = -1;
          for (let y = by0; y <= midYStart; y++) {
            if (alphaAt(sx, y) > 20) {
              ot = y;
              break;
            }
          }
          for (let y = midYStart; y >= by0; y--) {
            if (alphaAt(sx, y) > 20) {
              it = y;
              break;
            }
          }
          if (ot !== -1 && it >= ot) {
            topOuterSamples.push(ot);
            topThicknessSamples.push(it - ot + 1);
          }

          let ob = -1;
          let ib = -1;
          for (let y = by1; y >= midYEnd; y--) {
            if (alphaAt(sx, y) > 20) {
              ob = y;
              break;
            }
          }
          for (let y = midYEnd; y <= by1; y++) {
            if (alphaAt(sx, y) > 20) {
              ib = y;
              break;
            }
          }
          if (ob !== -1 && ob >= ib && ib !== -1) {
            bottomOuterSamples.push(ob);
            bottomThicknessSamples.push(ob - ib + 1);
          }
        }

        const edgeOuterLeft = leftOuterSamples.length > 0 ? medianNumber(leftOuterSamples) : bx0;
        const edgeOuterRight = rightOuterSamples.length > 0 ? medianNumber(rightOuterSamples) : bx1;
        const edgeOuterTop = topOuterSamples.length > 0 ? medianNumber(topOuterSamples) : by0;
        const edgeOuterBottom = bottomOuterSamples.length > 0 ? medianNumber(bottomOuterSamples) : by1;

        const bLeft = medianNumber(leftThicknessSamples);
        const bRight = medianNumber(rightThicknessSamples);
        const bTop = medianNumber(topThicknessSamples);
        const bBottom = medianNumber(bottomThicknessSamples);

        const straightW = edgeOuterRight - edgeOuterLeft + 1;
        const straightH = edgeOuterBottom - edgeOuterTop + 1;

        if (
          straightW < 40 ||
          straightH < 40 ||
          bLeft <= 1 ||
          bRight <= 1 ||
          bTop <= 1 ||
          bBottom <= 1 ||
          Math.max(bLeft, bRight) > straightW * 0.34 ||
          Math.max(bTop, bBottom) > straightH * 0.34
        ) {
          const fallbackUrl = srcCanvas.toDataURL('image/png');
          const res = { url: fallbackUrl, borderPx: fallbackBorder };
          uniformFrameCache.set(cacheKey, res);
          resolve(res);
          return;
        }

        const edgeInnerLeft = edgeOuterLeft + bLeft - 1;
        const edgeInnerRight = edgeOuterRight - bRight + 1;
        const edgeInnerTop = edgeOuterTop + bTop - 1;
        const edgeInnerBottom = edgeOuterBottom - bBottom + 1;

        // 3. Detect corner ornament extents beyond each corner's own adjacent straight bands
        const maxCornerScanX = Math.floor(straightW * 0.25);
        const maxCornerScanY = Math.floor(straightH * 0.25);
        const cornerPadX = Math.max(8, Math.round(Math.max(bLeft, bRight) * 0.14));
        const cornerPadTop = Math.max(8, Math.round(bTop * 0.14));
        const cornerPadBottom = Math.max(8, Math.round(bBottom * 0.14));
        let ornX = Math.max(bLeft, bRight);
        let ornY = Math.max(bTop, bBottom);

        for (let dy = Math.min(bTop + cornerPadTop, bBottom + cornerPadBottom); dy < maxCornerScanY; dy++) {
          const checkTop = dy >= bTop + cornerPadTop;
          const checkBottom = dy >= bBottom + cornerPadBottom;
          for (let dx = Math.min(bLeft, bRight) + cornerPadX; dx < maxCornerScanX; dx++) {
            const checkLeft = dx >= bLeft + cornerPadX;
            const checkRight = dx >= bRight + cornerPadX;
            const tl = checkTop && checkLeft && alphaAt(edgeOuterLeft + dx, edgeOuterTop + dy) > 20;
            const tr = checkTop && checkRight && alphaAt(edgeOuterRight - dx, edgeOuterTop + dy) > 20;
            const bl = checkBottom && checkLeft && alphaAt(edgeOuterLeft + dx, edgeOuterBottom - dy) > 20;
            const br = checkBottom && checkRight && alphaAt(edgeOuterRight - dx, edgeOuterBottom - dy) > 20;
            if (tl || tr || bl || br) {
              if (dx + 1 > ornX) ornX = dx + 1;
              if (dy + 1 > ornY) ornY = dy + 1;
            }
          }
        }

        // Compute target border thickness early so Portrait corner slices never crowd the center knot
        const avgSrcBorder = (bLeft + bRight + bTop + bBottom) / 4;
        const baseScale = Math.min(safeW, safeH) / Math.min(straightW, straightH);
        const targetBorderCssPx = Math.max(
          12,
          Math.min(
            Math.round(avgSrcBorder * baseScale),
            Math.round(Math.min(safeW, safeH) * 0.09)
          )
        );

        const dpr = 2;
        const outW = safeW * dpr;
        const outH = safeH * dpr;
        const dstBorder = targetBorderCssPx * dpr;
        const worstCaseBleed = Math.round(dstBorder * 0.95);
        const minAvailW = Math.max(120, outW - worstCaseBleed * 2);
        const minAvailH = Math.max(120, outH - worstCaseBleed * 2);
        const cornerScaleX = dstBorder / Math.min(bLeft, bRight);
        const cornerScaleY = dstBorder / Math.min(bTop, bBottom);
        const maxPortraitSafeCornerSrcW = Math.max(
          Math.max(bLeft, bRight),
          Math.floor((minAvailW * 0.28) / cornerScaleX)
        );
        const maxPortraitSafeCornerSrcH = Math.max(
          Math.max(bTop, bBottom),
          Math.floor((minAvailH * 0.28) / cornerScaleY)
        );

        const cornerSrcW = Math.min(
          Math.floor(straightW * 0.26),
          maxPortraitSafeCornerSrcW,
          Math.max(bLeft, bRight, ornX + 8)
        );
        const cornerSrcH = Math.min(
          Math.floor(straightH * 0.26),
          maxPortraitSafeCornerSrcH,
          Math.max(bTop, bBottom, ornY + 8)
        );

        const measureHorizontalSpanDepth = (
          isTop: boolean,
          baseDepth: number,
          xStart: number,
          xEnd: number
        ): number => {
          let maxDepth = baseDepth;
          const maxScan = Math.floor(straightH * 0.28);
          const safeX0 = Math.max(edgeOuterLeft, xStart);
          const safeX1 = Math.min(edgeOuterRight, xEnd);
          for (let x = safeX0; x <= safeX1; x++) {
            for (let d = baseDepth; d < maxScan; d++) {
              const y = isTop ? edgeOuterTop + d : edgeOuterBottom - d;
              if (alphaAt(x, y) > 20) {
                if (d + 1 > maxDepth) maxDepth = d + 1;
              }
            }
          }
          return Math.min(Math.floor(straightH * 0.3), maxDepth + 3);
        };

        const measureVerticalSpanDepth = (
          isLeft: boolean,
          baseDepth: number,
          yStart: number,
          yEnd: number
        ): number => {
          let maxDepth = baseDepth;
          const maxScan = Math.floor(straightW * 0.28);
          const safeY0 = Math.max(edgeOuterTop, yStart);
          const safeY1 = Math.min(edgeOuterBottom, yEnd);
          for (let y = safeY0; y <= safeY1; y++) {
            for (let d = baseDepth; d < maxScan; d++) {
              const x = isLeft ? edgeOuterLeft + d : edgeOuterRight - d;
              if (alphaAt(x, y) > 20) {
                if (d + 1 > maxDepth) maxDepth = d + 1;
              }
            }
          }
          return Math.min(Math.floor(straightW * 0.3), maxDepth + 3);
        };

        // 4. Detect optional top-center or bottom-center ornament (e.g. protruding nautical knot)
        const detectCenterOrnament = (
          isTop: boolean,
          straightDepth: number
        ): DetectedCenterOrnament | null => {
          const safeLeftBound = edgeOuterLeft + cornerSrcW;
          const safeRightBound = edgeOuterRight - cornerSrcW;
          const scanX0 = Math.max(
            safeLeftBound + 2,
            edgeOuterLeft + Math.floor(straightW * 0.28)
          );
          const scanX1 = Math.min(
            safeRightBound - 2,
            edgeOuterLeft + Math.ceil(straightW * 0.72)
          );
          if (scanX1 <= scanX0) return null;

          // Measure natural wavy rope height outside the center ornament zone so gentle rope curves
          // are never misclassified as part of the ornament or sliced off horizontally
          const sideLeftDepth =
            scanX0 - 1 >= safeLeftBound + 4
              ? measureHorizontalSpanDepth(isTop, straightDepth, safeLeftBound + 4, scanX0 - 1)
              : straightDepth;
          const sideRightDepth =
            safeRightBound - 4 >= scanX1 + 1
              ? measureHorizontalSpanDepth(isTop, straightDepth, scanX1 + 1, safeRightBound - 4)
              : straightDepth;
          const sideMaxDepth = Math.max(straightDepth, sideLeftDepth, sideRightDepth);

          let minX = scanX1 + 1;
          let maxX = scanX0 - 1;
          let maxInwardDepth = sideMaxDepth;
          let maxOutwardOverhang = 0;

          const maxInwardScan = Math.floor(straightH * 0.32);
          const maxOutwardScan = isTop
            ? Math.max(0, edgeOuterTop - by0)
            : Math.max(0, by1 - edgeOuterBottom);

          for (let x = scanX0; x <= scanX1; x++) {
            let colProtrudes = false;
            for (let d = sideMaxDepth + 4; d < maxInwardScan; d++) {
              const y = isTop ? edgeOuterTop + d : edgeOuterBottom - d;
              if (alphaAt(x, y) > 20) {
                colProtrudes = true;
                if (d + 1 > maxInwardDepth) maxInwardDepth = d + 1;
              }
            }
            for (let od = 3; od <= maxOutwardScan; od++) {
              const y = isTop ? edgeOuterTop - od : edgeOuterBottom + od;
              if (alphaAt(x, y) > 20) {
                colProtrudes = true;
                if (od > maxOutwardOverhang) maxOutwardOverhang = od;
              }
            }
            if (colProtrudes) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
            }
          }

          const isSolidStraightColumn = (x: number): boolean => {
            const margin = Math.max(2, Math.floor(straightDepth * 0.14));
            let opaqueCount = 0;
            let total = 0;
            for (let d = margin; d < straightDepth - margin; d++) {
              const y = isTop ? edgeOuterTop + d : edgeOuterBottom - d;
              total++;
              if (alphaAt(x, y) > 25) opaqueCount++;
            }
            return total > 0 && opaqueCount / total >= 0.94;
          };

          const ornSpanW = maxX - minX + 1;
          if (
            maxX >= minX &&
            (maxInwardDepth > sideMaxDepth + 5 || maxOutwardOverhang > 3) &&
            (maxOutwardOverhang > 3 || ornSpanW <= Math.floor(straightW * 0.46))
          ) {
            const tightMinX = Math.max(safeLeftBound + 2, minX - 2);
            const tightMaxX = Math.min(safeRightBound - 2, maxX + 2);

            let cleanLeftLimit = Math.max(safeLeftBound + 16, tightMinX - 4);
            while (
              cleanLeftLimit > safeLeftBound + 24 &&
              !isSolidStraightColumn(cleanLeftLimit)
            ) {
              cleanLeftLimit--;
            }

            let cleanRightLimit = Math.min(safeRightBound - 16, tightMaxX + 4);
            while (
              cleanRightLimit < safeRightBound - 24 &&
              !isSolidStraightColumn(cleanRightLimit)
            ) {
              cleanRightLimit++;
            }

            return {
              minX: tightMinX,
              maxX: tightMaxX,
              cleanLeftEndX: cleanLeftLimit,
              cleanRightStartX: cleanRightLimit,
              inwardDepth: Math.min(Math.floor(straightH * 0.34), maxInwardDepth + 3),
              outwardOverhang: maxOutwardOverhang,
            };
          }
          return null;
        };

        const topCenterOrn = detectCenterOrnament(true, bTop);
        const bottomCenterOrn = detectCenterOrnament(false, bBottom);

        // Reserve uniform outward bleed on all 4 sides if a center knot protrudes past the straight rim
        const rawTopOverhangDst = topCenterOrn
          ? Math.round(topCenterOrn.outwardOverhang * (dstBorder / bTop))
          : 0;
        const rawBottomOverhangDst = bottomCenterOrn
          ? Math.round(bottomCenterOrn.outwardOverhang * (dstBorder / bBottom))
          : 0;
        const maxOverhangDst = Math.max(rawTopOverhangDst, rawBottomOverhangDst);
        const bleedPx =
          maxOverhangDst > 3
            ? Math.min(Math.round(dstBorder * 0.95), maxOverhangDst)
            : 0;

        const outCanvas = document.createElement('canvas');
        outCanvas.width = outW;
        outCanvas.height = outH;
        const outCtx = outCanvas.getContext('2d');
        if (!outCtx) {
          resolve({ url: src, borderPx: fallbackBorder });
          return;
        }

        outCtx.imageSmoothingEnabled = true;
        outCtx.imageSmoothingQuality = 'high';

        // Corner destination dimensions preserve straight-border alignment at every seam
        const tlW = Math.round(cornerSrcW * (dstBorder / bLeft));
        const tlH = Math.round(cornerSrcH * (dstBorder / bTop));
        const trW = Math.round(cornerSrcW * (dstBorder / bRight));
        const trH = Math.round(cornerSrcH * (dstBorder / bTop));
        const blW = Math.round(cornerSrcW * (dstBorder / bLeft));
        const blH = Math.round(cornerSrcH * (dstBorder / bBottom));
        const brW = Math.round(cornerSrcW * (dstBorder / bRight));
        const brH = Math.round(cornerSrcH * (dstBorder / bBottom));

        // Four corners anchored to the uniform straight frame inset [bleedPx .. out - bleedPx]
        outCtx.drawImage(
          srcCanvas,
          edgeOuterLeft,
          edgeOuterTop,
          cornerSrcW,
          cornerSrcH,
          bleedPx,
          bleedPx,
          tlW,
          tlH
        );
        outCtx.drawImage(
          srcCanvas,
          edgeOuterRight - cornerSrcW + 1,
          edgeOuterTop,
          cornerSrcW,
          cornerSrcH,
          outW - bleedPx - trW,
          bleedPx,
          trW,
          trH
        );
        outCtx.drawImage(
          srcCanvas,
          edgeOuterLeft,
          edgeOuterBottom - cornerSrcH + 1,
          cornerSrcW,
          cornerSrcH,
          bleedPx,
          outH - bleedPx - blH,
          blW,
          blH
        );
        outCtx.drawImage(
          srcCanvas,
          edgeOuterRight - cornerSrcW + 1,
          edgeOuterBottom - cornerSrcH + 1,
          cornerSrcW,
          cornerSrcH,
          outW - bleedPx - brW,
          outH - bleedPx - brH,
          brW,
          brH
        );

        // Left & Right straight bands (preserving any inward curve above bLeft/bRight)
        const leftMidSrcY0 = edgeOuterTop + cornerSrcH;
        const leftMidSrcY1 = edgeOuterBottom - cornerSrcH;
        const leftMidSrcH = Math.max(1, straightH - cornerSrcH * 2);
        const leftBandDepth = measureVerticalSpanDepth(true, bLeft, leftMidSrcY0, leftMidSrcY1);
        const rightBandDepth = measureVerticalSpanDepth(false, bRight, leftMidSrcY0, leftMidSrcY1);
        const leftBandDstW = Math.round(leftBandDepth * (dstBorder / bLeft));
        const rightBandDstW = Math.round(rightBandDepth * (dstBorder / bRight));

        outCtx.drawImage(
          srcCanvas,
          edgeOuterLeft,
          leftMidSrcY0,
          leftBandDepth,
          leftMidSrcH,
          bleedPx,
          bleedPx + tlH,
          leftBandDstW,
          Math.max(1, outH - bleedPx * 2 - tlH - blH)
        );
        outCtx.drawImage(
          srcCanvas,
          edgeOuterRight - rightBandDepth + 1,
          leftMidSrcY0,
          rightBandDepth,
          leftMidSrcH,
          outW - bleedPx - rightBandDstW,
          bleedPx + trH,
          rightBandDstW,
          Math.max(1, outH - bleedPx * 2 - trH - brH)
        );

        // Helper for Top & Bottom straight bands: draws continuous left/right spans with full
        // sideSpanDepth (never clipping gently curved ropes) and overlays the 1:1 center ornament.
        const drawHorizontalEdge = (
          isTop: boolean,
          straightDepth: number,
          dstLeftX: number,
          dstRightX: number,
          centerOrn: DetectedCenterOrnament | null
        ) => {
          const srcLeftX = edgeOuterLeft + cornerSrcW;
          const srcRightX = edgeOuterRight - cornerSrcW + 1;
          const fullSrcW = Math.max(1, srcRightX - srcLeftX);
          const spanDstW = Math.max(1, dstRightX - dstLeftX);
          const ornScale = dstBorder / straightDepth;

          if (!centerOrn || centerOrn.maxX <= centerOrn.minX) {
            const fullSpanDepth = measureHorizontalSpanDepth(
              isTop,
              straightDepth,
              srcLeftX,
              srcRightX - 1
            );
            const srcBandY = isTop
              ? edgeOuterTop
              : edgeOuterBottom - fullSpanDepth + 1;
            const dstBandH = Math.round(fullSpanDepth * ornScale);
            const dstBandY = isTop ? bleedPx : outH - bleedPx - dstBandH;
            outCtx.drawImage(
              srcCanvas,
              srcLeftX,
              srcBandY,
              fullSrcW,
              fullSpanDepth,
              dstLeftX,
              dstBandY,
              spanDstW,
              dstBandH
            );
            return;
          }

          const ornSrcW = centerOrn.maxX - centerOrn.minX + 1;
          const rawOrnDstW = Math.round(ornSrcW * ornScale);
          const maxOrnDstW = Math.max(32, spanDstW - 12);
          const effOrnScale =
            rawOrnDstW > maxOrnDstW ? Math.min(ornScale, maxOrnDstW / ornSrcW) : ornScale;
          const ornDstW = Math.round(ornSrcW * effOrnScale);
          const ornDstX = Math.round((outW - ornDstW) / 2);

          // Compute un-clipped straight span depth for the left & right rope curves
          const leftSpanDepth = measureHorizontalSpanDepth(
            isTop,
            straightDepth,
            srcLeftX,
            centerOrn.minX
          );
          const rightSpanDepth = measureHorizontalSpanDepth(
            isTop,
            straightDepth,
            centerOrn.maxX,
            srcRightX - 1
          );
          const sideSpanDepth = Math.max(straightDepth, leftSpanDepth, rightSpanDepth);
          const srcBandY = isTop ? edgeOuterTop : edgeOuterBottom - sideSpanDepth + 1;
          const dstBandH = Math.round(sideSpanDepth * ornScale);
          const dstBandY = isTop ? bleedPx : outH - bleedPx - dstBandH;

          // 1) Draw continuous un-notched left & right spans smoothly (zero vertical tile seams)
          const leftSpanSrcW = Math.max(1, centerOrn.minX - srcLeftX);
          const rightSpanSrcW = Math.max(1, srcRightX - centerOrn.maxX);
          outCtx.drawImage(
            srcCanvas,
            srcLeftX,
            srcBandY,
            leftSpanSrcW,
            sideSpanDepth,
            dstLeftX,
            dstBandY,
            Math.max(1, ornDstX - dstLeftX),
            dstBandH
          );
          outCtx.drawImage(
            srcCanvas,
            centerOrn.maxX,
            srcBandY,
            rightSpanSrcW,
            sideSpanDepth,
            ornDstX + ornDstW,
            dstBandY,
            Math.max(1, dstRightX - (ornDstX + ornDstW)),
            dstBandH
          );

          // 2) Overlay tightly-cropped 1:1 center ornament aligned to outer straight baseline
          const effInwardDepth = Math.max(centerOrn.inwardDepth, sideSpanDepth);
          const inwardExtraSrc = Math.max(0, effInwardDepth - straightDepth);
          const maxOutwardSrcAllowed = Math.round(bleedPx / effOrnScale);
          const outwardExtraSrc = Math.min(centerOrn.outwardOverhang, maxOutwardSrcAllowed);
          const totalSrcH = inwardExtraSrc + straightDepth + outwardExtraSrc;

          const straightBorderShift = Math.round((dstBorder - straightDepth * effOrnScale) / 2);
          const srcOrnY = isTop
            ? edgeOuterTop - outwardExtraSrc
            : edgeInnerBottom - inwardExtraSrc;
          const dstOrnY = isTop
            ? bleedPx + straightBorderShift - Math.round(outwardExtraSrc * effOrnScale)
            : outH - bleedPx - dstBorder + straightBorderShift - Math.round(inwardExtraSrc * effOrnScale);
          const dstOrnH = Math.round(totalSrcH * effOrnScale);

          outCtx.drawImage(
            srcCanvas,
            centerOrn.minX,
            srcOrnY,
            ornSrcW,
            totalSrcH,
            ornDstX,
            dstOrnY,
            ornDstW,
            dstOrnH
          );
        };

        drawHorizontalEdge(true, bTop, bleedPx + tlW, outW - bleedPx - trW, topCenterOrn);
        drawHorizontalEdge(
          false,
          bBottom,
          bleedPx + blW,
          outW - bleedPx - brW,
          bottomCenterOrn
        );

        const result: UniformFrameResult = {
          url: outCanvas.toDataURL('image/png'),
          borderPx: Math.round((bleedPx + dstBorder) / dpr),
        };
        uniformFrameCache.set(cacheKey, result);
        resolve(result);
      } catch {
        resolve({ url: src, borderPx: fallbackBorder });
      }
    };

    img.onerror = () => resolve({ url: src, borderPx: fallbackBorder });
    img.src = src;
  }).finally(() => {
    inFlightUniformFrameCache.delete(cacheKey);
  });

  inFlightUniformFrameCache.set(cacheKey, task);
  return task;
}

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
  return `${src}::${Math.round(targetBoxW)}x${Math.round(targetBoxH)}`;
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

        // 3. Detect corner ornament extents beyond the straight border bands
        const maxCornerScanX = Math.floor(straightW * 0.33);
        const maxCornerScanY = Math.floor(straightH * 0.33);
        let ornX = Math.max(bLeft, bRight);
        let ornY = Math.max(bTop, bBottom);

        for (let dy = bTop + 4; dy < maxCornerScanY; dy++) {
          for (let dx = bLeft + 4; dx < maxCornerScanX; dx++) {
            const tl = alphaAt(edgeOuterLeft + dx, edgeOuterTop + dy) > 20;
            const tr = alphaAt(edgeOuterRight - dx, edgeOuterTop + dy) > 20;
            const bl = alphaAt(edgeOuterLeft + dx, edgeOuterBottom - dy) > 20;
            const br = alphaAt(edgeOuterRight - dx, edgeOuterBottom - dy) > 20;
            if (tl || tr || bl || br) {
              if (dx + 1 > ornX) ornX = dx + 1;
              if (dy + 1 > ornY) ornY = dy + 1;
            }
          }
        }

        const cornerSrcW = Math.min(Math.floor(straightW * 0.34), Math.max(bLeft, bRight, ornX + 8));
        const cornerSrcH = Math.min(Math.floor(straightH * 0.34), Math.max(bTop, bBottom, ornY + 8));

        // 4. Detect optional top-center or bottom-center ornament (e.g. protruding nautical knot)
        const detectCenterOrnament = (
          isTop: boolean,
          straightDepth: number
        ): DetectedCenterOrnament | null => {
          const scanX0 = Math.max(
            edgeOuterLeft + cornerSrcW + 2,
            edgeOuterLeft + Math.floor(straightW * 0.34)
          );
          const scanX1 = Math.min(
            edgeOuterRight - cornerSrcW - 2,
            edgeOuterLeft + Math.ceil(straightW * 0.66)
          );
          if (scanX1 <= scanX0) return null;

          let minX = scanX1 + 1;
          let maxX = scanX0 - 1;
          let maxInwardDepth = straightDepth;
          let maxOutwardOverhang = 0;

          const maxInwardScan = Math.floor(straightH * 0.28);
          const maxOutwardScan = isTop
            ? Math.max(0, edgeOuterTop - by0)
            : Math.max(0, by1 - edgeOuterBottom);

          for (let x = scanX0; x <= scanX1; x++) {
            let colProtrudes = false;
            for (let d = straightDepth + 7; d < maxInwardScan; d++) {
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

          // Helper: check if column x has solid straight border band across [inner..outer]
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

          if (
            maxX >= minX &&
            (maxInwardDepth > straightDepth + 9 || maxOutwardOverhang > 3)
          ) {
            const safeLeftBound = edgeOuterLeft + cornerSrcW + 2;
            const safeRightBound = edgeOuterRight - cornerSrcW - 2;
            const tightMinX = Math.max(safeLeftBound, minX - 2);
            const tightMaxX = Math.min(safeRightBound, maxX + 2);

            // Walk backward from the ornament edge until we reach solid un-notched straight border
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

        // 5. Compute identical target border thickness across Landscape & Portrait
        const avgSrcBorder = (bLeft + bRight + bTop + bBottom) / 4;
        const baseScale = Math.min(safeW, safeH) / Math.min(straightW, straightH);
        const targetBorderCssPx = Math.max(
          12,
          Math.min(
            Math.round(avgSrcBorder * baseScale),
            Math.round(Math.min(safeW, safeH) * 0.09)
          )
        );

        // Render at 2x pixel density for razor-sharp print & PDF export
        const dpr = 2;
        const outW = safeW * dpr;
        const outH = safeH * dpr;
        const dstBorder = targetBorderCssPx * dpr;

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

        // Left & Right straight bands
        const leftMidSrcH = Math.max(1, straightH - cornerSrcH * 2);
        outCtx.drawImage(
          srcCanvas,
          edgeOuterLeft,
          edgeOuterTop + cornerSrcH,
          bLeft,
          leftMidSrcH,
          bleedPx,
          bleedPx + tlH,
          dstBorder,
          Math.max(1, outH - bleedPx * 2 - tlH - blH)
        );
        outCtx.drawImage(
          srcCanvas,
          edgeInnerRight,
          edgeOuterTop + cornerSrcH,
          bRight,
          leftMidSrcH,
          outW - bleedPx - dstBorder,
          bleedPx + trH,
          dstBorder,
          Math.max(1, outH - bleedPx * 2 - trH - brH)
        );

        // Helper for Top & Bottom straight bands: tiles clean un-notched straight spans at uniform
        // horizScale from each corner toward the center, then overlays the 1:1 center ornament on top.
        const drawHorizontalEdge = (
          isTop: boolean,
          straightDepth: number,
          dstLeftX: number,
          dstRightX: number,
          centerOrn: DetectedCenterOrnament | null
        ) => {
          const srcStraightY = isTop ? edgeOuterTop : edgeInnerBottom;
          const dstStraightY = isTop ? bleedPx : outH - bleedPx - dstBorder;
          const srcLeftX = edgeOuterLeft + cornerSrcW;
          const srcRightX = edgeOuterRight - cornerSrcW + 1;
          const fullSrcW = Math.max(1, srcRightX - srcLeftX);
          const spanDstW = Math.max(1, dstRightX - dstLeftX);

          if (!centerOrn || centerOrn.maxX <= centerOrn.minX) {
            outCtx.drawImage(
              srcCanvas,
              srcLeftX,
              srcStraightY,
              fullSrcW,
              straightDepth,
              dstLeftX,
              dstStraightY,
              spanDstW,
              dstBorder
            );
            return;
          }

          const ornScale = dstBorder / straightDepth;
          const ornSrcW = centerOrn.maxX - centerOrn.minX + 1;
          const ornDstW = Math.round(ornSrcW * ornScale);
          const ornDstX = Math.round((outW - ornDstW) / 2);

          if (ornDstX <= dstLeftX + 4 || ornDstX + ornDstW >= dstRightX - 4) {
            outCtx.drawImage(
              srcCanvas,
              srcLeftX,
              srcStraightY,
              fullSrcW,
              straightDepth,
              dstLeftX,
              dstStraightY,
              spanDstW,
              dstBorder
            );
            return;
          }

          // 1) Draw continuous clean straight border at the same horizontal scale (no rope stretch)
          const horizScale = spanDstW / fullSrcW;
          const midDstX = Math.round(outW / 2);
          const leftCleanSrcW = Math.max(8, centerOrn.cleanLeftEndX - srcLeftX);
          const rightCleanSrcW = Math.max(8, srcRightX - centerOrn.cleanRightStartX);
          const leftTileDstW = Math.max(8, Math.round(leftCleanSrcW * horizScale));
          const rightTileDstW = Math.max(8, Math.round(rightCleanSrcW * horizScale));

          // Left half clipped cleanly at [dstLeftX .. midDstX]
          outCtx.save();
          outCtx.beginPath();
          outCtx.rect(dstLeftX, dstStraightY, Math.max(1, midDstX - dstLeftX), dstBorder);
          outCtx.clip();
          for (let curX = dstLeftX; curX < midDstX; curX += leftTileDstW) {
            outCtx.drawImage(
              srcCanvas,
              srcLeftX,
              srcStraightY,
              leftCleanSrcW,
              straightDepth,
              curX,
              dstStraightY,
              leftTileDstW,
              dstBorder
            );
          }
          outCtx.restore();

          // Right half clipped cleanly at [midDstX .. dstRightX], anchored flush at dstRightX
          outCtx.save();
          outCtx.beginPath();
          outCtx.rect(midDstX, dstStraightY, Math.max(1, dstRightX - midDstX), dstBorder);
          outCtx.clip();
          for (let curEnd = dstRightX; curEnd > midDstX; curEnd -= rightTileDstW) {
            outCtx.drawImage(
              srcCanvas,
              centerOrn.cleanRightStartX,
              srcStraightY,
              rightCleanSrcW,
              straightDepth,
              curEnd - rightTileDstW,
              dstStraightY,
              rightTileDstW,
              dstBorder
            );
          }
          outCtx.restore();

          // 2) Overlay tightly-cropped 1:1 center ornament aligned to the straight border baseline
          const inwardExtraSrc = Math.max(0, centerOrn.inwardDepth - straightDepth);
          const maxOutwardSrcAllowed = Math.round(bleedPx / ornScale);
          const outwardExtraSrc = Math.min(centerOrn.outwardOverhang, maxOutwardSrcAllowed);
          const totalSrcH = inwardExtraSrc + straightDepth + outwardExtraSrc;

          const srcOrnY = isTop
            ? edgeOuterTop - outwardExtraSrc
            : edgeInnerBottom - inwardExtraSrc;
          const dstOrnY = isTop
            ? bleedPx - Math.round(outwardExtraSrc * ornScale)
            : outH - bleedPx - dstBorder - Math.round(inwardExtraSrc * ornScale);
          const dstOrnH = Math.round(totalSrcH * ornScale);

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

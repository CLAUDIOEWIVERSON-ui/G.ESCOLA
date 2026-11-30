'use client';

const processedFrameCache = new Map<string, string>();
const inFlightFrameCache = new Map<string, Promise<string>>();

function isNearWhitePixel(r: number, g: number, b: number): boolean {
  const minC = Math.min(r, g, b);
  const maxC = Math.max(r, g, b);
  return minC >= 232 && maxC - minC <= 24;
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
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;
        if (!origW || !origH) {
          resolve(src);
          return;
        }

        // Keep high print quality while capping extreme uploads for fast pixel processing
        const maxDim = 2200;
        const scaleRatio = Math.min(1, maxDim / Math.max(origW, origH));
        const w = Math.max(1, Math.round(origW * scaleRatio));
        const h = Math.max(1, Math.round(origH * scaleRatio));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(src);
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;

        // Seed points inside the central interior region + outer corners
        const seeds: Array<[number, number]> = [];
        const centerFracs = [0.35, 0.42, 0.5, 0.58, 0.65];
        for (const fx of centerFracs) {
          for (const fy of centerFracs) {
            seeds.push([Math.round(w * fx), Math.round(h * fy)]);
          }
        }
        seeds.push([0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]);

        // Quick check: does any seed need white-to-transparent knockout?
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
          // Center and corners are already transparent
          processedFrameCache.set(src, src);
          resolve(src);
          return;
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

        // Smooth 1px anti-aliased fringe immediately bordering the cleared white area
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
        const resultUrl = canvas.toDataURL('image/png');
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

/**
 * Rebuilds any rectangular frame asset (PNG, JPEG, or SVG data URL) onto an exact
 * 2x-resolution target box using 9-slice reconstruction so that:
 * - Outer whitespace is trimmed cleanly (margins are controlled solely by CSS inset)
 * - All 4 straight borders (top, bottom, left, right) have IDENTICAL thickness
 * - All 4 corner ornaments keep 1:1 unstretched proportions
 * - Optional center ornaments (like the bottom nautical knot) stay 1:1 and centered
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

        // 1. Tight non-transparent bounding box to remove any uneven baked outer whitespace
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

        // 2. Measure straight border thicknesses by scanning outward from the hollow interior
        // along scanlines that avoid corner ornaments (<20%) and center knots (40%-60%).
        const scanFracs = [0.24, 0.31, 0.69, 0.76];
        const leftSamples: number[] = [];
        const rightSamples: number[] = [];
        const topSamples: number[] = [];
        const bottomSamples: number[] = [];

        const midXStart = bx0 + Math.floor(bw * 0.42);
        const midXEnd = bx0 + Math.ceil(bw * 0.58);
        const midYStart = by0 + Math.floor(bh * 0.42);
        const midYEnd = by0 + Math.ceil(bh * 0.58);

        for (const f of scanFracs) {
          const sy = by0 + Math.round((bh - 1) * f);
          for (let x = midXStart; x >= bx0; x--) {
            if (alphaAt(x, sy) > 20) {
              leftSamples.push(x - bx0 + 1);
              break;
            }
          }
          for (let x = midXEnd; x <= bx1; x++) {
            if (alphaAt(x, sy) > 20) {
              rightSamples.push(bx1 - x + 1);
              break;
            }
          }

          const sx = bx0 + Math.round((bw - 1) * f);
          for (let y = midYStart; y >= by0; y--) {
            if (alphaAt(sx, y) > 20) {
              topSamples.push(y - by0 + 1);
              break;
            }
          }
          for (let y = midYEnd; y <= by1; y++) {
            if (alphaAt(sx, y) > 20) {
              bottomSamples.push(by1 - y + 1);
              break;
            }
          }
        }

        const bLeft = medianNumber(leftSamples);
        const bRight = medianNumber(rightSamples);
        const bTop = medianNumber(topSamples);
        const bBottom = medianNumber(bottomSamples);

        if (
          bLeft <= 1 ||
          bRight <= 1 ||
          bTop <= 1 ||
          bBottom <= 1 ||
          Math.max(bLeft, bRight) > bw * 0.34 ||
          Math.max(bTop, bBottom) > bh * 0.34
        ) {
          const fallbackUrl = srcCanvas.toDataURL('image/png');
          const res = { url: fallbackUrl, borderPx: fallbackBorder };
          uniformFrameCache.set(cacheKey, res);
          resolve(res);
          return;
        }

        // 3. Detect corner ornament extents beyond the straight border bands
        const maxCornerScanX = Math.floor(bw * 0.34);
        const maxCornerScanY = Math.floor(bh * 0.34);
        let ornX = Math.max(bLeft, bRight);
        let ornY = Math.max(bTop, bBottom);

        // Scan inward from each corner along the straight border interior edge
        for (let dy = bTop + 4; dy < maxCornerScanY; dy++) {
          for (let dx = bLeft + 4; dx < maxCornerScanX; dx++) {
            const tl = alphaAt(bx0 + dx, by0 + dy) > 20;
            const tr = alphaAt(bx1 - dx, by0 + dy) > 20;
            const bl = alphaAt(bx0 + dx, by1 - dy) > 20;
            const br = alphaAt(bx1 - dx, by1 - dy) > 20;
            if (tl || tr || bl || br) {
              if (dx + 1 > ornX) ornX = dx + 1;
              if (dy + 1 > ornY) ornY = dy + 1;
            }
          }
        }

        const cornerSrcW = Math.min(Math.floor(bw * 0.35), Math.max(bLeft, bRight, ornX + 8));
        const cornerSrcH = Math.min(Math.floor(bh * 0.35), Math.max(bTop, bBottom, ornY + 8));

        // 4. Detect optional top-center or bottom-center ornament (e.g., nautical knot)
        const detectCenterOrnament = (isTop: boolean, straightDepth: number) => {
          const scanX0 = bx0 + Math.floor(bw * 0.36);
          const scanX1 = bx0 + Math.ceil(bw * 0.64);
          let minX = scanX1 + 1;
          let maxX = scanX0 - 1;
          let maxDepth = straightDepth;

          for (let x = scanX0; x <= scanX1; x++) {
            for (let d = straightDepth + 4; d < Math.floor(bh * 0.25); d++) {
              const y = isTop ? by0 + d : by1 - d;
              if (alphaAt(x, y) > 20) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (d + 1 > maxDepth) maxDepth = d + 1;
              }
            }
          }

          if (maxX >= minX && maxDepth > straightDepth + 5) {
            const pad = 8;
            return {
              kx0: Math.max(bx0 + cornerSrcW + 4, minX - pad),
              kx1: Math.min(bx1 - cornerSrcW - 4, maxX + pad),
              depth: Math.min(Math.floor(bh * 0.28), maxDepth + 4),
            };
          }
          return null;
        };

        const topCenterOrn = detectCenterOrnament(true, bTop);
        const bottomCenterOrn = detectCenterOrnament(false, bBottom);

        // 5. Compute identical target border thickness across Landscape & Portrait
        const avgSrcBorder = (bLeft + bRight + bTop + bBottom) / 4;
        const baseScale = Math.min(safeW, safeH) / Math.min(bw, bh);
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

        // Four corners
        outCtx.drawImage(srcCanvas, bx0, by0, cornerSrcW, cornerSrcH, 0, 0, tlW, tlH);
        outCtx.drawImage(
          srcCanvas,
          bx1 - cornerSrcW + 1,
          by0,
          cornerSrcW,
          cornerSrcH,
          outW - trW,
          0,
          trW,
          trH
        );
        outCtx.drawImage(
          srcCanvas,
          bx0,
          by1 - cornerSrcH + 1,
          cornerSrcW,
          cornerSrcH,
          0,
          outH - blH,
          blW,
          blH
        );
        outCtx.drawImage(
          srcCanvas,
          bx1 - cornerSrcW + 1,
          by1 - cornerSrcH + 1,
          cornerSrcW,
          cornerSrcH,
          outW - brW,
          outH - brH,
          brW,
          brH
        );

        // Left & Right straight bands
        const leftMidSrcH = Math.max(1, bh - cornerSrcH * 2);
        outCtx.drawImage(
          srcCanvas,
          bx0,
          by0 + cornerSrcH,
          bLeft,
          leftMidSrcH,
          0,
          tlH,
          dstBorder,
          Math.max(1, outH - tlH - blH)
        );
        outCtx.drawImage(
          srcCanvas,
          bx1 - bRight + 1,
          by0 + cornerSrcH,
          bRight,
          leftMidSrcH,
          outW - dstBorder,
          trH,
          dstBorder,
          Math.max(1, outH - trH - brH)
        );

        // Helper for Top & Bottom straight bands (with optional 1:1 centered ornament)
        const drawHorizontalEdge = (
          isTop: boolean,
          straightDepth: number,
          dstLeftX: number,
          dstRightX: number,
          centerOrn: { kx0: number; kx1: number; depth: number } | null
        ) => {
          const srcY = isTop ? by0 : by1 - straightDepth + 1;
          const dstY = isTop ? 0 : outH - dstBorder;
          const srcLeftX = bx0 + cornerSrcW;
          const srcRightX = bx1 - cornerSrcW + 1;
          const spanDstW = Math.max(1, dstRightX - dstLeftX);

          if (!centerOrn || centerOrn.kx1 <= centerOrn.kx0) {
            outCtx.drawImage(
              srcCanvas,
              srcLeftX,
              srcY,
              Math.max(1, srcRightX - srcLeftX),
              straightDepth,
              dstLeftX,
              dstY,
              spanDstW,
              dstBorder
            );
            return;
          }

          const ornScale = dstBorder / straightDepth;
          const ornSrcW = centerOrn.kx1 - centerOrn.kx0 + 1;
          const ornDstW = Math.round(ornSrcW * ornScale);
          const ornDstH = Math.round(centerOrn.depth * ornScale);
          const ornDstX = Math.round((outW - ornDstW) / 2);

          if (ornDstX <= dstLeftX + 4 || ornDstX + ornDstW >= dstRightX - 4) {
            outCtx.drawImage(
              srcCanvas,
              srcLeftX,
              srcY,
              Math.max(1, srcRightX - srcLeftX),
              straightDepth,
              dstLeftX,
              dstY,
              spanDstW,
              dstBorder
            );
            return;
          }

          // Left straight span
          outCtx.drawImage(
            srcCanvas,
            srcLeftX,
            srcY,
            Math.max(1, centerOrn.kx0 - srcLeftX),
            straightDepth,
            dstLeftX,
            dstY,
            Math.max(1, ornDstX - dstLeftX),
            dstBorder
          );

          // Center ornament (1:1 aspect ratio)
          outCtx.drawImage(
            srcCanvas,
            centerOrn.kx0,
            isTop ? by0 : by1 - centerOrn.depth + 1,
            ornSrcW,
            centerOrn.depth,
            ornDstX,
            isTop ? 0 : outH - ornDstH,
            ornDstW,
            ornDstH
          );

          // Right straight span
          outCtx.drawImage(
            srcCanvas,
            centerOrn.kx1 + 1,
            srcY,
            Math.max(1, srcRightX - (centerOrn.kx1 + 1)),
            straightDepth,
            ornDstX + ornDstW,
            dstY,
            Math.max(1, dstRightX - (ornDstX + ornDstW)),
            dstBorder
          );
        };

        drawHorizontalEdge(true, bTop, tlW, outW - trW, topCenterOrn);
        drawHorizontalEdge(false, bBottom, blW, outW - brW, bottomCenterOrn);

        const result: UniformFrameResult = {
          url: outCanvas.toDataURL('image/png'),
          borderPx: targetBorderCssPx,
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

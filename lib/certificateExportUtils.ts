'use client';

import { fetchWithAuth } from '@/lib/api';

export interface PreparedCertificateMedia {
  imgDataUrls: Map<string, string>;
  svgPngUrls: string[];
}

const SVG_INLINE_STYLE_PROPS = [
  'color',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
  'visibility',
  'display',
] as const;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
        resolve(reader.result);
      } else {
        reject(new Error('Invalid data URL'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

function loadImageWithDecode(
  src: string,
  options?: { crossOrigin?: 'anonymous'; timeoutMs?: number }
): Promise<HTMLImageElement> {
  const timeoutMs = options?.timeoutMs ?? 8000;
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('Image load timeout'));
    }, timeoutMs);

    const finishSuccess = async () => {
      if (settled) return;
      try {
        if (typeof img.decode === 'function') {
          await img.decode().catch(() => {});
        }
      } catch {
        // ignore decode rejection if naturalWidth > 0
      }
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error('Image has zero dimensions'));
      }
    };

    img.onload = () => {
      void finishSuccess();
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error('Image load failed'));
    };

    if (options?.crossOrigin) {
      img.crossOrigin = options.crossOrigin;
    }
    img.src = src;

    if (img.complete && img.naturalWidth > 0) {
      void finishSuccess();
    }
  });
}

function parseSvgNumericAttr(val: string | null): number {
  if (!val) return 0;
  const trimmed = val.trim();
  if (trimmed.endsWith('%')) return 0;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function parseViewBoxSize(svgEl: SVGSVGElement): { width: number; height: number } {
  const vb = svgEl.getAttribute('viewBox');
  if (!vb) return { width: 0, height: 0 };
  const parts = vb
    .trim()
    .split(/[\s,]+/)
    .map((p) => Number.parseFloat(p));
  if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3])) {
    return {
      width: parts[2] > 0 ? parts[2] : 0,
      height: parts[3] > 0 ? parts[3] : 0,
    };
  }
  return { width: 0, height: 0 };
}

function decodeSvgDataUrl(dataUrl: string): string | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const meta = dataUrl.slice(5, commaIdx).toLowerCase();
  const payload = dataUrl.slice(commaIdx + 1);
  try {
    if (meta.includes(';base64')) {
      const bin = atob(payload);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return new TextDecoder('utf-8').decode(bytes);
    }
    return decodeURIComponent(payload);
  } catch {
    try {
      return decodeURIComponent(payload);
    } catch {
      return payload;
    }
  }
}

function ensureSvgMarkupDimensions(
  svgMarkup: string,
  fallbackW: number,
  fallbackH: number
): { markup: string; width: number; height: number } {
  try {
    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(svgMarkup, 'image/svg+xml');
    const root = parsedDoc.documentElement;
    if (root && root.nodeName.toLowerCase() === 'svg') {
      const svgNode = root as unknown as SVGSVGElement;
      if (!svgNode.getAttribute('xmlns')) {
        svgNode.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      }
      const vb = parseViewBoxSize(svgNode);
      const attrW = parseSvgNumericAttr(svgNode.getAttribute('width'));
      const attrH = parseSvgNumericAttr(svgNode.getAttribute('height'));
      const width = Math.max(
        1,
        Math.round(fallbackW || attrW || vb.width || 160)
      );
      const height = Math.max(
        1,
        Math.round(fallbackH || attrH || vb.height || width)
      );
      svgNode.setAttribute('width', `${width}`);
      svgNode.setAttribute('height', `${height}`);
      return {
        markup: new XMLSerializer().serializeToString(svgNode),
        width,
        height,
      };
    }
  } catch {
    // fallback to raw markup
  }
  return {
    markup: svgMarkup,
    width: Math.max(1, Math.round(fallbackW || 160)),
    height: Math.max(1, Math.round(fallbackH || 160)),
  };
}

async function rasterizeSvgMarkupToPngDataUrl(
  svgMarkup: string,
  targetWidth: number,
  targetHeight: number
): Promise<string | null> {
  const { markup, width, height } = ensureSvgMarkupDimensions(
    svgMarkup,
    targetWidth,
    targetHeight
  );
  const maxDim = Math.max(width, height);
  const scaleFactor = maxDim >= 600 ? 2 : 3;
  const canvasW = Math.max(2, Math.round(width * scaleFactor));
  const canvasH = Math.max(2, Math.round(height * scaleFactor));

  const svgBlob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(svgBlob);
  try {
    const img = await loadImageWithDecode(blobUrl, { timeoutMs: 8000 });
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, canvasW, canvasH);
    ctx.drawImage(img, 0, 0, canvasW, canvasH);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

async function rasterizeImageElementToPngDataUrl(img: HTMLImageElement): Promise<string | null> {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return null;
  const maxDim = 2400;
  const ratio = Math.min(1, maxDim / Math.max(w, h));
  const outW = Math.max(1, Math.round(w * ratio));
  const outH = Math.max(1, Math.round(h * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, outW, outH);
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

async function normalizeDataUrlForPdfAndPrint(
  dataUrl: string,
  targetW: number,
  targetH: number
): Promise<string | null> {
  const lowerHeader = dataUrl.slice(0, 64).toLowerCase();
  if (lowerHeader.startsWith('data:image/svg+xml')) {
    const markup = decodeSvgDataUrl(dataUrl);
    if (markup) {
      const png = await rasterizeSvgMarkupToPngDataUrl(markup, targetW, targetH);
      if (png) return png;
    }
  }

  // PNG and JPEG data URLs that decode cleanly can be used directly
  if (
    lowerHeader.startsWith('data:image/png') ||
    lowerHeader.startsWith('data:image/jpeg') ||
    lowerHeader.startsWith('data:image/jpg')
  ) {
    try {
      await loadImageWithDecode(dataUrl, { timeoutMs: 6000 });
      return dataUrl;
    } catch {
      return null;
    }
  }

  // Convert WEBP / AVIF / GIF / BMP / other image data URLs to PNG for universal html2canvas & print compatibility
  try {
    const decoded = await loadImageWithDecode(dataUrl, { timeoutMs: 6000 });
    return (await rasterizeImageElementToPngDataUrl(decoded)) || dataUrl;
  } catch {
    return null;
  }
}

async function fetchBlobWithTimeout(
  url: string,
  init: RequestInit,
  useAuth = false,
  timeoutMs = 8000
): Promise<Blob | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = useAuth
      ? await fetchWithAuth(url, { ...init, signal: controller.signal })
      : await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0) return null;
    if (blob.type && !blob.type.toLowerCase().startsWith('image/') && blob.type !== 'application/octet-stream') {
      return null;
    }
    return blob;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveImageSrcToSafeDataUrl(
  rawSrc: string,
  targetW: number,
  targetH: number,
  liveImgEl: HTMLImageElement,
  memo: Map<string, Promise<string | null>>
): Promise<string | null> {
  const trimmed = rawSrc.trim();
  if (!trimmed) return null;

  const sizeKey = trimmed.startsWith('data:image/svg+xml')
    ? `${trimmed}::${Math.round(targetW)}x${Math.round(targetH)}`
    : trimmed;

  const existing = memo.get(sizeKey);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    if (trimmed.startsWith('data:')) {
      return normalizeDataUrlForPdfAndPrint(trimmed, targetW, targetH);
    }

    if (trimmed.startsWith('blob:')) {
      const blob = await fetchBlobWithTimeout(trimmed, {});
      if (blob) {
        const dataUrl = await blobToDataUrl(blob).catch(() => null);
        if (dataUrl) {
          const normalized = await normalizeDataUrlForPdfAndPrint(dataUrl, targetW, targetH);
          if (normalized) return normalized;
        }
      }
      if (liveImgEl.complete && liveImgEl.naturalWidth > 0) {
        const raster = await rasterizeImageElementToPngDataUrl(liveImgEl);
        if (raster) return raster;
      }
      return null;
    }

    let resolvedUrl = trimmed;
    try {
      resolvedUrl = new URL(trimmed, window.location.origin).toString();
    } catch {
      // keep trimmed
    }

    const isSameOrigin = resolvedUrl.startsWith(window.location.origin);

    if (isSameOrigin) {
      let blob = await fetchBlobWithTimeout(resolvedUrl, { credentials: 'same-origin' });
      if (!blob && resolvedUrl.includes('?')) {
        blob = await fetchBlobWithTimeout(resolvedUrl.split('?')[0], { credentials: 'same-origin' });
      }
      if (blob) {
        const dataUrl = await blobToDataUrl(blob).catch(() => null);
        if (dataUrl) {
          const normalized = await normalizeDataUrlForPdfAndPrint(dataUrl, targetW, targetH);
          if (normalized) return normalized;
        }
      }
    } else if (/^https?:\/\//i.test(resolvedUrl)) {
      // 1. Direct CORS fetch
      const directBlob = await fetchBlobWithTimeout(resolvedUrl, {
        mode: 'cors',
        credentials: 'omit',
      });
      if (directBlob) {
        const dataUrl = await blobToDataUrl(directBlob).catch(() => null);
        if (dataUrl) {
          const normalized = await normalizeDataUrlForPdfAndPrint(dataUrl, targetW, targetH);
          if (normalized) return normalized;
        }
      }

      // 2. Authenticated SSRF-safe server image proxy fallback
      const proxyUrl = `/api/certificados/image-proxy?url=${encodeURIComponent(resolvedUrl)}`;
      const proxyBlob = await fetchBlobWithTimeout(
        proxyUrl,
        { credentials: 'same-origin' },
        true,
        10000
      );
      if (proxyBlob) {
        const dataUrl = await blobToDataUrl(proxyBlob).catch(() => null);
        if (dataUrl) {
          const normalized = await normalizeDataUrlForPdfAndPrint(dataUrl, targetW, targetH);
          if (normalized) return normalized;
        }
      }
    }

    // 3. Final fallback: draw live decoded <img> if same-origin / CORS-allowed
    if (liveImgEl.complete && liveImgEl.naturalWidth > 0) {
      const raster = await rasterizeImageElementToPngDataUrl(liveImgEl);
      if (raster) return raster;
    }

    return null;
  })();

  memo.set(sizeKey, task);
  return task;
}

function serializeInlineSvgWithComputedStyles(svgEl: SVGSVGElement): {
  markup: string;
  width: number;
  height: number;
} {
  const rect = svgEl.getBoundingClientRect();
  const vb = parseViewBoxSize(svgEl);
  const attrW = parseSvgNumericAttr(svgEl.getAttribute('width'));
  const attrH = parseSvgNumericAttr(svgEl.getAttribute('height'));
  const width = Math.max(1, Math.round(rect.width || attrW || vb.width || 120));
  const height = Math.max(1, Math.round(rect.height || attrH || vb.height || 120));

  const cloned = svgEl.cloneNode(true) as SVGSVGElement;
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  cloned.setAttribute('width', `${width}`);
  cloned.setAttribute('height', `${height}`);

  const srcNodes = [svgEl, ...Array.from(svgEl.querySelectorAll('*'))];
  const dstNodes = [cloned, ...Array.from(cloned.querySelectorAll('*'))];

  for (let i = 0; i < srcNodes.length && i < dstNodes.length; i++) {
    const srcNode = srcNodes[i];
    const dstNode = dstNodes[i] as SVGElement;
    if (!(srcNode instanceof Element) || !dstNode?.style) continue;
    const computed = window.getComputedStyle(srcNode);
    for (const prop of SVG_INLINE_STYLE_PROPS) {
      if (srcNode.hasAttribute(prop)) continue;
      const val = computed.getPropertyValue(prop);
      if (
        val &&
        val !== 'none' &&
        val !== 'normal' &&
        !val.includes('url(') &&
        !dstNode.style.getPropertyValue(prop)
      ) {
        if (prop === 'fill' && srcNode === svgEl) continue;
        dstNode.style.setProperty(prop, val);
      }
    }
  }

  return {
    markup: new XMLSerializer().serializeToString(cloned),
    width,
    height,
  };
}

export async function waitForCertificateAssetsReady(el: HTMLElement): Promise<void> {
  const frameWaitStart = Date.now();
  while (
    el.querySelector('[data-frame-processing="true"]') &&
    Date.now() - frameWaitStart < 3000
  ) {
    await new Promise<void>((resolve) => setTimeout(resolve, 40));
  }

  const imgs = Array.from(el.querySelectorAll<HTMLImageElement>('img'));
  await Promise.all(
    imgs.map((img) => {
      // IMPORTANT: Never hang if img.complete is already true (even when naturalWidth === 0)
      if (img.complete) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 6000);
        const done = () => {
          clearTimeout(timer);
          resolve();
        };
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      });
    })
  );
}

export async function prepareCertificateMediaSnapshot(
  sourceEl: HTMLElement
): Promise<PreparedCertificateMedia> {
  await waitForCertificateAssetsReady(sourceEl);

  const memo = new Map<string, Promise<string | null>>();
  const imgDataUrls = new Map<string, string>();

  const imgs = Array.from(sourceEl.querySelectorAll<HTMLImageElement>('img')).filter(
    (img) => !img.closest('[data-html2canvas-ignore="true"]')
  );

  await Promise.all(
    imgs.map(async (img) => {
      const attrSrc = img.getAttribute('src') || '';
      const rawSrc = attrSrc || img.currentSrc || img.src || '';
      if (!rawSrc) return;

      const rect = img.getBoundingClientRect();
      const styleW = Number.parseFloat(img.style.width || '0') || 0;
      const styleH = Number.parseFloat(img.style.height || '0') || 0;
      const targetW = Math.max(16, Math.round(rect.width || styleW || img.naturalWidth || 160));
      const targetH = Math.max(16, Math.round(rect.height || styleH || img.naturalHeight || 160));

      const safeDataUrl = await resolveImageSrcToSafeDataUrl(
        rawSrc,
        targetW,
        targetH,
        img,
        memo
      );
      if (safeDataUrl) {
        imgDataUrls.set(rawSrc, safeDataUrl);
        if (img.src && img.src !== rawSrc) {
          imgDataUrls.set(img.src, safeDataUrl);
        }
        if (img.currentSrc && img.currentSrc !== rawSrc) {
          imgDataUrls.set(img.currentSrc, safeDataUrl);
        }
      }
    })
  );

  const svgs = Array.from(sourceEl.querySelectorAll<SVGSVGElement>('svg')).filter(
    (svg) => !svg.closest('[data-html2canvas-ignore="true"]')
  );

  const svgPngUrls = await Promise.all(
    svgs.map(async (svgEl) => {
      const { markup, width, height } = serializeInlineSvgWithComputedStyles(svgEl);
      const pngUrl = await rasterizeSvgMarkupToPngDataUrl(markup, width, height);
      return pngUrl || '';
    })
  );

  return { imgDataUrls, svgPngUrls };
}

export async function applyPreparedMediaToRoot(
  rootEl: HTMLElement,
  prepared: PreparedCertificateMedia
): Promise<void> {
  const decodeWaiters: Promise<void>[] = [];

  const targetImgs = Array.from(rootEl.querySelectorAll<HTMLImageElement>('img')).filter(
    (img) => !img.closest('[data-html2canvas-ignore="true"]')
  );

  for (const img of targetImgs) {
    const attrSrc = img.getAttribute('src') || '';
    const lookupSrc =
      prepared.imgDataUrls.get(attrSrc) ||
      prepared.imgDataUrls.get(img.src) ||
      prepared.imgDataUrls.get(img.currentSrc);

    img.removeAttribute('crossorigin');
    img.removeAttribute('crossOrigin');
    img.loading = 'eager';
    img.decoding = 'sync';

    if (lookupSrc) {
      img.src = lookupSrc;
    }

    if (img.src) {
      decodeWaiters.push(
        (async () => {
          if (!img.complete) {
            await new Promise<void>((resolve) => {
              const timer = setTimeout(resolve, 4000);
              const done = () => {
                clearTimeout(timer);
                resolve();
              };
              img.addEventListener('load', done, { once: true });
              img.addEventListener('error', done, { once: true });
            });
          }
          if (typeof img.decode === 'function') {
            await img.decode().catch(() => {});
          }
        })()
      );
    }
  }

  const targetSvgs = Array.from(rootEl.querySelectorAll<SVGSVGElement>('svg')).filter(
    (svg) => !svg.closest('[data-html2canvas-ignore="true"]')
  );

  targetSvgs.forEach((svgEl, idx) => {
    const pngUrl = prepared.svgPngUrls[idx];
    if (!pngUrl) return;

    const ownerDoc = rootEl.ownerDocument || document;
    const replacement = ownerDoc.createElement('img');
    replacement.src = pngUrl;
    replacement.alt = svgEl.getAttribute('aria-label') || '';
    replacement.loading = 'eager';
    replacement.decoding = 'sync';

    const attrW = parseSvgNumericAttr(svgEl.getAttribute('width'));
    const attrH = parseSvgNumericAttr(svgEl.getAttribute('height'));
    const existingStyle = svgEl.getAttribute('style') || '';

    if (existingStyle) {
      replacement.setAttribute('style', existingStyle);
    }
    if (!replacement.style.width && attrW > 0) {
      replacement.style.width = `${attrW}px`;
    }
    if (!replacement.style.height && attrH > 0) {
      replacement.style.height = `${attrH}px`;
    }
    if (!replacement.style.display) {
      replacement.style.display = 'block';
    }
    replacement.style.objectFit = 'contain';
    replacement.style.flexShrink = '0';

    svgEl.parentNode?.replaceChild(replacement, svgEl);

    decodeWaiters.push(
      (async () => {
        if (!replacement.complete) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 4000);
            const done = () => {
              clearTimeout(timer);
              resolve();
            };
            replacement.addEventListener('load', done, { once: true });
            replacement.addEventListener('error', done, { once: true });
          });
        }
        if (typeof replacement.decode === 'function') {
          await replacement.decode().catch(() => {});
        }
      })()
    );
  });

  if (decodeWaiters.length > 0) {
    await Promise.all(decodeWaiters);
  }
}

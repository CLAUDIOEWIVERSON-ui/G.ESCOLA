import { toast } from 'sonner';

export interface PDFExportOptions {
  orientation?: 'landscape' | 'portrait';
  filename?: string;
  scale?: number;
}

/**
 * Standard neutral avatar SVG in data-uri format as fail-safe fallback
 * if an external photo fails CORS or network checks.
 */
const FALLBACK_AVATAR_SVG = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="%2394a3b8"><rect width="100" height="100" fill="%23f1f5f9"/><circle cx="50" cy="38" r="22"/><path d="M16 90c0-18.78 15.22-34 34-34s34 15.22 34 34z"/></svg>';

/**
 * Robust loader for html2canvas-pro (with fallback to html2canvas) to support Tailwind v4, oklch colors and modern CSS.
 */
let html2CanvasLoadPromise: Promise<any> | null = null;

function extractHtml2CanvasFn(mod: any): any {
  if (!mod) return null;
  if (typeof mod === 'function') return mod;
  if (typeof mod.default === 'function') return mod.default;
  if (typeof mod.html2canvas === 'function') return mod.html2canvas;
  return null;
}

function loadStaticHtml2CanvasPro(): Promise<any> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      reject(new Error('Ambiente sem navegador.'));
      return;
    }

    const existingFn = extractHtml2CanvasFn((window as any).html2canvas);
    if (existingFn) {
      resolve(existingFn);
      return;
    }

    const scriptId = 'html2canvas-pro-static-script';
    const existingScript = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existingScript) {
      if (existingScript.dataset.loaded === 'true') {
        const fn = extractHtml2CanvasFn((window as any).html2canvas);
        if (fn) {
          resolve(fn);
          return;
        }
      }
      existingScript.addEventListener(
        'load',
        () => {
          const fn = extractHtml2CanvasFn((window as any).html2canvas);
          if (fn) resolve(fn);
          else reject(new Error('html2canvas-pro carregado sem função exportada.'));
        },
        { once: true }
      );
      existingScript.addEventListener('error', () => reject(new Error('Falha ao carregar /vendor/html2canvas-pro.min.js')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.id = scriptId;
    script.src = '/vendor/html2canvas-pro.min.js';
    script.async = true;
    script.onload = () => {
      script.dataset.loaded = 'true';
      const fn = extractHtml2CanvasFn((window as any).html2canvas);
      if (fn) resolve(fn);
      else reject(new Error('html2canvas-pro carregado sem função exportada.'));
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Falha ao carregar /vendor/html2canvas-pro.min.js'));
    };
    document.head.appendChild(script);
  });
}

export async function getHtml2Canvas(): Promise<any> {
  if (typeof window !== 'undefined') {
    const cached = extractHtml2CanvasFn((window as any).html2canvas);
    if (cached) return cached;
  }

  if (html2CanvasLoadPromise) {
    return html2CanvasLoadPromise;
  }

  html2CanvasLoadPromise = (async () => {
    try {
      return await loadStaticHtml2CanvasPro();
    } catch (staticErr) {
      console.warn('Falha ao carregar html2canvas-pro estático, tentando import dinâmico:', staticErr);
    }

    try {
      const mod = await import('html2canvas-pro');
      const fn = extractHtml2CanvasFn(mod);
      if (fn) return fn;
    } catch (esmErr) {
      console.error('Falha ao carregar html2canvas-pro:', esmErr);
    }

    html2CanvasLoadPromise = null;
    const chunkErr = new Error(
      'Módulo gráfico do PDF indisponível no momento (Failed to load chunk). Recarregue a página ou use o botão "Imprimir".'
    );
    chunkErr.name = 'ChunkLoadError';
    throw chunkErr;
  })();

  try {
    return await html2CanvasLoadPromise;
  } catch (err) {
    html2CanvasLoadPromise = null;
    throw err;
  }
}

/**
 * Converts remote image URLs to inline Base64 data-URIs safely.
 * This guarantees zero CORS errors, avoids Cloudflare cookie blocking (__cf_bm),
 * and prevents the canvas from becoming tainted during PDF rendering.
 */
async function convertImgToBase64(imgElement: HTMLImageElement): Promise<void> {
  const src = imgElement.src;
  if (!src || src.startsWith('data:')) {
    return;
  }

  try {
    // Attempt fetch with anonymous CORS credentials omitted
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const response = await fetch(src, {
      mode: 'cors',
      credentials: 'omit',
      cache: 'force-cache',
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const blob = await response.blob();
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Formato de imagem inválido'));
        }
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });

    imgElement.crossOrigin = 'anonymous';
    imgElement.src = base64;
  } catch {
    // If CORS or network fails, gracefully replace with a crisp neutral silhouette
    // so html2canvas never crashes or taints the canvas.
    imgElement.crossOrigin = 'anonymous';
    imgElement.src = FALLBACK_AVATAR_SVG;
  }
}

/**
 * Sanitizes all <img> elements inside a DOM tree to Base64 in parallel.
 */
async function inlineAllImagesInElement(root: HTMLElement): Promise<void> {
  const images = Array.from(root.querySelectorAll<HTMLImageElement>('img'));
  if (images.length === 0) return;

  // Process in small batches so we don't overwhelm network
  const promises = images.map((img) => convertImgToBase64(img));
  await Promise.allSettled(promises);
}

/**
 * Directly downloads/saves the PDF without prompting with intermediate modal dialogs.
 */
export async function savePDFWithDialog(
  pdfOrBlob: any,
  suggestedFilename: string
): Promise<boolean> {
  const sanitizedFilename = (suggestedFilename || 'documento.pdf')
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\s+/g, '_');
  const finalFilename = sanitizedFilename.endsWith('.pdf') ? sanitizedFilename : `${sanitizedFilename}.pdf`;

  try {
    if (pdfOrBlob && typeof pdfOrBlob.save === 'function') {
      pdfOrBlob.save(finalFilename);
      return true;
    }

    let blob: Blob;
    if (pdfOrBlob instanceof Blob) {
      blob = pdfOrBlob;
    } else if (pdfOrBlob && typeof pdfOrBlob.output === 'function') {
      blob = pdfOrBlob.output('blob');
    } else {
      blob = new Blob([pdfOrBlob], { type: 'application/pdf' });
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = finalFilename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (document.body.contains(a)) {
        document.body.removeChild(a);
      }
      URL.revokeObjectURL(url);
    }, 1000);
    return true;
  } catch (extractErr) {
    console.error('Erro ao baixar documento PDF:', extractErr);
    return false;
  }
}

interface CloneTableMetric {
  top: number;
  bottom: number;
  headerBottom: number;
  firstBodyRowBottom: number;
}

interface CloneHeaderMetric {
  top: number;
  bottom: number;
  minKeepWithBottom: number;
}

interface CloneLayoutMetrics {
  containerHeight: number;
  rowBreaks: number[];
  tables: CloneTableMetric[];
  headerBlocks: CloneHeaderMetric[];
  avoidBreakBlocks: { top: number; bottom: number }[];
  forcedBreaks: number[];
}

function isVisibleInClone(el: HTMLElement, win: Window): boolean {
  const style = win.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function collectLayoutMetrics(root: HTMLElement, doc: Document): CloneLayoutMetrics {
  const win = doc.defaultView || window;
  const containerRect = root.getBoundingClientRect();
  const containerHeight = containerRect.height || root.offsetHeight || root.scrollHeight || 1;

  const rowBreaks: number[] = [];
  const rows = Array.from(root.querySelectorAll<HTMLTableRowElement>('tr'));
  for (const tr of rows) {
    if (!isVisibleInClone(tr, win)) continue;
    const r = tr.getBoundingClientRect();
    const bottomPx = r.bottom - containerRect.top;
    if (bottomPx > 0) rowBreaks.push(bottomPx);
  }
  rowBreaks.sort((a, b) => a - b);

  const tables: CloneTableMetric[] = [];
  const tableEls = Array.from(root.querySelectorAll<HTMLTableElement>('table'));
  for (const tbl of tableEls) {
    if (!isVisibleInClone(tbl, win)) continue;
    const r = tbl.getBoundingClientRect();
    const top = r.top - containerRect.top;
    const bottom = r.bottom - containerRect.top;
    const thead = tbl.querySelector('thead');
    const firstRow = tbl.querySelector('tr');
    const firstBodyRow = tbl.querySelector('tbody tr') || tbl.querySelectorAll('tr')[1] || firstRow;
    const headerBottom = thead
      ? thead.getBoundingClientRect().bottom - containerRect.top
      : firstRow
        ? firstRow.getBoundingClientRect().bottom - containerRect.top
        : top;
    const firstBodyRowBottom = firstBodyRow
      ? firstBodyRow.getBoundingClientRect().bottom - containerRect.top
      : headerBottom;
    tables.push({ top, bottom, headerBottom, firstBodyRowBottom });
  }
  tables.sort((a, b) => a.top - b.top);

  const headerBlocks: CloneHeaderMetric[] = [];
  const headers = Array.from(
    root.querySelectorAll<HTMLElement>('.print-section-header, .print-avoid-break-after, thead')
  );
  for (const h of headers) {
    if (!isVisibleInClone(h, win)) continue;
    const r = h.getBoundingClientRect();
    const top = r.top - containerRect.top;
    const bottom = r.bottom - containerRect.top;
    let minKeepWithBottom = bottom + 140;

    if (h.tagName.toLowerCase() === 'thead') {
      const parentTable = h.closest('table');
      const firstBodyRow = parentTable?.querySelector('tbody tr');
      if (firstBodyRow && isVisibleInClone(firstBodyRow as HTMLElement, win)) {
        minKeepWithBottom = Math.max(
          bottom + 40,
          firstBodyRow.getBoundingClientRect().bottom - containerRect.top
        );
      }
    } else {
      // Find the next visible sibling block or first item inside it so header never orphans
      let sibling = h.nextElementSibling as HTMLElement | null;
      while (sibling && !isVisibleInClone(sibling, win)) {
        sibling = sibling.nextElementSibling as HTMLElement | null;
      }
      if (sibling) {
        const firstChildItem =
          sibling.querySelector<HTMLElement>(
            'tr, .relatorio-card, .relatorio-questao-item, .relatorio-comentario-item, .print-avoid-break, .break-inside-avoid'
          ) || sibling;
        if (isVisibleInClone(firstChildItem, win)) {
          const itemRect = firstChildItem.getBoundingClientRect();
          const itemBottom = itemRect.bottom - containerRect.top;
          if (itemRect.height <= 680) {
            minKeepWithBottom = Math.max(bottom + 40, itemBottom);
          } else {
            minKeepWithBottom = Math.max(bottom + 40, itemRect.top - containerRect.top + 180);
          }
        }
      }
    }

    headerBlocks.push({ top, bottom, minKeepWithBottom });
  }
  headerBlocks.sort((a, b) => a.top - b.top);

  const avoidBreakBlocks: { top: number; bottom: number }[] = [];
  const avoids = Array.from(
    root.querySelectorAll<HTMLElement>(
      '.print-avoid-break, .break-inside-avoid, .avoid-break, .print-avoid-page-break, [data-avoid-break="true"], .print-summary-box, .print-signature, .print-turma-unit, .relatorio-card, .relatorio-questao-item, .relatorio-comentario-item'
    )
  );
  for (const b of avoids) {
    if (!isVisibleInClone(b, win)) continue;
    const r = b.getBoundingClientRect();
    avoidBreakBlocks.push({
      top: r.top - containerRect.top,
      bottom: r.bottom - containerRect.top,
    });
  }
  avoidBreakBlocks.sort((a, b) => a.top - b.top);

  const forcedBreaks: number[] = [];
  const pageBreakElements = Array.from(
    root.querySelectorAll<HTMLElement>(
      '.print-page-break, .page-break-before, .break-before-page, [data-page-break="true"], .print\\:page-break-before, .print\\:break-before-page'
    )
  );
  for (const pbe of pageBreakElements) {
    const style = win.getComputedStyle(pbe);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const r = pbe.getBoundingClientRect();
    const topY = r.top - containerRect.top;
    if (topY > 20 && topY < containerHeight - 20) {
      forcedBreaks.push(topY);
    }
  }
  forcedBreaks.sort((a, b) => a - b);

  return {
    containerHeight,
    rowBreaks,
    tables,
    headerBlocks,
    avoidBreakBlocks,
    forcedBreaks,
  };
}

function sliceHasVisibleInk(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  if (width <= 0 || height <= 0) return false;
  try {
    const imgData = ctx.getImageData(0, 0, width, height).data;
    const strideY = Math.max(1, Math.floor(height / 80));
    const strideX = Math.max(1, Math.floor(width / 80));
    for (let y = 0; y < height; y += strideY) {
      const rowOffset = y * width * 4;
      for (let x = 0; x < width; x += strideX) {
        const idx = rowOffset + x * 4;
        const a = imgData[idx + 3];
        if (a > 10 && (imgData[idx] < 247 || imgData[idx + 1] < 247 || imgData[idx + 2] < 247)) {
          return true;
        }
      }
    }
    return false;
  } catch {
    return height > 24;
  }
}

/**
 * Downloads a DOM element as a crisp, single-page or multi-page A4 PDF.
 */
export async function downloadElementAsPDF(
  elementId: string,
  options: PDFExportOptions = {}
): Promise<boolean> {
  const {
    orientation = 'landscape',
    filename = 'documento.pdf',
    scale = 2
  } = options;

  const targetElem = document.getElementById(elementId);
  if (!targetElem) {
    toast.error('Elemento do documento não foi encontrado para exportação.');
    return false;
  }

  const toastId = toast.loading('Processando imagens e gerando PDF...');

  const computedStyle = window.getComputedStyle(targetElem);
  const isElementHidden = computedStyle.display === 'none' || targetElem.classList.contains('hidden');

  const originalDisplay = targetElem.style.display;
  const originalPosition = targetElem.style.position;
  const originalLeft = targetElem.style.left;
  const originalTop = targetElem.style.top;
  const originalWidth = targetElem.style.width;
  const originalZIndex = targetElem.style.zIndex;
  const originalVisibility = targetElem.style.visibility;
  const originalBg = targetElem.style.backgroundColor;
  const hadHiddenClass = targetElem.classList.contains('hidden');

  try {
    if (isElementHidden) {
      if (hadHiddenClass) {
        targetElem.classList.remove('hidden');
      }
      targetElem.style.setProperty('display', 'block', 'important');
      targetElem.style.setProperty('position', 'fixed', 'important');
      targetElem.style.setProperty('left', '-99999px', 'important');
      targetElem.style.setProperty('top', '0px', 'important');
      targetElem.style.setProperty('width', orientation === 'landscape' ? '1280px' : '960px', 'important');
      targetElem.style.setProperty('z-index', '-99999', 'important');
      targetElem.style.setProperty('visibility', 'visible', 'important');
      targetElem.style.setProperty('background-color', '#ffffff', 'important');

      // Wait a frame for browser reflow
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 60)));
    }

    const html2canvas = await getHtml2Canvas();
    const { jsPDF } = await import('jspdf');

    // Adapt scale to avoid exceeding browser GPU canvas limits on very long reports
    const targetHeight = targetElem.offsetHeight || targetElem.scrollHeight || 1000;
    let effectiveScale = scale;
    if (targetHeight * effectiveScale > 10000) {
      effectiveScale = Math.max(1.0, Math.floor((10000 / targetHeight) * 10) / 10);
    }

    // Inline all remote images to Base64 in targetElem before rendering canvas
    try {
      await inlineAllImagesInElement(targetElem);
    } catch (inlineErr) {
      console.warn('Pré-processamento de imagens:', inlineErr);
    }

    let cloneMetrics: CloneLayoutMetrics | null = null;

    // Create a temporary clone with forced white background and clean dimensions
    const canvas = await html2canvas(targetElem, {
      scale: effectiveScale,
      useCORS: true,
      allowTaint: false,
      logging: false,
      backgroundColor: '#ffffff',
      windowWidth: orientation === 'landscape' ? 1400 : 1000,
      onclone: async (clonedDoc: Document) => {
        const clonedElem = clonedDoc.getElementById(elementId);
        if (clonedElem) {
          clonedElem.classList.remove('hidden');
          clonedElem.style.setProperty('display', 'block', 'important');
          clonedElem.style.setProperty('position', 'static', 'important');
          clonedElem.style.setProperty('left', '0', 'important');
          clonedElem.style.setProperty('top', '0', 'important');
          clonedElem.style.setProperty('width', orientation === 'landscape' ? '1280px' : '960px', 'important');
          clonedElem.style.setProperty('visibility', 'visible', 'important');
          clonedElem.style.setProperty('color', '#000000', 'important');
          clonedElem.style.setProperty('background-color', '#ffffff', 'important');
          clonedElem.style.setProperty('box-shadow', 'none', 'important');
          clonedElem.style.setProperty('border', 'none', 'important');

          // Hide elements marked as print:hidden, no-print, screen-only, or data-print-hidden
          const hiddenInPrint = clonedElem.querySelectorAll(
            '.print\\:hidden, .no-print, .screen-only-inline, [data-print-hidden="true"], [class*="print:hidden"]'
          );
          hiddenInPrint.forEach((el) => {
            (el as HTMLElement).style.setProperty('display', 'none', 'important');
          });

          // Show print-only elements inside PDF export
          clonedElem.querySelectorAll('.print-only-inline').forEach((el) => {
            (el as HTMLElement).style.setProperty('display', 'inline', 'important');
          });
          clonedElem.querySelectorAll('.print-only-inline-block').forEach((el) => {
            (el as HTMLElement).style.setProperty('display', 'inline-block', 'important');
          });
          clonedElem.querySelectorAll('.print-only-block').forEach((el) => {
            (el as HTMLElement).style.setProperty('display', 'block', 'important');
          });
          clonedElem.querySelectorAll('.print-only-flex').forEach((el) => {
            (el as HTMLElement).style.setProperty('display', 'flex', 'important');
          });

          // Apply common Tailwind print: layout utilities in screen-mode PDF rendering
          clonedElem.querySelectorAll('[class*="print:max-h-none"]').forEach((el) => {
            (el as HTMLElement).style.setProperty('max-height', 'none', 'important');
          });
          clonedElem.querySelectorAll('[class*="print:overflow-visible"]').forEach((el) => {
            (el as HTMLElement).style.setProperty('overflow', 'visible', 'important');
          });
          clonedElem.querySelectorAll('[class*="print:grid-cols-1"]').forEach((el) => {
            (el as HTMLElement).style.setProperty('grid-template-columns', 'repeat(1, minmax(0, 1fr))', 'important');
          });
          clonedElem.querySelectorAll('[class*="print:grid-cols-2"]').forEach((el) => {
            (el as HTMLElement).style.setProperty('grid-template-columns', 'repeat(2, minmax(0, 1fr))', 'important');
          });
          clonedElem.querySelectorAll('[class*="print:grid-cols-3"]').forEach((el) => {
            (el as HTMLElement).style.setProperty('grid-template-columns', 'repeat(3, minmax(0, 1fr))', 'important');
          });

          // Preservar layout do cabeçalho oficial no impresso/PDF (Logo na esquerda, Texto na direita - igual à tela)
          const headerContainer = clonedDoc.getElementById('relatorio-avaliacao-turma-header-container');
          const headerLogo = clonedDoc.getElementById('relatorio-avaliacao-turma-header-logo');
          const headerText = clonedDoc.getElementById('relatorio-avaliacao-turma-header-text');
          if (headerContainer && headerLogo && headerText) {
            headerContainer.style.setProperty('display', 'flex', 'important');
            headerContainer.style.setProperty('flex-direction', 'row', 'important');
            headerContainer.style.setProperty('align-items', 'flex-start', 'important');
            headerLogo.style.setProperty('order', '1', 'important');
            headerText.style.setProperty('order', '2', 'important');
            headerText.style.setProperty('flex', '1 1 0%', 'important');
          }

          // Inline all images in the clone to base64 to eliminate any CORS / taint problems
          await inlineAllImagesInElement(clonedElem);

          // Helpers to preserve crisp white text on solid blue / dark backgrounds (including child elements like <th>, <span>, <svg>)
          const BLUE_OR_DARK_CLASS_RE =
            /^(bg-\[#(?:002776|001d59|003399|003b8e|004080|0a192f|0b1f44|1e3a8a|1e40af|1d4ed8|2563eb|312e81|3730a3|4338ca|4f46e5)\]|bg-(?:blue|indigo|sky)-(?:600|700|800|900|950)|bg-cyan-(?:700|800|900|950)|bg-slate-(?:800|900|950))$/i;

          const hasSolidBlueOrDarkClass = (el: HTMLElement): boolean => {
            if (el.classList.contains('section-blue-bar') || el.classList.contains('banner-bg-blue')) {
              return true;
            }
            for (const cls of Array.from(el.classList)) {
              if (BLUE_OR_DARK_CLASS_RE.test(cls)) return true;
            }
            return false;
          };

          const parseBgLuminance = (bg: string): { isOpaque: boolean; lum: number } | null => {
            if (!bg || bg === 'transparent' || bg === 'none') return null;
            const trimmed = bg.trim().toLowerCase();

            // rgb(...) / rgba(...)
            const rgbMatch = trimmed.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/);
            if (rgbMatch) {
              const r = parseFloat(rgbMatch[1]);
              const g = parseFloat(rgbMatch[2]);
              const b = parseFloat(rgbMatch[3]);
              const a = rgbMatch[4] !== undefined ? parseFloat(rgbMatch[4]) : 1;
              if (a < 0.65) return null;
              const toLin = (v: number) => {
                const s = v / 255;
                return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
              };
              const lum = 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
              return { isOpaque: true, lum };
            }

            // oklch(L C H / A)
            const oklchMatch = trimmed.match(/^oklch\(\s*([\d.]+)%?\s+[\d.]+\s+[\d.]+(?:\s*\/\s*([\d.]+)%?)?\s*\)$/);
            if (oklchMatch) {
              let l = parseFloat(oklchMatch[1]);
              if (trimmed.includes('%')) l = l / 100;
              const aRaw = oklchMatch[2];
              let a = 1;
              if (aRaw !== undefined) {
                a = parseFloat(aRaw);
                if (a > 1) a = a / 100;
              }
              if (a < 0.65) return null;
              return { isOpaque: true, lum: l < 0.62 ? 0.1 : 0.9 };
            }

            // hex #rgb / #rrggbb
            const hexMatch = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
            if (hexMatch) {
              const h = hexMatch[1];
              const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
              const r = parseInt(full.slice(0, 2), 16);
              const g = parseInt(full.slice(2, 4), 16);
              const b = parseInt(full.slice(4, 6), 16);
              const toLin = (v: number) => {
                const s = v / 255;
                return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
              };
              const lum = 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
              return { isOpaque: true, lum };
            }

            return null;
          };

          const win = clonedDoc.defaultView;
          const isOnDarkOrBlueBackground = (el: HTMLElement): boolean => {
            let curr: HTMLElement | null = el;
            while (curr && curr !== clonedElem.parentElement) {
              if (curr.classList.contains('btn-print-sheet')) return false;
              if (hasSolidBlueOrDarkClass(curr)) return true;
              const inlineBg = parseBgLuminance(curr.style?.backgroundColor || '');
              if (inlineBg) {
                return inlineBg.lum < 0.42;
              }
              if (win) {
                const compBg = parseBgLuminance(win.getComputedStyle(curr).backgroundColor || '');
                if (compBg) {
                  return compBg.lum < 0.42;
                }
              }
              if (curr === clonedElem) break;
              curr = curr.parentElement;
            }
            return false;
          };

          // Ensure all text elements are strictly visible: white on blue/dark backgrounds, crisp dark otherwise
          const allText = clonedElem.querySelectorAll('*');
          allText.forEach((node) => {
            const htmlNode = node as HTMLElement;
            if (!htmlNode.style) return;
            if (isOnDarkOrBlueBackground(htmlNode)) {
              htmlNode.style.setProperty('color', '#ffffff', 'important');
              htmlNode.style.setProperty('-webkit-text-fill-color', '#ffffff', 'important');
              return;
            }
            if (htmlNode.classList.contains('text-emerald-700') || htmlNode.classList.contains('text-emerald-800')) {
              htmlNode.style.color = '#047857';
            } else if (htmlNode.classList.contains('text-rose-700') || htmlNode.classList.contains('text-rose-800')) {
              htmlNode.style.color = '#be123c';
            } else if (htmlNode.classList.contains('text-amber-700') || htmlNode.classList.contains('text-amber-800')) {
              htmlNode.style.color = '#b45309';
            } else if (htmlNode.classList.contains('text-blue-900')) {
              htmlNode.style.color = '#1e3a8a';
            } else if (htmlNode.classList.contains('text-red-600') || htmlNode.classList.contains('text-red-700') || htmlNode.classList.contains('text-red-800')) {
              htmlNode.style.color = '#b91c1c';
            } else if (!htmlNode.classList.contains('badge') && !htmlNode.style.backgroundColor) {
              htmlNode.style.color = '#000000';
            }
          });

          // Force layout reflow and extract metrics directly from the rendered clone
          void clonedElem.offsetHeight;
          cloneMetrics = collectLayoutMetrics(clonedElem, clonedDoc);
        }
      }
    });

    if (!canvas || canvas.width <= 0 || canvas.height < 50) {
      console.warn('Canvas gerado com altura insuficiente. Usando impressão isolada como fallback.');
      toast.dismiss(toastId);
      printElementIsolated(elementId, { title: filename, orientation });
      return true;
    }

    let imgData: string;
    let imgFormat: 'JPEG' | 'PNG' = 'JPEG';
    try {
      imgData = canvas.toDataURL('image/jpeg', 0.95);
      imgFormat = 'JPEG';
    } catch (taintErr: any) {
      console.warn('JPEG export falhou, tentando fallback em PNG:', taintErr);
      try {
        imgData = canvas.toDataURL('image/png');
        imgFormat = 'PNG';
      } catch (pngErr: any) {
        console.warn('Exportação do canvas bloqueada, acionando impressão do sistema:', pngErr);
        toast.dismiss(toastId);
        toast.info('Abrindo diálogo do sistema para salvar o documento em PDF...', { duration: 5000 });
        printElementIsolated(elementId, { title: filename, orientation });
        return true;
      }
    }

    const pdf = new jsPDF({
      orientation: orientation,
      unit: 'mm',
      format: 'a4',
      compress: true
    });

    const pdfWidth = orientation === 'landscape' ? 297 : 210;
    const pdfHeight = orientation === 'landscape' ? 210 : 297;

    // Safe margins (in mm)
    const marginX = orientation === 'landscape' ? 12 : 10;
    const marginY = orientation === 'landscape' ? 10 : 10;
    const contentWidth = pdfWidth - (marginX * 2);
    const contentHeight = pdfHeight - (marginY * 2);

    const imgHeight = (canvas.width > 0) ? (canvas.height * contentWidth) / canvas.width : contentHeight;

    if (imgHeight <= contentHeight * 1.05) {
      // Fits on a single page with margins (with up to 5% safe scaling tolerance)
      const renderHeight = Math.min(imgHeight, contentHeight);
      pdf.addImage(imgData, imgFormat, marginX, marginY, contentWidth, renderHeight, undefined, 'FAST');

      // Page footer
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      pdf.text(
        `Missão de Assessoria Naval do Brasil • Emissão: ${new Date().toLocaleDateString('pt-BR')}`,
        marginX,
        pdfHeight - 4
      );
      pdf.text('Página 1 de 1', pdfWidth - marginX, pdfHeight - 4, { align: 'right' });
    } else {
      // Multi-page document: Use smart row-aligned & header-protected canvas slicing
      const metrics = cloneMetrics && cloneMetrics.containerHeight > 0
        ? cloneMetrics
        : collectLayoutMetrics(targetElem, document);

      const scaleY = canvas.height / (metrics.containerHeight || 1);
      const rowBreaks = metrics.rowBreaks.map((y) => y * scaleY);
      const tables = metrics.tables.map((t) => ({
        top: t.top * scaleY,
        bottom: t.bottom * scaleY,
        headerBottom: t.headerBottom * scaleY,
        firstBodyRowBottom: t.firstBodyRowBottom * scaleY,
      }));
      const headerBlocks = metrics.headerBlocks.map((h) => ({
        top: h.top * scaleY,
        bottom: h.bottom * scaleY,
        minKeepWithBottom: h.minKeepWithBottom * scaleY,
      }));
      const avoidBreakBlocks = metrics.avoidBreakBlocks.map((b) => ({
        top: b.top * scaleY,
        bottom: b.bottom * scaleY,
      }));
      const forcedBreaks = metrics.forcedBreaks.map((y) => y * scaleY);

      const maxPageCanvasHeight = (contentHeight / contentWidth) * canvas.width;
      const cuts: number[] = [0];
      let currentTop = 0;

      while (currentTop < canvas.height) {
        if (canvas.height - currentTop <= maxPageCanvasHeight * 1.03) {
          cuts.push(canvas.height);
          break;
        }

        const idealBottom = currentTop + maxPageCanvasHeight;
        let chosenCut = idealBottom;

        // Only honor forced break if the current page already has real content and remaining content is non-trivial
        const nextForced = forcedBreaks.find(
          (fb) => fb > currentTop + maxPageCanvasHeight * 0.22 && fb <= idealBottom && canvas.height - fb > 40
        );
        if (nextForced) {
          chosenCut = nextForced;
          cuts.push(chosenCut);
          currentTop = chosenCut;
          continue;
        }

        // A. Whole-table protection:
        // - If a table crosses idealBottom and fits on 1 page -> move ENTIRE table to next page.
        // - If a table is > 1 page tall -> never leave only its header (or <1 body row) at the bottom of the page.
        let blockCut: number | null = null;
        for (const t of tables) {
          const tableHeight = t.bottom - t.top;
          if (t.top > currentTop + 20 && t.top < idealBottom) {
            if (tableHeight <= maxPageCanvasHeight * 0.94 && t.bottom > idealBottom) {
              if (t.top - currentTop >= maxPageCanvasHeight * 0.14) {
                const candidateCut = Math.max(currentTop + 30, t.top - 6 * scaleY);
                if (blockCut === null || candidateCut < blockCut) {
                  blockCut = candidateCut;
                }
              }
            } else if (t.firstBodyRowBottom + 8 * scaleY > idealBottom) {
              if (t.top - currentTop >= maxPageCanvasHeight * 0.14) {
                const candidateCut = Math.max(currentTop + 30, t.top - 6 * scaleY);
                if (blockCut === null || candidateCut < blockCut) {
                  blockCut = candidateCut;
                }
              }
            }
          }
        }

        // B. Avoid-break blocks (cards, charts, summaries, signatures, question items, comments)
        for (const b of avoidBreakBlocks) {
          const blockHeight = b.bottom - b.top;
          if (blockHeight >= maxPageCanvasHeight * 0.94) {
            continue;
          }

          const crosses = b.top > currentTop + 25 && b.top < idealBottom && b.bottom > idealBottom;
          const tooCloseToEnd =
            b.top > currentTop + 60 &&
            b.top < idealBottom &&
            idealBottom - b.top < 45 * scaleY &&
            blockHeight > 60 * scaleY;

          if (crosses || tooCloseToEnd) {
            if (b.top - currentTop >= maxPageCanvasHeight * 0.12) {
              const candidateCut = Math.max(currentTop + 30, b.top - 6 * scaleY);
              if (blockCut === null || candidateCut < blockCut) {
                blockCut = candidateCut;
              }
            }
          }
        }

        // C. Snap to best table row boundary <= idealBottom
        const eligibleRows = rowBreaks.filter(
          (y) => y > currentTop + maxPageCanvasHeight * 0.25 && y <= idealBottom
        );

        if (blockCut !== null && eligibleRows.length === 0) {
          chosenCut = blockCut;
        } else if (eligibleRows.length > 0) {
          const lastRowBottom = eligibleRows[eligibleRows.length - 1];
          chosenCut = blockCut !== null ? Math.min(blockCut, lastRowBottom) : lastRowBottom;
        } else {
          chosenCut = blockCut !== null ? blockCut : idealBottom;
        }

        // D. Prevent orphaned headers (thead or .print-section-header) at the bottom of the page:
        // If header + first item/row doesn't fit before chosenCut, pull the cut UP to header.top
        // so header + content start cleanly together on the next page!
        let adjustedForHeader = true;
        let guardLoops = 0;
        while (adjustedForHeader && guardLoops < 4) {
          adjustedForHeader = false;
          guardLoops++;
          for (const h of headerBlocks) {
            if (h.top > currentTop + 15 && h.top < chosenCut) {
              const needsMove =
                h.minKeepWithBottom > chosenCut || chosenCut - h.bottom < 95 * scaleY;
              if (needsMove && h.top - currentTop >= maxPageCanvasHeight * 0.10) {
                const candidateCut = Math.max(currentTop + 30, h.top - 6 * scaleY);
                if (candidateCut < chosenCut) {
                  chosenCut = candidateCut;
                  adjustedForHeader = true;
                  break;
                }
              }
            }
          }
        }

        // Safeguard against infinite loop
        if (chosenCut <= currentTop + 60) {
          chosenCut = idealBottom;
        }

        cuts.push(chosenCut);
        currentTop = chosenCut;
      }

      // 3. Slice master canvas cleanly per page, discarding any empty/blank slices
      const nonBlankPages: { imgData: string; sliceHeightMm: number }[] = [];

      for (let p = 0; p < cuts.length - 1; p++) {
        const startY = Math.round(cuts[p]);
        const endY = Math.round(cuts[p + 1]);
        const sliceHeight = endY - startY;
        if (sliceHeight < 14) continue;

        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = sliceHeight;
        const pCtx = pageCanvas.getContext('2d');
        if (pCtx) {
          pCtx.fillStyle = '#ffffff';
          pCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          pCtx.drawImage(
            canvas,
            0, startY, canvas.width, sliceHeight,
            0, 0, canvas.width, sliceHeight
          );
          if (!sliceHasVisibleInk(pCtx, pageCanvas.width, pageCanvas.height)) {
            continue;
          }
        }

        nonBlankPages.push({
          imgData: pageCanvas.toDataURL('image/jpeg', 0.95),
          sliceHeightMm: (sliceHeight / canvas.width) * contentWidth,
        });
      }

      const totalPages = Math.max(1, nonBlankPages.length);
      nonBlankPages.forEach((page, idx) => {
        if (idx > 0) {
          pdf.addPage();
        }
        pdf.addImage(page.imgData, 'JPEG', marginX, marginY, contentWidth, page.sliceHeightMm, undefined, 'FAST');

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(100, 116, 139);
        pdf.text(
          `Missão de Assessoria Naval do Brasil • Emissão: ${new Date().toLocaleDateString('pt-BR')}`,
          marginX,
          pdfHeight - 4
        );
        pdf.text(
          `Página ${idx + 1} de ${totalPages}`,
          pdfWidth - marginX,
          pdfHeight - 4,
          { align: 'right' }
        );
      });
    }

    const sanitizedFilename = (filename || 'documento.pdf')
      .replace(/[/\\?%*:|"<>]/g, '_')
      .replace(/\s+/g, '_');
    const finalFilename = sanitizedFilename.endsWith('.pdf') ? sanitizedFilename : `${sanitizedFilename}.pdf`;
    
    const saved = await savePDFWithDialog(pdf, finalFilename);

    toast.dismiss(toastId);
    if (saved) {
      toast.success('PDF salvo com sucesso!');
      return true;
    } else {
      toast.info('Salvamento do arquivo cancelado.');
      return false;
    }
  } catch (err: any) {
    console.error('Erro ao gerar PDF:', err);
    toast.dismiss(toastId);
    const msg = `${err?.name || ''} ${err?.message || ''}`;
    if (/Loading chunk|Failed to load chunk|ChunkLoadError|failed to fetch/i.test(msg)) {
      toast.info('Módulo gráfico em atualização. Abrindo visualização de impressão para salvar como PDF...', { duration: 6000 });
      printElementIsolated(elementId, { title: filename, orientation });
      return true;
    }
    toast.error('Não foi possível gerar o PDF direto: ' + (err?.message || 'Erro inesperado.') + ' Dica: clique em "Imprimir Documento" para salvar como PDF.', { duration: 7000 });
    return false;
  } finally {
    if (isElementHidden && targetElem) {
      if (hadHiddenClass) {
        targetElem.classList.add('hidden');
      }
      targetElem.style.display = originalDisplay;
      targetElem.style.position = originalPosition;
      targetElem.style.left = originalLeft;
      targetElem.style.top = originalTop;
      targetElem.style.width = originalWidth;
      targetElem.style.zIndex = originalZIndex;
      targetElem.style.visibility = originalVisibility;
      targetElem.style.backgroundColor = originalBg;
    }
  }
}

/**
 * Prints a DOM element cleanly using an isolated, dedicated hidden iframe.
 * This guarantees zero background interference, zero duplicate pages, and correct A4 Landscape sizing.
 */
export function printElementIsolated(
  elementId: string, 
  customTitleOrOptions: string | { title?: string; orientation?: 'landscape' | 'portrait' } = 'Documento',
  maybeOptions: { orientation?: 'landscape' | 'portrait' } = {}
): void {
  let customTitle = 'Documento';
  let orientation: 'landscape' | 'portrait' = 'portrait';

  if (typeof customTitleOrOptions === 'string') {
    customTitle = customTitleOrOptions;
    orientation = maybeOptions.orientation || 'portrait';
  } else if (customTitleOrOptions && typeof customTitleOrOptions === 'object') {
    customTitle = customTitleOrOptions.title || 'Documento';
    orientation = customTitleOrOptions.orientation || maybeOptions.orientation || 'portrait';
  }

  const targetElem = document.getElementById(elementId);
  if (!targetElem) {
    toast.error('Elemento para impressão não encontrado.');
    return;
  }

  // Remove any previously created print iframe
  const existingIframe = document.getElementById('print-service-hidden-iframe');
  if (existingIframe) {
    existingIframe.remove();
  }

  // Create clean hidden iframe
  const iframe = document.createElement('iframe');
  iframe.id = 'print-service-hidden-iframe';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = orientation === 'landscape' ? '1122px' : '794px';
  iframe.style.height = '1px';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!doc) {
    // Fallback to standard window.print
    window.print();
    return;
  }

  // Collect existing compiled stylesheets from parent page for instant, accurate layout
  const parentStylesHtml = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
    .map((el) => el.outerHTML)
    .join('\n');

  // Extract element HTML
  const contentHtml = targetElem.outerHTML;

  let hasPrinted = false;
  const runMeasurementAndPrint = () => {
    if (hasPrinted) return;
    hasPrinted = true;
    try {
      const iframeDoc = iframe.contentWindow?.document || iframe.contentDocument;
      if (iframeDoc) {
        const pageMaxPx = orientation === 'landscape' ? 660 : 940;

        // Keep entire tables together whenever they fit within a single printed page
        // so a table header is never stranded at the bottom of a page.
        iframeDoc.querySelectorAll<HTMLTableElement>('table').forEach((tbl) => {
          const h = tbl.offsetHeight;
          if (h > 0 && h < pageMaxPx * 0.90) {
            tbl.style.setProperty('break-inside', 'avoid', 'important');
            tbl.style.setProperty('page-break-inside', 'avoid', 'important');
          } else if (h >= pageMaxPx * 0.90) {
            tbl.style.setProperty('break-inside', 'auto', 'important');
            tbl.style.setProperty('page-break-inside', 'auto', 'important');
          }
        });

        // Allow oversized (> 1 page) avoid-break containers to flow across pages rather than emitting blank pages
        iframeDoc
          .querySelectorAll<HTMLElement>('.relatorio-card, .print-avoid-break, .break-inside-avoid')
          .forEach((el) => {
            const h = el.offsetHeight;
            if (h >= pageMaxPx * 0.92) {
              el.style.setProperty('break-inside', 'auto', 'important');
              el.style.setProperty('page-break-inside', 'auto', 'important');
            }
          });

        // Strip trailing or empty consecutive page breaks that can produce blank pages
        iframeDoc.querySelectorAll<HTMLElement>('.print-page-break, [data-page-break="true"]').forEach((brk) => {
          if (!brk.nextElementSibling || !brk.previousElementSibling) {
            brk.remove();
          }
        });
      }

      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (e) {
      console.warn('Iframe print failed, falling back to window.print', e);
      window.print();
    }
  };

  iframe.onload = () => {
    setTimeout(runMeasurementAndPrint, 120);
  };

  doc.open();
  doc.write(`
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="utf-8">
      <title>${customTitle}</title>
      ${parentStylesHtml}
      <style>
        @page {
          size: A4 ${orientation};
          margin: ${orientation === 'landscape' ? '10mm 14mm 10mm 14mm' : '12mm 14mm 12mm 14mm'};
        }
        *, *::before, *::after {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        html, body {
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
          background-color: #ffffff !important;
          color: #000000 !important;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          width: 100% !important;
          height: auto !important;
        }
        #${elementId} {
          display: block !important;
          visibility: visible !important;
          position: static !important;
          width: 100% !important;
          max-width: 100% !important;
          margin: 0 auto !important;
          padding: 0 !important;
          background: #ffffff !important;
          background-color: #ffffff !important;
          color: #000000 !important;
          box-shadow: none !important;
          border: none !important;
        }
        #${elementId} * {
          visibility: visible !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        /* Fonte sempre branca sobre fundos azuis sólidos */
        .section-blue-bar,
        .section-blue-bar *,
        .banner-bg-blue,
        .banner-bg-blue *:not(.btn-print-sheet):not(.btn-print-sheet *),
        .bg-\[\#002776\],
        .bg-\[\#002776\] *,
        .bg-\[\#001d59\],
        .bg-\[\#001d59\] *,
        .bg-blue-600, .bg-blue-600 *,
        .bg-blue-700, .bg-blue-700 *,
        .bg-blue-800, .bg-blue-800 *,
        .bg-blue-900, .bg-blue-900 *,
        .bg-blue-950, .bg-blue-950 *,
        .bg-indigo-600, .bg-indigo-600 *,
        .bg-indigo-700, .bg-indigo-700 *,
        .bg-indigo-800, .bg-indigo-800 *,
        .bg-indigo-900, .bg-indigo-900 *,
        .bg-indigo-950, .bg-indigo-950 *,
        .bg-sky-600, .bg-sky-600 *,
        .bg-sky-700, .bg-sky-700 *,
        .bg-sky-800, .bg-sky-800 *,
        .bg-sky-900, .bg-sky-900 *,
        .bg-sky-950, .bg-sky-950 *,
        tr[style*="#002776"],
        tr[style*="#002776"] *,
        thead[style*="#002776"],
        thead[style*="#002776"] * {
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        table {
          width: 100% !important;
          border-collapse: collapse !important;
        }
        thead {
          display: table-header-group !important;
          break-inside: avoid !important;
          page-break-inside: avoid !important;
          break-after: avoid !important;
          page-break-after: avoid !important;
        }
        tfoot {
          display: table-footer-group !important;
          break-inside: avoid !important;
        }
        tr {
          page-break-inside: avoid !important;
          break-inside: avoid !important;
        }
        tbody tr:first-child {
          page-break-before: avoid !important;
          break-before: avoid !important;
        }
        th, td {
          page-break-inside: avoid !important;
          break-inside: avoid !important;
        }
        tbody {
          page-break-inside: auto !important;
          break-inside: auto !important;
        }
        .print-avoid-break,
        .break-inside-avoid,
        .avoid-break,
        .print-avoid-page-break,
        [data-avoid-break="true"],
        .print-summary-box,
        .print-signature,
        .print-turma-unit,
        .relatorio-card,
        .relatorio-questao-item,
        .relatorio-comentario-item {
          page-break-inside: avoid !important;
          break-inside: avoid !important;
        }
        .print-page-break:empty,
        .page-break-before:empty,
        .break-before-page:empty,
        [data-page-break="true"]:empty,
        .print\\:page-break-before:empty,
        .print\\:break-before-page:empty {
          height: 0 !important;
          min-height: 0 !important;
          margin: 0 !important;
          padding: 0 !important;
          border: none !important;
        }
        .print-page-break,
        .page-break-before,
        .break-before-page,
        [data-page-break="true"],
        .print\\:page-break-before,
        .print\\:break-before-page {
          page-break-before: always !important;
          break-before: page !important;
          clear: both !important;
          display: block !important;
        }
        .print-page-break-after,
        .page-break-after,
        .break-after-page,
        .print\\:page-break-after,
        .print\\:break-after-page {
          page-break-after: always !important;
          break-after: page !important;
          clear: both !important;
        }
        .print-section-header,
        .print-avoid-break-after {
          page-break-inside: avoid !important;
          break-inside: avoid !important;
          break-after: avoid !important;
          page-break-after: avoid !important;
        }
        .print-group-block {
          break-inside: auto !important;
          page-break-inside: auto !important;
        }
        .no-print, .print\\:hidden, .screen-only-inline, [data-print-hidden="true"] {
          display: none !important;
        }
        .print-only-inline {
          display: inline !important;
        }
        .print-only-inline-block {
          display: inline-block !important;
        }
        .print-only-block {
          display: block !important;
        }
        .print-only-flex {
          display: flex !important;
        }
        #relatorio-avaliacao-turma-header-container {
          display: flex !important;
          flex-direction: row !important;
          align-items: flex-start !important;
        }
        #relatorio-avaliacao-turma-header-logo {
          order: 1 !important;
        }
        #relatorio-avaliacao-turma-header-text {
          order: 2 !important;
          flex: 1 1 0% !important;
        }
      </style>
    </head>
    <body>
      ${contentHtml}
    </body>
    </html>
  `);
  doc.close();

  setTimeout(runMeasurementAndPrint, 700);
}

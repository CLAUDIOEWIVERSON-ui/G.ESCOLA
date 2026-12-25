'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bold, Check, Italic, SlidersHorizontal, Type } from 'lucide-react';
import {
  UniformFrameResult,
  buildUniformFrameDataUrl,
  getCachedUniformFrame,
} from '@/lib/certificateImageUtils';
import {
  CertificateDisciplineRow,
  CertificateLayerKey,
  CertificateSelectableObject,
  CertificateStudentContext,
  CertificateTemplateConfig,
  CertificateTextCase,
  adaptPortugueseStudentArticle,
  applyCertificateTextCase,
  computeBackTotals,
  cmToPx,
  formatCourseTitleCasePT,
  formatNameTitleCasePT,
  getCertificateElementZIndex,
  getCertificateSheetDimensions,
  groupCertificateRowsByModule,
  isFemaleStudentGenero,
  resolveCertificateBodySegments,
  resolveCertificateFontCss,
  resolveCertificateTextTransform,
  resolveCustomTextBoxCase,
  resolveSimplePlaceholders,
  splitBodyAroundParticipantToken,
} from '@/lib/certificateTypes';

export type DraggableCertificateElement =
  | 'logoEsquerda'
  | 'logoCentro'
  | 'logoDireita'
  | 'titulo'
  | 'texto'
  | 'data'
  | 'assinaturaPrincipal'
  | 'segundaAssinatura'
  | 'marcaDaguaFrente'
  | 'logoEsquerdaVerso'
  | 'logoCentroVerso'
  | 'logoDireitaVerso'
  | 'versoTitulo'
  | 'versoTabela'
  | 'marcaDaguaVerso';

interface SheetBox {
  element: DraggableCertificateElement;
  label: string;
  left: number;
  right: number;
  centerX: number;
  top: number;
  bottom: number;
  centerY: number;
}

interface HorizontalAlignmentGuide {
  id: string;
  y: number;
  x1: number;
  x2: number;
  variant: 'aligned' | 'reference' | 'current';
  label?: string;
}

interface VerticalAlignmentGuide {
  id: string;
  x: number;
  y1: number;
  y2: number;
  label?: string;
}

export interface CertificateSheetClickContext {
  clientX: number;
  clientY: number;
  side: 'front' | 'back';
  relX: number;
  relY: number;
  targetObject: CertificateSelectableObject;
  clickedEmptyArea?: boolean;
}

interface CertificateSheetProps {
  template: CertificateTemplateConfig;
  student: CertificateStudentContext;
  side: 'front' | 'back';
  elementId?: string;
  scale?: number;
  interactiveDrag?: boolean;
  textEditMode?: boolean;
  selectedObject?: CertificateSelectableObject | null;
  onSelectObject?: (obj: CertificateSelectableObject) => void;
  onOpenClickMenu?: (ctx: CertificateSheetClickContext) => void;
  onCloseClickMenu?: () => void;
  onRightClickSelectObject?: (obj: CertificateSelectableObject) => void;
  onUpdateTemplate?: (
    updater: (prev: CertificateTemplateConfig) => CertificateTemplateConfig
  ) => void;
  onManualEditBackDisciplines?: (nextRows: CertificateDisciplineRow[]) => void;
  inlineEditRequest?: { target: CertificateSelectableObject; nonce: number } | null;
  placingTextBoxId?: string | null;
  onPlaceTextBoxAt?: (
    boxId: string,
    side: 'front' | 'back',
    x: number,
    y: number
  ) => void;
}

type VersoTableCellKey =
  | 'colDisciplina'
  | 'colCargaHoraria'
  | 'colNota'
  | 'labelCargaTotal'
  | 'labelMediaFinal'
  | 'totalHorasManual'
  | 'mediaFinalManual'
  | `row:${number}:nome`
  | `row:${number}:carga_horaria`
  | `row:${number}:nota`;

type InlineEditState =
  | { kind: 'titulo' }
  | { kind: 'texto' }
  | { kind: 'data' }
  | { kind: 'assinaturaPrincipal'; focusField?: 'nome' | 'posto' | 'cargo' }
  | { kind: 'segundaAssinatura'; focusField?: 'nome' | 'posto' | 'cargo' }
  | { kind: 'versoTitulo' }
  | { kind: 'customBox'; boxId: string }
  | { kind: 'versoTableCell'; cell: VersoTableCellKey };

function MarinhaBrasilCrest({
  customUrl,
  label = 'MARINHA DO BRASIL',
  compact = false,
  size,
  opacity = 1,
  scaleW = 100,
  scaleH = 100,
}: {
  customUrl?: string;
  label?: string;
  compact?: boolean;
  size?: number;
  opacity?: number;
  scaleW?: number;
  scaleH?: number;
}) {
  const resolvedSize = size ?? (compact ? 54 : 74);
  const widthPx = Math.round(resolvedSize * (scaleW / 100));
  const heightPx = Math.round(resolvedSize * (scaleH / 100));
  const isStretched = scaleW !== scaleH;
  const labelFontSize = compact
    ? size !== undefined
      ? `${Math.max(8, Math.min(13, Math.round(resolvedSize * 0.145)))}px`
      : '9px'
    : `${Math.max(9, Math.min(16, Math.round(resolvedSize * 0.148)))}px`;
  const maxLabelWidth = compact
    ? size !== undefined
      ? `${Math.max(48, Math.round(widthPx * 1.55))}px`
      : `${Math.max(95, Math.round(widthPx * 1.4))}px`
    : `${Math.max(56, Math.round(widthPx * 1.48))}px`;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: compact ? '3px' : '5px',
        opacity,
      }}
    >
      {customUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolveAssetCacheSrc(customUrl)}
          alt={label || 'Brasão Marinha do Brasil'}
          crossOrigin={getSafeImgCrossOrigin(customUrl)}
          loading="eager"
          draggable={false}
          style={{
            width: `${widthPx}px`,
            height: `${heightPx}px`,
            display: 'block',
            flexShrink: 0,
            objectFit: isStretched ? 'fill' : 'contain',
          }}
        />
      ) : (
        <svg
          width={widthPx}
          height={heightPx}
          viewBox="0 0 120 120"
          preserveAspectRatio={isStretched ? 'none' : 'xMidYMid meet'}
          xmlns="http://www.w3.org/2000/svg"
          aria-label="Brasão Marinha do Brasil"
          style={{
            width: `${widthPx}px`,
            height: `${heightPx}px`,
            display: 'block',
            flexShrink: 0,
          }}
        >
          {/* Outer silver/gold naval rim */}
          <circle cx="60" cy="60" r="56" fill="#07224d" stroke="#d4af37" strokeWidth="4" />
          {/* Inner green & yellow national ring accent */}
          <circle cx="60" cy="60" r="46" fill="none" stroke="#16a34a" strokeWidth="5" />
          <circle cx="60" cy="60" r="40" fill="#082454" stroke="#facc15" strokeWidth="2.5" />
          {/* Rope inner ring */}
          <circle
            cx="60"
            cy="60"
            r="35"
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="1.2"
            strokeDasharray="3 2"
          />
          {/* Anchor */}
          <circle cx="60" cy="30" r="5.5" fill="none" stroke="#ffffff" strokeWidth="3" />
          <line x1="60" y1="35.5" x2="60" y2="85" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" />
          <line x1="45" y1="45" x2="75" y2="45" stroke="#ffffff" strokeWidth="4.5" strokeLinecap="round" />
          <path
            d="M36 68 C36 86 60 92 60 92 C60 92 84 86 84 68"
            fill="none"
            stroke="#ffffff"
            strokeWidth="5"
            strokeLinecap="round"
          />
          {/* Anchor flukes */}
          <polygon points="32,69 40,62 42,72" fill="#ffffff" />
          <polygon points="88,69 80,62 78,72" fill="#ffffff" />
          {/* Crossed laurel/stars */}
          <circle cx="38" cy="40" r="1.8" fill="#facc15" />
          <circle cx="82" cy="40" r="1.8" fill="#facc15" />
          <circle cx="60" cy="20" r="2" fill="#facc15" />
        </svg>
      )}
      {label && (
        <div
          style={{
            fontSize: labelFontSize,
            fontWeight: 500,
            letterSpacing: '0.04em',
            color: '#162d4c',
            fontFamily: '"Segoe UI", system-ui, -apple-system, Arial, sans-serif',
            textAlign: 'center',
            lineHeight: 1.2,
            maxWidth: maxLabelWidth,
          }}
        >
          {label.split(' ').length > 2 ? (
            <>
              <div>{label.split(' ')[0]}</div>
              <div>{label.split(' ').slice(1).join(' ')}</div>
            </>
          ) : (
            label
          )}
        </div>
      )}
    </div>
  );
}

function NauticalOrnateFrame({
  borderColor = '#52525b',
  zIndex = 5,
  sheetWidth = 1123,
  sheetHeight = 794,
  outerMarginPx = 22,
}: {
  borderColor?: string;
  zIndex?: number;
  sheetWidth?: number;
  sheetHeight?: number;
  outerMarginPx?: number;
}) {
  const uid = React.useId().replace(/:/g, '');
  const ropeTopId = `nautical-rope-top-${uid}`;
  const ropeBottomId = `nautical-rope-bot-${uid}`;
  const ropeLeftId = `nautical-rope-left-${uid}`;
  const ropeRightId = `nautical-rope-right-${uid}`;
  const cornerId = `corner-ornament-${uid}`;
  const m = Math.max(0, Math.round(outerMarginPx));
  const cornerDelta = m - 14;

  const topRopeY = m + 14;
  const bottomRopeY = sheetHeight - m - 28;
  const leftRopeX = m + 14;
  const rightRopeX = sheetWidth - m - 28;
  const ropeSpanX = m + 26;
  const ropeSpanY = m + 26;

  const renderRopeHPattern = (id: string, tx: number, ty: number) => (
    <pattern
      id={id}
      width="24"
      height="14"
      patternUnits="userSpaceOnUse"
      patternTransform={`translate(${tx}, ${ty})`}
    >
      <line
        x1="0"
        y1="7"
        x2="24"
        y2="7"
        stroke={borderColor}
        strokeOpacity={0.28}
        strokeWidth="7"
      />
      <path
        d="M0 7 Q6 1 12 7 T24 7"
        fill="none"
        stroke={borderColor}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M0 7 Q6 13 12 7 T24 7"
        fill="none"
        stroke={borderColor}
        strokeOpacity={0.82}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </pattern>
  );

  const renderRopeVPattern = (id: string, tx: number, ty: number) => (
    <pattern
      id={id}
      width="14"
      height="24"
      patternUnits="userSpaceOnUse"
      patternTransform={`translate(${tx}, ${ty})`}
    >
      <line
        x1="7"
        y1="0"
        x2="7"
        y2="24"
        stroke={borderColor}
        strokeOpacity={0.28}
        strokeWidth="7"
      />
      <path
        d="M7 0 Q1 6 7 12 T7 24"
        fill="none"
        stroke={borderColor}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M7 0 Q13 6 7 12 T7 24"
        fill="none"
        stroke={borderColor}
        strokeOpacity={0.82}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </pattern>
  );

  return (
    <svg
      viewBox={`0 0 ${sheetWidth} ${sheetHeight}`}
      xmlns="http://www.w3.org/2000/svg"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex,
      }}
    >
      <defs>
        {renderRopeHPattern(ropeTopId, ropeSpanX, topRopeY)}
        {renderRopeHPattern(ropeBottomId, ropeSpanX, bottomRopeY)}
        {renderRopeVPattern(ropeLeftId, leftRopeX, ropeSpanY)}
        {renderRopeVPattern(ropeRightId, rightRopeX, ropeSpanY)}
        <g id={cornerId}>
          <path
            d="M14 14 L120 14 L120 26 L44 26 L26 44 L26 120 L14 120 Z"
            fill="#ffffff"
          />
          <path
            d="M14 14 L120 14 L120 26 L44 26 L26 44 L26 120 L14 120 Z"
            fill={borderColor}
            fillOpacity={0.18}
            stroke={borderColor}
            strokeWidth="2"
          />
          <path
            d="M24 24 C45 24, 52 38, 72 34 C86 31, 96 20, 110 24 M24 24 C24 45, 38 52, 34 72 C31 86, 20 96, 24 110"
            fill="none"
            stroke={borderColor}
            strokeWidth="2.2"
          />
          <circle cx="38" cy="38" r="10" fill="#ffffff" />
          <circle
            cx="38"
            cy="38"
            r="10"
            fill={borderColor}
            fillOpacity={0.14}
            stroke={borderColor}
            strokeWidth="2"
          />
          <circle cx="38" cy="38" r="4.5" fill={borderColor} />
          <path
            d="M52 28 Q64 40 52 52 Q40 40 52 28 Z"
            fill={borderColor}
            fillOpacity={0.24}
            stroke={borderColor}
            strokeWidth="1.4"
          />
          <path
            d="M28 52 Q40 64 52 52 Q40 40 28 52 Z"
            fill={borderColor}
            fillOpacity={0.24}
            stroke={borderColor}
            strokeWidth="1.4"
          />
        </g>
      </defs>

      {/* Outer classic frame (equal margin m on all 4 sides) */}
      <rect
        x={m}
        y={m}
        width={sheetWidth - m * 2}
        height={sheetHeight - m * 2}
        fill="none"
        stroke={borderColor}
        strokeWidth="4"
      />
      <rect
        x={m + 8}
        y={m + 8}
        width={sheetWidth - (m + 8) * 2}
        height={sheetHeight - (m + 8) * 2}
        fill="none"
        stroke={borderColor}
        strokeOpacity={0.65}
        strokeWidth="1.5"
      />

      {/* Braided rope bands (equal width 14px, 100% colored & aligned on all 4 sides) */}
      <rect
        x={ropeSpanX}
        y={topRopeY}
        width={sheetWidth - ropeSpanX * 2}
        height="14"
        fill={`url(#${ropeTopId})`}
      />
      <rect
        x={ropeSpanX}
        y={bottomRopeY}
        width={sheetWidth - ropeSpanX * 2}
        height="14"
        fill={`url(#${ropeBottomId})`}
      />
      <rect
        x={leftRopeX}
        y={ropeSpanY}
        width="14"
        height={sheetHeight - ropeSpanY * 2}
        fill={`url(#${ropeLeftId})`}
      />
      <rect
        x={rightRopeX}
        y={ropeSpanY}
        width="14"
        height={sheetHeight - ropeSpanY * 2}
        fill={`url(#${ropeRightId})`}
      />

      {/* Inner hairline border (exact 40px total border thickness on all 4 sides) */}
      <rect
        x={m + 34}
        y={m + 34}
        width={sheetWidth - (m + 34) * 2}
        height={sheetHeight - (m + 34) * 2}
        fill="none"
        stroke={borderColor}
        strokeWidth="2"
      />
      <rect
        x={m + 40}
        y={m + 40}
        width={sheetWidth - (m + 40) * 2}
        height={sheetHeight - (m + 40) * 2}
        fill="none"
        stroke={borderColor}
        strokeOpacity={0.45}
        strokeWidth="1"
      />

      {/* Four ornate corners positioned identically at inset m */}
      <use href={`#${cornerId}`} x="0" y="0" transform={`translate(${cornerDelta}, ${cornerDelta})`} />
      <use
        href={`#${cornerId}`}
        x="0"
        y="0"
        transform={`translate(${sheetWidth - cornerDelta}, ${cornerDelta}) scale(-1, 1)`}
      />
      <use
        href={`#${cornerId}`}
        x="0"
        y="0"
        transform={`translate(${cornerDelta}, ${sheetHeight - cornerDelta}) scale(1, -1)`}
      />
      <use
        href={`#${cornerId}`}
        x="0"
        y="0"
        transform={`translate(${sheetWidth - cornerDelta}, ${sheetHeight - cornerDelta}) scale(-1, -1)`}
      />

      {/* Classic Bottom Center Nautical Knot */}
      <g transform={`translate(${sheetWidth / 2}, ${sheetHeight - (m + 24)})`}>
        <ellipse cx="0" cy="0" rx="52" ry="20" fill="#ffffff" />
        <ellipse
          cx="0"
          cy="0"
          rx="52"
          ry="20"
          fill={borderColor}
          fillOpacity={0.18}
          stroke={borderColor}
          strokeWidth="2.5"
        />
        <path
          d="M-38 0 C-26 -16, -6 -16, 0 0 C6 16, 26 16, 38 0 C26 -16, 6 -16, 0 0 C-6 16, -26 16, -38 0 Z"
          fill={borderColor}
          fillOpacity={0.3}
          stroke={borderColor}
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
        <path
          d="M-22 -8 Q0 12 22 -8 M-22 8 Q0 -12 22 8"
          fill="none"
          stroke={borderColor}
          strokeOpacity={0.85}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

function resolveAssetCacheSrc(url: string | undefined): string {
  if (!url) return '';
  if (url === '/assets/certificado-moldura-frente.png') {
    return '/assets/certificado-moldura-frente.png?v=hd3';
  }
  if (url === '/assets/aistudio/imagem_01_2da3aec8.png') {
    return '/assets/aistudio/imagem_01_2da3aec8.png?v=clean2';
  }
  if (url === '/assets/aistudio/WhatsApp_Image_2026-02-11_at_22.02.18_8edf921e.jpeg') {
    return '/assets/aistudio/WhatsApp_Image_2026-02-11_at_22.02.18_8edf921e.jpeg?v=clean2';
  }
  return url;
}

function getSafeImgCrossOrigin(url: string | undefined): 'anonymous' | undefined {
  const clean = (url || '').trim();
  if (!clean || clean.startsWith('data:') || clean.startsWith('blob:')) {
    return undefined;
  }
  if (clean.startsWith('/')) {
    return 'anonymous';
  }
  return undefined;
}

export function CertificateSheet({
  template,
  student,
  side,
  elementId,
  scale = 1,
  interactiveDrag = false,
  textEditMode = false,
  selectedObject = null,
  onSelectObject,
  onOpenClickMenu,
  onCloseClickMenu,
  onRightClickSelectObject,
  onUpdateTemplate,
  onManualEditBackDisciplines,
  inlineEditRequest = null,
  placingTextBoxId = null,
  onPlaceTextBoxAt,
}: CertificateSheetProps) {
  const frontSheetRef = useRef<HTMLDivElement | null>(null);
  const elementRefs = useRef<Partial<Record<DraggableCertificateElement, HTMLElement | null>>>({});
  const sliderGuideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressNextClickRef = useRef(false);
  const suppressClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickMenuDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const justClosedInlineEditRef = useRef(false);
  const justClosedInlineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRightMouseActionAtRef = useRef<number>(0);
  const prevOffsetsOnlySigRef = useRef<string | null>(null);

  const inlineWrapperRef = useRef<HTMLDivElement | null>(null);
  const inlineTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const sigPostoInputRef = useRef<HTMLInputElement | null>(null);
  const sigCargoInputRef = useRef<HTMLInputElement | null>(null);

  const [inlineEdit, setInlineEdit] = useState<InlineEditState | null>(null);
  const [dataDraft, setDataDraft] = useState<string>('');

  const dragRef = useRef<{
    element: DraggableCertificateElement;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origBox: SheetBox | null;
    siblingBoxes: SheetBox[];
    moved: boolean;
  } | null>(null);
  const customBoxDragRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const customImageDragRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const resizeRef = useRef<{
    kind:
      | 'crest'
      | 'titleWidth'
      | 'titleHeight'
      | 'titleCorner'
      | 'versoTitleWidth'
      | 'versoTitleHeight'
      | 'versoTitleCorner'
      | 'customBoxWidth'
      | 'customImageSize'
      | 'watermarkFront'
      | 'watermarkBack';
    targetKey: string;
    axis: 'se' | 'e' | 's';
    startClientX: number;
    startClientY: number;
    origSize: number;
    origWidth: number;
    origHeight: number;
    refWidth: number;
    minVal: number;
    maxVal: number;
    minHeightVal?: number;
    maxHeightVal?: number;
    moved: boolean;
  } | null>(null);
  const [activeDrag, setActiveDrag] = useState<DraggableCertificateElement | null>(null);
  const [activeCustomBoxDragId, setActiveCustomBoxDragId] = useState<string | null>(null);
  const [activeCustomImageDragId, setActiveCustomImageDragId] = useState<string | null>(null);
  const [hoveredObject, setHoveredObject] = useState<CertificateSelectableObject | null>(null);
  const [uniformFrameMap, setUniformFrameMap] = useState<Record<string, UniformFrameResult>>({});
  const [alignmentGuides, setAlignmentGuides] = useState<{
    horizontal: HorizontalAlignmentGuide[];
    vertical: VerticalAlignmentGuide[];
  }>({ horizontal: [], vertical: [] });

  const {
    isPortrait,
    width: sheetWidth,
    height: sheetHeight,
    centerX: sheetCenterX,
  } = getCertificateSheetDimensions(template.orientacao);

  const rawFrontFrameSrc = resolveAssetCacheSrc(
    template.molduraFrenteUrl || '/assets/certificado-moldura-frente.png'
  );
  const resolvedFrontFrameStyle =
    template.estiloMolduraFrente ??
    (template.usarMolduraOriginal !== false ? 'original' : 'vetorial');
  const shouldProcessFrontFrame = side === 'front' && resolvedFrontFrameStyle === 'original';
  const hasFrontOuterMargin = template.margemExternaMolduraCm !== undefined;
  const frontOuterMarginPx =
    resolvedFrontFrameStyle === 'nenhuma'
      ? 0
      : hasFrontOuterMargin
        ? cmToPx(template.margemExternaMolduraCm!)
        : 22;
  const frontFrameBoxW = Math.max(100, Math.round(sheetWidth - frontOuterMarginPx * 2));
  const frontFrameBoxH = Math.max(100, Math.round(sheetHeight - frontOuterMarginPx * 2));

  const rawBackFrameSrc = resolveAssetCacheSrc(
    template.molduraVersoUrl || template.molduraFrenteUrl || '/assets/certificado-moldura-frente.png'
  );
  const resolvedBackFrameStyle = template.estiloMolduraVerso ?? 'classica';
  const shouldProcessBackFrame = side === 'back' && resolvedBackFrameStyle === 'original';
  const hasBackOuterMargin = template.margemExternaMolduraVersoCm !== undefined;
  const backOuterMarginPx =
    resolvedBackFrameStyle === 'nenhuma'
      ? 0
      : hasBackOuterMargin
        ? cmToPx(template.margemExternaMolduraVersoCm!)
        : 22;
  const backFrameBoxW = Math.max(100, Math.round(sheetWidth - backOuterMarginPx * 2));
  const backFrameBoxH = Math.max(100, Math.round(sheetHeight - backOuterMarginPx * 2));

  useEffect(() => {
    const srcToProcess = shouldProcessFrontFrame
      ? rawFrontFrameSrc
      : shouldProcessBackFrame
        ? rawBackFrameSrc
        : '';
    const boxW = shouldProcessFrontFrame ? frontFrameBoxW : backFrameBoxW;
    const boxH = shouldProcessFrontFrame ? frontFrameBoxH : backFrameBoxH;
    if (!srcToProcess) return;
    if (getCachedUniformFrame(srcToProcess, boxW, boxH)) return;
    const cacheKey = `${srcToProcess}::${boxW}x${boxH}`;
    let active = true;
    void buildUniformFrameDataUrl(srcToProcess, boxW, boxH).then((processed) => {
      if (!active || !processed.url) return;
      setUniformFrameMap((prev) =>
        prev[cacheKey]?.url === processed.url ? prev : { ...prev, [cacheKey]: processed }
      );
    });
    return () => {
      active = false;
    };
  }, [
    shouldProcessFrontFrame,
    rawFrontFrameSrc,
    frontFrameBoxW,
    frontFrameBoxH,
    shouldProcessBackFrame,
    rawBackFrameSrc,
    backFrameBoxW,
    backFrameBoxH,
  ]);

  const frontFrameCacheKey = `${rawFrontFrameSrc}::${frontFrameBoxW}x${frontFrameBoxH}`;
  const frontUniformFrame =
    getCachedUniformFrame(rawFrontFrameSrc, frontFrameBoxW, frontFrameBoxH) ||
    uniformFrameMap[frontFrameCacheKey];
  const effectiveFrontFrameSrc = frontUniformFrame?.url || rawFrontFrameSrc;
  const frontOriginalBorderPx = frontUniformFrame?.borderPx ?? 64;

  const backFrameCacheKey = `${rawBackFrameSrc}::${backFrameBoxW}x${backFrameBoxH}`;
  const backUniformFrame =
    getCachedUniformFrame(rawBackFrameSrc, backFrameBoxW, backFrameBoxH) ||
    uniformFrameMap[backFrameCacheKey];
  const effectiveBackFrameSrc = backUniformFrame?.url || rawBackFrameSrc;
  const backOriginalBorderPx = backUniformFrame?.borderPx ?? 64;

  const dragToSelectMap: Record<DraggableCertificateElement, CertificateSelectableObject> = {
    logoEsquerda: 'brasaoEsquerdo',
    logoCentro: 'brasaoCentro',
    logoDireita: 'brasaoDireito',
    titulo: 'titulo',
    texto: 'texto',
    data: 'data',
    assinaturaPrincipal: 'assinaturaPrincipal',
    segundaAssinatura: 'segundaAssinatura',
    marcaDaguaFrente: 'marcaDaguaFrente',
    logoEsquerdaVerso: 'brasaoEsquerdoVerso',
    logoCentroVerso: 'brasaoCentroVerso',
    logoDireitaVerso: 'brasaoDireitoVerso',
    versoTitulo: 'versoTitulo',
    versoTabela: 'versoTabela',
    marcaDaguaVerso: 'marcaDaguaVerso',
  };

  const selectToDragMap: Partial<Record<CertificateSelectableObject, DraggableCertificateElement>> = {
    brasaoEsquerdo: 'logoEsquerda',
    brasaoCentro: 'logoCentro',
    brasaoDireito: 'logoDireita',
    titulo: 'titulo',
    texto: 'texto',
    data: 'data',
    assinaturaPrincipal: 'assinaturaPrincipal',
    segundaAssinatura: 'segundaAssinatura',
    marcaDaguaFrente: 'marcaDaguaFrente',
    brasaoEsquerdoVerso: 'logoEsquerdaVerso',
    brasaoCentroVerso: 'logoCentroVerso',
    brasaoDireitoVerso: 'logoDireitaVerso',
    versoTitulo: 'versoTitulo',
    versoTabela: 'versoTabela',
    marcaDaguaVerso: 'marcaDaguaVerso',
  };

  const elementLabels: Record<DraggableCertificateElement, string> = {
    logoEsquerda: 'Brasão Esquerdo',
    logoCentro: 'Brasão Central',
    logoDireita: 'Brasão Direito',
    titulo: 'Título',
    texto: 'Texto',
    data: 'Data',
    assinaturaPrincipal: 'Assinatura Principal',
    segundaAssinatura: '2ª Assinatura',
    marcaDaguaFrente: "Marca d'Água Frente",
    logoEsquerdaVerso: 'Brasão Esquerdo (Verso)',
    logoCentroVerso: 'Brasão Central (Verso)',
    logoDireitaVerso: 'Brasão Direito (Verso)',
    versoTitulo: 'Título do Verso',
    versoTabela: 'Quadro de Disciplinas',
    marcaDaguaVerso: "Marca d'Água Verso",
  };

  const elementBounds: Record<
    DraggableCertificateElement,
    { minX: number; maxX: number; minY: number; maxY: number }
  > = {
    logoEsquerda: {
      minX: -120,
      maxX: isPortrait ? 680 : 980,
      minY: -100,
      maxY: isPortrait ? 1020 : 680,
    },
    logoCentro: {
      minX: isPortrait ? -380 : -540,
      maxX: isPortrait ? 380 : 540,
      minY: -120,
      maxY: isPortrait ? 1020 : 680,
    },
    logoDireita: {
      minX: isPortrait ? -680 : -980,
      maxX: 120,
      minY: -100,
      maxY: isPortrait ? 1020 : 680,
    },
    titulo: {
      minX: isPortrait ? -380 : -520,
      maxX: isPortrait ? 380 : 520,
      minY: isPortrait ? -480 : -300,
      maxY: isPortrait ? 880 : 560,
    },
    texto: {
      minX: isPortrait ? -360 : -480,
      maxX: isPortrait ? 360 : 480,
      minY: isPortrait ? -560 : -360,
      maxY: isPortrait ? 720 : 460,
    },
    data: {
      minX: isPortrait ? -380 : -520,
      maxX: isPortrait ? 380 : 520,
      minY: isPortrait ? -820 : -540,
      maxY: isPortrait ? 520 : 340,
    },
    assinaturaPrincipal: {
      minX: isPortrait ? -380 : -520,
      maxX: isPortrait ? 380 : 520,
      minY: isPortrait ? -960 : -640,
      maxY: isPortrait ? 220 : 180,
    },
    segundaAssinatura: {
      minX: isPortrait ? -380 : -520,
      maxX: isPortrait ? 380 : 520,
      minY: isPortrait ? -960 : -640,
      maxY: isPortrait ? 220 : 180,
    },
    marcaDaguaFrente: {
      minX: isPortrait ? -420 : -580,
      maxX: isPortrait ? 420 : 580,
      minY: isPortrait ? -580 : -420,
      maxY: isPortrait ? 580 : 420,
    },
    logoEsquerdaVerso: {
      minX: -120,
      maxX: isPortrait ? 680 : 980,
      minY: -100,
      maxY: isPortrait ? 1020 : 680,
    },
    logoCentroVerso: {
      minX: isPortrait ? -380 : -540,
      maxX: isPortrait ? 380 : 540,
      minY: -120,
      maxY: isPortrait ? 1020 : 680,
    },
    logoDireitaVerso: {
      minX: isPortrait ? -680 : -980,
      maxX: 120,
      minY: -100,
      maxY: isPortrait ? 1020 : 680,
    },
    versoTitulo: {
      minX: isPortrait ? -380 : -520,
      maxX: isPortrait ? 380 : 520,
      minY: isPortrait ? -240 : -200,
      maxY: isPortrait ? 900 : 560,
    },
    versoTabela: {
      minX: isPortrait ? -240 : -340,
      maxX: isPortrait ? 240 : 340,
      minY: isPortrait ? -240 : -180,
      maxY: isPortrait ? 320 : 240,
    },
    marcaDaguaVerso: {
      minX: isPortrait ? -420 : -580,
      maxX: isPortrait ? 420 : 580,
      minY: isPortrait ? -580 : -420,
      maxY: isPortrait ? 580 : 420,
    },
  };

  const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

  const measureSheetBoxes = (): Partial<Record<DraggableCertificateElement, SheetBox>> => {
    const sheetEl = frontSheetRef.current;
    if (!sheetEl) return {};
    const sheetRect = sheetEl.getBoundingClientRect();
    const actualScale = sheetRect.width > 0 ? sheetRect.width / sheetWidth : scale || 1;
    const out: Partial<Record<DraggableCertificateElement, SheetBox>> = {};
    (Object.keys(elementLabels) as DraggableCertificateElement[]).forEach((key) => {
      const el = elementRefs.current[key];
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const left = (r.left - sheetRect.left) / actualScale;
      const right = (r.right - sheetRect.left) / actualScale;
      const top = (r.top - sheetRect.top) / actualScale;
      const bottom = (r.bottom - sheetRect.top) / actualScale;
      out[key] = {
        element: key,
        label: elementLabels[key],
        left,
        right,
        centerX: (left + right) / 2,
        top,
        bottom,
        centerY: (top + bottom) / 2,
      };
    });
    return out;
  };

  const computeGuidesForBox = (
    activeBox: SheetBox,
    siblings: SheetBox[]
  ): { horizontal: HorizontalAlignmentGuide[]; vertical: VerticalAlignmentGuide[] } => {
    const horizontal: HorizontalAlignmentGuide[] = [];
    const vertical: VerticalAlignmentGuide[] = [];
    const ALIGN_TOL = 2.0;

    let hasAnyAlignedHoriz = false;

    for (const sib of siblings) {
      const isBesideHoriz = sib.right < activeBox.left + 12 || sib.left > activeBox.right - 12;
      const dyCenter = Math.abs(activeBox.centerY - sib.centerY);
      const dyTop = Math.abs(activeBox.top - sib.top);
      const dyBottom = Math.abs(activeBox.bottom - sib.bottom);

      let matchedAxisY: number | null = null;
      let axisLabel = '';
      if (dyCenter <= ALIGN_TOL) {
        matchedAxisY = sib.centerY;
        axisLabel = 'Mesma altura (Centro)';
      } else if (dyTop <= ALIGN_TOL) {
        matchedAxisY = sib.top;
        axisLabel = 'Alinhado pelo topo';
      } else if (dyBottom <= ALIGN_TOL) {
        matchedAxisY = sib.bottom;
        axisLabel = 'Alinhado pela base';
      }

      const spanX1 = Math.max(20, Math.min(activeBox.left, sib.left) - 20);
      const spanX2 = Math.min(sheetWidth - 20, Math.max(activeBox.right, sib.right) + 20);

      if (matchedAxisY !== null) {
        hasAnyAlignedHoriz = true;
        horizontal.push({
          id: `aligned-${sib.element}`,
          y: matchedAxisY,
          x1: spanX1,
          x2: spanX2,
          variant: 'aligned',
          label: `${axisLabel} ✓`,
        });
      } else if (isBesideHoriz && dyCenter <= 220) {
        const diffPx = Math.round(Math.abs(activeBox.centerY - sib.centerY));
        const dirArrow = activeBox.centerY < sib.centerY ? '↓' : '↑';
        horizontal.push({
          id: `ref-${sib.element}`,
          y: sib.centerY,
          x1: spanX1,
          x2: spanX2,
          variant: 'reference',
          label: `Altura ${sib.label}`,
        });
        horizontal.push({
          id: `curr-${sib.element}`,
          y: activeBox.centerY,
          x1: Math.max(20, activeBox.left - 14),
          x2: Math.min(sheetWidth - 20, activeBox.right + 14),
          variant: 'current',
          label: `Desalinhado ${dirArrow} ${diffPx}px`,
        });
      }

      // Vertical alignment against siblings (centerX, left, right)
      const dxCenter = Math.abs(activeBox.centerX - sib.centerX);
      const dxLeft = Math.abs(activeBox.left - sib.left);
      const dxRight = Math.abs(activeBox.right - sib.right);
      const spanY1 = Math.max(20, Math.min(activeBox.top, sib.top) - 16);
      const spanY2 = Math.min(sheetHeight - 20, Math.max(activeBox.bottom, sib.bottom) + 16);

      if (dxCenter <= ALIGN_TOL) {
        vertical.push({
          id: `vcenter-${sib.element}`,
          x: sib.centerX,
          y1: spanY1,
          y2: spanY2,
          label: 'Centro alinhado',
        });
      } else if (!isBesideHoriz && dxLeft <= ALIGN_TOL) {
        vertical.push({
          id: `vleft-${sib.element}`,
          x: sib.left,
          y1: spanY1,
          y2: spanY2,
        });
      } else if (!isBesideHoriz && dxRight <= ALIGN_TOL) {
        vertical.push({
          id: `vright-${sib.element}`,
          x: sib.right,
          y1: spanY1,
          y2: spanY2,
        });
      }
    }

    // Sheet horizontal center guide
    if (Math.abs(activeBox.centerX - sheetCenterX) <= ALIGN_TOL) {
      vertical.push({
        id: 'v-sheet-center',
        x: sheetCenterX,
        y1: 24,
        y2: sheetHeight - 24,
        label: 'Centro da folha',
      });
    }

    // Deduplicate overlapping current guides if multiple neighbors exist
    const dedupedHoriz: HorizontalAlignmentGuide[] = [];
    let addedCurrent = false;
    for (const g of horizontal) {
      if (g.variant === 'current') {
        if (hasAnyAlignedHoriz || addedCurrent) continue;
        addedCurrent = true;
      }
      dedupedHoriz.push(g);
    }

    return { horizontal: dedupedHoriz, vertical };
  };

  const offsetsOnlySig = `${template.logoEsquerdaOffsetX ?? 0},${template.logoEsquerdaOffsetY ?? 0}|${template.logoCentroOffsetX ?? 0},${template.logoCentroOffsetY ?? 0}|${template.logoDireitaOffsetX ?? 0},${template.logoDireitaOffsetY ?? 0}|${template.tituloOffsetX ?? 0},${template.tituloOffsetY ?? 0}|${template.textoOffsetX ?? 0},${template.textoOffsetY ?? 0}|${template.dataOffsetX ?? 0},${template.dataOffsetY ?? 0}|${template.assinaturaPrincipalOffsetX ?? 0},${template.assinaturaPrincipalOffsetY ?? 0}|${template.segundaAssinaturaOffsetX ?? 0},${template.segundaAssinaturaOffsetY ?? 0}|${template.assinaturaAlturaOffset ?? 0}|${template.marcaDaguaFrenteOffsetX ?? 0},${template.marcaDaguaFrenteOffsetY ?? 0}|${template.logoEsquerdaVersoOffsetX ?? 0},${template.logoEsquerdaVersoOffsetY ?? 0}|${template.logoCentroVersoOffsetX ?? 0},${template.logoCentroVersoOffsetY ?? 0}|${template.logoDireitaVersoOffsetX ?? 0},${template.logoDireitaVersoOffsetY ?? 0}|${template.versoTituloOffsetX ?? 0},${template.versoTituloOffsetY ?? 0}|${template.versoTabelaOffsetX ?? 0},${template.versoTabelaOffsetY ?? 0}|${template.marcaDaguaVersoOffsetX ?? 0},${template.marcaDaguaVersoOffsetY ?? 0}`;
  const isInteractiveSheet = Boolean(onSelectObject);

  useEffect(() => {
    if (!isInteractiveSheet) {
      prevOffsetsOnlySigRef.current = offsetsOnlySig;
      return;
    }
    if (prevOffsetsOnlySigRef.current === null) {
      prevOffsetsOnlySigRef.current = offsetsOnlySig;
      return;
    }
    if (prevOffsetsOnlySigRef.current === offsetsOnlySig) {
      return;
    }
    prevOffsetsOnlySigRef.current = offsetsOnlySig;

    if (activeDrag) return;
    const activeEl = selectedObject ? selectToDragMap[selectedObject] : undefined;
    if (!activeEl) return;

    const boxes = measureSheetBoxes();
    const activeBox = boxes[activeEl];
    if (!activeBox) return;
    const siblings = (Object.values(boxes) as SheetBox[]).filter((b) => b.element !== activeEl);
    const guides = computeGuidesForBox(activeBox, siblings);
    setAlignmentGuides(guides);

    if (sliderGuideTimerRef.current) {
      clearTimeout(sliderGuideTimerRef.current);
    }
    sliderGuideTimerRef.current = setTimeout(() => {
      setAlignmentGuides({ horizontal: [], vertical: [] });
      sliderGuideTimerRef.current = null;
    }, 1600);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offsetsOnlySig, isInteractiveSheet, activeDrag, selectedObject]);

  useEffect(() => {
    return () => {
      if (sliderGuideTimerRef.current) {
        clearTimeout(sliderGuideTimerRef.current);
      }
      if (suppressClickTimerRef.current) {
        clearTimeout(suppressClickTimerRef.current);
      }
      if (clickMenuDelayTimerRef.current) {
        clearTimeout(clickMenuDelayTimerRef.current);
      }
      if (justClosedInlineTimerRef.current) {
        clearTimeout(justClosedInlineTimerRef.current);
      }
    };
  }, []);

  const closeInlineEdit = useCallback((markJustClosed = false) => {
    setInlineEdit(null);
    if (markJustClosed) {
      justClosedInlineEditRef.current = true;
      if (justClosedInlineTimerRef.current) {
        clearTimeout(justClosedInlineTimerRef.current);
      }
      justClosedInlineTimerRef.current = setTimeout(() => {
        justClosedInlineEditRef.current = false;
        justClosedInlineTimerRef.current = null;
      }, 180);
    }
  }, []);

  const autoResizeTextarea = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(24, el.scrollHeight)}px`;
  }, []);

  const commitDataDraftToTemplate = useCallback(
    (rawVal: string) => {
      if (!onUpdateTemplate) return;
      const clean = rawVal.replace(/\.+$/, '');
      const commaIdx = clean.indexOf(',');
      if (commaIdx !== -1) {
        const localPart = clean.slice(0, commaIdx).trim();
        const datePart = clean.slice(commaIdx + 1).trim();
        onUpdateTemplate((prev) => ({
          ...prev,
          localEmissao: localPart,
          dataEmissaoExtenso: datePart,
        }));
      } else {
        onUpdateTemplate((prev) => ({
          ...prev,
          localEmissao: '',
          dataEmissaoExtenso: clean.trim(),
        }));
      }
    },
    [onUpdateTemplate]
  );

  const startInlineEdit = useCallback(
    (next: InlineEditState) => {
      if (!isInteractiveSheet || !onUpdateTemplate) return;
      if (clickMenuDelayTimerRef.current) {
        clearTimeout(clickMenuDelayTimerRef.current);
        clickMenuDelayTimerRef.current = null;
      }
      onCloseClickMenu?.();
      setActiveDrag(null);
      setActiveCustomBoxDragId(null);
      dragRef.current = null;
      customBoxDragRef.current = null;
      setAlignmentGuides({ horizontal: [], vertical: [] });

      if (next.kind === 'titulo') onSelectObject?.('titulo');
      else if (next.kind === 'texto') onSelectObject?.('texto');
      else if (next.kind === 'data') {
        onSelectObject?.('data');
        const localTrim = (template.localEmissao || '').trim();
        const dataTrim = (template.dataEmissaoExtenso || '').trim();
        setDataDraft(
          localTrim && dataTrim ? `${localTrim}, ${dataTrim}` : localTrim || dataTrim || ''
        );
      } else if (next.kind === 'assinaturaPrincipal') onSelectObject?.('assinaturaPrincipal');
      else if (next.kind === 'segundaAssinatura') onSelectObject?.('segundaAssinatura');
      else if (next.kind === 'versoTitulo') onSelectObject?.('versoTitulo');
      else if (next.kind === 'versoTableCell') onSelectObject?.('versoTabela');
      else if (next.kind === 'customBox') onSelectObject?.(`caixaTexto:${next.boxId}`);

      setInlineEdit(next);
    },
    [
      isInteractiveSheet,
      onUpdateTemplate,
      onCloseClickMenu,
      onSelectObject,
      template.localEmissao,
      template.dataEmissaoExtenso,
    ]
  );

  useEffect(() => {
    if (!inlineEdit) return;
    const handleOutsideMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (inlineWrapperRef.current && target && inlineWrapperRef.current.contains(target)) {
        return;
      }
      closeInlineEdit(true);
    };
    document.addEventListener('mousedown', handleOutsideMouseDown, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown, true);
    };
  }, [inlineEdit, closeInlineEdit]);

  const inlineEditKey = inlineEdit
    ? inlineEdit.kind === 'customBox'
      ? `customBox:${inlineEdit.boxId}`
      : inlineEdit.kind === 'versoTableCell'
        ? `versoTableCell:${inlineEdit.cell}`
        : `${inlineEdit.kind}:${'focusField' in inlineEdit ? inlineEdit.focusField || 'nome' : ''}`
    : '';

  useEffect(() => {
    if (!inlineEdit) return;
    const raf = requestAnimationFrame(() => {
      if (
        (inlineEdit.kind === 'assinaturaPrincipal' || inlineEdit.kind === 'segundaAssinatura') &&
        inlineEdit.focusField === 'posto' &&
        sigPostoInputRef.current
      ) {
        sigPostoInputRef.current.focus();
        return;
      }
      if (
        (inlineEdit.kind === 'assinaturaPrincipal' || inlineEdit.kind === 'segundaAssinatura') &&
        inlineEdit.focusField === 'cargo' &&
        sigCargoInputRef.current
      ) {
        sigCargoInputRef.current.focus();
        return;
      }
      if (inlineTextareaRef.current) {
        autoResizeTextarea(inlineTextareaRef.current);
        inlineTextareaRef.current.focus();
      } else if (inlineInputRef.current) {
        inlineInputRef.current.focus();
      }
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inlineEditKey]);

  useEffect(() => {
    if (!inlineEditRequest || !isInteractiveSheet) return;
    const target = inlineEditRequest.target;
    if (side === 'front') {
      if (target === 'titulo') startInlineEdit({ kind: 'titulo' });
      else if (target === 'texto') startInlineEdit({ kind: 'texto' });
      else if (target === 'data') startInlineEdit({ kind: 'data' });
      else if (target === 'assinaturaPrincipal') startInlineEdit({ kind: 'assinaturaPrincipal' });
      else if (target === 'segundaAssinatura') startInlineEdit({ kind: 'segundaAssinatura' });
      else if (target.startsWith('caixaTexto:')) {
        const boxId = target.slice('caixaTexto:'.length);
        const belongsToFront = (template.caixasTextoExtra || []).some(
          (b) => b.id === boxId && b.lado === 'front'
        );
        if (belongsToFront) startInlineEdit({ kind: 'customBox', boxId });
      }
    } else {
      if (target === 'versoTitulo') startInlineEdit({ kind: 'versoTitulo' });
      else if (target === 'versoTabela') {
        startInlineEdit({ kind: 'versoTableCell', cell: 'colDisciplina' });
      } else if (target.startsWith('caixaTexto:')) {
        const boxId = target.slice('caixaTexto:'.length);
        const belongsToBack = (template.caixasTextoExtra || []).some(
          (b) => b.id === boxId && b.lado === 'back'
        );
        if (belongsToBack) startInlineEdit({ kind: 'customBox', boxId });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inlineEditRequest?.nonce]);

  const getElementOffset = useCallback(
    (t: CertificateTemplateConfig, el: DraggableCertificateElement): { x: number; y: number } => {
      if (el === 'logoEsquerda') return { x: t.logoEsquerdaOffsetX ?? 0, y: t.logoEsquerdaOffsetY ?? 0 };
      if (el === 'logoCentro') return { x: t.logoCentroOffsetX ?? 0, y: t.logoCentroOffsetY ?? 0 };
      if (el === 'logoDireita') return { x: t.logoDireitaOffsetX ?? 0, y: t.logoDireitaOffsetY ?? 0 };
      if (el === 'titulo') return { x: t.tituloOffsetX ?? 0, y: t.tituloOffsetY ?? 0 };
      if (el === 'texto') return { x: t.textoOffsetX ?? 0, y: t.textoOffsetY ?? 0 };
      if (el === 'data') return { x: t.dataOffsetX ?? 0, y: t.dataOffsetY ?? 0 };
      if (el === 'assinaturaPrincipal') {
        return { x: t.assinaturaPrincipalOffsetX ?? 0, y: t.assinaturaPrincipalOffsetY ?? 0 };
      }
      if (el === 'segundaAssinatura') {
        return { x: t.segundaAssinaturaOffsetX ?? 0, y: t.segundaAssinaturaOffsetY ?? 0 };
      }
      if (el === 'marcaDaguaFrente') {
        return { x: t.marcaDaguaFrenteOffsetX ?? 0, y: t.marcaDaguaFrenteOffsetY ?? 0 };
      }
      if (el === 'logoEsquerdaVerso') {
        return { x: t.logoEsquerdaVersoOffsetX ?? 0, y: t.logoEsquerdaVersoOffsetY ?? 0 };
      }
      if (el === 'logoCentroVerso') {
        return { x: t.logoCentroVersoOffsetX ?? 0, y: t.logoCentroVersoOffsetY ?? 0 };
      }
      if (el === 'logoDireitaVerso') {
        return { x: t.logoDireitaVersoOffsetX ?? 0, y: t.logoDireitaVersoOffsetY ?? 0 };
      }
      if (el === 'versoTitulo') return { x: t.versoTituloOffsetX ?? 0, y: t.versoTituloOffsetY ?? 0 };
      if (el === 'versoTabela') return { x: t.versoTabelaOffsetX ?? 0, y: t.versoTabelaOffsetY ?? 0 };
      if (el === 'marcaDaguaVerso') {
        return { x: t.marcaDaguaVersoOffsetX ?? 0, y: t.marcaDaguaVersoOffsetY ?? 0 };
      }
      return { x: 0, y: 0 };
    },
    []
  );

  const applyElementOffset = useCallback(
    (element: DraggableCertificateElement, nextX: number, nextY: number) => {
      if (!onUpdateTemplate) return;
      onUpdateTemplate((prev) => {
        if (element === 'logoEsquerda') {
          return { ...prev, logoEsquerdaOffsetX: nextX, logoEsquerdaOffsetY: nextY };
        }
        if (element === 'logoCentro') {
          return { ...prev, logoCentroOffsetX: nextX, logoCentroOffsetY: nextY };
        }
        if (element === 'logoDireita') {
          return { ...prev, logoDireitaOffsetX: nextX, logoDireitaOffsetY: nextY };
        }
        if (element === 'titulo') {
          return { ...prev, tituloOffsetX: nextX, tituloOffsetY: nextY };
        }
        if (element === 'texto') {
          return { ...prev, textoOffsetX: nextX, textoOffsetY: nextY };
        }
        if (element === 'data') {
          return { ...prev, dataOffsetX: nextX, dataOffsetY: nextY };
        }
        if (element === 'assinaturaPrincipal') {
          return {
            ...prev,
            assinaturaPrincipalOffsetX: nextX,
            assinaturaPrincipalOffsetY: nextY,
          };
        }
        if (element === 'segundaAssinatura') {
          return {
            ...prev,
            segundaAssinaturaOffsetX: nextX,
            segundaAssinaturaOffsetY: nextY,
          };
        }
        if (element === 'marcaDaguaFrente') {
          return {
            ...prev,
            marcaDaguaFrenteOffsetX: nextX,
            marcaDaguaFrenteOffsetY: nextY,
          };
        }
        if (element === 'logoEsquerdaVerso') {
          return {
            ...prev,
            logoEsquerdaVersoOffsetX: nextX,
            logoEsquerdaVersoOffsetY: nextY,
          };
        }
        if (element === 'logoCentroVerso') {
          return {
            ...prev,
            logoCentroVersoOffsetX: nextX,
            logoCentroVersoOffsetY: nextY,
          };
        }
        if (element === 'logoDireitaVerso') {
          return {
            ...prev,
            logoDireitaVersoOffsetX: nextX,
            logoDireitaVersoOffsetY: nextY,
          };
        }
        if (element === 'versoTitulo') {
          return { ...prev, versoTituloOffsetX: nextX, versoTituloOffsetY: nextY };
        }
        if (element === 'versoTabela') {
          return { ...prev, versoTabelaOffsetX: nextX, versoTabelaOffsetY: nextY };
        }
        if (element === 'marcaDaguaVerso') {
          return { ...prev, marcaDaguaVersoOffsetX: nextX, marcaDaguaVersoOffsetY: nextY };
        }
        return prev;
      });
    },
    [onUpdateTemplate]
  );

  useEffect(() => {
    if (!isInteractiveSheet || !onUpdateTemplate || !selectedObject || inlineEdit || placingTextBoxId) {
      return;
    }

    const belongsToThisSide = (obj: CertificateSelectableObject): boolean => {
      if (side === 'front') {
        if (
          obj === 'brasaoEsquerdo' ||
          obj === 'brasaoCentro' ||
          obj === 'brasaoDireito' ||
          obj === 'titulo' ||
          obj === 'texto' ||
          obj === 'data' ||
          obj === 'assinaturaPrincipal' ||
          obj === 'segundaAssinatura' ||
          obj === 'marcaDaguaFrente'
        ) {
          return true;
        }
      } else {
        if (
          obj === 'brasaoEsquerdoVerso' ||
          obj === 'brasaoCentroVerso' ||
          obj === 'brasaoDireitoVerso' ||
          obj === 'versoTitulo' ||
          obj === 'versoTabela' ||
          obj === 'marcaDaguaVerso'
        ) {
          return true;
        }
      }
      if (obj.startsWith('caixaTexto:')) {
        const boxId = obj.slice('caixaTexto:'.length);
        return (template.caixasTextoExtra || []).some((b) => b.id === boxId && b.lado === side);
      }
      if (obj.startsWith('imagemExtra:')) {
        const imgId = obj.slice('imagemExtra:'.length);
        return (template.imagensExtra || []).some((img) => img.id === imgId && img.lado === side);
      }
      return false;
    };

    if (!belongsToThisSide(selectedObject)) return;

    const handleDirectKeyboard = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('[data-certificate-click-menu="true"]')) {
        return;
      }

      if (e.key === 'F2' || e.key === 'Enter') {
        if (selectedObject === 'titulo') {
          e.preventDefault();
          startInlineEdit({ kind: 'titulo' });
        } else if (selectedObject === 'texto') {
          e.preventDefault();
          startInlineEdit({ kind: 'texto' });
        } else if (selectedObject === 'data') {
          e.preventDefault();
          startInlineEdit({ kind: 'data' });
        } else if (selectedObject === 'assinaturaPrincipal') {
          e.preventDefault();
          startInlineEdit({ kind: 'assinaturaPrincipal' });
        } else if (selectedObject === 'segundaAssinatura') {
          e.preventDefault();
          startInlineEdit({ kind: 'segundaAssinatura' });
        } else if (selectedObject === 'versoTitulo') {
          e.preventDefault();
          startInlineEdit({ kind: 'versoTitulo' });
        } else if (selectedObject === 'versoTabela') {
          e.preventDefault();
          startInlineEdit({ kind: 'versoTableCell', cell: 'colDisciplina' });
        } else if (selectedObject.startsWith('caixaTexto:')) {
          e.preventDefault();
          startInlineEdit({ kind: 'customBox', boxId: selectedObject.slice('caixaTexto:'.length) });
        }
        return;
      }

      let dx = 0;
      let dy = 0;
      const step = e.shiftKey ? 10 : 2;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else return;

      e.preventDefault();

      if (selectedObject.startsWith('caixaTexto:')) {
        const boxId = selectedObject.slice('caixaTexto:'.length);
        onUpdateTemplate((prev) => ({
          ...prev,
          caixasTextoExtra: (prev.caixasTextoExtra || []).map((item) =>
            item.id === boxId
              ? {
                  ...item,
                  x: clamp(item.x + dx, -40, sheetWidth - 40),
                  y: clamp(item.y + dy, -20, sheetHeight - 20),
                }
              : item
          ),
        }));
        return;
      }

      if (selectedObject.startsWith('imagemExtra:')) {
        const imgId = selectedObject.slice('imagemExtra:'.length);
        onUpdateTemplate((prev) => ({
          ...prev,
          imagensExtra: (prev.imagensExtra || []).map((item) =>
            item.id === imgId
              ? {
                  ...item,
                  x: clamp(item.x + dx, -60, sheetWidth - 30),
                  y: clamp(item.y + dy, -60, sheetHeight - 30),
                }
              : item
          ),
        }));
        return;
      }

      const dragKey = selectToDragMap[selectedObject];
      if (!dragKey) return;
      const b = elementBounds[dragKey];
      const curr = getElementOffset(template, dragKey);
      applyElementOffset(
        dragKey,
        clamp(curr.x + dx, b.minX, b.maxX),
        clamp(curr.y + dy, b.minY, b.maxY)
      );
    };

    window.addEventListener('keydown', handleDirectKeyboard);
    return () => {
      window.removeEventListener('keydown', handleDirectKeyboard);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isInteractiveSheet,
    onUpdateTemplate,
    selectedObject,
    inlineEdit,
    placingTextBoxId,
    side,
    template,
    sheetWidth,
    sheetHeight,
    startInlineEdit,
  ]);

  const applyInlineTextareaFormat = (
    marker: '**' | '*',
    currentVal: string,
    onCommit: (next: string) => void
  ) => {
    const ta = inlineTextareaRef.current;
    if (!ta) {
      onCommit(`${currentVal}${marker}texto${marker}`);
      return;
    }
    const start = ta.selectionStart ?? currentVal.length;
    const end = ta.selectionEnd ?? currentVal.length;
    const selected = currentVal.slice(start, end) || 'texto';
    const nextVal = `${currentVal.slice(0, start)}${marker}${selected}${marker}${currentVal.slice(
      end
    )}`;
    onCommit(nextVal);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(start + marker.length, start + marker.length + selected.length);
      autoResizeTextarea(ta);
    });
  };

  const insertInlineToken = (
    token: string,
    currentVal: string,
    onCommit: (next: string) => void
  ) => {
    const ta = inlineTextareaRef.current;
    if (!ta) {
      onCommit(`${currentVal}${token}`);
      return;
    }
    const start = ta.selectionStart ?? currentVal.length;
    const end = ta.selectionEnd ?? currentVal.length;
    const nextVal = `${currentVal.slice(0, start)}${token}${currentVal.slice(end)}`;
    onCommit(nextVal);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = start + token.length;
      ta.setSelectionRange(pos, pos);
      autoResizeTextarea(ta);
    });
  };

  const updateBodyTextValue = (nextVal: string) => {
    if (!onUpdateTemplate) return;
    onUpdateTemplate((prev) => {
      if (
        student.id &&
        prev.textoCorpoPorAluno &&
        Object.prototype.hasOwnProperty.call(prev.textoCorpoPorAluno, student.id)
      ) {
        return {
          ...prev,
          textoCorpoPorAluno: {
            ...prev.textoCorpoPorAluno,
            [student.id]: nextVal,
          },
        };
      }
      return {
        ...prev,
        textoCorpo: nextVal,
      };
    });
  };

  const handleDragPointerDown = (
    element: DraggableCertificateElement,
    e: React.PointerEvent<HTMLElement>
  ) => {
    if (e.button !== 0) return;
    onSelectObject?.(dragToSelectMap[element]);
    if (!isInteractiveSheet || placingTextBoxId || !onUpdateTemplate) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }

    const { x: origX, y: origY } = getElementOffset(template, element);

    const boxes = measureSheetBoxes();
    const origBox = boxes[element] ?? null;
    const siblingBoxes = (Object.values(boxes) as SheetBox[]).filter(
      (b) => b.element !== element
    );

    if (sliderGuideTimerRef.current) {
      clearTimeout(sliderGuideTimerRef.current);
      sliderGuideTimerRef.current = null;
    }

    dragRef.current = {
      element,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
      origBox,
      siblingBoxes,
      moved: false,
    };
    setActiveDrag(element);
    if (origBox) {
      setAlignmentGuides(computeGuidesForBox(origBox, siblingBoxes));
    }
  };

  const handleDragPointerMove = (
    element: DraggableCertificateElement,
    e: React.PointerEvent<HTMLElement>
  ) => {
    if (!isInteractiveSheet || placingTextBoxId || !onUpdateTemplate || !dragRef.current) return;
    if (dragRef.current.element !== element) return;

    const rawDx = e.clientX - dragRef.current.startClientX;
    const rawDy = e.clientY - dragRef.current.startClientY;
    if (!dragRef.current.moved && (Math.abs(rawDx) > 3 || Math.abs(rawDy) > 3)) {
      dragRef.current.moved = true;
    }
    if (!dragRef.current.moved) return;

    const effectiveScale = scale > 0 ? scale : 1;
    const dx = Math.round(rawDx / effectiveScale);
    const dy = Math.round(rawDy / effectiveScale);
    const b = elementBounds[element];
    let nextX = clamp(dragRef.current.origX + dx, b.minX, b.maxX);
    let nextY = clamp(dragRef.current.origY + dy, b.minY, b.maxY);

    const { origBox, siblingBoxes, origX, origY } = dragRef.current;
    if (origBox) {
      const shiftX = nextX - origX;
      const shiftY = nextY - origY;
      const predTop = origBox.top + shiftY;
      const predCenterY = origBox.centerY + shiftY;
      const predBottom = origBox.bottom + shiftY;
      const predLeft = origBox.left + shiftX;
      const predCenterX = origBox.centerX + shiftX;
      const predRight = origBox.right + shiftX;

      const SNAP_DIST = 4;
      let bestDeltaY: number | null = null;
      let bestAbsY = SNAP_DIST + 0.01;

      let bestDeltaX: number | null = null;
      let bestAbsX = SNAP_DIST + 0.01;

      for (const sib of siblingBoxes) {
        const yCandidates = [
          sib.centerY - predCenterY,
          sib.top - predTop,
          sib.bottom - predBottom,
        ];
        for (const dY of yCandidates) {
          if (Math.abs(dY) < bestAbsY) {
            bestAbsY = Math.abs(dY);
            bestDeltaY = dY;
          }
        }

        const isBesideHoriz = sib.right < predLeft + 12 || sib.left > predRight - 12;
        const xCandidates = isBesideHoriz
          ? [sib.centerX - predCenterX]
          : [sib.centerX - predCenterX, sib.left - predLeft, sib.right - predRight];
        for (const dX of xCandidates) {
          if (Math.abs(dX) < bestAbsX) {
            bestAbsX = Math.abs(dX);
            bestDeltaX = dX;
          }
        }
      }

      const sheetCenterDx = sheetCenterX - predCenterX;
      if (Math.abs(sheetCenterDx) < bestAbsX) {
        bestAbsX = Math.abs(sheetCenterDx);
        bestDeltaX = sheetCenterDx;
      }

      if (bestDeltaY !== null) {
        nextY = clamp(Math.round(nextY + bestDeltaY), b.minY, b.maxY);
      }
      if (bestDeltaX !== null) {
        nextX = clamp(Math.round(nextX + bestDeltaX), b.minX, b.maxX);
      }

      const finalShiftX = nextX - origX;
      const finalShiftY = nextY - origY;
      const currentBox: SheetBox = {
        ...origBox,
        left: origBox.left + finalShiftX,
        right: origBox.right + finalShiftX,
        centerX: origBox.centerX + finalShiftX,
        top: origBox.top + finalShiftY,
        bottom: origBox.bottom + finalShiftY,
        centerY: origBox.centerY + finalShiftY,
      };
      setAlignmentGuides(computeGuidesForBox(currentBox, siblingBoxes));
    }

    applyElementOffset(element, nextX, nextY);
  };

  const markDragJustFinished = () => {
    suppressNextClickRef.current = true;
    if (suppressClickTimerRef.current) {
      clearTimeout(suppressClickTimerRef.current);
    }
    suppressClickTimerRef.current = setTimeout(() => {
      suppressNextClickRef.current = false;
      suppressClickTimerRef.current = null;
    }, 260);
  };

  const handleDragPointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    const didMove = dragRef.current.moved;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragRef.current = null;
    setActiveDrag(null);
    setAlignmentGuides({ horizontal: [], vertical: [] });
    if (didMove) {
      markDragJustFinished();
    }
  };

  type CrestResizeKey =
    | 'tamanhoLogoEsquerda'
    | 'tamanhoLogoCentro'
    | 'tamanhoLogoDireita'
    | 'tamanhoLogoEsquerdaVerso'
    | 'tamanhoLogoCentroVerso'
    | 'tamanhoLogoDireitaVerso';

  type CrestScaleKey =
    | 'escalaLarguraLogoEsquerda'
    | 'escalaAlturaLogoEsquerda'
    | 'escalaLarguraLogoCentro'
    | 'escalaAlturaLogoCentro'
    | 'escalaLarguraLogoDireita'
    | 'escalaAlturaLogoDireita'
    | 'escalaLarguraLogoEsquerdaVerso'
    | 'escalaAlturaLogoEsquerdaVerso'
    | 'escalaLarguraLogoCentroVerso'
    | 'escalaAlturaLogoCentroVerso'
    | 'escalaLarguraLogoDireitaVerso'
    | 'escalaAlturaLogoDireitaVerso';

  const handleCrestResizeMove = (
    e: React.PointerEvent<HTMLElement>,
    crestKey: CrestResizeKey,
    scaleWKey?: CrestScaleKey,
    scaleHKey?: CrestScaleKey
  ) => {
    const r = resizeRef.current;
    if (!r || r.kind !== 'crest' || r.targetKey !== crestKey || !onUpdateTemplate) return;
    const effectiveScale = scale > 0 ? scale : 1;
    const dx = Math.round((e.clientX - r.startClientX) / effectiveScale);
    const dy = Math.round((e.clientY - r.startClientY) / effectiveScale);
    if (!r.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
      r.moved = true;
    }
    if (!r.moved) return;
    if (r.axis === 'e' && scaleWKey) {
      const nextScaleW = clamp(
        Math.round(((r.origWidth + dx) / Math.max(16, r.refWidth)) * 100),
        20,
        400
      );
      onUpdateTemplate((prev) => ({
        ...prev,
        [scaleWKey]: nextScaleW,
      }));
      return;
    }
    if (r.axis === 's' && scaleHKey) {
      const nextScaleH = clamp(
        Math.round(((r.origHeight + dy) / Math.max(16, r.refWidth)) * 100),
        20,
        400
      );
      onUpdateTemplate((prev) => ({
        ...prev,
        [scaleHKey]: nextScaleH,
      }));
      return;
    }
    const delta = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
    const nextSize = clamp(r.origSize + delta, r.minVal, r.maxVal);
    onUpdateTemplate((prev) => ({
      ...prev,
      [crestKey]: nextSize,
    }));
  };

  const handleResizePointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    if (!resizeRef.current) return;
    e.stopPropagation();
    const didMove = resizeRef.current.moved;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    resizeRef.current = null;
    if (didMove) {
      markDragJustFinished();
    }
  };

  const renderCrestResizeHandle = (
    selectKey: CertificateSelectableObject,
    crestKey: CrestResizeKey,
    currentSize: number,
    minSize = 16,
    maxSize = 480,
    label = 'Brasão',
    scaleWKey?: CrestScaleKey,
    scaleHKey?: CrestScaleKey,
    currentScaleW = 100,
    currentScaleH = 100
  ) => {
    if (!isInteractiveEditor || !onUpdateTemplate || placingTextBoxId || selectedObject !== selectKey) {
      return null;
    }
    const curW = Math.round(currentSize * (currentScaleW / 100));
    const curH = Math.round(currentSize * (currentScaleH / 100));
    return (
      <>
        {scaleWKey && (
          <span
            data-html2canvas-ignore="true"
            title={`Arraste na horizontal para expandir ${label}`}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              e.stopPropagation();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              resizeRef.current = {
                kind: 'crest',
                targetKey: crestKey,
                axis: 'e',
                startClientX: e.clientX,
                startClientY: e.clientY,
                origSize: currentSize,
                origWidth: curW,
                origHeight: curH,
                refWidth: currentSize,
                minVal: 20,
                maxVal: 400,
                moved: false,
              };
            }}
            onPointerMove={(e) => handleCrestResizeMove(e, crestKey, scaleWKey, scaleHKey)}
            onPointerUp={handleResizePointerEnd}
            onPointerCancel={handleResizePointerEnd}
            style={{
              position: 'absolute',
              right: '-6px',
              top: '50%',
              transform: 'translateY(-50%)',
              width: '9px',
              height: '24px',
              borderRadius: '999px',
              backgroundColor: '#2563eb',
              border: '2px solid #ffffff',
              boxShadow: '0 1px 4px rgba(15, 23, 42, 0.35)',
              cursor: 'ew-resize',
              zIndex: 90,
              touchAction: 'none',
              display: 'block',
            }}
          />
        )}
        {scaleHKey && (
          <span
            data-html2canvas-ignore="true"
            title={`Arraste na vertical para expandir ${label}`}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              e.stopPropagation();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              resizeRef.current = {
                kind: 'crest',
                targetKey: crestKey,
                axis: 's',
                startClientX: e.clientX,
                startClientY: e.clientY,
                origSize: currentSize,
                origWidth: curW,
                origHeight: curH,
                refWidth: currentSize,
                minVal: 20,
                maxVal: 400,
                moved: false,
              };
            }}
            onPointerMove={(e) => handleCrestResizeMove(e, crestKey, scaleWKey, scaleHKey)}
            onPointerUp={handleResizePointerEnd}
            onPointerCancel={handleResizePointerEnd}
            style={{
              position: 'absolute',
              bottom: '-6px',
              left: '50%',
              transform: 'translateX(-50%)',
              width: '24px',
              height: '9px',
              borderRadius: '999px',
              backgroundColor: '#2563eb',
              border: '2px solid #ffffff',
              boxShadow: '0 1px 4px rgba(15, 23, 42, 0.35)',
              cursor: 'ns-resize',
              zIndex: 90,
              touchAction: 'none',
              display: 'block',
            }}
          />
        )}
        <span
          data-html2canvas-ignore="true"
          title={`Arraste para aumentar ou diminuir ${label}`}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            resizeRef.current = {
              kind: 'crest',
              targetKey: crestKey,
              axis: 'se',
              startClientX: e.clientX,
              startClientY: e.clientY,
              origSize: currentSize,
              origWidth: curW,
              origHeight: curH,
              refWidth: currentSize,
              minVal: minSize,
              maxVal: maxSize,
              moved: false,
            };
          }}
          onPointerMove={(e) => handleCrestResizeMove(e, crestKey, scaleWKey, scaleHKey)}
          onPointerUp={handleResizePointerEnd}
          onPointerCancel={handleResizePointerEnd}
          style={{
            position: 'absolute',
            right: '-7px',
            bottom: '-7px',
            width: '13px',
            height: '13px',
            borderRadius: '3px',
            backgroundColor: '#2563eb',
            border: '2px solid #ffffff',
            boxShadow: '0 1px 4px rgba(15, 23, 42, 0.35)',
            cursor: 'nwse-resize',
            zIndex: 90,
            touchAction: 'none',
            display: 'block',
          }}
        />
      </>
    );
  };

  const renderWatermarkResizeHandle = (
    wmSide: 'front' | 'back',
    currentSize: number,
    currentScaleW = 100,
    currentScaleH = 100
  ) => {
    const selectKey: CertificateSelectableObject =
      wmSide === 'front' ? 'marcaDaguaFrente' : 'marcaDaguaVerso';
    const sizeKey =
      wmSide === 'front' ? 'tamanhoMarcaDaguaFrente' : 'tamanhoMarcaDaguaVerso';
    const scaleWKey =
      wmSide === 'front' ? 'escalaLarguraMarcaDaguaFrente' : 'escalaLarguraMarcaDaguaVerso';
    const scaleHKey =
      wmSide === 'front' ? 'escalaAlturaMarcaDaguaFrente' : 'escalaAlturaMarcaDaguaVerso';
    const resizeKind = wmSide === 'front' ? 'watermarkFront' : 'watermarkBack';
    if (!isInteractiveEditor || !onUpdateTemplate || placingTextBoxId || selectedObject !== selectKey) {
      return null;
    }
    const curW = Math.round(currentSize * (currentScaleW / 100));
    const curH = Math.round(currentSize * (currentScaleH / 100));

    const handleWmMove = (e: React.PointerEvent<HTMLElement>) => {
      const r = resizeRef.current;
      if (!r || r.kind !== resizeKind || !onUpdateTemplate) return;
      const effectiveScale = scale > 0 ? scale : 1;
      const dx = Math.round((e.clientX - r.startClientX) / effectiveScale);
      const dy = Math.round((e.clientY - r.startClientY) / effectiveScale);
      if (!r.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        r.moved = true;
      }
      if (!r.moved) return;
      if (r.axis === 'e') {
        const nextScaleW = clamp(
          Math.round(((r.origWidth + dx) / Math.max(80, r.refWidth)) * 100),
          20,
          400
        );
        onUpdateTemplate((prev) => ({
          ...prev,
          [scaleWKey]: nextScaleW,
        }));
        return;
      }
      if (r.axis === 's') {
        const nextScaleH = clamp(
          Math.round(((r.origHeight + dy) / Math.max(80, r.refWidth)) * 100),
          20,
          400
        );
        onUpdateTemplate((prev) => ({
          ...prev,
          [scaleHKey]: nextScaleH,
        }));
        return;
      }
      const delta = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
      const nextSize = clamp(r.origSize + delta, r.minVal, r.maxVal);
      onUpdateTemplate((prev) => ({
        ...prev,
        [sizeKey]: nextSize,
      }));
    };

    return (
      <>
        <span
          data-html2canvas-ignore="true"
          title="Arraste na horizontal para expandir a Marca d'Água"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            resizeRef.current = {
              kind: resizeKind,
              targetKey: sizeKey,
              axis: 'e',
              startClientX: e.clientX,
              startClientY: e.clientY,
              origSize: currentSize,
              origWidth: curW,
              origHeight: curH,
              refWidth: currentSize,
              minVal: 20,
              maxVal: 400,
              moved: false,
            };
          }}
          onPointerMove={handleWmMove}
          onPointerUp={handleResizePointerEnd}
          onPointerCancel={handleResizePointerEnd}
          style={{
            position: 'absolute',
            right: '-6px',
            top: '50%',
            transform: 'translateY(-50%)',
            width: '10px',
            height: '34px',
            borderRadius: '999px',
            backgroundColor: '#2563eb',
            border: '2px solid #ffffff',
            boxShadow: '0 1px 4px rgba(15, 23, 42, 0.35)',
            cursor: 'ew-resize',
            zIndex: 90,
            touchAction: 'none',
            display: 'block',
          }}
        />
        <span
          data-html2canvas-ignore="true"
          title="Arraste na vertical para expandir a Marca d'Água"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            resizeRef.current = {
              kind: resizeKind,
              targetKey: sizeKey,
              axis: 's',
              startClientX: e.clientX,
              startClientY: e.clientY,
              origSize: currentSize,
              origWidth: curW,
              origHeight: curH,
              refWidth: currentSize,
              minVal: 20,
              maxVal: 400,
              moved: false,
            };
          }}
          onPointerMove={handleWmMove}
          onPointerUp={handleResizePointerEnd}
          onPointerCancel={handleResizePointerEnd}
          style={{
            position: 'absolute',
            bottom: '-6px',
            left: '50%',
            transform: 'translateX(-50%)',
            width: '34px',
            height: '10px',
            borderRadius: '999px',
            backgroundColor: '#2563eb',
            border: '2px solid #ffffff',
            boxShadow: '0 1px 4px rgba(15, 23, 42, 0.35)',
            cursor: 'ns-resize',
            zIndex: 90,
            touchAction: 'none',
            display: 'block',
          }}
        />
        <span
          data-html2canvas-ignore="true"
          title="Arraste para aumentar ou diminuir a Marca d'Água"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            resizeRef.current = {
              kind: resizeKind,
              targetKey: sizeKey,
              axis: 'se',
              startClientX: e.clientX,
              startClientY: e.clientY,
              origSize: currentSize,
              origWidth: curW,
              origHeight: curH,
              refWidth: currentSize,
              minVal: 80,
              maxVal: 1600,
              moved: false,
            };
          }}
          onPointerMove={handleWmMove}
          onPointerUp={handleResizePointerEnd}
          onPointerCancel={handleResizePointerEnd}
          style={{
            position: 'absolute',
            right: '-7px',
            bottom: '-7px',
            width: '14px',
            height: '14px',
            borderRadius: '3px',
            backgroundColor: '#2563eb',
            border: '2px solid #ffffff',
            boxShadow: '0 1px 4px rgba(15, 23, 42, 0.35)',
            cursor: 'nwse-resize',
            zIndex: 90,
            touchAction: 'none',
            display: 'block',
          }}
        />
      </>
    );
  };

  const renderTitleResizeHandles = (
    sideKind: 'front' | 'back',
    innerContentW: number,
    isEditing: boolean
  ) => {
    const targetObj: CertificateSelectableObject =
      sideKind === 'front' ? 'titulo' : 'versoTitulo';
    if (
      !isInteractiveEditor ||
      !onUpdateTemplate ||
      placingTextBoxId ||
      isEditing ||
      selectedObject !== targetObj
    ) {
      return null;
    }

    const startTitleResize = (
      e: React.PointerEvent<HTMLElement>,
      axis: 'e' | 's' | 'se'
    ) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const parentEl = e.currentTarget.parentElement;
      const effectiveScale = scale > 0 ? scale : 1;
      const measuredW = parentEl
        ? Math.round(parentEl.getBoundingClientRect().width / effectiveScale)
        : innerContentW;
      const measuredH = parentEl
        ? Math.round(parentEl.getBoundingClientRect().height / effectiveScale)
        : 60;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const kind =
        sideKind === 'front'
          ? axis === 'e'
            ? 'titleWidth'
            : axis === 's'
              ? 'titleHeight'
              : 'titleCorner'
          : axis === 'e'
            ? 'versoTitleWidth'
            : axis === 's'
              ? 'versoTitleHeight'
              : 'versoTitleCorner';

      resizeRef.current = {
        kind,
        targetKey: targetObj,
        axis,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origSize: 0,
        origWidth: measuredW,
        origHeight: measuredH,
        refWidth: Math.max(180, innerContentW),
        minVal: 30,
        maxVal: 200,
        minHeightVal: sideKind === 'front' ? 40 : 30,
        maxHeightVal: sideKind === 'front' ? 360 : 280,
        moved: false,
      };
    };

    const moveTitleResize = (e: React.PointerEvent<HTMLElement>) => {
      const r = resizeRef.current;
      if (!r || r.targetKey !== targetObj || !onUpdateTemplate) return;
      const effectiveScale = scale > 0 ? scale : 1;
      const dx = Math.round((e.clientX - r.startClientX) / effectiveScale);
      const dy = Math.round((e.clientY - r.startClientY) / effectiveScale);
      if (!r.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        r.moved = true;
      }
      if (!r.moved) return;

      const updateW = r.axis === 'e' || r.axis === 'se';
      const updateH = r.axis === 's' || r.axis === 'se';
      const nextWidthPx = Math.max(120, Math.min(sheetWidth, r.origWidth + dx * 2));
      const nextWidthPct = clamp(Math.round((nextWidthPx / r.refWidth) * 100), r.minVal, r.maxVal);
      const nextHeightPx = clamp(
        r.origHeight + dy,
        r.minHeightVal ?? 36,
        r.maxHeightVal ?? 360
      );

      onUpdateTemplate((prev) => {
        if (sideKind === 'front') {
          return {
            ...prev,
            ...(updateW ? { larguraBlocoTituloPct: nextWidthPct } : {}),
            ...(updateH ? { alturaBlocoTituloPx: nextHeightPx } : {}),
          };
        }
        return {
          ...prev,
          ...(updateW ? { versoLarguraBlocoTituloPct: nextWidthPct } : {}),
          ...(updateH ? { versoAlturaBlocoTituloPx: nextHeightPx } : {}),
        };
      });
    };

    const handleBaseStyle: React.CSSProperties = {
      position: 'absolute',
      width: '12px',
      height: '12px',
      borderRadius: '3px',
      backgroundColor: '#2563eb',
      border: '2px solid #ffffff',
      boxShadow: '0 1px 4px rgba(15, 23, 42, 0.35)',
      zIndex: 90,
      touchAction: 'none',
      display: 'block',
    };

    return (
      <>
        <span
          data-html2canvas-ignore="true"
          title="Arraste para aumentar ou diminuir a largura da caixa do título"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => startTitleResize(e, 'e')}
          onPointerMove={moveTitleResize}
          onPointerUp={handleResizePointerEnd}
          onPointerCancel={handleResizePointerEnd}
          style={{
            ...handleBaseStyle,
            right: '-7px',
            top: '50%',
            transform: 'translateY(-50%)',
            cursor: 'ew-resize',
          }}
        />
        <span
          data-html2canvas-ignore="true"
          title="Arraste para aumentar ou diminuir a altura da caixa do título"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => startTitleResize(e, 's')}
          onPointerMove={moveTitleResize}
          onPointerUp={handleResizePointerEnd}
          onPointerCancel={handleResizePointerEnd}
          style={{
            ...handleBaseStyle,
            left: '50%',
            bottom: '-7px',
            transform: 'translateX(-50%)',
            cursor: 'ns-resize',
          }}
        />
        <span
          data-html2canvas-ignore="true"
          title="Arraste para redimensionar largura e altura da caixa do título"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => startTitleResize(e, 'se')}
          onPointerMove={moveTitleResize}
          onPointerUp={handleResizePointerEnd}
          onPointerCancel={handleResizePointerEnd}
          style={{
            ...handleBaseStyle,
            right: '-7px',
            bottom: '-7px',
            cursor: 'nwse-resize',
          }}
        />
      </>
    );
  };

  const getSheetRelativeCoords = (clientX: number, clientY: number) => {
    const rect = frontSheetRef.current?.getBoundingClientRect();
    if (!rect) {
      return { relX: Math.round(sheetWidth / 2), relY: Math.round(sheetHeight / 2) };
    }
    const effectiveScale = scale > 0 ? scale : 1;
    return {
      relX: Math.round((clientX - rect.left) / effectiveScale),
      relY: Math.round((clientY - rect.top) / effectiveScale),
    };
  };

  const isTextDraggableElement = (el: DraggableCertificateElement) =>
    el === 'titulo' ||
    el === 'texto' ||
    el === 'data' ||
    el === 'assinaturaPrincipal' ||
    el === 'segundaAssinatura' ||
    el === 'versoTitulo' ||
    el === 'versoTabela';

  const getInlineKindForElement = (el: DraggableCertificateElement): InlineEditState | null => {
    if (el === 'titulo') return { kind: 'titulo' };
    if (el === 'texto') return { kind: 'texto' };
    if (el === 'data') return { kind: 'data' };
    if (el === 'assinaturaPrincipal') return { kind: 'assinaturaPrincipal' };
    if (el === 'segundaAssinatura') return { kind: 'segundaAssinatura' };
    if (el === 'versoTitulo') return { kind: 'versoTitulo' };
    return null;
  };

  const isElementCurrentlyInlineEditing = (el: DraggableCertificateElement): boolean => {
    if (!inlineEdit) return false;
    if (el === 'titulo') return inlineEdit.kind === 'titulo';
    if (el === 'texto') return inlineEdit.kind === 'texto';
    if (el === 'data') return inlineEdit.kind === 'data';
    if (el === 'assinaturaPrincipal') return inlineEdit.kind === 'assinaturaPrincipal';
    if (el === 'segundaAssinatura') return inlineEdit.kind === 'segundaAssinatura';
    if (el === 'versoTitulo') return inlineEdit.kind === 'versoTitulo';
    if (el === 'versoTabela') return inlineEdit.kind === 'versoTableCell';
    return false;
  };

  const fireLeftClick = (
    e: React.MouseEvent<HTMLElement>,
    targetObject: CertificateSelectableObject,
    clickSide: 'front' | 'back',
    clickedEmptyArea = false,
    delayForDoubleClick = false
  ) => {
    e.stopPropagation();
    if (typeof e.button === 'number' && e.button !== 0) {
      return;
    }
    if (Date.now() - lastRightMouseActionAtRef.current < 400) {
      return;
    }
    if (justClosedInlineEditRef.current) {
      justClosedInlineEditRef.current = false;
      if (justClosedInlineTimerRef.current) {
        clearTimeout(justClosedInlineTimerRef.current);
        justClosedInlineTimerRef.current = null;
      }
      return;
    }
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      if (suppressClickTimerRef.current) {
        clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
      return;
    }
    const { relX, relY } = getSheetRelativeCoords(e.clientX, e.clientY);
    if (placingTextBoxId && onPlaceTextBoxAt) {
      onPlaceTextBoxAt(placingTextBoxId, clickSide, relX, relY);
      return;
    }
    onSelectObject?.(targetObject);
    if (!onOpenClickMenu) return;

    const menuCtx: CertificateSheetClickContext = {
      clientX: e.clientX,
      clientY: e.clientY,
      side: clickSide,
      relX,
      relY,
      targetObject,
      clickedEmptyArea,
    };

    if (clickMenuDelayTimerRef.current) {
      clearTimeout(clickMenuDelayTimerRef.current);
      clickMenuDelayTimerRef.current = null;
    }

    if (delayForDoubleClick) {
      clickMenuDelayTimerRef.current = setTimeout(() => {
        clickMenuDelayTimerRef.current = null;
        onOpenClickMenu(menuCtx);
      }, 260);
    } else {
      onOpenClickMenu(menuCtx);
    }
  };

  const fireRightClick = (
    e: React.MouseEvent<HTMLElement>,
    targetObject: CertificateSelectableObject
  ) => {
    e.preventDefault();
    e.stopPropagation();
    lastRightMouseActionAtRef.current = Date.now();
    if (clickMenuDelayTimerRef.current) {
      clearTimeout(clickMenuDelayTimerRef.current);
      clickMenuDelayTimerRef.current = null;
    }
    if (inlineEdit) {
      closeInlineEdit(true);
    }
    onCloseClickMenu?.();
    if (onRightClickSelectObject) {
      onRightClickSelectObject(targetObject);
    } else {
      onSelectObject?.(targetObject);
    }
  };

  const getDragProps = (
    element: DraggableCertificateElement,
    label: string
  ): React.HTMLAttributes<HTMLElement> & {
    style?: React.CSSProperties;
    ref?: (el: HTMLElement | null) => void;
  } => {
    const selectKey = dragToSelectMap[element];
    const canSelect = Boolean(onSelectObject || onOpenClickMenu);
    const isTextEl = isTextDraggableElement(element);
    const isEditingThis = isElementCurrentlyInlineEditing(element);
    const inlineTargetState = getInlineKindForElement(element);
    const canDrag =
      isInteractiveSheet &&
      Boolean(onUpdateTemplate) &&
      !placingTextBoxId &&
      !isEditingThis &&
      !(textEditMode && isTextEl);
    const showAllDragOutlines = interactiveDrag && canDrag;
    const refProp = canSelect
      ? {
          ref: (el: HTMLElement | null) => {
            elementRefs.current[element] = el;
          },
        }
      : {};
    if (!canDrag && !canSelect) return {};
    const isDragging = canDrag && activeDrag === element;
    const isSelected = canSelect && selectedObject === selectKey;
    const isHovered = canSelect && hoveredObject === selectKey;
    return {
      ...refProp,
      title: isEditingThis
        ? `Editando ${label} — use o teclado e mouse; Esc ou clique fora para concluir`
        : textEditMode && isTextEl
          ? `Clique para digitar diretamente em ${label}`
          : isTextEl && canDrag
            ? `Clique esquerdo: popup de opções • Botão direito: selecionar direto • Duplo clique/F2: editar texto • Arraste/Setas: mover (${label})`
            : canDrag
              ? `Clique esquerdo: popup de opções • Botão direito: selecionar direto • Arraste/Setas: mover (${label})`
              : `Clique esquerdo: popup de opções • Botão direito: selecionar direto (${label})`,
      onClick:
        canSelect || (placingTextBoxId && onPlaceTextBoxAt)
          ? (e) => {
              if (typeof e.button === 'number' && e.button !== 0) {
                e.stopPropagation();
                return;
              }
              if (isEditingThis) {
                e.stopPropagation();
                return;
              }
              if (textEditMode && isTextEl && inlineTargetState && !placingTextBoxId) {
                e.stopPropagation();
                startInlineEdit(inlineTargetState);
                return;
              }
              fireLeftClick(e, selectKey, side, false, isTextEl);
            }
          : undefined,
      onDoubleClick:
        isInteractiveSheet && isTextEl && inlineTargetState && !placingTextBoxId
          ? (e) => {
              e.stopPropagation();
              startInlineEdit(inlineTargetState);
            }
          : undefined,
      onContextMenu:
        canSelect || onRightClickSelectObject
          ? (e) => {
              if (isEditingThis) {
                const targetEl = e.target as HTMLElement | null;
                if (targetEl && (targetEl.tagName === 'INPUT' || targetEl.tagName === 'TEXTAREA')) {
                  e.stopPropagation();
                  return;
                }
                e.preventDefault();
                e.stopPropagation();
                return;
              }
              fireRightClick(e, selectKey);
            }
          : undefined,
      onMouseEnter: canSelect
        ? (e) => {
            e.stopPropagation();
            setHoveredObject(selectKey);
          }
        : undefined,
      onMouseLeave: canSelect
        ? () => {
            setHoveredObject((prev) => (prev === selectKey ? null : prev));
          }
        : undefined,
      ...(canDrag
        ? {
            onPointerDown: (e: React.PointerEvent<HTMLElement>) =>
              handleDragPointerDown(element, e),
            onPointerMove: (e: React.PointerEvent<HTMLElement>) =>
              handleDragPointerMove(element, e),
            onPointerUp: handleDragPointerEnd,
            onPointerCancel: handleDragPointerEnd,
          }
        : {}),
      style: {
        cursor: isEditingThis
          ? 'text'
          : textEditMode && isTextEl
            ? 'text'
            : canDrag
              ? isDragging
                ? 'grabbing'
                : 'grab'
              : 'pointer',
        ...(canDrag ? { userSelect: 'none', touchAction: 'none' } : {}),
        ...(isEditingThis || (textEditMode && isTextEl) ? { userSelect: 'text' } : {}),
        outline: isEditingThis
          ? '2.5px solid #2563eb'
          : isDragging
            ? '2.5px solid #1d4ed8'
            : isSelected
              ? '2.5px solid #2563eb'
              : isHovered
                ? textEditMode && isTextEl
                  ? '1.5px dashed rgba(16, 185, 129, 0.85)'
                  : '1.5px dashed rgba(37, 99, 235, 0.72)'
                : showAllDragOutlines
                  ? '1.5px dashed rgba(37, 99, 235, 0.42)'
                  : undefined,
        outlineOffset: '5px',
        borderRadius: '6px',
      },
    };
  };
  const rawEffectiveDisciplines =
    student.disciplinas && student.disciplinas.length > 0
      ? student.disciplinas
      : template.disciplinas;

  const shouldGroupByModule = template.agruparPorModulos !== false;
  const effectiveDisciplines = shouldGroupByModule
    ? groupCertificateRowsByModule(rawEffectiveDisciplines)
    : rawEffectiveDisciplines;

  const { totalHorasLabel, mediaFinalLabel } = computeBackTotals(
    effectiveDisciplines,
    template
  );

  const periodStart = student.dataInicioExtenso || template.textoPeriodoInicio;
  const periodEnd = student.dataFimExtenso || template.textoPeriodoFim;

  const rawCourseName = (student.cursoNome || 'Curso de Formação de Marinheiros').trim();
  const formattedBodyCourse = formatCourseTitleCasePT(rawCourseName);

  const rawStudentRank = (student.postoGraduacao || '').trim();
  const formattedStudentRank = rawStudentRank ? formatNameTitleCasePT(rawStudentRank) : '';
  const rawStudentFullName = (student.nomeCompleto || '').trim();
  const formattedStudentFullName = rawStudentFullName
    ? formatNameTitleCasePT(rawStudentFullName)
    : '';
  const rawStudentDisplay = (
    student.nomeExibicao ||
    (formattedStudentRank
      ? `${formattedStudentRank} ${formattedStudentFullName}`.trim()
      : formattedStudentFullName) ||
    'Aluno'
  ).trim();
  const formattedStudentDisplay =
    formattedStudentRank && formattedStudentFullName
      ? `${formattedStudentRank} ${formattedStudentFullName}`
      : formatNameTitleCasePT(rawStudentDisplay);

  const isFemaleStudent = isFemaleStudentGenero(student.genero);
  const articleBeforeRank = isFemaleStudent ? 'a' : 'ao';

  const replacements = {
    ALUNO: formattedStudentDisplay,
    POSTO_GRADUACAO: formattedStudentRank,
    NOME_COMPLETO: formattedStudentFullName,
    ARTIGO: articleBeforeRank,
    CURSO: formattedBodyCourse,
    TURMA: student.turmaNome || '',
    DATA_INICIO: periodStart,
    DATA_FIM: periodEnd,
    CARGA_HORARIA: totalHorasLabel,
    MEDIA_FINAL: mediaFinalLabel,
  };

  let normalizedBodyTemplate =
    (student.textoCorpoPersonalizado !== undefined
      ? student.textoCorpoPersonalizado
      : template.textoCorpo) || '';

  normalizedBodyTemplate = adaptPortugueseStudentArticle(
    normalizedBodyTemplate,
    isFemaleStudent,
    formattedStudentRank
  );

  const baseBodyItalic =
    template.textoCorpoItalico ?? (template.fonteCorpo !== 'sans');
  const baseBodyBold = template.textoCorpoNegrito ?? false;

  const bodySegments = resolveCertificateBodySegments(
    normalizedBodyTemplate,
    replacements,
    {
      defaultBold: baseBodyBold,
      defaultItalic: baseBodyItalic,
    }
  );
  const frontTitleCase = resolveCertificateTextTransform(template.tituloCaixa, 'none');
  const bodyCase = resolveCertificateTextTransform(template.textoCorpoCaixa, 'none');
  const participantCase = resolveCertificateTextTransform(template.participanteCaixa, 'none');
  const dateCase = resolveCertificateTextTransform(template.dataCaixa, 'none');
  const signatureCase = resolveCertificateTextTransform(template.assinaturaCaixa, 'none');
  const backTitleCase = resolveCertificateTextTransform(template.versoTituloCaixa, 'none');
  const backTableCase = resolveCertificateTextTransform(template.versoTabelaCaixa, 'none');

  const isInteractiveEditor = Boolean(onSelectObject);
  const backTitleResolved = template.versoTituloCurso?.trim()
    ? applyCertificateTextCase(
        resolveSimplePlaceholders(template.versoTituloCurso, {
          ...replacements,
          CURSO:
            backTitleCase === 'uppercase'
              ? rawCourseName.toLocaleUpperCase('pt-BR')
              : backTitleCase === 'lowercase'
                ? rawCourseName.toLocaleLowerCase('pt-BR')
                : formattedBodyCourse,
        }),
        backTitleCase
      )
    : '';

  const bodyFontCss = resolveCertificateFontCss(template.fonteCorpo || 'garamond');
  const titleFontCss = resolveCertificateFontCss(
    template.fonteTitulo || template.fonteCorpo || 'garamond'
  );
  const signatureFontCss = resolveCertificateFontCss(
    template.fonteAssinatura || template.fonteCorpo || 'garamond'
  );
  const backTitleFontCss = resolveCertificateFontCss(
    template.fonteVersoTitulo || template.fonteVerso || 'sans'
  );
  const versoFontCss = resolveCertificateFontCss(template.fonteVerso || 'sans');
  const backNumbersFontCss = resolveCertificateFontCss(
    template.fonteVersoNumeros || template.fonteVerso || 'sans'
  );

  const getLayerZ = (
    key: CertificateLayerKey,
    dragKey?: DraggableCertificateElement
  ): number => {
    const baseZ = getCertificateElementZIndex(template, key);
    if (dragKey && activeDrag === dragKey) {
      return Math.max(30, baseZ + 20);
    }
    return baseZ;
  };

  const titleBold = template.tituloNegrito ?? true;
  const titleItalic = template.tituloItalico ?? true;
  const dateBold = template.dataNegrito ?? false;
  const dateItalic = template.dataItalico ?? baseBodyItalic;
  const sigBold = template.assinaturaNegrito ?? true;
  const sigItalic = template.assinaturaItalico ?? false;
  const showSignatureLine = template.mostrarLinhaAssinatura !== false;
  const sigLineOpacity = Math.max(
    0.04,
    Math.min(0.85, template.opacidadeLinhaAssinatura ?? 0.16)
  );
  const versoItalic = template.versoItalico ?? false;

  // Watermark sizes & expansion
  const frontWmBase = template.tamanhoMarcaDaguaFrente ?? 545;
  const frontWmScaleW = template.escalaLarguraMarcaDaguaFrente ?? 100;
  const frontWmScaleH = template.escalaAlturaMarcaDaguaFrente ?? 100;
  const frontWmWidth = Math.round(frontWmBase * (frontWmScaleW / 100));
  const frontWmHeight = Math.round(frontWmBase * (frontWmScaleH / 100));

  const backWmBase = template.tamanhoMarcaDaguaVerso ?? 580;
  const backWmScaleW = template.escalaLarguraMarcaDaguaVerso ?? 100;
  const backWmScaleH = template.escalaAlturaMarcaDaguaVerso ?? 100;
  const backWmWidth = Math.round(backWmBase * (backWmScaleW / 100));
  const backWmHeight = Math.round(backWmBase * (backWmScaleH / 100));

  // Crest visibility, sizes, opacities & captions
  const showLeftLogo = template.mostrarLogoEsquerda !== false;
  const showCenterLogo = template.mostrarLogoCentro === true;
  const showRightLogo = template.mostrarLogoDireita !== false;
  const allowDefaultMarinhaCrest = template.usarBrasaoPadraoDireita !== false;

  const leftLogoSize = template.tamanhoLogoEsquerda ?? 90;
  const leftLogoOpacity = template.opacidadeLogoEsquerda ?? 1;
  const leftLogoScaleW = template.escalaLarguraLogoEsquerda ?? 100;
  const leftLogoScaleH = template.escalaAlturaLogoEsquerda ?? 100;
  const centerLogoSize = template.tamanhoLogoCentro ?? 84;
  const centerLogoOpacity = template.opacidadeLogoCentro ?? 1;
  const centerLogoScaleW = template.escalaLarguraLogoCentro ?? 100;
  const centerLogoScaleH = template.escalaAlturaLogoCentro ?? 100;
  const centerCaptionText =
    template.mostrarLegendaLogoCentro && template.logoCentroTexto
      ? template.logoCentroTexto.trim()
      : '';
  const rightLogoSize = template.tamanhoLogoDireita ?? 74;
  const rightLogoOpacity = template.opacidadeLogoDireita ?? 1;
  const rightLogoScaleW = template.escalaLarguraLogoDireita ?? 100;
  const rightLogoScaleH = template.escalaAlturaLogoDireita ?? 100;
  const hasCustomRightLogo = Boolean(template.logoDireitaUrl && template.logoDireitaUrl.trim());
  const showRightCaption = hasCustomRightLogo
    ? template.mostrarLegendaLogoDireita === true
    : allowDefaultMarinhaCrest && template.mostrarLegendaLogoDireita !== false;
  const rightCaptionText = showRightCaption
    ? (template.logoDireitaTexto ?? 'MARINHA DO BRASIL').trim()
    : '';

  const useOriginalFrame = template.usarMolduraOriginal !== false;
  const frontFrameStyle =
    template.estiloMolduraFrente ?? (useOriginalFrame ? 'original' : 'vetorial');

  const outerWrapperStyle: React.CSSProperties =
    scale !== 1
      ? {
          width: `${Math.round(sheetWidth * scale)}px`,
          height: `${Math.round(sheetHeight * scale)}px`,
          overflow: 'hidden',
          position: 'relative',
          flexShrink: 0,
        }
      : {
          width: `${sheetWidth}px`,
          height: `${sheetHeight}px`,
          position: 'relative',
          flexShrink: 0,
        };

  const sheetBaseStyle: React.CSSProperties = {
    width: `${sheetWidth}px`,
    height: `${sheetHeight}px`,
    backgroundColor: '#ffffff',
    color: '#0f172a',
    position: 'relative',
    isolation: 'isolate',
    overflow: 'hidden',
    boxSizing: 'border-box',
    transform: scale !== 1 ? `scale(${scale})` : undefined,
    transformOrigin: 'top left',
  };

  const renderInlineToolbar = (
    label: string,
    richTextOpts?: {
      currentValue: string;
      onUpdate: (next: string) => void;
      allowStudentToken?: boolean;
    }
  ) => {
    const currentInlineTarget: CertificateSelectableObject | null = !inlineEdit
      ? null
      : inlineEdit.kind === 'titulo'
        ? 'titulo'
        : inlineEdit.kind === 'texto'
          ? 'texto'
          : inlineEdit.kind === 'data'
            ? 'data'
            : inlineEdit.kind === 'assinaturaPrincipal'
              ? 'assinaturaPrincipal'
              : inlineEdit.kind === 'segundaAssinatura'
                ? 'segundaAssinatura'
                : inlineEdit.kind === 'versoTitulo'
                  ? 'versoTitulo'
                  : inlineEdit.kind === 'versoTableCell'
                    ? 'versoTabela'
                    : inlineEdit.kind === 'customBox'
                      ? (`caixaTexto:${inlineEdit.boxId}` as CertificateSelectableObject)
                      : null;

    return (
      <div
        data-html2canvas-ignore="true"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          bottom: 'calc(100% + 10px)',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 120,
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          padding: '7px 12px',
          borderRadius: '10px',
          backgroundColor: '#0f172a',
          color: '#ffffff',
          fontFamily: '"Segoe UI", system-ui, sans-serif',
          fontSize: '12px',
          fontWeight: 600,
          whiteSpace: 'nowrap',
          boxShadow: '0 12px 30px rgba(15, 23, 42, 0.34)',
          border: '1px solid rgba(148, 163, 184, 0.25)',
          pointerEvents: 'auto',
        }}
      >
        <span style={{ color: '#93c5fd', fontWeight: 700, marginRight: '4px', fontSize: '12px' }}>
          {label}
        </span>
        {richTextOpts && (
          <>
            <button
              type="button"
              title="Negrito (Ctrl+B)"
              onClick={() =>
                applyInlineTextareaFormat('**', richTextOpts.currentValue, richTextOpts.onUpdate)
              }
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
                padding: '0 9px',
                height: '28px',
                borderRadius: '6px',
                backgroundColor: 'rgba(255,255,255,0.14)',
                color: '#ffffff',
                border: '1px solid rgba(255,255,255,0.12)',
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Bold size={13} />
              <span>Negrito</span>
            </button>
            <button
              type="button"
              title="Itálico (Ctrl+I)"
              onClick={() =>
                applyInlineTextareaFormat('*', richTextOpts.currentValue, richTextOpts.onUpdate)
              }
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
                padding: '0 9px',
                height: '28px',
                borderRadius: '6px',
                backgroundColor: 'rgba(255,255,255,0.14)',
                color: '#ffffff',
                border: '1px solid rgba(255,255,255,0.12)',
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Italic size={13} />
              <span>Itálico</span>
            </button>
            {richTextOpts.allowStudentToken && (
              <button
                type="button"
                title="Inserir nome do aluno ({{ALUNO}})"
                onClick={() =>
                  insertInlineToken('{{ALUNO}}', richTextOpts.currentValue, richTextOpts.onUpdate)
                }
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '0 9px',
                  height: '28px',
                  borderRadius: '6px',
                  backgroundColor: 'rgba(59, 130, 246, 0.28)',
                  color: '#dbeafe',
                  border: '1px solid rgba(96, 165, 250, 0.45)',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Type size={12} />
                <span>+ Aluno</span>
              </button>
            )}
          </>
        )}
        {onOpenClickMenu && currentInlineTarget && (
          <button
            type="button"
            title="Abrir caixa de opções de formatação do texto"
            onClick={() => {
              const rect = inlineWrapperRef.current?.getBoundingClientRect();
              const clientX = rect
                ? Math.round(rect.left + rect.width / 2)
                : Math.round(window.innerWidth / 2);
              const clientY = rect
                ? Math.round(rect.bottom + 8)
                : Math.round(window.innerHeight / 2);
              const { relX, relY } = getSheetRelativeCoords(clientX, clientY);
              const targetToOpen = currentInlineTarget;
              closeInlineEdit(false);
              onOpenClickMenu({
                clientX,
                clientY,
                side,
                relX,
                relY,
                targetObject: targetToOpen,
                clickedEmptyArea: false,
              });
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '0 10px',
              height: '28px',
              borderRadius: '6px',
              backgroundColor: 'rgba(255,255,255,0.16)',
              color: '#f8fafc',
              border: '1px solid rgba(255,255,255,0.2)',
              fontSize: '11px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <SlidersHorizontal size={12} />
            <span>Opções</span>
          </button>
        )}
        <button
          type="button"
          title="Concluir edição (Esc)"
          onClick={() => closeInlineEdit(false)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '0 11px',
            height: '28px',
            borderRadius: '6px',
            backgroundColor: '#10b981',
            color: '#ffffff',
            border: 'none',
            fontSize: '11px',
            fontWeight: 700,
            cursor: 'pointer',
            marginLeft: '2px',
          }}
        >
          <Check size={13} />
          <span>Concluir</span>
        </button>
      </div>
    );
  };

  const renderCustomTextBoxesForSide = (sheetSide: 'front' | 'back') => {
    const boxes = (template.caixasTextoExtra || []).filter((b) => b.lado === sheetSide);
    if (boxes.length === 0) return null;

    return boxes.map((box) => {
      const hasText = Boolean(box.texto && box.texto.trim().length > 0);
      const isEditingBox =
        isInteractiveEditor &&
        inlineEdit?.kind === 'customBox' &&
        inlineEdit.boxId === box.id;
      if (!isInteractiveEditor && !hasText) return null;

      const selectKey = `caixaTexto:${box.id}` as CertificateSelectableObject;
      const isSelected = isInteractiveEditor && selectedObject === selectKey;
      const isHovered = isInteractiveEditor && hoveredObject === selectKey;
      const isDragging = isInteractiveEditor && !isEditingBox && activeCustomBoxDragId === box.id;
      const canDragBox =
        isInteractiveEditor && Boolean(onUpdateTemplate) && !placingTextBoxId && !isEditingBox && !textEditMode;
      const boxZ = isEditingBox
        ? Math.max(60, (box.camadaZIndex ?? 20) + 40)
        : isDragging
          ? Math.max(40, (box.camadaZIndex ?? 20) + 20)
          : Math.max(2, box.camadaZIndex ?? 20);
      const hasBg = Boolean(box.corFundo && box.corFundo !== 'transparent');
      const hasBorder = Boolean(box.mostrarBorda);
      const boxCase = resolveCustomTextBoxCase(box);

      const segments = hasText
        ? resolveCertificateBodySegments(box.texto, replacements, {
            defaultBold: box.negrito ?? false,
            defaultItalic: box.italico ?? false,
          })
        : [];

      const updateThisBoxText = (nextVal: string) => {
        onUpdateTemplate?.((prev) => ({
          ...prev,
          caixasTextoExtra: (prev.caixasTextoExtra || []).map((item) =>
            item.id === box.id ? { ...item, texto: nextVal } : item
          ),
        }));
      };

      return (
        <div
          key={box.id}
          ref={isEditingBox ? inlineWrapperRef : undefined}
          title={
            isEditingBox
              ? 'Digitando na caixa — Esc ou clique fora para concluir'
              : placingTextBoxId
                ? 'Clique na folha para posicionar a caixa de texto aqui'
                : textEditMode
                  ? 'Clique para digitar diretamente na caixa de texto'
                  : canDragBox
                    ? 'Duplo clique: digitar no texto • Clique esquerdo: opções • Arraste: mover'
                    : 'Duplo clique: editar texto na folha'
          }
          onClick={
            isInteractiveEditor || onOpenClickMenu || (placingTextBoxId && onPlaceTextBoxAt)
              ? (e) => {
                  if (typeof e.button === 'number' && e.button !== 0) {
                    e.stopPropagation();
                    return;
                  }
                  if (isEditingBox) {
                    e.stopPropagation();
                    return;
                  }
                  if (textEditMode && !placingTextBoxId) {
                    e.stopPropagation();
                    startInlineEdit({ kind: 'customBox', boxId: box.id });
                    return;
                  }
                  fireLeftClick(e, selectKey, sheetSide, false, true);
                }
              : undefined
          }
          onDoubleClick={
            isInteractiveEditor && !placingTextBoxId
              ? (e) => {
                  e.stopPropagation();
                  startInlineEdit({ kind: 'customBox', boxId: box.id });
                }
              : undefined
          }
          onContextMenu={
            isInteractiveEditor || onRightClickSelectObject || onSelectObject
              ? (e) => {
                  if (isEditingBox) {
                    const targetEl = e.target as HTMLElement | null;
                    if (
                      targetEl &&
                      (targetEl.tagName === 'INPUT' || targetEl.tagName === 'TEXTAREA')
                    ) {
                      e.stopPropagation();
                      return;
                    }
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                  }
                  fireRightClick(e, selectKey);
                }
              : undefined
          }
          onMouseEnter={
            isInteractiveEditor
              ? (e) => {
                  e.stopPropagation();
                  setHoveredObject(selectKey);
                }
              : undefined
          }
          onMouseLeave={
            isInteractiveEditor
              ? () => {
                  setHoveredObject((prev) => (prev === selectKey ? null : prev));
                }
              : undefined
          }
          onPointerDown={
            canDragBox
              ? (e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectObject?.(selectKey);
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  customBoxDragRef.current = {
                    id: box.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origX: box.x,
                    origY: box.y,
                    moved: false,
                  };
                  setActiveCustomBoxDragId(box.id);
                }
              : undefined
          }
          onPointerMove={
            canDragBox
              ? (e) => {
                  if (!customBoxDragRef.current || customBoxDragRef.current.id !== box.id) return;
                  if (!onUpdateTemplate) return;
                  const effectiveScale = scale > 0 ? scale : 1;
                  const dx = Math.round(
                    (e.clientX - customBoxDragRef.current.startClientX) / effectiveScale
                  );
                  const dy = Math.round(
                    (e.clientY - customBoxDragRef.current.startClientY) / effectiveScale
                  );
                  if (!customBoxDragRef.current.moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
                    customBoxDragRef.current.moved = true;
                  }
                  if (!customBoxDragRef.current.moved) return;
                  const nextX = clamp(customBoxDragRef.current.origX + dx, -40, sheetWidth - 40);
                  const nextY = clamp(customBoxDragRef.current.origY + dy, -20, sheetHeight - 20);
                  onUpdateTemplate((prev) => ({
                    ...prev,
                    caixasTextoExtra: (prev.caixasTextoExtra || []).map((item) =>
                      item.id === box.id ? { ...item, x: nextX, y: nextY } : item
                    ),
                  }));
                }
              : undefined
          }
          onPointerUp={
            canDragBox
              ? (e) => {
                  if (!customBoxDragRef.current || customBoxDragRef.current.id !== box.id) return;
                  const didMove = customBoxDragRef.current.moved;
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  customBoxDragRef.current = null;
                  setActiveCustomBoxDragId(null);
                  if (didMove) {
                    markDragJustFinished();
                  }
                }
              : undefined
          }
          onPointerCancel={
            canDragBox
              ? (e) => {
                  if (!customBoxDragRef.current || customBoxDragRef.current.id !== box.id) return;
                  const didMove = customBoxDragRef.current.moved;
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  customBoxDragRef.current = null;
                  setActiveCustomBoxDragId(null);
                  if (didMove) {
                    markDragJustFinished();
                  }
                }
              : undefined
          }
          style={{
            position: 'absolute',
            left: `${box.x}px`,
            top: `${box.y}px`,
            width: `${box.larguraPx || 280}px`,
            zIndex: boxZ,
            fontFamily: resolveCertificateFontCss(box.fonte || 'garamond'),
            fontSize: `${Math.max(6, box.tamanhoFontePx || 16)}px`,
            lineHeight: box.entrelinha ?? 1.35,
            color: box.cor || '#0f172a',
            textAlign: box.alinhamento || 'left',
            textTransform: hasText || isEditingBox ? boxCase : 'none',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            backgroundColor: isEditingBox
              ? 'rgba(255, 255, 255, 0.94)'
              : hasBg
                ? box.corFundo
                : 'transparent',
            border: hasBorder ? `1.5px solid ${box.corBorda || '#1e3a8a'}` : undefined,
            padding: hasBg || hasBorder ? '6px 10px' : '2px 4px',
            borderRadius: '4px',
            boxSizing: 'border-box',
            cursor: isEditingBox
              ? 'text'
              : placingTextBoxId
                ? 'crosshair'
                : textEditMode
                  ? 'text'
                  : canDragBox
                    ? isDragging
                      ? 'grabbing'
                      : 'grab'
                    : isInteractiveEditor
                      ? 'pointer'
                      : undefined,
            userSelect: isEditingBox || textEditMode ? 'text' : canDragBox ? 'none' : undefined,
            touchAction: canDragBox ? 'none' : undefined,
            outline: isInteractiveEditor
              ? isEditingBox
                ? '2.5px solid #2563eb'
                : isDragging
                  ? '2.5px solid #1d4ed8'
                  : isSelected
                    ? '2.5px solid #2563eb'
                    : isHovered
                      ? textEditMode
                        ? '1.5px dashed rgba(16, 185, 129, 0.85)'
                        : '1.5px dashed rgba(37, 99, 235, 0.72)'
                      : '1px dashed rgba(37, 99, 235, 0.28)'
              : undefined,
            outlineOffset: isInteractiveEditor ? '3px' : undefined,
          }}
        >
          {isEditingBox ? (
            <>
              {renderInlineToolbar('Caixa de Texto', {
                currentValue: box.texto || '',
                onUpdate: updateThisBoxText,
              })}
              <textarea
                ref={inlineTextareaRef}
                value={box.texto || ''}
                rows={1}
                onChange={(e) => {
                  updateThisBoxText(e.target.value);
                  autoResizeTextarea(e.currentTarget);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    closeInlineEdit(false);
                    return;
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    closeInlineEdit(false);
                    return;
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                    e.preventDefault();
                    applyInlineTextareaFormat('**', box.texto || '', updateThisBoxText);
                    return;
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                    e.preventDefault();
                    applyInlineTextareaFormat('*', box.texto || '', updateThisBoxText);
                  }
                }}
                style={{
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  resize: 'none',
                  overflow: 'hidden',
                  padding: 0,
                  margin: 0,
                  fontFamily: 'inherit',
                  fontSize: 'inherit',
                  fontWeight: box.negrito ? 700 : 400,
                  fontStyle: box.italico ? 'italic' : 'normal',
                  lineHeight: 'inherit',
                  color: 'inherit',
                  textAlign: box.alinhamento === 'justify' ? 'left' : box.alinhamento || 'left',
                  textTransform: boxCase,
                }}
              />
            </>
          ) : hasText ? (
            segments.map((seg, idx) => (
              <span
                key={idx}
                style={{
                  fontWeight: seg.bold ? 700 : 400,
                  fontStyle: seg.italic ? 'italic' : 'normal',
                }}
              >
                {applyCertificateTextCase(seg.text, boxCase)}
              </span>
            ))
          ) : (
            <span
              style={{
                color: '#64748b',
                fontStyle: 'italic',
                fontWeight: 500,
                fontSize: '12px',
              }}
            >
              Caixa de texto — duplo clique para escrever
            </span>
          )}
          {isInteractiveEditor && isSelected && !isEditingBox && !placingTextBoxId && onUpdateTemplate && (
            <span
              data-html2canvas-ignore="true"
              title="Arraste para ajustar a largura da caixa de texto"
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                resizeRef.current = {
                  kind: 'customBoxWidth',
                  targetKey: box.id,
                  axis: 'e',
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origSize: box.larguraPx || 280,
                  origWidth: box.larguraPx || 280,
                  origHeight: 0,
                  refWidth: sheetWidth,
                  minVal: 60,
                  maxVal: sheetWidth,
                  moved: false,
                };
              }}
              onPointerMove={(e) => {
                const r = resizeRef.current;
                if (!r || r.kind !== 'customBoxWidth' || r.targetKey !== box.id || !onUpdateTemplate) {
                  return;
                }
                const effectiveScale = scale > 0 ? scale : 1;
                const dx = Math.round((e.clientX - r.startClientX) / effectiveScale);
                if (!r.moved && Math.abs(dx) > 2) {
                  r.moved = true;
                }
                if (!r.moved) return;
                const nextW = clamp(r.origWidth + dx, r.minVal, r.maxVal);
                onUpdateTemplate((prev) => ({
                  ...prev,
                  caixasTextoExtra: (prev.caixasTextoExtra || []).map((item) =>
                    item.id === box.id ? { ...item, larguraPx: nextW } : item
                  ),
                }));
              }}
              onPointerUp={handleResizePointerEnd}
              onPointerCancel={handleResizePointerEnd}
              style={{
                position: 'absolute',
                right: '-7px',
                top: '50%',
                transform: 'translateY(-50%)',
                width: '12px',
                height: '12px',
                borderRadius: '3px',
                backgroundColor: '#2563eb',
                border: '2px solid #ffffff',
                boxShadow: '0 1px 4px rgba(15, 23, 42, 0.35)',
                cursor: 'ew-resize',
                zIndex: 90,
                touchAction: 'none',
                display: 'block',
              }}
            />
          )}
        </div>
      );
    });
  };

  const renderCustomImagesForSide = (sheetSide: 'front' | 'back') => {
    const imgs = (template.imagensExtra || []).filter((item) => item.lado === sheetSide);
    if (imgs.length === 0) return null;

    return imgs.map((imgBox) => {
      const hasUrl = Boolean(imgBox.url && imgBox.url.trim().length > 0);
      if (!isInteractiveEditor && !hasUrl) return null;

      const selectKey = `imagemExtra:${imgBox.id}` as CertificateSelectableObject;
      const isSelected = isInteractiveEditor && selectedObject === selectKey;
      const isHovered = isInteractiveEditor && hoveredObject === selectKey;
      const isDragging = isInteractiveEditor && activeCustomImageDragId === imgBox.id;
      const canDragImg = isInteractiveEditor && Boolean(onUpdateTemplate) && !placingTextBoxId;
      const imgZ = isDragging
        ? Math.max(40, (imgBox.camadaZIndex ?? 18) + 20)
        : Math.max(2, imgBox.camadaZIndex ?? 18);
      const baseSize = Math.max(16, imgBox.tamanhoPx || 90);
      const widthPx = Math.round(baseSize * ((imgBox.larguraPct ?? 100) / 100));
      const heightPx = Math.round(baseSize * ((imgBox.alturaPct ?? 100) / 100));
      const imgOpacity = Math.max(0.05, Math.min(1, imgBox.opacidade ?? 1));
      const isMarinhaDefault = imgBox.url === '__DEFAULT_MARINHA_CREST__';

      return (
        <div
          key={imgBox.id}
          title={
            canDragImg
              ? 'Clique esquerdo: editar no cursor ou arraste • Botão direito: selecionar'
              : 'Clique esquerdo: editar no cursor • Botão direito: selecionar'
          }
          onClick={
            isInteractiveEditor || onOpenClickMenu || (placingTextBoxId && onPlaceTextBoxAt)
              ? (e) => {
                  fireLeftClick(e, selectKey, sheetSide, false);
                }
              : undefined
          }
          onContextMenu={
            isInteractiveEditor || onRightClickSelectObject || onSelectObject
              ? (e) => {
                  fireRightClick(e, selectKey);
                }
              : undefined
          }
          onMouseEnter={
            isInteractiveEditor
              ? (e) => {
                  e.stopPropagation();
                  setHoveredObject(selectKey);
                }
              : undefined
          }
          onMouseLeave={
            isInteractiveEditor
              ? () => {
                  setHoveredObject((prev) => (prev === selectKey ? null : prev));
                }
              : undefined
          }
          onPointerDown={
            canDragImg
              ? (e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectObject?.(selectKey);
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  customImageDragRef.current = {
                    id: imgBox.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origX: imgBox.x,
                    origY: imgBox.y,
                    moved: false,
                  };
                  setActiveCustomImageDragId(imgBox.id);
                }
              : undefined
          }
          onPointerMove={
            canDragImg
              ? (e) => {
                  if (!customImageDragRef.current || customImageDragRef.current.id !== imgBox.id) {
                    return;
                  }
                  if (!onUpdateTemplate) return;
                  const effectiveScale = scale > 0 ? scale : 1;
                  const dx = Math.round(
                    (e.clientX - customImageDragRef.current.startClientX) / effectiveScale
                  );
                  const dy = Math.round(
                    (e.clientY - customImageDragRef.current.startClientY) / effectiveScale
                  );
                  if (
                    !customImageDragRef.current.moved &&
                    (Math.abs(dx) > 3 || Math.abs(dy) > 3)
                  ) {
                    customImageDragRef.current.moved = true;
                  }
                  if (!customImageDragRef.current.moved) return;
                  const nextX = clamp(customImageDragRef.current.origX + dx, -60, sheetWidth - 30);
                  const nextY = clamp(customImageDragRef.current.origY + dy, -60, sheetHeight - 30);
                  onUpdateTemplate((prev) => ({
                    ...prev,
                    imagensExtra: (prev.imagensExtra || []).map((item) =>
                      item.id === imgBox.id ? { ...item, x: nextX, y: nextY } : item
                    ),
                  }));
                }
              : undefined
          }
          onPointerUp={
            canDragImg
              ? (e) => {
                  if (!customImageDragRef.current || customImageDragRef.current.id !== imgBox.id) {
                    return;
                  }
                  const didMove = customImageDragRef.current.moved;
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  customImageDragRef.current = null;
                  setActiveCustomImageDragId(null);
                  if (didMove) {
                    markDragJustFinished();
                  }
                }
              : undefined
          }
          onPointerCancel={
            canDragImg
              ? (e) => {
                  if (!customImageDragRef.current || customImageDragRef.current.id !== imgBox.id) {
                    return;
                  }
                  const didMove = customImageDragRef.current.moved;
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  customImageDragRef.current = null;
                  setActiveCustomImageDragId(null);
                  if (didMove) {
                    markDragJustFinished();
                  }
                }
              : undefined
          }
          style={{
            position: 'absolute',
            left: `${imgBox.x}px`,
            top: `${imgBox.y}px`,
            zIndex: imgZ,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
            cursor: canDragImg
              ? isDragging
                ? 'grabbing'
                : 'grab'
              : isInteractiveEditor
                ? 'pointer'
                : undefined,
            userSelect: canDragImg ? 'none' : undefined,
            touchAction: canDragImg ? 'none' : undefined,
            borderRadius: '6px',
            outline: isInteractiveEditor
              ? isDragging
                ? '2.5px solid #1d4ed8'
                : isSelected
                  ? '2.5px solid #2563eb'
                  : isHovered
                    ? '1.5px dashed rgba(37, 99, 235, 0.72)'
                    : '1px dashed rgba(37, 99, 235, 0.28)'
              : undefined,
            outlineOffset: isInteractiveEditor ? '3px' : undefined,
          }}
        >
          {isMarinhaDefault ? (
            <MarinhaBrasilCrest
              size={baseSize}
              opacity={imgOpacity}
              scaleW={imgBox.larguraPct ?? 100}
              scaleH={imgBox.alturaPct ?? 100}
              label={imgBox.mostrarLegenda ? imgBox.legenda || 'MARINHA DO BRASIL' : ''}
            />
          ) : hasUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolveAssetCacheSrc(imgBox.url)}
                alt={imgBox.titulo || 'Imagem do Certificado'}
                crossOrigin={getSafeImgCrossOrigin(imgBox.url)}
                loading="eager"
                draggable={false}
                style={{
                  width: `${widthPx}px`,
                  height: `${heightPx}px`,
                  display: 'block',
                  objectFit:
                    (imgBox.larguraPct ?? 100) === (imgBox.alturaPct ?? 100) ? 'contain' : 'fill',
                  opacity: imgOpacity,
                  pointerEvents: 'none',
                }}
              />
              {imgBox.mostrarLegenda && imgBox.legenda?.trim() && (
                <span
                  style={{
                    fontFamily: resolveCertificateFontCss(template.fonteCorpo || 'garamond'),
                    fontSize: `${Math.max(8, Math.min(16, Math.round(baseSize * 0.145)))}px`,
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    color: '#071b3b',
                    textAlign: 'center',
                    opacity: imgOpacity,
                  }}
                >
                  {imgBox.legenda}
                </span>
              )}
            </>
          ) : (
            <div
              style={{
                width: `${widthPx}px`,
                height: `${heightPx}px`,
                border: '1.5px dashed #94a3b8',
                backgroundColor: 'rgba(248, 250, 252, 0.85)',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '8px',
                fontSize: '11px',
                fontWeight: 600,
                color: '#475569',
                textAlign: 'center',
              }}
            >
              Imagem extra — clique para escolher
            </div>
          )}
          {isInteractiveEditor && isSelected && !placingTextBoxId && onUpdateTemplate && (() => {
            const handleCustomImageResizeMove = (e: React.PointerEvent<HTMLElement>) => {
              const r = resizeRef.current;
              if (!r || r.kind !== 'customImageSize' || r.targetKey !== imgBox.id || !onUpdateTemplate) {
                return;
              }
              const effectiveScale = scale > 0 ? scale : 1;
              const dx = Math.round((e.clientX - r.startClientX) / effectiveScale);
              const dy = Math.round((e.clientY - r.startClientY) / effectiveScale);
              if (!r.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
                r.moved = true;
              }
              if (!r.moved) return;
              if (r.axis === 'e') {
                const nextLarguraPct = clamp(
                  Math.round(((r.origWidth + dx) / Math.max(16, r.refWidth)) * 100),
                  20,
                  400
                );
                onUpdateTemplate((prev) => ({
                  ...prev,
                  imagensExtra: (prev.imagensExtra || []).map((item) =>
                    item.id === imgBox.id ? { ...item, larguraPct: nextLarguraPct } : item
                  ),
                }));
                return;
              }
              if (r.axis === 's') {
                const nextAlturaPct = clamp(
                  Math.round(((r.origHeight + dy) / Math.max(16, r.refWidth)) * 100),
                  20,
                  400
                );
                onUpdateTemplate((prev) => ({
                  ...prev,
                  imagensExtra: (prev.imagensExtra || []).map((item) =>
                    item.id === imgBox.id ? { ...item, alturaPct: nextAlturaPct } : item
                  ),
                }));
                return;
              }
              const delta = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
              const nextSize = clamp(r.origSize + delta, r.minVal, r.maxVal);
              onUpdateTemplate((prev) => ({
                ...prev,
                imagensExtra: (prev.imagensExtra || []).map((item) =>
                  item.id === imgBox.id ? { ...item, tamanhoPx: nextSize } : item
                ),
              }));
            };
            return (
              <>
                <span
                  data-html2canvas-ignore="true"
                  title="Arraste na horizontal para expandir a imagem"
                  onClick={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    e.stopPropagation();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    resizeRef.current = {
                      kind: 'customImageSize',
                      targetKey: imgBox.id,
                      axis: 'e',
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origSize: baseSize,
                      origWidth: widthPx,
                      origHeight: heightPx,
                      refWidth: baseSize,
                      minVal: 20,
                      maxVal: 400,
                      moved: false,
                    };
                  }}
                  onPointerMove={handleCustomImageResizeMove}
                  onPointerUp={handleResizePointerEnd}
                  onPointerCancel={handleResizePointerEnd}
                  style={{
                    position: 'absolute',
                    right: '-6px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: '9px',
                    height: '24px',
                    borderRadius: '999px',
                    backgroundColor: '#2563eb',
                    border: '2px solid #ffffff',
                    boxShadow: '0 1px 4px rgba(15, 23, 42, 0.35)',
                    cursor: 'ew-resize',
                    zIndex: 90,
                    touchAction: 'none',
                    display: 'block',
                  }}
                />
                <span
                  data-html2canvas-ignore="true"
                  title="Arraste na vertical para expandir a imagem"
                  onClick={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    e.stopPropagation();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    resizeRef.current = {
                      kind: 'customImageSize',
                      targetKey: imgBox.id,
                      axis: 's',
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origSize: baseSize,
                      origWidth: widthPx,
                      origHeight: heightPx,
                      refWidth: baseSize,
                      minVal: 20,
                      maxVal: 400,
                      moved: false,
                    };
                  }}
                  onPointerMove={handleCustomImageResizeMove}
                  onPointerUp={handleResizePointerEnd}
                  onPointerCancel={handleResizePointerEnd}
                  style={{
                    position: 'absolute',
                    bottom: '-6px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    width: '24px',
                    height: '9px',
                    borderRadius: '999px',
                    backgroundColor: '#2563eb',
                    border: '2px solid #ffffff',
                    boxShadow: '0 1px 4px rgba(15, 23, 42, 0.35)',
                    cursor: 'ns-resize',
                    zIndex: 90,
                    touchAction: 'none',
                    display: 'block',
                  }}
                />
                <span
                  data-html2canvas-ignore="true"
                  title="Arraste para aumentar ou diminuir a imagem"
                  onClick={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    e.stopPropagation();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    resizeRef.current = {
                      kind: 'customImageSize',
                      targetKey: imgBox.id,
                      axis: 'se',
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origSize: baseSize,
                      origWidth: widthPx,
                      origHeight: heightPx,
                      refWidth: baseSize,
                      minVal: 16,
                      maxVal: 1150,
                      moved: false,
                    };
                  }}
                  onPointerMove={handleCustomImageResizeMove}
                  onPointerUp={handleResizePointerEnd}
                  onPointerCancel={handleResizePointerEnd}
                  style={{
                    position: 'absolute',
                    right: '-7px',
                    bottom: '-7px',
                    width: '13px',
                    height: '13px',
                    borderRadius: '3px',
                    backgroundColor: '#2563eb',
                    border: '2px solid #ffffff',
                    boxShadow: '0 1px 4px rgba(15, 23, 42, 0.35)',
                    cursor: 'nwse-resize',
                    zIndex: 90,
                    touchAction: 'none',
                    display: 'block',
                  }}
                />
              </>
            );
          })()}
        </div>
      );
    });
  };

  if (side === 'front') {
    const isCircularDefaultFrontWm =
      template.marcaDaguaFrenteUrl.includes('WhatsApp_Image_2026-02-11') &&
      frontWmScaleW === 100 &&
      frontWmScaleH === 100;

    const hasFormalInnerMargin = template.margemInternaLateralCm !== undefined;
    const hasFormalVertMargin = template.margemInternaVerticalCm !== undefined;
    const outerFrameMarginPx = frontOuterMarginPx;
    const frontFrameThicknessPx =
      frontFrameStyle === 'nenhuma'
        ? 0
        : frontFrameStyle === 'simples'
          ? 8
          : frontFrameStyle === 'vetorial'
            ? 40
            : frontOriginalBorderPx;
    const defaultFrontInnerGapPx =
      frontFrameStyle === 'nenhuma'
        ? 48
        : frontFrameStyle === 'simples'
          ? 24
          : 18;
    const contentPadHorizPx =
      outerFrameMarginPx +
      frontFrameThicknessPx +
      (hasFormalInnerMargin
        ? cmToPx(template.margemInternaLateralCm!)
        : defaultFrontInnerGapPx);
    const contentPadTopPx =
      outerFrameMarginPx +
      frontFrameThicknessPx +
      (hasFormalVertMargin
        ? cmToPx(template.margemInternaVerticalCm!)
        : defaultFrontInnerGapPx);
    const contentPadBottomPx =
      outerFrameMarginPx +
      frontFrameThicknessPx +
      (hasFormalVertMargin
        ? cmToPx(template.margemInternaVerticalCm!)
        : defaultFrontInnerGapPx);
    const frameHitThreshold = outerFrameMarginPx + Math.max(24, frontFrameThicknessPx);
    const frontFrameZ = 1;
    const maxFrontImageZ = Math.max(
      frontFrameZ,
      getLayerZ('marcaDaguaFrente'),
      getLayerZ('brasaoEsquerdo', 'logoEsquerda'),
      getLayerZ('brasaoCentro', 'logoCentro'),
      getLayerZ('brasaoDireito', 'logoDireita')
    );

    return (
      <div style={outerWrapperStyle}>
        <div
          ref={frontSheetRef}
          id={elementId}
          data-certificate-side="front"
          onMouseDown={
            isInteractiveSheet
              ? (e) => {
                  const targetEl = e.target as HTMLElement | null;
                  if (targetEl?.closest('input, textarea')) return;
                  if (e.button === 2) {
                    lastRightMouseActionAtRef.current = Date.now();
                    if (clickMenuDelayTimerRef.current) {
                      clearTimeout(clickMenuDelayTimerRef.current);
                      clickMenuDelayTimerRef.current = null;
                    }
                    onCloseClickMenu?.();
                  }
                }
              : undefined
          }
          onAuxClick={
            isInteractiveSheet
              ? (e) => {
                  const targetEl = e.target as HTMLElement | null;
                  if (targetEl?.closest('input, textarea')) return;
                  e.preventDefault();
                  e.stopPropagation();
                }
              : undefined
          }
          onClick={
            onSelectObject || onOpenClickMenu || (placingTextBoxId && onPlaceTextBoxAt)
              ? (e) => {
                  const targetEl = e.target as HTMLElement | null;
                  if (targetEl?.closest('input, textarea')) return;
                  const { relX, relY } = getSheetRelativeCoords(e.clientX, e.clientY);
                  const targetObj: CertificateSelectableObject =
                    relX < frameHitThreshold ||
                    relX > sheetWidth - frameHitThreshold ||
                    relY < frameHitThreshold ||
                    relY > sheetHeight - frameHitThreshold
                      ? 'molduraFrente'
                      : 'marcaDaguaFrente';
                  fireLeftClick(e, targetObj, 'front', true);
                }
              : undefined
          }
          onContextMenu={
            onRightClickSelectObject || onSelectObject
              ? (e) => {
                  const targetEl = e.target as HTMLElement | null;
                  if (targetEl?.closest('input, textarea')) return;
                  const { relX, relY } = getSheetRelativeCoords(e.clientX, e.clientY);
                  const targetObj: CertificateSelectableObject =
                    relX < frameHitThreshold ||
                    relX > sheetWidth - frameHitThreshold ||
                    relY < frameHitThreshold ||
                    relY > sheetHeight - frameHitThreshold
                      ? 'molduraFrente'
                      : 'marcaDaguaFrente';
                  fireRightClick(e, targetObj);
                }
              : undefined
          }
          style={{
            ...sheetBaseStyle,
            cursor: placingTextBoxId ? 'crosshair' : undefined,
            outline:
              onSelectObject &&
              (selectedObject === 'molduraFrente' ||
                (!template.marcaDaguaFrenteUrl && selectedObject === 'marcaDaguaFrente'))
                ? '3px solid #2563eb'
                : undefined,
            outlineOffset: '2px',
          }}
          className="shadow-xl"
        >
          {/* Front Frame (uniform 4-sided borders and equal margins in Landscape & Portrait) */}
          {frontFrameStyle === 'original' ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={effectiveFrontFrameSrc}
              alt=""
              crossOrigin={getSafeImgCrossOrigin(effectiveFrontFrameSrc)}
              loading="eager"
              data-frame-processing={!frontUniformFrame ? 'true' : undefined}
              style={{
                position: 'absolute',
                top: `${outerFrameMarginPx}px`,
                left: `${outerFrameMarginPx}px`,
                width: `${frontFrameBoxW}px`,
                height: `${frontFrameBoxH}px`,
                objectFit: 'fill',
                pointerEvents: 'none',
                mixBlendMode: 'multiply',
                zIndex: frontFrameZ,
              }}
            />
          ) : frontFrameStyle === 'vetorial' ? (
            <NauticalOrnateFrame
              borderColor={template.corBordaFrente || '#52525b'}
              zIndex={frontFrameZ}
              sheetWidth={sheetWidth}
              sheetHeight={sheetHeight}
              outerMarginPx={outerFrameMarginPx}
            />
          ) : frontFrameStyle === 'simples' ? (
            <div
              style={{
                position: 'absolute',
                inset: `${outerFrameMarginPx}px`,
                border: `2px solid ${template.corBordaFrente || '#cbd5e1'}`,
                padding: '4px',
                pointerEvents: 'none',
                zIndex: frontFrameZ,
                boxSizing: 'border-box',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  border: `1px solid ${template.corBordaFrente || '#cbd5e1'}`,
                  boxSizing: 'border-box',
                }}
              />
            </div>
          ) : null}

          {/* Center Watermark (expandable up to full sheet, directly clickable & layer-orderable) */}
          {template.marcaDaguaFrenteUrl ? (
            (() => {
              const frontWmDrag = getDragProps(
                'marcaDaguaFrente',
                "Marca d'Água Central (Frente) — clique para editar ou arraste na folha"
              );
              const frontWmZ = Math.max(
                getLayerZ('marcaDaguaFrente', 'marcaDaguaFrente'),
                frontFrameZ + 1
              );
              const frontCrestMinZ = Math.min(
                getLayerZ('brasaoEsquerdo', 'logoEsquerda'),
                getLayerZ('brasaoCentro', 'logoCentro'),
                getLayerZ('brasaoDireito', 'logoDireita')
              );
              const isFrontWmAboveContent = frontWmZ > frontCrestMinZ;
              const frontWmShapeRadius = isCircularDefaultFrontWm
                ? '9999px'
                : (frontWmDrag.style?.borderRadius ?? '6px');

              return (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'visible',
                    pointerEvents: 'none',
                    zIndex: frontWmZ,
                  }}
                >
                  <div
                    {...frontWmDrag}
                    style={{
                      position: 'relative',
                      left: `${template.marcaDaguaFrenteOffsetX ?? 0}px`,
                      top: `${template.marcaDaguaFrenteOffsetY ?? 0}px`,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      pointerEvents: isInteractiveEditor ? 'auto' : 'none',
                      ...frontWmDrag.style,
                      borderRadius: frontWmShapeRadius,
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolveAssetCacheSrc(template.marcaDaguaFrenteUrl)}
                      alt="Marca d'água"
                      crossOrigin={getSafeImgCrossOrigin(template.marcaDaguaFrenteUrl)}
                      loading="eager"
                      draggable={false}
                      style={{
                        width: `${frontWmWidth}px`,
                        height: `${frontWmHeight}px`,
                        maxWidth: 'none',
                        maxHeight: 'none',
                        objectFit: frontWmScaleW === frontWmScaleH ? 'contain' : 'fill',
                        opacity: template.opacidadeMarcaDaguaFrente ?? 0.24,
                        mixBlendMode: isFrontWmAboveContent ? 'normal' : 'multiply',
                        pointerEvents: 'none',
                        borderRadius: frontWmShapeRadius,
                      }}
                    />
                    {renderWatermarkResizeHandle('front', frontWmBase, frontWmScaleW, frontWmScaleH)}
                  </div>
                </div>
              );
            })()
          ) : isInteractiveEditor && selectedObject === 'marcaDaguaFrente' ? (
            (() => {
              const frontWmDrag = getDragProps(
                'marcaDaguaFrente',
                "Marca d'Água Central (Frente) — clique para escolher ou trocar"
              );
              return (
                <div
                  style={{
                    position: 'absolute',
                    inset: '20px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    pointerEvents: 'none',
                    zIndex: Math.max(
                      getLayerZ('marcaDaguaFrente', 'marcaDaguaFrente'),
                      frontFrameZ + 1
                    ),
                  }}
                >
                  <div
                    {...frontWmDrag}
                    style={{
                      padding: '18px 28px',
                      border: '2px dashed #2563eb',
                      backgroundColor: 'rgba(239, 246, 255, 0.75)',
                      color: '#1e3a8a',
                      fontSize: '12px',
                      fontWeight: 700,
                      textAlign: 'center',
                      pointerEvents: 'auto',
                      ...frontWmDrag.style,
                    }}
                  >
                    Marca d&apos;Água Central removida — escolha outra imagem no painel ao lado
                  </div>
                </div>
              );
            })()
          ) : null}

          {/* Front Content */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              padding: `${contentPadTopPx}px ${contentPadHorizPx}px ${contentPadBottomPx}px ${contentPadHorizPx}px`,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              boxSizing: 'border-box',
            }}
          >
            {/* Header Logos (Left | Center | Right — each independently showable/hideable) */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                padding: '0px',
                minHeight:
                  showLeftLogo || showCenterLogo || showRightLogo
                    ? hasFormalVertMargin
                      ? '74px'
                      : '96px'
                    : hasFormalVertMargin
                      ? '8px'
                      : '28px',
                gap: '16px',
              }}
            >
              {/* Left Crest Slot */}
              <div
                style={{
                  flex: '1 1 0%',
                  display: 'flex',
                  justifyContent: 'flex-start',
                  alignItems: 'flex-start',
                }}
              >
                {showLeftLogo &&
                  (template.logoEsquerdaUrl || isInteractiveEditor) &&
                  (() => {
                    const drag = getDragProps('logoEsquerda', 'Brasão Esquerdo');
                    return (
                      <div
                        {...drag}
                        style={{
                          position: 'relative',
                          left: `${template.logoEsquerdaOffsetX ?? 0}px`,
                          top: `${template.logoEsquerdaOffsetY ?? 0}px`,
                          zIndex: Math.max(
                            getLayerZ('brasaoEsquerdo', 'logoEsquerda'),
                            frontFrameZ + 2
                          ),
                          minWidth: `${Math.max(16, Math.round(leftLogoSize * (leftLogoScaleW / 100)))}px`,
                          minHeight: `${Math.max(16, Math.round(leftLogoSize * (leftLogoScaleH / 100)))}px`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          ...drag.style,
                        }}
                      >
                        {template.logoEsquerdaUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={resolveAssetCacheSrc(template.logoEsquerdaUrl)}
                            alt="Brasão Guarda Costeira"
                            crossOrigin={getSafeImgCrossOrigin(template.logoEsquerdaUrl)}
                            loading="eager"
                            draggable={false}
                            style={{
                              width: `${Math.round(leftLogoSize * (leftLogoScaleW / 100))}px`,
                              height: `${Math.round(leftLogoSize * (leftLogoScaleH / 100))}px`,
                              display: 'block',
                              flexShrink: 0,
                              objectFit: leftLogoScaleW === leftLogoScaleH ? 'contain' : 'fill',
                              opacity: leftLogoOpacity,
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: '104px',
                              height: '72px',
                              border: '1.5px dashed #94a3b8',
                              borderRadius: '8px',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '4px 6px',
                              textAlign: 'center',
                              color: '#64748b',
                              fontSize: '10px',
                              fontWeight: 600,
                              lineHeight: 1.2,
                              backgroundColor: 'rgba(248, 250, 252, 0.7)',
                            }}
                          >
                            <span>Brasão Esquerdo</span>
                            <span style={{ fontSize: '9px', fontWeight: 400 }}>
                              Clique p/ inserir
                            </span>
                          </div>
                        )}
                        {renderCrestResizeHandle(
                          'brasaoEsquerdo',
                          'tamanhoLogoEsquerda',
                          leftLogoSize,
                          16,
                          480,
                          'Brasão Esquerdo',
                          'escalaLarguraLogoEsquerda',
                          'escalaAlturaLogoEsquerda',
                          leftLogoScaleW,
                          leftLogoScaleH
                        )}
                      </div>
                    );
                  })()}
              </div>

              {/* Center Crest Slot */}
              <div
                style={{
                  flex: '0 0 auto',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'flex-start',
                }}
              >
                {showCenterLogo &&
                  (template.logoCentroUrl || centerCaptionText || isInteractiveEditor) &&
                  (() => {
                    const drag = getDragProps('logoCentro', 'Brasão Central');
                    const hasCenterContent = Boolean(template.logoCentroUrl || centerCaptionText);
                    return (
                      <div
                        {...drag}
                        style={{
                          position: 'relative',
                          left: `${template.logoCentroOffsetX ?? 0}px`,
                          top: `${template.logoCentroOffsetY ?? 0}px`,
                          zIndex: Math.max(
                            getLayerZ('brasaoCentro', 'logoCentro'),
                            frontFrameZ + 2
                          ),
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '4px',
                          ...drag.style,
                        }}
                      >
                        {!hasCenterContent && isInteractiveEditor ? (
                          <div
                            style={{
                              width: '104px',
                              height: '72px',
                              border: '1.5px dashed #94a3b8',
                              borderRadius: '8px',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '4px 6px',
                              textAlign: 'center',
                              color: '#64748b',
                              fontSize: '10px',
                              fontWeight: 600,
                              lineHeight: 1.2,
                              backgroundColor: 'rgba(248, 250, 252, 0.7)',
                            }}
                          >
                            <span>Brasão Central</span>
                            <span style={{ fontSize: '9px', fontWeight: 400 }}>
                              Clique p/ inserir
                            </span>
                          </div>
                        ) : null}
                        {template.logoCentroUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={resolveAssetCacheSrc(template.logoCentroUrl)}
                            alt={centerCaptionText || 'Brasão Central'}
                            crossOrigin={getSafeImgCrossOrigin(template.logoCentroUrl)}
                            loading="eager"
                            draggable={false}
                            style={{
                              width: `${Math.round(centerLogoSize * (centerLogoScaleW / 100))}px`,
                              height: `${Math.round(centerLogoSize * (centerLogoScaleH / 100))}px`,
                              display: 'block',
                              flexShrink: 0,
                              objectFit: centerLogoScaleW === centerLogoScaleH ? 'contain' : 'fill',
                              opacity: centerLogoOpacity,
                            }}
                          />
                        )}
                        {centerCaptionText && (
                          <div
                            style={{
                              fontSize: `${Math.max(
                                9,
                                Math.min(16, Math.round(centerLogoSize * 0.148))
                              )}px`,
                              fontWeight: 500,
                              letterSpacing: '0.04em',
                              color: '#162d4c',
                              fontFamily:
                                '"Segoe UI", system-ui, -apple-system, Arial, sans-serif',
                              textAlign: 'center',
                              lineHeight: 1.2,
                              maxWidth: `${Math.max(
                                120,
                                Math.round(centerLogoSize * (centerLogoScaleW / 100) * 1.65)
                              )}px`,
                              opacity: centerLogoOpacity,
                            }}
                          >
                            {centerCaptionText}
                          </div>
                        )}
                        {renderCrestResizeHandle(
                          'brasaoCentro',
                          'tamanhoLogoCentro',
                          centerLogoSize,
                          16,
                          480,
                          'Brasão Central',
                          'escalaLarguraLogoCentro',
                          'escalaAlturaLogoCentro',
                          centerLogoScaleW,
                          centerLogoScaleH
                        )}
                      </div>
                    );
                  })()}
              </div>

              {/* Right Crest Slot */}
              <div
                style={{
                  flex: '1 1 0%',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  alignItems: 'flex-start',
                }}
              >
                {showRightLogo &&
                  (template.logoDireitaUrl || allowDefaultMarinhaCrest || isInteractiveEditor) &&
                  (() => {
                    const drag = getDragProps('logoDireita', 'Brasão Direito');
                    const showCrestGraphic = Boolean(
                      template.logoDireitaUrl || allowDefaultMarinhaCrest
                    );
                    return (
                      <div
                        {...drag}
                        style={{
                          position: 'relative',
                          left: `${template.logoDireitaOffsetX ?? 0}px`,
                          top: `${template.logoDireitaOffsetY ?? 0}px`,
                          zIndex: Math.max(
                            getLayerZ('brasaoDireito', 'logoDireita'),
                            frontFrameZ + 2
                          ),
                          ...drag.style,
                        }}
                      >
                        {showCrestGraphic ? (
                          <MarinhaBrasilCrest
                            customUrl={template.logoDireitaUrl}
                            label={rightCaptionText}
                            size={rightLogoSize}
                            opacity={rightLogoOpacity}
                            scaleW={rightLogoScaleW}
                            scaleH={rightLogoScaleH}
                          />
                        ) : (
                          <div
                            style={{
                              width: '104px',
                              height: '72px',
                              border: '1.5px dashed #94a3b8',
                              borderRadius: '8px',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '4px 6px',
                              textAlign: 'center',
                              color: '#64748b',
                              fontSize: '10px',
                              fontWeight: 600,
                              lineHeight: 1.2,
                              backgroundColor: 'rgba(248, 250, 252, 0.7)',
                            }}
                          >
                            <span>Brasão Direito</span>
                            <span style={{ fontSize: '9px', fontWeight: 400 }}>
                              Clique p/ inserir
                            </span>
                          </div>
                        )}
                        {renderCrestResizeHandle(
                          'brasaoDireito',
                          'tamanhoLogoDireita',
                          rightLogoSize,
                          16,
                          480,
                          'Brasão Direito',
                          'escalaLarguraLogoDireita',
                          'escalaAlturaLogoDireita',
                          rightLogoScaleW,
                          rightLogoScaleH
                        )}
                      </div>
                    );
                  })()}
              </div>
            </div>

            {/* Title + Body + Date */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: template.espacamentoDataTextoPx !== undefined ? '18px' : '24px',
                marginTop: '0px',
              }}
            >
              {(() => {
                const drag = getDragProps('titulo', 'Título do Certificado');
                const isEditingTitle = isInteractiveEditor && inlineEdit?.kind === 'titulo';
                const hasTitle = Boolean(template.titulo?.trim());
                const titleSizePx = template.tamanhoFonteTitulo ?? 42;
                const titleTrackingEm = template.espacamentoLetrasTitulo ?? 0.16;
                const innerContentW = Math.max(200, sheetWidth - contentPadHorizPx * 2);
                const titleWidthPct = template.larguraBlocoTituloPct;
                const titleBlockWidthPx =
                  titleWidthPct !== undefined
                    ? Math.min(
                        sheetWidth,
                        Math.max(120, Math.round(innerContentW * (titleWidthPct / 100)))
                      )
                    : undefined;
                const titleBlockHeightPx = template.alturaBlocoTituloPx;
                return (
                  <h1
                    {...drag}
                    ref={(el) => {
                      drag.ref?.(el);
                      if (isEditingTitle) {
                        inlineWrapperRef.current = el;
                      }
                    }}
                    style={{
                      margin: 0,
                      position: 'relative',
                      left: `${template.tituloOffsetX ?? 0}px`,
                      top: `${template.tituloOffsetY ?? 0}px`,
                      zIndex: isEditingTitle
                        ? 80
                        : Math.max(getLayerZ('titulo', 'titulo'), maxFrontImageZ + 2),
                      width:
                        titleBlockWidthPx !== undefined
                          ? `${titleBlockWidthPx}px`
                          : isEditingTitle
                            ? '100%'
                            : undefined,
                      maxWidth: titleBlockWidthPx !== undefined ? `${titleBlockWidthPx}px` : '100%',
                      flexShrink: 0,
                      boxSizing: 'border-box',
                      ...(titleBlockHeightPx !== undefined
                        ? {
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }
                        : {}),
                      fontSize: hasTitle || isEditingTitle ? `${titleSizePx}px` : '16px',
                      fontWeight: hasTitle || isEditingTitle ? (titleBold ? 700 : 400) : 600,
                      fontStyle: (hasTitle || isEditingTitle) && titleItalic ? 'italic' : 'normal',
                      letterSpacing: hasTitle || isEditingTitle ? `${titleTrackingEm}em` : '0.04em',
                      lineHeight: 1.15,
                      color: hasTitle || isEditingTitle ? '#0f172a' : '#64748b',
                      fontFamily:
                        hasTitle || isEditingTitle
                          ? titleFontCss
                          : '"Segoe UI", system-ui, sans-serif',
                      textAlign: 'center',
                      whiteSpace: 'pre-wrap',
                      textTransform: hasTitle || isEditingTitle ? frontTitleCase : 'none',
                      backgroundColor: isEditingTitle
                        ? 'rgba(255, 255, 255, 0.94)'
                        : !hasTitle && isInteractiveEditor
                          ? 'rgba(248,250,252,0.75)'
                          : 'transparent',
                      border: !hasTitle && !isEditingTitle && isInteractiveEditor
                        ? '1.5px dashed #94a3b8'
                        : undefined,
                      padding: isEditingTitle
                        ? '2px 12px'
                        : !hasTitle && isInteractiveEditor
                          ? '12px 32px'
                          : undefined,
                      minWidth:
                        titleBlockWidthPx === undefined && isEditingTitle ? '340px' : undefined,
                      minHeight:
                        titleBlockHeightPx !== undefined
                          ? `${titleBlockHeightPx}px`
                          : !hasTitle && !isEditingTitle && !isInteractiveEditor
                            ? '48px'
                            : undefined,
                      textShadow: 'none',
                      boxShadow: 'none',
                      ...drag.style,
                    }}
                  >
                    {isEditingTitle ? (
                      <>
                        {renderInlineToolbar('Título')}
                        <textarea
                          ref={inlineTextareaRef}
                          value={template.titulo || ''}
                          rows={1}
                          placeholder="Digite o título do certificado"
                          onChange={(e) => {
                            const val = e.target.value;
                            onUpdateTemplate?.((prev) => ({ ...prev, titulo: val }));
                            autoResizeTextarea(e.currentTarget);
                          }}
                          onPointerDown={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              closeInlineEdit(false);
                              return;
                            }
                            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                              e.preventDefault();
                              closeInlineEdit(false);
                              return;
                            }
                            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                tituloNegrito: !(prev.tituloNegrito ?? true),
                              }));
                              return;
                            }
                            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                tituloItalico: !(prev.tituloItalico ?? true),
                              }));
                            }
                          }}
                          style={{
                            width: '100%',
                            background: 'transparent',
                            border: 'none',
                            outline: 'none',
                            resize: 'none',
                            overflow: 'hidden',
                            padding: 0,
                            margin: 0,
                            fontFamily: 'inherit',
                            fontSize: 'inherit',
                            fontWeight: 'inherit',
                            fontStyle: 'inherit',
                            letterSpacing: 'inherit',
                            lineHeight: 'inherit',
                            color: 'inherit',
                            textAlign: 'center',
                            textTransform: frontTitleCase,
                          }}
                        />
                      </>
                    ) : hasTitle ? (
                      applyCertificateTextCase(template.titulo, frontTitleCase)
                    ) : isInteractiveEditor ? (
                      'Título do Certificado — clique para editar'
                    ) : (
                      ''
                    )}
                    {renderTitleResizeHandles('front', innerContentW, isEditingTitle)}
                  </h1>
                );
              })()}

              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap:
                    template.espacamentoDataTextoPx !== undefined
                      ? `${template.espacamentoDataTextoPx}px`
                      : '24px',
                }}
              >
                {(() => {
                  const drag = getDragProps('texto', 'Texto Principal');
                  const isEditingTexto = isInteractiveEditor && inlineEdit?.kind === 'texto';
                  const rawEditableBodyText =
                    (student.textoCorpoPersonalizado !== undefined
                      ? student.textoCorpoPersonalizado
                      : template.textoCorpo) || '';
                  const hasBodyText = Boolean(normalizedBodyTemplate.trim());
                  const bodySizePx = template.tamanhoFonteCorpo || 19;
                  const bodyLineHeight = template.entrelinhaCorpo ?? 1.82;
                  const textBlockWidthPct = template.larguraBlocoTextoPct ?? 100;
                  const textBlockMaxWidthPx =
                    textBlockWidthPct < 100
                      ? `${Math.round(sheetWidth * (textBlockWidthPct / 100))}px`
                      : undefined;
                  const textMarginLeft = Math.max(0, template.margemTextoEsquerdaPx ?? 0);
                  const textMarginRight = Math.max(0, template.margemTextoDireitaPx ?? 0);
                  const textMarginTop = template.margemTextoSuperiorPx ?? 0;
                  const textMarginBottom = template.margemTextoInferiorPx ?? 0;
                  const highlightParticipant = Boolean(template.destacarNomeParticipante);
                  const participantFontKey = template.fonteParticipante || 'script';
                  const participantFontCss = resolveCertificateFontCss(participantFontKey);
                  const participantSizePx =
                    template.tamanhoFonteParticipante ?? Math.round(bodySizePx * 2.15);
                  const participantBold =
                    template.negritoParticipante ?? participantFontKey !== 'script';
                  const participantItalic = template.italicoParticipante ?? false;

                  const participantSplit = highlightParticipant
                    ? splitBodyAroundParticipantToken(normalizedBodyTemplate)
                    : { found: false, beforeText: '', tokenText: '', afterText: normalizedBodyTemplate };

                  const highlightedNameText = participantSplit.found
                    ? resolveSimplePlaceholders(participantSplit.tokenText, replacements)
                    : formattedStudentDisplay;

                  const beforeSegments =
                    participantSplit.found && participantSplit.beforeText.trim()
                      ? resolveCertificateBodySegments(
                          participantSplit.beforeText,
                          replacements,
                          {
                            defaultBold: baseBodyBold,
                            defaultItalic: baseBodyItalic,
                          }
                        )
                      : [];
                  const afterSegments =
                    participantSplit.found && participantSplit.afterText.trim()
                      ? resolveCertificateBodySegments(
                          participantSplit.afterText,
                          replacements,
                          {
                            defaultBold: baseBodyBold,
                            defaultItalic: baseBodyItalic,
                          }
                        )
                      : [];

                  return (
                    <div
                      {...drag}
                      ref={(el) => {
                        drag.ref?.(el);
                        if (isEditingTexto) {
                          inlineWrapperRef.current = el;
                        }
                      }}
                      style={{
                        margin: `${textMarginTop}px auto ${textMarginBottom}px auto`,
                        width: '100%',
                        maxWidth: textBlockMaxWidthPx,
                        boxSizing: 'border-box',
                        position: 'relative',
                        left: `${template.textoOffsetX ?? 0}px`,
                        top: `${template.textoOffsetY ?? 0}px`,
                        zIndex: isEditingTexto
                          ? 80
                          : Math.max(getLayerZ('texto', 'texto'), maxFrontImageZ + 4),
                        fontSize: hasBodyText || isEditingTexto ? `${bodySizePx}px` : '13px',
                        lineHeight: hasBodyText || isEditingTexto ? bodyLineHeight : 1.5,
                        fontFamily:
                          hasBodyText || isEditingTexto
                            ? bodyFontCss
                            : '"Segoe UI", system-ui, sans-serif',
                        color: hasBodyText || isEditingTexto ? '#0f172a' : '#64748b',
                        textAlign:
                          hasBodyText || isEditingTexto
                            ? template.alinhamentoTexto || 'left'
                            : 'center',
                        textTransform: hasBodyText || isEditingTexto ? bodyCase : 'none',
                        whiteSpace: 'pre-wrap',
                        backgroundColor: isEditingTexto
                          ? 'rgba(255, 255, 255, 0.94)'
                          : !hasBodyText && isInteractiveEditor
                            ? 'rgba(248, 250, 252, 0.75)'
                            : 'transparent',
                        border:
                          !hasBodyText && !isEditingTexto && isInteractiveEditor
                            ? '1.5px dashed #94a3b8'
                            : undefined,
                        paddingLeft:
                          !hasBodyText && !isEditingTexto && isInteractiveEditor
                            ? '24px'
                            : textMarginLeft > 0
                              ? `${textMarginLeft}px`
                              : isEditingTexto
                                ? '8px'
                                : undefined,
                        paddingRight:
                          !hasBodyText && !isEditingTexto && isInteractiveEditor
                            ? '24px'
                            : textMarginRight > 0
                              ? `${textMarginRight}px`
                              : isEditingTexto
                                ? '8px'
                                : undefined,
                        paddingTop:
                          !hasBodyText && !isEditingTexto && isInteractiveEditor
                            ? '26px'
                            : isEditingTexto
                              ? '4px'
                              : undefined,
                        paddingBottom:
                          !hasBodyText && !isEditingTexto && isInteractiveEditor
                            ? '26px'
                            : isEditingTexto
                              ? '4px'
                              : undefined,
                        minHeight: !hasBodyText && !isEditingTexto ? '110px' : undefined,
                        display:
                          !hasBodyText && !isEditingTexto && isInteractiveEditor
                            ? 'flex'
                            : undefined,
                        alignItems:
                          !hasBodyText && !isEditingTexto && isInteractiveEditor
                            ? 'center'
                            : undefined,
                        justifyContent:
                          !hasBodyText && !isEditingTexto && isInteractiveEditor
                            ? 'center'
                            : undefined,
                        textShadow: 'none',
                        ...drag.style,
                      }}
                    >
                      {isEditingTexto ? (
                        <>
                          {renderInlineToolbar('Texto Principal', {
                            currentValue: rawEditableBodyText,
                            onUpdate: updateBodyTextValue,
                            allowStudentToken: true,
                          })}
                          <textarea
                            ref={inlineTextareaRef}
                            value={rawEditableBodyText}
                            rows={2}
                            placeholder="Digite o texto do certificado... Use {{ALUNO}}, {{CURSO}}, **negrito**, *itálico*"
                            onChange={(e) => {
                              updateBodyTextValue(e.target.value);
                              autoResizeTextarea(e.currentTarget);
                            }}
                            onPointerDown={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                e.stopPropagation();
                                closeInlineEdit(false);
                                return;
                              }
                              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                e.preventDefault();
                                closeInlineEdit(false);
                                return;
                              }
                              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                                e.preventDefault();
                                applyInlineTextareaFormat(
                                  '**',
                                  rawEditableBodyText,
                                  updateBodyTextValue
                                );
                                return;
                              }
                              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                                e.preventDefault();
                                applyInlineTextareaFormat(
                                  '*',
                                  rawEditableBodyText,
                                  updateBodyTextValue
                                );
                              }
                            }}
                            style={{
                              width: '100%',
                              background: 'transparent',
                              border: 'none',
                              outline: 'none',
                              resize: 'none',
                              overflow: 'hidden',
                              padding: 0,
                              margin: 0,
                              fontFamily: 'inherit',
                              fontSize: 'inherit',
                              fontWeight: baseBodyBold ? 700 : 400,
                              fontStyle: baseBodyItalic ? 'italic' : 'normal',
                              lineHeight: 'inherit',
                              color: 'inherit',
                              textAlign:
                                template.alinhamentoTexto === 'justify'
                                  ? 'left'
                                  : template.alinhamentoTexto || 'left',
                              textTransform: bodyCase,
                            }}
                          />
                        </>
                      ) : hasBodyText ? (
                        highlightParticipant ? (
                          <div
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '6px',
                            }}
                          >
                            {participantSplit.found ? (
                              <>
                                {beforeSegments.length > 0 && (
                                  <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                                    {beforeSegments.map((seg, i) => (
                                      <span
                                        key={i}
                                        style={{
                                          fontWeight: seg.bold ? 700 : 400,
                                          fontStyle: seg.italic ? 'italic' : 'normal',
                                        }}
                                      >
                                        {applyCertificateTextCase(seg.text, bodyCase)}
                                      </span>
                                    ))}
                                  </p>
                                )}
                                <div
                                  style={{
                                    fontFamily: participantFontCss,
                                    fontSize: `${participantSizePx}px`,
                                    fontWeight: participantBold ? 700 : 400,
                                    fontStyle: participantItalic ? 'italic' : 'normal',
                                    lineHeight: 1.2,
                                    textAlign: 'center',
                                    textTransform: participantCase,
                                    whiteSpace: 'pre-wrap',
                                    color: '#0f172a',
                                    margin: '4px 0 6px 0',
                                  }}
                                >
                                  {applyCertificateTextCase(highlightedNameText, participantCase)}
                                </div>
                                {afterSegments.length > 0 && (
                                  <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                                    {afterSegments.map((seg, i) => (
                                      <span
                                        key={i}
                                        style={{
                                          fontWeight: seg.bold ? 700 : 400,
                                          fontStyle: seg.italic ? 'italic' : 'normal',
                                        }}
                                      >
                                        {applyCertificateTextCase(seg.text, bodyCase)}
                                      </span>
                                    ))}
                                  </p>
                                )}
                              </>
                            ) : (
                              <>
                                <div
                                  style={{
                                    fontFamily: participantFontCss,
                                    fontSize: `${participantSizePx}px`,
                                    fontWeight: participantBold ? 700 : 400,
                                    fontStyle: participantItalic ? 'italic' : 'normal',
                                    lineHeight: 1.2,
                                    textAlign: 'center',
                                    textTransform: participantCase,
                                    whiteSpace: 'pre-wrap',
                                    color: '#0f172a',
                                    margin: '2px 0 8px 0',
                                  }}
                                >
                                  {applyCertificateTextCase(highlightedNameText, participantCase)}
                                </div>
                                <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                                  {bodySegments.map((seg, i) => (
                                    <span
                                      key={i}
                                      style={{
                                        fontWeight: seg.bold ? 700 : 400,
                                        fontStyle: seg.italic ? 'italic' : 'normal',
                                      }}
                                    >
                                      {applyCertificateTextCase(seg.text, bodyCase)}
                                    </span>
                                  ))}
                                </p>
                              </>
                            )}
                          </div>
                        ) : (
                          bodySegments.map((seg, i) => (
                            <span
                              key={i}
                              style={{
                                fontWeight: seg.bold ? 700 : 400,
                                fontStyle: seg.italic ? 'italic' : 'normal',
                              }}
                            >
                              {applyCertificateTextCase(seg.text, bodyCase)}
                            </span>
                          ))
                        )
                      ) : isInteractiveEditor ? (
                        <span>
                          Texto Principal do Certificado — clique aqui para escrever ou inserir
                          variáveis (&#123;&#123;ALUNO&#125;&#125;, &#123;&#123;CURSO&#125;&#125;,
                          etc.)
                        </span>
                      ) : null}
                    </div>
                  );
                })()}

                {(() => {
                  const dateAlign = template.dataAlinhamento || 'center';
                  const dateJustify =
                    dateAlign === 'left'
                      ? 'flex-start'
                      : dateAlign === 'right'
                        ? 'flex-end'
                        : 'center';
                  const dateDrag = getDragProps('data', 'Data de Emissão');
                  const isEditingData = isInteractiveEditor && inlineEdit?.kind === 'data';
                  const localTrim = (template.localEmissao || '').trim();
                  const dataTrim = (template.dataEmissaoExtenso || '').trim();
                  const hasDateContent = Boolean(localTrim || dataTrim);
                  const dateSizePx =
                    template.tamanhoFonteData ??
                    Math.max(8, (template.tamanhoFonteCorpo || 19) - 1);
                  const dateDisplay =
                    localTrim && dataTrim
                      ? `${localTrim}, ${dataTrim}.`
                      : localTrim
                        ? `${localTrim}, ${formatTodayFallback()}.`
                        : dataTrim
                          ? `${dataTrim}.`
                          : '';
                  return (
                    <div
                      style={{
                        width: '100%',
                        display: 'flex',
                        justifyContent: dateJustify,
                      }}
                    >
                      <div
                        {...dateDrag}
                        ref={(el) => {
                          dateDrag.ref?.(el);
                          if (isEditingData) {
                            inlineWrapperRef.current = el;
                          }
                        }}
                        style={{
                          margin:
                            template.espacamentoDataTextoPx !== undefined
                              ? 0
                              : '4px 0 0 0',
                          position: 'relative',
                          left: `${template.dataOffsetX ?? 0}px`,
                          top: `${template.dataOffsetY ?? 0}px`,
                          zIndex: isEditingData
                            ? 80
                            : Math.max(getLayerZ('data', 'data'), maxFrontImageZ + 2),
                          fontSize: hasDateContent || isEditingData ? `${dateSizePx}px` : '12px',
                          fontFamily:
                            hasDateContent || isEditingData
                              ? bodyFontCss
                              : '"Segoe UI", system-ui, sans-serif',
                          fontWeight: hasDateContent || isEditingData ? (dateBold ? 700 : 400) : 600,
                          fontStyle: (hasDateContent || isEditingData) && dateItalic ? 'italic' : 'normal',
                          color: hasDateContent || isEditingData ? '#0f172a' : '#64748b',
                          textAlign: dateAlign,
                          textTransform: hasDateContent || isEditingData ? dateCase : 'none',
                          whiteSpace: 'pre-wrap',
                          border:
                            !hasDateContent && !isEditingData && isInteractiveEditor
                              ? '1.5px dashed #94a3b8'
                              : undefined,
                          backgroundColor: isEditingData
                            ? 'rgba(255, 255, 255, 0.94)'
                            : !hasDateContent && isInteractiveEditor
                              ? 'rgba(248, 250, 252, 0.75)'
                              : 'transparent',
                          padding: isEditingData
                            ? '2px 10px'
                            : !hasDateContent && isInteractiveEditor
                              ? '6px 18px'
                              : undefined,
                          minWidth: isEditingData ? '320px' : undefined,
                          minHeight:
                            !hasDateContent && !isEditingData && !isInteractiveEditor
                              ? '24px'
                              : undefined,
                          ...dateDrag.style,
                        }}
                      >
                        {isEditingData ? (
                          <>
                            {renderInlineToolbar('Local e Data')}
                            <input
                              ref={inlineInputRef}
                              type="text"
                              value={dataDraft}
                              placeholder="Ex: Rio de Janeiro, 29 de novembro de 2026"
                              onChange={(e) => {
                                const val = e.target.value;
                                setDataDraft(val);
                                commitDataDraftToTemplate(val);
                              }}
                              onPointerDown={(e) => e.stopPropagation()}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => e.stopPropagation()}
                              onDoubleClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape' || e.key === 'Enter') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  closeInlineEdit(false);
                                  return;
                                }
                                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                                  e.preventDefault();
                                  onUpdateTemplate?.((prev) => ({
                                    ...prev,
                                    dataNegrito: !(prev.dataNegrito ?? false),
                                  }));
                                  return;
                                }
                                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                                  e.preventDefault();
                                  onUpdateTemplate?.((prev) => ({
                                    ...prev,
                                    dataItalico: !(
                                      prev.dataItalico ??
                                      (prev.textoCorpoItalico ?? prev.fonteCorpo !== 'sans')
                                    ),
                                  }));
                                }
                              }}
                              style={{
                                width: '100%',
                                background: 'transparent',
                                border: 'none',
                                outline: 'none',
                                padding: 0,
                                margin: 0,
                                fontFamily: 'inherit',
                                fontSize: 'inherit',
                                fontWeight: 'inherit',
                                fontStyle: 'inherit',
                                color: 'inherit',
                                textAlign: dateAlign,
                                textTransform: dateCase,
                              }}
                            />
                          </>
                        ) : hasDateContent ? (
                          applyCertificateTextCase(dateDisplay, dateCase)
                        ) : isInteractiveEditor ? (
                          'Local e Data de Emissão — clique para editar'
                        ) : (
                          ''
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Signatures */}
            {(() => {
              const sigAlign = template.assinaturaAlinhamento || 'right';
              const sigHeightOffset = template.assinaturaAlturaOffset ?? 0;
              const sigTopMarginPx =
                template.espacamentoAssinaturasVerticalCm !== undefined
                  ? cmToPx(template.espacamentoAssinaturasVerticalCm)
                  : 0;
              const customLineWidthPx =
                template.larguraLinhaAssinaturaCm !== undefined
                  ? cmToPx(template.larguraLinhaAssinaturaCm)
                  : null;
              const sigNameFontPx = template.tamanhoFonteAssinaturaNome ?? 14.5;
              const sigPostoFontPx = template.tamanhoFonteAssinaturaCargo ?? 14;
              const sigCargoFontPx = template.tamanhoFonteAssinaturaCargo ?? 13.5;
              const sigCargoBold = template.assinaturaCargoNegrito ?? sigBold;
              const hasSecondSig = Boolean(template.mostrarSegundaAssinatura);
              const isPrimaryLeft = sigAlign === 'left';
              const sigJustify = hasSecondSig
                ? 'space-between'
                : sigAlign === 'left'
                  ? 'flex-start'
                  : sigAlign === 'center'
                    ? 'center'
                    : 'flex-end';
              const primaryDrag = getDragProps('assinaturaPrincipal', 'Assinatura Principal');
              const secondaryDrag = getDragProps('segundaAssinatura', '2ª Assinatura');
              const hasPrimarySigContent = Boolean(
                template.assinaturaNome?.trim() ||
                  template.assinaturaPosto?.trim() ||
                  template.assinaturaCargo?.trim()
              );
              const hasSecondarySigContent = Boolean(
                template.segundaAssinaturaNome?.trim() ||
                  template.segundaAssinaturaPosto?.trim() ||
                  template.segundaAssinaturaCargo?.trim()
              );

              const primaryLineStyle: React.CSSProperties = customLineWidthPx
                ? {
                    width: `${customLineWidthPx}px`,
                    maxWidth: isPortrait ? '100%' : undefined,
                    height: '1px',
                    margin: '0 auto 6px auto',
                    background: `linear-gradient(90deg, rgba(15, 23, 42, 0) 0%, rgba(15, 23, 42, ${sigLineOpacity}) 16%, rgba(15, 23, 42, ${sigLineOpacity}) 84%, rgba(15, 23, 42, 0) 100%)`,
                  }
                : {
                    width: '92%',
                    minWidth: isPortrait && hasSecondSig ? '160px' : '200px',
                    maxWidth: isPortrait ? '100%' : undefined,
                    height: '1px',
                    margin: '0 auto 6px auto',
                    background: `linear-gradient(90deg, rgba(15, 23, 42, 0) 0%, rgba(15, 23, 42, ${sigLineOpacity}) 16%, rgba(15, 23, 42, ${sigLineOpacity}) 84%, rgba(15, 23, 42, 0) 100%)`,
                  };

              const secondaryLineStyle: React.CSSProperties = customLineWidthPx
                ? {
                    width: `${customLineWidthPx}px`,
                    maxWidth: isPortrait ? '100%' : undefined,
                    height: '1px',
                    margin: '0 auto 6px auto',
                    background: `linear-gradient(90deg, rgba(15, 23, 42, 0) 0%, rgba(15, 23, 42, ${sigLineOpacity}) 16%, rgba(15, 23, 42, ${sigLineOpacity}) 84%, rgba(15, 23, 42, 0) 100%)`,
                  }
                : {
                    width: '92%',
                    minWidth: isPortrait && hasSecondSig ? '160px' : '200px',
                    maxWidth: isPortrait ? '100%' : undefined,
                    height: '1px',
                    margin: '0 auto 6px auto',
                    background: `linear-gradient(90deg, rgba(15, 23, 42, 0) 0%, rgba(15, 23, 42, ${sigLineOpacity}) 16%, rgba(15, 23, 42, ${sigLineOpacity}) 84%, rgba(15, 23, 42, 0) 100%)`,
                  };

              const portraitSignaturesDecoupled =
                isPortrait &&
                hasSecondSig &&
                (Math.abs(
                  (template.assinaturaPrincipalOffsetY ?? 0) -
                    (template.segundaAssinaturaOffsetY ?? 0)
                ) > 28 ||
                  Math.abs(
                    (template.assinaturaPrincipalOffsetX ?? 0) -
                      (template.segundaAssinaturaOffsetX ?? 0)
                  ) > 40);

              const isEditingPrimarySig =
                isInteractiveEditor && inlineEdit?.kind === 'assinaturaPrincipal';
              const isEditingSecondarySig =
                isInteractiveEditor && inlineEdit?.kind === 'segundaAssinatura';

              const primaryBlock = (
                <div
                  key="primary-signature"
                  {...primaryDrag}
                  ref={(el) => {
                    primaryDrag.ref?.(el);
                    if (isEditingPrimarySig) {
                      inlineWrapperRef.current = el;
                    }
                  }}
                  style={{
                    position: 'relative',
                    left: `${template.assinaturaPrincipalOffsetX ?? 0}px`,
                    top: `${template.assinaturaPrincipalOffsetY ?? 0}px`,
                    zIndex: isEditingPrimarySig
                      ? 80
                      : Math.max(
                          getLayerZ('assinaturaPrincipal', 'assinaturaPrincipal'),
                          maxFrontImageZ + 2
                        ),
                    textAlign: 'center',
                    flex:
                      isPortrait && hasSecondSig && !portraitSignaturesDecoupled
                        ? '1 1 0'
                        : '0 0 auto',
                    width:
                      isPortrait && hasSecondSig && !portraitSignaturesDecoupled
                        ? undefined
                        : 'max-content',
                    minWidth: isEditingPrimarySig
                      ? '260px'
                      : isPortrait && hasSecondSig
                        ? '180px'
                        : hasSecondSig
                          ? '220px'
                          : '240px',
                    maxWidth: isPortrait
                      ? hasSecondSig && !portraitSignaturesDecoupled
                        ? '48%'
                        : '92%'
                      : 'none',
                    whiteSpace: 'pre-wrap',
                    marginLeft:
                      !hasSecondSig && sigAlign === 'left' && !hasFormalInnerMargin
                        ? '16px'
                        : '0',
                    marginRight:
                      !hasSecondSig && sigAlign === 'right' && !hasFormalInnerMargin
                        ? '16px'
                        : '0',
                    backgroundColor: isEditingPrimarySig
                      ? 'rgba(255, 255, 255, 0.94)'
                      : 'transparent',
                    padding: isEditingPrimarySig ? '4px 10px' : undefined,
                    fontFamily:
                      hasPrimarySigContent || isEditingPrimarySig
                        ? signatureFontCss
                        : '"Segoe UI", system-ui, sans-serif',
                    fontStyle:
                      (hasPrimarySigContent || isEditingPrimarySig) && sigItalic
                        ? 'italic'
                        : 'normal',
                    textTransform:
                      hasPrimarySigContent || isEditingPrimarySig ? signatureCase : 'none',
                    color: '#0f172a',
                    lineHeight: 1.35,
                    ...primaryDrag.style,
                  }}
                >
                  {isEditingPrimarySig ? (
                    <>
                      {renderInlineToolbar('Assinatura Principal')}
                      {showSignatureLine && <div aria-hidden="true" style={primaryLineStyle} />}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <input
                          ref={inlineInputRef}
                          type="text"
                          value={template.assinaturaNome || ''}
                          placeholder="Nome da assinatura"
                          onChange={(e) => {
                            const val = e.target.value;
                            onUpdateTemplate?.((prev) => ({ ...prev, assinaturaNome: val }));
                          }}
                          onPointerDown={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              closeInlineEdit(false);
                            } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
                              e.preventDefault();
                              sigPostoInputRef.current?.focus();
                            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                assinaturaNegrito: !(prev.assinaturaNegrito ?? true),
                              }));
                            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                assinaturaItalico: !(prev.assinaturaItalico ?? false),
                              }));
                            }
                          }}
                          style={{
                            width: '100%',
                            background: 'transparent',
                            border: 'none',
                            borderBottom: '1px dashed rgba(37, 99, 235, 0.35)',
                            outline: 'none',
                            padding: '1px 2px',
                            fontFamily: 'inherit',
                            fontSize: `${sigNameFontPx}px`,
                            fontWeight: sigBold ? 700 : 400,
                            fontStyle: 'inherit',
                            letterSpacing: '0.03em',
                            color: '#0f172a',
                            textAlign: 'center',
                            textTransform: signatureCase,
                          }}
                        />
                        <input
                          ref={sigPostoInputRef}
                          type="text"
                          value={template.assinaturaPosto || ''}
                          placeholder="Posto / Graduação"
                          onChange={(e) => {
                            const val = e.target.value;
                            onUpdateTemplate?.((prev) => ({ ...prev, assinaturaPosto: val }));
                          }}
                          onPointerDown={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              closeInlineEdit(false);
                            } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
                              e.preventDefault();
                              sigCargoInputRef.current?.focus();
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              inlineInputRef.current?.focus();
                            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                assinaturaCargoNegrito: !(prev.assinaturaCargoNegrito ?? sigBold),
                              }));
                            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                assinaturaItalico: !(prev.assinaturaItalico ?? false),
                              }));
                            }
                          }}
                          style={{
                            width: '100%',
                            background: 'transparent',
                            border: 'none',
                            borderBottom: '1px dashed rgba(37, 99, 235, 0.35)',
                            outline: 'none',
                            padding: '1px 2px',
                            fontFamily: 'inherit',
                            fontSize: `${sigPostoFontPx}px`,
                            fontWeight: sigCargoBold ? 700 : 400,
                            fontStyle: 'inherit',
                            color: '#0f172a',
                            textAlign: 'center',
                            textTransform: signatureCase,
                          }}
                        />
                        <input
                          ref={sigCargoInputRef}
                          type="text"
                          value={template.assinaturaCargo || ''}
                          placeholder="Cargo / Função"
                          onChange={(e) => {
                            const val = e.target.value;
                            onUpdateTemplate?.((prev) => ({ ...prev, assinaturaCargo: val }));
                          }}
                          onPointerDown={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape' || e.key === 'Enter') {
                              e.preventDefault();
                              e.stopPropagation();
                              closeInlineEdit(false);
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              sigPostoInputRef.current?.focus();
                            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                assinaturaCargoNegrito: !(prev.assinaturaCargoNegrito ?? sigBold),
                              }));
                            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                assinaturaItalico: !(prev.assinaturaItalico ?? false),
                              }));
                            }
                          }}
                          style={{
                            width: '100%',
                            background: 'transparent',
                            border: 'none',
                            outline: 'none',
                            padding: '1px 2px',
                            fontFamily: 'inherit',
                            fontSize: `${sigCargoFontPx}px`,
                            fontWeight: sigCargoBold ? 700 : 400,
                            fontStyle: 'inherit',
                            color: '#0f172a',
                            textAlign: 'center',
                            textTransform: signatureCase,
                          }}
                        />
                      </div>
                    </>
                  ) : hasPrimarySigContent ? (
                    <>
                      {showSignatureLine && <div aria-hidden="true" style={primaryLineStyle} />}
                      <div
                        onClick={
                          isInteractiveEditor && textEditMode && !placingTextBoxId
                            ? (e) => {
                                e.stopPropagation();
                                startInlineEdit({ kind: 'assinaturaPrincipal', focusField: 'nome' });
                              }
                            : undefined
                        }
                        onDoubleClick={
                          isInteractiveEditor && !placingTextBoxId
                            ? (e) => {
                                e.stopPropagation();
                                startInlineEdit({ kind: 'assinaturaPrincipal', focusField: 'nome' });
                              }
                            : undefined
                        }
                        style={{
                          fontSize: `${sigNameFontPx}px`,
                          fontWeight: sigBold ? 700 : 400,
                          letterSpacing: '0.03em',
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {applyCertificateTextCase(template.assinaturaNome || '', signatureCase)}
                      </div>
                      {template.assinaturaPosto && (
                        <div
                          onClick={
                            isInteractiveEditor && textEditMode && !placingTextBoxId
                              ? (e) => {
                                  e.stopPropagation();
                                  startInlineEdit({ kind: 'assinaturaPrincipal', focusField: 'posto' });
                                }
                              : undefined
                          }
                          onDoubleClick={
                            isInteractiveEditor && !placingTextBoxId
                              ? (e) => {
                                  e.stopPropagation();
                                  startInlineEdit({ kind: 'assinaturaPrincipal', focusField: 'posto' });
                                }
                              : undefined
                          }
                          style={{
                            fontSize: `${sigPostoFontPx}px`,
                            fontWeight: sigCargoBold ? 700 : 400,
                            whiteSpace: 'pre-wrap',
                          }}
                        >
                          {applyCertificateTextCase(template.assinaturaPosto, signatureCase)}
                        </div>
                      )}
                      {template.assinaturaCargo && (
                        <div
                          onClick={
                            isInteractiveEditor && textEditMode && !placingTextBoxId
                              ? (e) => {
                                  e.stopPropagation();
                                  startInlineEdit({ kind: 'assinaturaPrincipal', focusField: 'cargo' });
                                }
                              : undefined
                          }
                          onDoubleClick={
                            isInteractiveEditor && !placingTextBoxId
                              ? (e) => {
                                  e.stopPropagation();
                                  startInlineEdit({ kind: 'assinaturaPrincipal', focusField: 'cargo' });
                                }
                              : undefined
                          }
                          style={{
                            fontSize: `${sigCargoFontPx}px`,
                            fontWeight: sigCargoBold ? 700 : 400,
                            whiteSpace: 'pre-wrap',
                          }}
                        >
                          {applyCertificateTextCase(template.assinaturaCargo, signatureCase)}
                        </div>
                      )}
                    </>
                  ) : isInteractiveEditor ? (
                    <div
                      style={{
                        border: '1.5px dashed #94a3b8',
                        borderRadius: '8px',
                        padding: '10px 16px',
                        backgroundColor: 'rgba(248, 250, 252, 0.75)',
                        color: '#64748b',
                        fontSize: '11px',
                        fontWeight: 600,
                      }}
                    >
                      Assinatura Principal — clique para editar
                    </div>
                  ) : (
                    <div style={{ minHeight: '42px' }} />
                  )}
                </div>
              );

              const secondaryBlock = hasSecondSig ? (
                <div
                  key="secondary-signature"
                  {...secondaryDrag}
                  ref={(el) => {
                    secondaryDrag.ref?.(el);
                    if (isEditingSecondarySig) {
                      inlineWrapperRef.current = el;
                    }
                  }}
                  style={{
                    position: 'relative',
                    left: `${template.segundaAssinaturaOffsetX ?? 0}px`,
                    top: `${template.segundaAssinaturaOffsetY ?? 0}px`,
                    zIndex: isEditingSecondarySig
                      ? 80
                      : Math.max(
                          getLayerZ('segundaAssinatura', 'segundaAssinatura'),
                          maxFrontImageZ + 2
                        ),
                    textAlign: 'center',
                    flex:
                      isPortrait && !portraitSignaturesDecoupled ? '1 1 0' : '0 0 auto',
                    width:
                      isPortrait && !portraitSignaturesDecoupled ? undefined : 'max-content',
                    minWidth: isEditingSecondarySig
                      ? '260px'
                      : isPortrait
                        ? '180px'
                        : '220px',
                    maxWidth: isPortrait
                      ? !portraitSignaturesDecoupled
                        ? '48%'
                        : '92%'
                      : 'none',
                    whiteSpace: 'pre-wrap',
                    backgroundColor: isEditingSecondarySig
                      ? 'rgba(255, 255, 255, 0.94)'
                      : 'transparent',
                    padding: isEditingSecondarySig ? '4px 10px' : undefined,
                    fontFamily:
                      hasSecondarySigContent || isEditingSecondarySig
                        ? signatureFontCss
                        : '"Segoe UI", system-ui, sans-serif',
                    fontStyle:
                      (hasSecondarySigContent || isEditingSecondarySig) && sigItalic
                        ? 'italic'
                        : 'normal',
                    textTransform:
                      hasSecondarySigContent || isEditingSecondarySig ? signatureCase : 'none',
                    color: '#0f172a',
                    lineHeight: 1.35,
                    ...secondaryDrag.style,
                  }}
                >
                  {isEditingSecondarySig ? (
                    <>
                      {renderInlineToolbar('2ª Assinatura')}
                      {showSignatureLine && <div aria-hidden="true" style={secondaryLineStyle} />}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <input
                          ref={inlineInputRef}
                          type="text"
                          value={template.segundaAssinaturaNome || ''}
                          placeholder="Nome da 2ª assinatura"
                          onChange={(e) => {
                            const val = e.target.value;
                            onUpdateTemplate?.((prev) => ({
                              ...prev,
                              segundaAssinaturaNome: val,
                            }));
                          }}
                          onPointerDown={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              closeInlineEdit(false);
                            } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
                              e.preventDefault();
                              sigPostoInputRef.current?.focus();
                            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                assinaturaNegrito: !(prev.assinaturaNegrito ?? true),
                              }));
                            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                assinaturaItalico: !(prev.assinaturaItalico ?? false),
                              }));
                            }
                          }}
                          style={{
                            width: '100%',
                            background: 'transparent',
                            border: 'none',
                            borderBottom: '1px dashed rgba(37, 99, 235, 0.35)',
                            outline: 'none',
                            padding: '1px 2px',
                            fontFamily: 'inherit',
                            fontSize: `${sigNameFontPx}px`,
                            fontWeight: sigBold ? 700 : 400,
                            fontStyle: 'inherit',
                            letterSpacing: '0.03em',
                            color: '#0f172a',
                            textAlign: 'center',
                            textTransform: signatureCase,
                          }}
                        />
                        <input
                          ref={sigPostoInputRef}
                          type="text"
                          value={template.segundaAssinaturaPosto || ''}
                          placeholder="Posto / Graduação"
                          onChange={(e) => {
                            const val = e.target.value;
                            onUpdateTemplate?.((prev) => ({
                              ...prev,
                              segundaAssinaturaPosto: val,
                            }));
                          }}
                          onPointerDown={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              closeInlineEdit(false);
                            } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
                              e.preventDefault();
                              sigCargoInputRef.current?.focus();
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              inlineInputRef.current?.focus();
                            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                assinaturaCargoNegrito: !(prev.assinaturaCargoNegrito ?? sigBold),
                              }));
                            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                assinaturaItalico: !(prev.assinaturaItalico ?? false),
                              }));
                            }
                          }}
                          style={{
                            width: '100%',
                            background: 'transparent',
                            border: 'none',
                            borderBottom: '1px dashed rgba(37, 99, 235, 0.35)',
                            outline: 'none',
                            padding: '1px 2px',
                            fontFamily: 'inherit',
                            fontSize: `${sigPostoFontPx}px`,
                            fontWeight: sigCargoBold ? 700 : 400,
                            fontStyle: 'inherit',
                            color: '#0f172a',
                            textAlign: 'center',
                            textTransform: signatureCase,
                          }}
                        />
                        <input
                          ref={sigCargoInputRef}
                          type="text"
                          value={template.segundaAssinaturaCargo || ''}
                          placeholder="Cargo / Função"
                          onChange={(e) => {
                            const val = e.target.value;
                            onUpdateTemplate?.((prev) => ({
                              ...prev,
                              segundaAssinaturaCargo: val,
                            }));
                          }}
                          onPointerDown={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape' || e.key === 'Enter') {
                              e.preventDefault();
                              e.stopPropagation();
                              closeInlineEdit(false);
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              sigPostoInputRef.current?.focus();
                            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                assinaturaCargoNegrito: !(prev.assinaturaCargoNegrito ?? sigBold),
                              }));
                            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                              e.preventDefault();
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                assinaturaItalico: !(prev.assinaturaItalico ?? false),
                              }));
                            }
                          }}
                          style={{
                            width: '100%',
                            background: 'transparent',
                            border: 'none',
                            outline: 'none',
                            padding: '1px 2px',
                            fontFamily: 'inherit',
                            fontSize: `${sigCargoFontPx}px`,
                            fontWeight: sigCargoBold ? 700 : 400,
                            fontStyle: 'inherit',
                            color: '#0f172a',
                            textAlign: 'center',
                            textTransform: signatureCase,
                          }}
                        />
                      </div>
                    </>
                  ) : hasSecondarySigContent ? (
                    <>
                      {showSignatureLine && <div aria-hidden="true" style={secondaryLineStyle} />}
                      <div
                        onClick={
                          isInteractiveEditor && textEditMode && !placingTextBoxId
                            ? (e) => {
                                e.stopPropagation();
                                startInlineEdit({ kind: 'segundaAssinatura', focusField: 'nome' });
                              }
                            : undefined
                        }
                        onDoubleClick={
                          isInteractiveEditor && !placingTextBoxId
                            ? (e) => {
                                e.stopPropagation();
                                startInlineEdit({ kind: 'segundaAssinatura', focusField: 'nome' });
                              }
                            : undefined
                        }
                        style={{
                          fontSize: `${sigNameFontPx}px`,
                          fontWeight: sigBold ? 700 : 400,
                          letterSpacing: '0.03em',
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {applyCertificateTextCase(
                          template.segundaAssinaturaNome || 'ASSINATURA',
                          signatureCase
                        )}
                      </div>
                      {template.segundaAssinaturaPosto && (
                        <div
                          onClick={
                            isInteractiveEditor && textEditMode && !placingTextBoxId
                              ? (e) => {
                                  e.stopPropagation();
                                  startInlineEdit({ kind: 'segundaAssinatura', focusField: 'posto' });
                                }
                              : undefined
                          }
                          onDoubleClick={
                            isInteractiveEditor && !placingTextBoxId
                              ? (e) => {
                                  e.stopPropagation();
                                  startInlineEdit({ kind: 'segundaAssinatura', focusField: 'posto' });
                                }
                              : undefined
                          }
                          style={{
                            fontSize: `${sigPostoFontPx}px`,
                            fontWeight: sigCargoBold ? 700 : 400,
                            whiteSpace: 'pre-wrap',
                          }}
                        >
                          {applyCertificateTextCase(template.segundaAssinaturaPosto, signatureCase)}
                        </div>
                      )}
                      {template.segundaAssinaturaCargo && (
                        <div
                          onClick={
                            isInteractiveEditor && textEditMode && !placingTextBoxId
                              ? (e) => {
                                  e.stopPropagation();
                                  startInlineEdit({ kind: 'segundaAssinatura', focusField: 'cargo' });
                                }
                              : undefined
                          }
                          onDoubleClick={
                            isInteractiveEditor && !placingTextBoxId
                              ? (e) => {
                                  e.stopPropagation();
                                  startInlineEdit({ kind: 'segundaAssinatura', focusField: 'cargo' });
                                }
                              : undefined
                          }
                          style={{
                            fontSize: `${sigCargoFontPx}px`,
                            fontWeight: sigCargoBold ? 700 : 400,
                            whiteSpace: 'pre-wrap',
                          }}
                        >
                          {applyCertificateTextCase(template.segundaAssinaturaCargo, signatureCase)}
                        </div>
                      )}
                    </>
                  ) : isInteractiveEditor ? (
                    <div
                      style={{
                        border: '1.5px dashed #94a3b8',
                        borderRadius: '8px',
                        padding: '10px 16px',
                        backgroundColor: 'rgba(248, 250, 252, 0.75)',
                        color: '#64748b',
                        fontSize: '11px',
                        fontWeight: 600,
                      }}
                    >
                      2ª Assinatura — clique para editar
                    </div>
                  ) : (
                    <div style={{ minHeight: '42px' }} />
                  )}
                </div>
              ) : null;

              return (
                <div
                  style={{
                    position: 'relative',
                    top: `${sigHeightOffset}px`,
                    marginTop: sigTopMarginPx > 0 ? `${sigTopMarginPx}px` : undefined,
                    display: 'flex',
                    alignItems: 'flex-end',
                    justifyContent: sigJustify,
                    flexWrap: 'nowrap',
                    padding: '0px',
                    gap: isPortrait && hasSecondSig ? '16px' : '24px',
                  }}
                >
                  {hasSecondSig ? (
                    isPrimaryLeft ? (
                      <>
                        {primaryBlock}
                        {secondaryBlock}
                      </>
                    ) : (
                      <>
                        {secondaryBlock}
                        {primaryBlock}
                      </>
                    )
                  ) : (
                    primaryBlock
                  )}
                </div>
              );
            })()}
          </div>

          {/* Free-positioned Extra Images (Front) */}
          {renderCustomImagesForSide('front')}

          {/* Free-positioned Custom Text Boxes (Front) */}
          {renderCustomTextBoxesForSide('front')}

          {/* Live Horizontal / Vertical Alignment Guide Overlay */}
          {isInteractiveEditor &&
            (alignmentGuides.horizontal.length > 0 || alignmentGuides.vertical.length > 0) && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  pointerEvents: 'none',
                  zIndex: Math.max(40, maxFrontImageZ + 20),
                }}
              >
                {alignmentGuides.horizontal.map((g) => {
                  const isAligned = g.variant === 'aligned';
                  const isRef = g.variant === 'reference';
                  const lineColor = isAligned
                    ? '#10b981'
                    : isRef
                      ? '#f59e0b'
                      : '#0284c7';
                  const labelTop = g.y > 42 ? g.y - 22 : g.y + 6;
                  const labelLeft = Math.min(sheetWidth - 233, Math.max(24, (g.x1 + g.x2) / 2 - 75));
                  return (
                    <React.Fragment key={g.id}>
                      <div
                        style={{
                          position: 'absolute',
                          top: `${g.y}px`,
                          left: `${g.x1}px`,
                          width: `${Math.max(20, g.x2 - g.x1)}px`,
                          height: '0px',
                          borderTop: isAligned
                            ? `2px solid ${lineColor}`
                            : `1.5px dashed ${lineColor}`,
                          boxShadow: isAligned
                            ? '0 0 8px rgba(16, 185, 129, 0.45)'
                            : undefined,
                        }}
                      />
                      {/* Small end-cap ticks */}
                      <div
                        style={{
                          position: 'absolute',
                          top: `${g.y - 5}px`,
                          left: `${g.x1}px`,
                          width: '2px',
                          height: '10px',
                          backgroundColor: lineColor,
                        }}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          top: `${g.y - 5}px`,
                          left: `${g.x2}px`,
                          width: '2px',
                          height: '10px',
                          backgroundColor: lineColor,
                        }}
                      />
                      {g.label && (
                        <div
                          style={{
                            position: 'absolute',
                            top: `${labelTop}px`,
                            left: `${labelLeft}px`,
                            backgroundColor: lineColor,
                            color: '#ffffff',
                            fontSize: '10px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '9999px',
                            whiteSpace: 'nowrap',
                            boxShadow: '0 2px 6px rgba(15, 23, 42, 0.18)',
                            fontFamily: '"Segoe UI", system-ui, sans-serif',
                          }}
                        >
                          {g.label}
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}

                {alignmentGuides.vertical.map((g) => (
                  <React.Fragment key={g.id}>
                    <div
                      style={{
                        position: 'absolute',
                        left: `${g.x}px`,
                        top: `${g.y1}px`,
                        width: '0px',
                        height: `${Math.max(20, g.y2 - g.y1)}px`,
                        borderLeft: '1.5px dashed #2563eb',
                      }}
                    />
                    {g.label && (
                      <div
                        style={{
                          position: 'absolute',
                          top: `${Math.max(16, g.y1)}px`,
                          left: `${Math.min(sheetWidth - 173, g.x + 6)}px`,
                          backgroundColor: '#2563eb',
                          color: '#ffffff',
                          fontSize: '9.5px',
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: '9999px',
                          whiteSpace: 'nowrap',
                          fontFamily: '"Segoe UI", system-ui, sans-serif',
                        }}
                      >
                        {g.label}
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}
        </div>
      </div>
    );
  }

  // BACK (VERSO)
  const navyBorder = template.corBordaVerso || '#071b3b';
  const gridLine = '1px solid #1e293b';
  const backFrameStyle = resolvedBackFrameStyle;
  const hasBackInnerLat = template.margemInternaLateralVersoCm !== undefined;
  const hasBackInnerVert = template.margemInternaVerticalVersoCm !== undefined;
  const backFrameThickness =
    backFrameStyle === 'nenhuma'
      ? 0
      : backFrameStyle === 'classica'
        ? 18
        : backFrameStyle === 'simples'
          ? 8
          : backFrameStyle === 'vetorial'
            ? 40
            : backOriginalBorderPx;
  const defaultBackInnerGapPx =
    backFrameStyle === 'nenhuma'
      ? 40
      : backFrameStyle === 'simples'
        ? 20
        : 16;
  const backPadLeftRight =
    backOuterMarginPx +
    backFrameThickness +
    (hasBackInnerLat
      ? cmToPx(template.margemInternaLateralVersoCm!)
      : defaultBackInnerGapPx);
  const backPadTop =
    backOuterMarginPx +
    backFrameThickness +
    (hasBackInnerVert
      ? cmToPx(template.margemInternaVerticalVersoCm!)
      : defaultBackInnerGapPx);
  const backPadBottom =
    backOuterMarginPx +
    backFrameThickness +
    (hasBackInnerVert
      ? cmToPx(template.margemInternaVerticalVersoCm!)
      : defaultBackInnerGapPx);
  const backFrameHitThreshold = backOuterMarginPx + Math.max(24, backFrameThickness);

  // Back Crests (inherit Front defaults when Verso override is undefined)
  const showLeftLogoBack =
    template.mostrarLogoEsquerdaVerso !== undefined
      ? template.mostrarLogoEsquerdaVerso
      : showLeftLogo;
  const leftLogoBackUrl =
    template.logoEsquerdaVersoUrl !== undefined
      ? template.logoEsquerdaVersoUrl
      : template.logoEsquerdaUrl;
  const leftLogoBackOpacity = template.opacidadeLogoEsquerdaVerso ?? leftLogoOpacity;
  const leftLogoBackScaleW = template.escalaLarguraLogoEsquerdaVerso ?? leftLogoScaleW;
  const leftLogoBackScaleH = template.escalaAlturaLogoEsquerdaVerso ?? leftLogoScaleH;

  const showCenterLogoBack = template.mostrarLogoCentroVerso === true;
  const centerLogoBackUrl =
    template.logoCentroVersoUrl !== undefined
      ? template.logoCentroVersoUrl
      : template.logoCentroUrl;
  const centerLogoBackSize = template.tamanhoLogoCentroVerso ?? 54;
  const centerLogoBackOpacity = template.opacidadeLogoCentroVerso ?? centerLogoOpacity;
  const centerLogoBackScaleW = template.escalaLarguraLogoCentroVerso ?? centerLogoScaleW;
  const centerLogoBackScaleH = template.escalaAlturaLogoCentroVerso ?? centerLogoScaleH;
  const showCenterCaptionBack =
    template.mostrarLegendaLogoCentroVerso !== undefined
      ? template.mostrarLegendaLogoCentroVerso
      : template.mostrarLegendaLogoCentro === true;
  const centerCaptionBackText =
    showCenterCaptionBack && (template.logoCentroVersoTexto ?? template.logoCentroTexto)
      ? (template.logoCentroVersoTexto ?? template.logoCentroTexto)!.trim()
      : '';

  const showRightLogoBack =
    template.mostrarLogoDireitaVerso !== undefined
      ? template.mostrarLogoDireitaVerso
      : showRightLogo;
  const rightLogoBackUrl =
    template.logoDireitaVersoUrl !== undefined
      ? template.logoDireitaVersoUrl
      : template.logoDireitaUrl;
  const allowDefaultMarinhaBack =
    template.usarBrasaoPadraoDireitaVerso !== undefined
      ? template.usarBrasaoPadraoDireitaVerso
      : allowDefaultMarinhaCrest;
  const rightLogoBackOpacity = template.opacidadeLogoDireitaVerso ?? rightLogoOpacity;
  const rightLogoBackScaleW = template.escalaLarguraLogoDireitaVerso ?? rightLogoScaleW;
  const rightLogoBackScaleH = template.escalaAlturaLogoDireitaVerso ?? rightLogoScaleH;
  const hasCustomRightLogoBack = Boolean(rightLogoBackUrl && rightLogoBackUrl.trim());
  const showRightCaptionBack =
    template.mostrarLegendaLogoDireitaVerso !== undefined
      ? template.mostrarLegendaLogoDireitaVerso
      : hasCustomRightLogoBack
        ? template.mostrarLegendaLogoDireita === true
        : allowDefaultMarinhaBack && template.mostrarLegendaLogoDireita !== false;
  const rightCaptionBackText = showRightCaptionBack
    ? (template.logoDireitaVersoTexto ?? template.logoDireitaTexto ?? 'MARINHA DO BRASIL').trim()
    : '';

  const backTitleBold = template.versoTituloNegrito ?? true;
  const backTitleItalic = template.versoTituloItalico ?? versoItalic;
  const backTitleTrackingEm = template.versoTituloEspacamentoLetras ?? 0.02;
  const backFrameZ = 1;
  const maxBackImageZ = Math.max(
    backFrameZ,
    getLayerZ('marcaDaguaVerso'),
    getLayerZ('brasaoEsquerdoVerso'),
    getLayerZ('brasaoCentroVerso'),
    getLayerZ('brasaoDireitoVerso')
  );

  return (
    <div style={outerWrapperStyle}>
      <div
        ref={frontSheetRef}
        id={elementId}
        data-certificate-side="back"
        onMouseDown={
          isInteractiveSheet
            ? (e) => {
                const targetEl = e.target as HTMLElement | null;
                if (targetEl?.closest('input, textarea')) return;
                if (e.button === 2) {
                  lastRightMouseActionAtRef.current = Date.now();
                  if (clickMenuDelayTimerRef.current) {
                    clearTimeout(clickMenuDelayTimerRef.current);
                    clickMenuDelayTimerRef.current = null;
                  }
                  onCloseClickMenu?.();
                }
              }
            : undefined
        }
        onAuxClick={
          isInteractiveSheet
            ? (e) => {
                const targetEl = e.target as HTMLElement | null;
                if (targetEl?.closest('input, textarea')) return;
                e.preventDefault();
                e.stopPropagation();
              }
            : undefined
        }
        onClick={
          onSelectObject || onOpenClickMenu || (placingTextBoxId && onPlaceTextBoxAt)
            ? (e) => {
                const targetEl = e.target as HTMLElement | null;
                if (targetEl?.closest('input, textarea')) return;
                const { relX, relY } = getSheetRelativeCoords(e.clientX, e.clientY);
                const targetObj: CertificateSelectableObject =
                  relX < backFrameHitThreshold ||
                  relX > sheetWidth - backFrameHitThreshold ||
                  relY < backFrameHitThreshold ||
                  relY > sheetHeight - backFrameHitThreshold
                    ? 'versoMoldura'
                    : 'marcaDaguaVerso';
                fireLeftClick(e, targetObj, 'back', true);
              }
            : undefined
        }
        onContextMenu={
          onRightClickSelectObject || onSelectObject
            ? (e) => {
                const targetEl = e.target as HTMLElement | null;
                if (targetEl?.closest('input, textarea')) return;
                const { relX, relY } = getSheetRelativeCoords(e.clientX, e.clientY);
                const targetObj: CertificateSelectableObject =
                  relX < backFrameHitThreshold ||
                  relX > sheetWidth - backFrameHitThreshold ||
                  relY < backFrameHitThreshold ||
                  relY > sheetHeight - backFrameHitThreshold
                    ? 'versoMoldura'
                    : 'marcaDaguaVerso';
                fireRightClick(e, targetObj);
              }
            : undefined
        }
        style={{
          ...sheetBaseStyle,
          cursor: placingTextBoxId ? 'crosshair' : undefined,
          outline:
            onSelectObject &&
            (selectedObject === 'versoMoldura' ||
              (!template.marcaDaguaVersoUrl && selectedObject === 'marcaDaguaVerso'))
              ? '3px solid #2563eb'
              : undefined,
          outlineOffset: '2px',
        }}
        className="shadow-xl"
      >
        {/* Back Frame Overlay (classica triple navy, original PNG, vetorial, simples, or none) */}
        {backFrameStyle === 'classica' ? (
          <div
            style={{
              position: 'absolute',
              inset: `${backOuterMarginPx}px`,
              border: `6px solid ${navyBorder}`,
              padding: '4px',
              boxSizing: 'border-box',
              pointerEvents: 'none',
              zIndex: backFrameZ,
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                border: `2.5px solid ${navyBorder}`,
                padding: '4px',
                boxSizing: 'border-box',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  border: `1.5px solid ${navyBorder}`,
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>
        ) : backFrameStyle === 'original' ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={effectiveBackFrameSrc}
            alt=""
            crossOrigin={getSafeImgCrossOrigin(effectiveBackFrameSrc)}
            loading="eager"
            data-frame-processing={!backUniformFrame ? 'true' : undefined}
            style={{
              position: 'absolute',
              top: `${backOuterMarginPx}px`,
              left: `${backOuterMarginPx}px`,
              width: `${backFrameBoxW}px`,
              height: `${backFrameBoxH}px`,
              objectFit: 'fill',
              pointerEvents: 'none',
              mixBlendMode: 'multiply',
              zIndex: backFrameZ,
            }}
          />
        ) : backFrameStyle === 'vetorial' ? (
          <NauticalOrnateFrame
            borderColor={navyBorder}
            zIndex={backFrameZ}
            sheetWidth={sheetWidth}
            sheetHeight={sheetHeight}
            outerMarginPx={backOuterMarginPx}
          />
        ) : backFrameStyle === 'simples' ? (
          <div
            style={{
              position: 'absolute',
              inset: `${backOuterMarginPx}px`,
              border: `2px solid ${navyBorder}`,
              padding: '4px',
              pointerEvents: 'none',
              zIndex: backFrameZ,
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                border: `1px solid ${navyBorder}`,
                boxSizing: 'border-box',
              }}
            />
          </div>
        ) : null}

        {/* Back Content Wrapper */}
        <div
          style={{
            width: '100%',
            height: '100%',
            padding: `${backPadTop}px ${backPadLeftRight}px ${backPadBottom}px ${backPadLeftRight}px`,
            boxSizing: 'border-box',
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: 'transparent',
          }}
        >
            {/* Back Header (transparent background so entire watermark remains visible without shadows) */}
            <div
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '6px',
                padding: '0px',
                gap: '16px',
                backgroundColor: 'transparent',
              }}
            >
              {showLeftLogoBack && (leftLogoBackUrl || isInteractiveEditor) ? (
                (() => {
                  const leftBackDrag = getDragProps(
                    'logoEsquerdaVerso',
                    'Brasão Esquerdo (Verso)'
                  );
                  const backLeftSize = template.tamanhoLogoEsquerdaVerso;
                  return (
                    <div
                      {...leftBackDrag}
                      style={{
                        position: 'relative',
                        left: `${template.logoEsquerdaVersoOffsetX ?? 0}px`,
                        top: `${template.logoEsquerdaVersoOffsetY ?? 0}px`,
                        zIndex: Math.max(
                          getLayerZ('brasaoEsquerdoVerso', 'logoEsquerdaVerso'),
                          backFrameZ + 2
                        ),
                        width:
                          backLeftSize === undefined &&
                          leftLogoBackScaleW === 100 &&
                          leftLogoBackScaleH === 100
                            ? '70px'
                            : undefined,
                        height:
                          backLeftSize === undefined &&
                          leftLogoBackScaleW === 100 &&
                          leftLogoBackScaleH === 100
                            ? '72px'
                            : undefined,
                        minWidth:
                          backLeftSize !== undefined ||
                          leftLogoBackScaleW !== 100 ||
                          leftLogoBackScaleH !== 100
                            ? `${Math.max(
                                16,
                                Math.round((backLeftSize ?? 66) * (leftLogoBackScaleW / 100)) + 4
                              )}px`
                            : undefined,
                        minHeight:
                          backLeftSize !== undefined ||
                          leftLogoBackScaleW !== 100 ||
                          leftLogoBackScaleH !== 100
                            ? `${Math.max(
                                16,
                                Math.round((backLeftSize ?? 70) * (leftLogoBackScaleH / 100)) + 4
                              )}px`
                            : undefined,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        backgroundColor: 'transparent',
                        ...leftBackDrag.style,
                      }}
                    >
                      {leftLogoBackUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={resolveAssetCacheSrc(leftLogoBackUrl)}
                          alt="Brasão Guarda Costeira"
                          crossOrigin={getSafeImgCrossOrigin(leftLogoBackUrl)}
                          loading="eager"
                          draggable={false}
                          style={{
                            width: `${Math.round(
                              (backLeftSize ?? 66) * (leftLogoBackScaleW / 100)
                            )}px`,
                            height: `${Math.round(
                              (backLeftSize ?? 70) * (leftLogoBackScaleH / 100)
                            )}px`,
                            display: 'block',
                            flexShrink: 0,
                            objectFit:
                              leftLogoBackScaleW === leftLogoBackScaleH ? 'contain' : 'fill',
                            opacity: leftLogoBackOpacity,
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: '66px',
                            height: '58px',
                            border: '1.5px dashed #94a3b8',
                            borderRadius: '6px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '9px',
                            fontWeight: 600,
                            color: '#64748b',
                            textAlign: 'center',
                          }}
                        >
                          Brasão
                        </div>
                      )}
                      {renderCrestResizeHandle(
                        'brasaoEsquerdoVerso',
                        'tamanhoLogoEsquerdaVerso',
                        backLeftSize ?? template.tamanhoLogoEsquerda ?? 66,
                        16,
                        900,
                        'Brasão Esquerdo (Verso)',
                        'escalaLarguraLogoEsquerdaVerso',
                        'escalaAlturaLogoEsquerdaVerso',
                        leftLogoBackScaleW,
                        leftLogoBackScaleH
                      )}
                    </div>
                  );
                })()
              ) : null}

              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '4px',
                }}
              >
                {showCenterLogoBack &&
                  (centerLogoBackUrl || centerCaptionBackText || isInteractiveEditor) &&
                  (() => {
                    const centerBackDrag = getDragProps(
                      'logoCentroVerso',
                      'Brasão Central (Verso)'
                    );
                    const hasCenterBackContent = Boolean(
                      centerLogoBackUrl || centerCaptionBackText
                    );
                    return (
                      <div
                        {...centerBackDrag}
                        style={{
                          position: 'relative',
                          left: `${template.logoCentroVersoOffsetX ?? 0}px`,
                          top: `${template.logoCentroVersoOffsetY ?? 0}px`,
                          zIndex: Math.max(
                            getLayerZ('brasaoCentroVerso', 'logoCentroVerso'),
                            backFrameZ + 2
                          ),
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '3px',
                          backgroundColor: 'transparent',
                          ...centerBackDrag.style,
                        }}
                      >
                        {!hasCenterBackContent && isInteractiveEditor ? (
                          <div
                            style={{
                              width: '88px',
                              height: '44px',
                              border: '1.5px dashed #94a3b8',
                              borderRadius: '6px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '9px',
                              fontWeight: 600,
                              color: '#64748b',
                              textAlign: 'center',
                              backgroundColor: 'rgba(248, 250, 252, 0.7)',
                            }}
                          >
                            Brasão Central
                          </div>
                        ) : null}
                        {centerLogoBackUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={resolveAssetCacheSrc(centerLogoBackUrl)}
                            alt={centerCaptionBackText || 'Brasão Central (Verso)'}
                            crossOrigin={getSafeImgCrossOrigin(centerLogoBackUrl)}
                            loading="eager"
                            draggable={false}
                            style={{
                              width: `${Math.round(
                                centerLogoBackSize * (centerLogoBackScaleW / 100)
                              )}px`,
                              height: `${Math.round(
                                centerLogoBackSize * (centerLogoBackScaleH / 100)
                              )}px`,
                              display: 'block',
                              flexShrink: 0,
                              objectFit:
                                centerLogoBackScaleW === centerLogoBackScaleH ? 'contain' : 'fill',
                              opacity: centerLogoBackOpacity,
                            }}
                          />
                        )}
                        {centerCaptionBackText && (
                          <div
                            style={{
                              fontSize: `${Math.max(
                                8,
                                Math.min(13, Math.round(centerLogoBackSize * 0.15))
                              )}px`,
                              fontWeight: 500,
                              letterSpacing: '0.04em',
                              color: '#162d4c',
                              fontFamily:
                                '"Segoe UI", system-ui, -apple-system, Arial, sans-serif',
                              textAlign: 'center',
                              lineHeight: 1.15,
                              maxWidth: `${Math.max(
                                110,
                                Math.round(centerLogoBackSize * (centerLogoBackScaleW / 100) * 1.8)
                              )}px`,
                              opacity: centerLogoBackOpacity,
                            }}
                          >
                            {centerCaptionBackText}
                          </div>
                        )}
                        {renderCrestResizeHandle(
                          'brasaoCentroVerso',
                          'tamanhoLogoCentroVerso',
                          centerLogoBackSize,
                          16,
                          900,
                          'Brasão Central (Verso)',
                          'escalaLarguraLogoCentroVerso',
                          'escalaAlturaLogoCentroVerso',
                          centerLogoBackScaleW,
                          centerLogoBackScaleH
                        )}
                      </div>
                    );
                  })()}

                {(() => {
                  const backTitleDrag = getDragProps('versoTitulo', 'Título do Verso');
                  const isEditingVersoTitle =
                    isInteractiveEditor && inlineEdit?.kind === 'versoTitulo';
                  const hasBackTitle = Boolean(backTitleResolved.trim());
                  const backTitleInnerW = Math.max(180, sheetWidth - backPadLeftRight * 2 - 170);
                  const backTitleWidthPct = template.versoLarguraBlocoTituloPct;
                  const backTitleWidthPx =
                    backTitleWidthPct !== undefined
                      ? Math.min(
                          sheetWidth,
                          Math.max(120, Math.round(backTitleInnerW * (backTitleWidthPct / 100)))
                        )
                      : undefined;
                  const backTitleHeightPx = template.versoAlturaBlocoTituloPx;
                  return (
                    <h2
                      {...backTitleDrag}
                      ref={(el) => {
                        backTitleDrag.ref?.(el);
                        if (isEditingVersoTitle) {
                          inlineWrapperRef.current = el;
                        }
                      }}
                      style={{
                        margin: 0,
                        position: 'relative',
                        left: `${template.versoTituloOffsetX ?? 0}px`,
                        top: `${template.versoTituloOffsetY ?? 0}px`,
                        zIndex: isEditingVersoTitle
                          ? 80
                          : Math.max(getLayerZ('versoTitulo'), maxBackImageZ + 4),
                        width: backTitleWidthPx !== undefined ? `${backTitleWidthPx}px` : '100%',
                        maxWidth: backTitleWidthPx !== undefined ? `${backTitleWidthPx}px` : '100%',
                        minHeight:
                          backTitleHeightPx !== undefined ? `${backTitleHeightPx}px` : undefined,
                        flexShrink: 0,
                        boxSizing: 'border-box',
                        ...(backTitleHeightPx !== undefined
                          ? {
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }
                          : {}),
                        textAlign: 'center',
                        fontSize:
                          hasBackTitle || isEditingVersoTitle
                            ? `${template.versoTamanhoFonteTitulo ?? 30}px`
                            : '14px',
                        fontWeight:
                          hasBackTitle || isEditingVersoTitle ? (backTitleBold ? 800 : 400) : 600,
                        fontStyle:
                          (hasBackTitle || isEditingVersoTitle) && backTitleItalic
                            ? 'italic'
                            : 'normal',
                        color: hasBackTitle || isEditingVersoTitle ? '#0f172a' : '#64748b',
                        fontFamily:
                          hasBackTitle || isEditingVersoTitle
                            ? backTitleFontCss
                            : '"Segoe UI", system-ui, sans-serif',
                        letterSpacing: `${backTitleTrackingEm}em`,
                        textTransform: hasBackTitle || isEditingVersoTitle ? backTitleCase : 'none',
                        whiteSpace: 'pre-wrap',
                        lineHeight: 1.15,
                        backgroundColor: isEditingVersoTitle
                          ? 'rgba(255, 255, 255, 0.94)'
                          : !hasBackTitle && isInteractiveEditor
                            ? 'rgba(248, 250, 252, 0.75)'
                            : 'transparent',
                        border:
                          !hasBackTitle && !isEditingVersoTitle && isInteractiveEditor
                            ? '1.5px dashed #94a3b8'
                            : undefined,
                        textShadow: 'none',
                        boxShadow: 'none',
                        padding: hasBackTitle || isEditingVersoTitle ? '2px 10px' : '12px 14px',
                        ...backTitleDrag.style,
                      }}
                    >
                      {isEditingVersoTitle ? (
                        <>
                          {renderInlineToolbar('Título do Verso')}
                          <textarea
                            ref={inlineTextareaRef}
                            value={template.versoTituloCurso || ''}
                            rows={1}
                            placeholder="Digite o título do verso (use {{CURSO}} se desejar)"
                            onChange={(e) => {
                              const val = e.target.value;
                              onUpdateTemplate?.((prev) => ({ ...prev, versoTituloCurso: val }));
                              autoResizeTextarea(e.currentTarget);
                            }}
                            onPointerDown={(e) => e.stopPropagation()}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                e.stopPropagation();
                                closeInlineEdit(false);
                                return;
                              }
                              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                e.preventDefault();
                                closeInlineEdit(false);
                                return;
                              }
                              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                                e.preventDefault();
                                onUpdateTemplate?.((prev) => ({
                                  ...prev,
                                  versoTituloNegrito: !(prev.versoTituloNegrito ?? true),
                                }));
                                return;
                              }
                              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                                e.preventDefault();
                                onUpdateTemplate?.((prev) => ({
                                  ...prev,
                                  versoTituloItalico: !(
                                    prev.versoTituloItalico ?? prev.versoItalico ?? false
                                  ),
                                }));
                              }
                            }}
                            style={{
                              width: '100%',
                              background: 'transparent',
                              border: 'none',
                              outline: 'none',
                              resize: 'none',
                              overflow: 'hidden',
                              padding: 0,
                              margin: 0,
                              fontFamily: 'inherit',
                              fontSize: 'inherit',
                              fontWeight: 'inherit',
                              fontStyle: 'inherit',
                              letterSpacing: 'inherit',
                              lineHeight: 'inherit',
                              color: 'inherit',
                              textAlign: 'center',
                              textTransform: backTitleCase,
                            }}
                          />
                        </>
                      ) : hasBackTitle ? (
                        backTitleResolved
                      ) : isInteractiveEditor ? (
                        'Título do Verso — clique para editar'
                      ) : (
                        ''
                      )}
                      {renderTitleResizeHandles('back', backTitleInnerW, isEditingVersoTitle)}
                    </h2>
                  );
                })()}
              </div>

              {showRightLogoBack &&
              (rightLogoBackUrl || allowDefaultMarinhaBack || isInteractiveEditor) ? (
                (() => {
                  const rightBackDrag = getDragProps(
                    'logoDireitaVerso',
                    'Brasão Direito (Verso)'
                  );
                  const showRightCrestBack = Boolean(
                    rightLogoBackUrl || allowDefaultMarinhaBack
                  );
                  const backRightSize = template.tamanhoLogoDireitaVerso;
                  return (
                    <div
                      {...rightBackDrag}
                      style={{
                        position: 'relative',
                        left: `${template.logoDireitaVersoOffsetX ?? 0}px`,
                        top: `${template.logoDireitaVersoOffsetY ?? 0}px`,
                        zIndex: Math.max(
                          getLayerZ('brasaoDireitoVerso', 'logoDireitaVerso'),
                          backFrameZ + 2
                        ),
                        backgroundColor: 'transparent',
                        flexShrink: 0,
                        minWidth:
                          backRightSize !== undefined ||
                          rightLogoBackScaleW !== 100 ||
                          rightLogoBackScaleH !== 100
                            ? `${Math.max(
                                16,
                                Math.round((backRightSize ?? 54) * (rightLogoBackScaleW / 100)) + 4
                              )}px`
                            : '70px',
                        minHeight:
                          backRightSize !== undefined ||
                          rightLogoBackScaleW !== 100 ||
                          rightLogoBackScaleH !== 100
                            ? `${Math.max(
                                16,
                                Math.round((backRightSize ?? 54) * (rightLogoBackScaleH / 100)) + 4
                              )}px`
                            : '72px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        ...rightBackDrag.style,
                      }}
                    >
                      {showRightCrestBack ? (
                        <MarinhaBrasilCrest
                          customUrl={rightLogoBackUrl}
                          label={rightCaptionBackText}
                          compact={true}
                          size={backRightSize}
                          opacity={rightLogoBackOpacity}
                          scaleW={rightLogoBackScaleW}
                          scaleH={rightLogoBackScaleH}
                        />
                      ) : (
                        <div
                          style={{
                            width: '66px',
                            height: '58px',
                            border: '1.5px dashed #94a3b8',
                            borderRadius: '6px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '9px',
                            fontWeight: 600,
                            color: '#64748b',
                            textAlign: 'center',
                          }}
                        >
                          Brasão
                        </div>
                      )}
                      {renderCrestResizeHandle(
                        'brasaoDireitoVerso',
                        'tamanhoLogoDireitaVerso',
                        backRightSize ?? template.tamanhoLogoDireita ?? 54,
                        16,
                        900,
                        'Brasão Direito (Verso)',
                        'escalaLarguraLogoDireitaVerso',
                        'escalaAlturaLogoDireitaVerso',
                        rightLogoBackScaleW,
                        rightLogoBackScaleH
                      )}
                    </div>
                  );
                })()
              ) : null}
            </div>

            {/* Disciplines Table Wrapper (watermark allowed to extend behind transparent header/title cleanly) */}
            <div
              style={{
                position: 'relative',
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                overflow: 'visible',
                backgroundColor: 'transparent',
              }}
            >
              {/* Watermark distributed across table area, directly clickable, draggable & layer-orderable */}
              {template.marcaDaguaVersoUrl ? (
                (() => {
                  const backWmDrag = getDragProps(
                    'marcaDaguaVerso',
                    "Marca d'Água Central (Verso) — clique para editar ou arraste na folha"
                  );
                  const backWmZ = Math.max(
                    getLayerZ('marcaDaguaVerso', 'marcaDaguaVerso'),
                    backFrameZ + 1
                  );
                  const backMinImageZ = Math.min(
                    getLayerZ('brasaoEsquerdoVerso'),
                    getLayerZ('brasaoCentroVerso'),
                    getLayerZ('brasaoDireitoVerso')
                  );
                  const isBackWmAboveContent = backWmZ > backMinImageZ;

                  return (
                    <div
                      style={{
                        position: 'absolute',
                        top: '4px',
                        bottom: '4px',
                        left: 0,
                        right: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'visible',
                        pointerEvents: 'none',
                        zIndex: backWmZ,
                      }}
                    >
                      <div
                        {...backWmDrag}
                        style={{
                          position: 'relative',
                          left: `${template.marcaDaguaVersoOffsetX ?? 0}px`,
                          top: `${template.marcaDaguaVersoOffsetY ?? 0}px`,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          pointerEvents: isInteractiveEditor ? 'auto' : 'none',
                          ...backWmDrag.style,
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={resolveAssetCacheSrc(template.marcaDaguaVersoUrl)}
                          alt="Marca d'água Verso"
                          crossOrigin={getSafeImgCrossOrigin(template.marcaDaguaVersoUrl)}
                          loading="eager"
                          draggable={false}
                          style={{
                            width: `${backWmWidth}px`,
                            height: `${backWmHeight}px`,
                            maxWidth: 'none',
                            maxHeight: 'none',
                            objectFit: backWmScaleW === backWmScaleH ? 'contain' : 'fill',
                            opacity: template.opacidadeMarcaDaguaVerso ?? 0.25,
                            mixBlendMode: isBackWmAboveContent ? 'normal' : 'multiply',
                            pointerEvents: 'none',
                          }}
                        />
                        {renderWatermarkResizeHandle('back', backWmBase, backWmScaleW, backWmScaleH)}
                      </div>
                    </div>
                  );
                })()
              ) : isInteractiveEditor && selectedObject === 'marcaDaguaVerso' ? (
                (() => {
                  const backWmDrag = getDragProps(
                    'marcaDaguaVerso',
                    "Marca d'Água Central (Verso) — clique para escolher ou trocar"
                  );
                  return (
                    <div
                      style={{
                        position: 'absolute',
                        top: '4px',
                        bottom: '4px',
                        left: 0,
                        right: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        pointerEvents: 'none',
                        zIndex: Math.max(
                          getLayerZ('marcaDaguaVerso', 'marcaDaguaVerso'),
                          backFrameZ + 1
                        ),
                      }}
                    >
                      <div
                        {...backWmDrag}
                        style={{
                          padding: '18px 28px',
                          border: '2px dashed #2563eb',
                          backgroundColor: 'rgba(239, 246, 255, 0.78)',
                          color: '#1e3a8a',
                          fontSize: '12px',
                          fontWeight: 700,
                          textAlign: 'center',
                          pointerEvents: 'auto',
                          ...backWmDrag.style,
                        }}
                      >
                        Marca d&apos;Água do Verso removida — escolha outra imagem no painel ao lado
                      </div>
                    </div>
                  );
                })()
              ) : null}

              {(() => {
                const backTableDrag = getDragProps(
                  'versoTabela',
                  'Quadro de Disciplinas e Notas (Verso)'
                );
                const customRowPadY = template.versoEspacamentoLinhasPx;
                const hasCustomRowSpacing = customRowPadY !== undefined;
                const headerPadYTop = hasCustomRowSpacing
                  ? Math.max(4, Math.min(18, Math.round(customRowPadY! * 0.7)))
                  : 4;
                const headerPadYBottom = hasCustomRowSpacing
                  ? Math.max(4, Math.min(18, Math.round(customRowPadY! * 0.7)))
                  : 5;
                const headerFontPx = template.versoTamanhoFonteCabecalho ?? 21;
                const discRowPadY = hasCustomRowSpacing
                  ? customRowPadY!
                  : effectiveDisciplines.length > 10
                    ? 4
                    : 8;
                const discLineHeight =
                  template.versoEntrelinha ?? (effectiveDisciplines.length > 10 ? 1.2 : 1.28);
                const discFontPx =
                  template.versoTamanhoFonteDisciplinas !== undefined
                    ? template.versoTamanhoFonteDisciplinas
                    : effectiveDisciplines.length > 10
                      ? 12.5
                      : effectiveDisciplines.length > 6
                        ? 15
                        : 19;
                const chFontPx =
                  template.versoTamanhoFonteNumeros !== undefined
                    ? template.versoTamanhoFonteNumeros
                    : effectiveDisciplines.length > 10
                      ? 15
                      : effectiveDisciplines.length > 6
                        ? 20
                        : 27;
                const notaFontPx =
                  template.versoTamanhoFonteNumeros !== undefined
                    ? template.versoTamanhoFonteNumeros
                    : effectiveDisciplines.length > 10
                      ? 15
                      : effectiveDisciplines.length > 6
                        ? 20
                        : 24;
                const totalRowPadY = hasCustomRowSpacing ? customRowPadY! : 8;
                const finalRowPadTop = hasCustomRowSpacing ? customRowPadY! : 10;
                const finalRowPadBottom = hasCustomRowSpacing
                  ? Math.max(6, Math.round(customRowPadY! * 0.8))
                  : 6;
                const totalLabelFontPx = template.versoTamanhoFonteTotaisLabel ?? 22;
                const totalNumbersFontPx = template.versoTamanhoFonteTotaisNumeros ?? 28;

                if (template.ocultarTabelaVerso) {
                  if (!isInteractiveEditor) {
                    return null;
                  }
                  return (
                    <div
                      {...backTableDrag}
                      style={{
                        position: 'relative',
                        left: `${template.versoTabelaOffsetX ?? 0}px`,
                        top: `${template.versoTabelaOffsetY ?? 0}px`,
                        zIndex: Math.max(
                          getLayerZ('versoTabela', 'versoTabela'),
                          maxBackImageZ + 2
                        ),
                        flex: 1,
                        marginTop: '12px',
                        border: '1.5px dashed #94a3b8',
                        borderRadius: '10px',
                        backgroundColor: 'rgba(248, 250, 252, 0.72)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '32px 20px',
                        textAlign: 'center',
                        color: '#64748b',
                        fontFamily: '"Segoe UI", system-ui, sans-serif',
                        ...backTableDrag.style,
                      }}
                    >
                      <span style={{ fontSize: '13px', fontWeight: 700, color: '#334155' }}>
                        Verso em branco — Quadro de Disciplinas desativado
                      </span>
                      <span style={{ fontSize: '11px', marginTop: '4px' }}>
                        Clique aqui se desejar ativar o quadro de disciplinas e notas no verso
                      </span>
                    </div>
                  );
                }

                const isEditingVersoTable =
                  isInteractiveEditor && inlineEdit?.kind === 'versoTableCell';
                const activeCell = isEditingVersoTable ? inlineEdit.cell : null;

                const updateDisciplineCell = (
                  rowIdx: number,
                  field: 'nome' | 'carga_horaria' | 'nota',
                  val: string
                ) => {
                  const nextRows = effectiveDisciplines.map((r, i) =>
                    i === rowIdx ? { ...r, [field]: val } : r
                  );
                  if (onManualEditBackDisciplines) {
                    onManualEditBackDisciplines(nextRows);
                  } else {
                    onUpdateTemplate?.((prev) => ({
                      ...prev,
                      agruparPorModulos: false,
                      disciplinas: nextRows,
                    }));
                  }
                };

                const tableCellOrder: VersoTableCellKey[] = [
                  'colDisciplina',
                  'colCargaHoraria',
                  'colNota',
                  ...effectiveDisciplines.flatMap((_, idx) => [
                    `row:${idx}:nome` as VersoTableCellKey,
                    `row:${idx}:carga_horaria` as VersoTableCellKey,
                    `row:${idx}:nota` as VersoTableCellKey,
                  ]),
                  'labelCargaTotal',
                  'totalHorasManual',
                  'labelMediaFinal',
                  'mediaFinalManual',
                ];

                const stepVersoTableCell = (delta: 1 | -1) => {
                  if (!activeCell) return;
                  const idx = tableCellOrder.indexOf(activeCell);
                  if (idx === -1) {
                    closeInlineEdit(false);
                    return;
                  }
                  const nextIdx = idx + delta;
                  if (nextIdx < 0 || nextIdx >= tableCellOrder.length) {
                    closeInlineEdit(false);
                    return;
                  }
                  startInlineEdit({ kind: 'versoTableCell', cell: tableCellOrder[nextIdx] });
                };

                const getCellInteractiveProps = (cellKey: VersoTableCellKey) => {
                  if (!isInteractiveEditor || placingTextBoxId) return {};
                  const isEditingCell = activeCell === cellKey;
                  return {
                    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
                      if (isEditingCell) {
                        e.stopPropagation();
                      }
                    },
                    onMouseDown: (e: React.MouseEvent<HTMLElement>) => {
                      if (isEditingCell) {
                        e.stopPropagation();
                      }
                    },
                    onClick: (e: React.MouseEvent<HTMLElement>) => {
                      if (isEditingCell) {
                        e.stopPropagation();
                        return;
                      }
                      if (textEditMode || isEditingVersoTable) {
                        e.stopPropagation();
                        startInlineEdit({ kind: 'versoTableCell', cell: cellKey });
                      }
                    },
                    onDoubleClick: (e: React.MouseEvent<HTMLElement>) => {
                      e.stopPropagation();
                      startInlineEdit({ kind: 'versoTableCell', cell: cellKey });
                    },
                    style: {
                      cursor: isEditingCell || textEditMode ? 'text' : undefined,
                      backgroundColor: isEditingCell
                        ? 'rgba(239, 246, 255, 0.92)'
                        : undefined,
                    } as React.CSSProperties,
                  };
                };

                const renderTableCellInput = (
                  value: string,
                  onChangeVal: (v: string) => void,
                  opts?: {
                    align?: 'left' | 'center';
                    textCase?: CertificateTextCase;
                    multiline?: boolean;
                    placeholder?: string;
                  }
                ) => {
                  const align = opts?.align || 'left';
                  const resolvedCase = resolveCertificateTextTransform(opts?.textCase, 'none');
                  if (opts?.multiline) {
                    return (
                      <textarea
                        ref={inlineTextareaRef}
                        value={value}
                        rows={1}
                        placeholder={opts?.placeholder}
                        onChange={(e) => {
                          onChangeVal(e.target.value);
                          autoResizeTextarea(e.currentTarget);
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            e.stopPropagation();
                            closeInlineEdit(false);
                          } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                            e.preventDefault();
                            closeInlineEdit(false);
                          } else if (e.key === 'Tab') {
                            e.preventDefault();
                            stepVersoTableCell(e.shiftKey ? -1 : 1);
                          }
                        }}
                        style={{
                          width: '100%',
                          background: 'transparent',
                          border: 'none',
                          outline: 'none',
                          resize: 'none',
                          overflow: 'hidden',
                          padding: 0,
                          margin: 0,
                          fontFamily: 'inherit',
                          fontSize: 'inherit',
                          fontWeight: 'inherit',
                          fontStyle: 'inherit',
                          lineHeight: 'inherit',
                          color: 'inherit',
                          textAlign: align,
                          textTransform: resolvedCase,
                        }}
                      />
                    );
                  }
                  return (
                    <input
                      ref={inlineInputRef}
                      type="text"
                      value={value}
                      placeholder={opts?.placeholder}
                      onChange={(e) => onChangeVal(e.target.value)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
                          e.preventDefault();
                          e.stopPropagation();
                          closeInlineEdit(false);
                        } else if (e.key === 'Tab') {
                          e.preventDefault();
                          stepVersoTableCell(e.shiftKey ? -1 : 1);
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          stepVersoTableCell(1);
                        }
                      }}
                      style={{
                        width: '100%',
                        background: 'transparent',
                        border: 'none',
                        outline: 'none',
                        padding: 0,
                        margin: 0,
                        fontFamily: 'inherit',
                        fontSize: 'inherit',
                        fontWeight: 'inherit',
                        fontStyle: 'inherit',
                        color: 'inherit',
                        textAlign: align,
                        textTransform: resolvedCase,
                      }}
                    />
                  );
                };

                const colDiscCellProps = getCellInteractiveProps('colDisciplina');
                const colChCellProps = getCellInteractiveProps('colCargaHoraria');
                const colNotaCellProps = getCellInteractiveProps('colNota');
                const labelChTotalCellProps = getCellInteractiveProps('labelCargaTotal');
                const totalHorasCellProps = getCellInteractiveProps('totalHorasManual');
                const labelMediaCellProps = getCellInteractiveProps('labelMediaFinal');
                const mediaFinalCellProps = getCellInteractiveProps('mediaFinalManual');

                return (
                  <table
                    {...backTableDrag}
                    ref={(el) => {
                      backTableDrag.ref?.(el);
                      if (isEditingVersoTable) {
                        inlineWrapperRef.current = el;
                      }
                    }}
                    style={{
                      position: 'relative',
                      left: `${template.versoTabelaOffsetX ?? 0}px`,
                      top: `${template.versoTabelaOffsetY ?? 0}px`,
                      zIndex: isEditingVersoTable
                        ? 80
                        : Math.max(getLayerZ('versoTabela', 'versoTabela'), maxBackImageZ + 2),
                      width: '100%',
                      height: hasCustomRowSpacing ? 'auto' : '100%',
                      borderCollapse: 'collapse',
                      fontFamily: versoFontCss,
                      fontStyle: versoItalic ? 'italic' : 'normal',
                      color: '#0f172a',
                      textShadow: 'none',
                      ...backTableDrag.style,
                    }}
                  >
                <thead>
                  <tr>
                    <th
                      onClick={colDiscCellProps.onClick}
                      onDoubleClick={colDiscCellProps.onDoubleClick}
                      style={{
                        position: 'relative',
                        width: '70.5%',
                        textAlign: 'left',
                        fontSize: `${headerFontPx}px`,
                        fontWeight: 500,
                        textTransform: backTableCase,
                        padding: `${headerPadYTop}px 10px ${headerPadYBottom}px 4px`,
                        borderBottom: gridLine,
                        borderRight: gridLine,
                        ...colDiscCellProps.style,
                      }}
                    >
                      {isEditingVersoTable && renderInlineToolbar('Quadro de Disciplinas')}
                      {activeCell === 'colDisciplina'
                        ? renderTableCellInput(
                            template.versoColunaDisciplina ?? 'DISCIPLINAS',
                            (val) =>
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                versoColunaDisciplina: val,
                              })),
                            { align: 'left', textCase: backTableCase, placeholder: 'DISCIPLINAS' }
                          )
                        : applyCertificateTextCase(
                            template.versoColunaDisciplina || 'DISCIPLINAS',
                            backTableCase
                          )}
                    </th>
                    <th
                      onClick={colChCellProps.onClick}
                      onDoubleClick={colChCellProps.onDoubleClick}
                      style={{
                        width: '18.5%',
                        textAlign: 'center',
                        fontSize: `${headerFontPx}px`,
                        fontWeight: 500,
                        textTransform: backTableCase,
                        padding: `${headerPadYTop}px 8px ${headerPadYBottom}px 8px`,
                        borderBottom: gridLine,
                        borderRight: gridLine,
                        ...colChCellProps.style,
                      }}
                    >
                      {activeCell === 'colCargaHoraria'
                        ? renderTableCellInput(
                            template.versoColunaCargaHoraria ?? 'CARGA HORÁRIA',
                            (val) =>
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                versoColunaCargaHoraria: val,
                              })),
                            {
                              align: 'center',
                              textCase: backTableCase,
                              placeholder: 'CARGA HORÁRIA',
                            }
                          )
                        : applyCertificateTextCase(
                            template.versoColunaCargaHoraria || 'CARGA HORÁRIA',
                            backTableCase
                          )}
                    </th>
                    <th
                      onClick={colNotaCellProps.onClick}
                      onDoubleClick={colNotaCellProps.onDoubleClick}
                      style={{
                        width: '11%',
                        textAlign: 'center',
                        fontSize: `${headerFontPx}px`,
                        fontWeight: 500,
                        textTransform: backTableCase,
                        padding: `${headerPadYTop}px 4px ${headerPadYBottom}px 8px`,
                        borderBottom: gridLine,
                        ...colNotaCellProps.style,
                      }}
                    >
                      {activeCell === 'colNota'
                        ? renderTableCellInput(
                            template.versoColunaNota ?? 'NOTA',
                            (val) =>
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                versoColunaNota: val,
                              })),
                            { align: 'center', textCase: backTableCase, placeholder: 'NOTA' }
                          )
                        : applyCertificateTextCase(template.versoColunaNota || 'NOTA', backTableCase)}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {effectiveDisciplines.length === 0 && isInteractiveEditor ? (
                    <tr>
                      <td
                        colSpan={3}
                        style={{
                          padding: '44px 16px',
                          textAlign: 'center',
                          fontSize: '14px',
                          fontWeight: 600,
                          color: '#64748b',
                          borderBottom: gridLine,
                          fontFamily: '"Segoe UI", system-ui, sans-serif',
                        }}
                      >
                        Quadro de Disciplinas vazio — clique na tabela para adicionar linhas ou
                        sincronizar com a turma
                      </td>
                    </tr>
                  ) : (
                    effectiveDisciplines.map((disc, idx) => {
                      const nomeCellKey = `row:${idx}:nome` as VersoTableCellKey;
                      const chCellKey = `row:${idx}:carga_horaria` as VersoTableCellKey;
                      const notaCellKey = `row:${idx}:nota` as VersoTableCellKey;
                      const nomeCellProps = getCellInteractiveProps(nomeCellKey);
                      const chCellProps = getCellInteractiveProps(chCellKey);
                      const notaCellProps = getCellInteractiveProps(notaCellKey);

                      return (
                        <tr key={disc.id || idx}>
                          <td
                            onClick={nomeCellProps.onClick}
                            onDoubleClick={nomeCellProps.onDoubleClick}
                            style={{
                              padding: `${discRowPadY}px 10px ${discRowPadY}px 4px`,
                              fontSize: `${discFontPx}px`,
                              fontWeight: 500,
                              lineHeight: discLineHeight,
                              borderBottom: gridLine,
                              borderRight: gridLine,
                              verticalAlign: 'middle',
                              textTransform: backTableCase,
                              whiteSpace: 'pre-wrap',
                              ...nomeCellProps.style,
                            }}
                          >
                            {activeCell === nomeCellKey
                              ? renderTableCellInput(
                                  disc.nome || '',
                                  (val) => updateDisciplineCell(idx, 'nome', val),
                                  {
                                    align: 'left',
                                    textCase: backTableCase,
                                    multiline: true,
                                    placeholder: 'Nome da disciplina / módulo',
                                  }
                                )
                              : applyCertificateTextCase(disc.nome || '', backTableCase)}
                          </td>
                          <td
                            onClick={chCellProps.onClick}
                            onDoubleClick={chCellProps.onDoubleClick}
                            style={{
                              padding: `${discRowPadY}px 8px`,
                              fontFamily: backNumbersFontCss,
                              fontSize: `${chFontPx}px`,
                              fontWeight: 500,
                              textAlign: 'center',
                              borderBottom: gridLine,
                              borderRight: gridLine,
                              verticalAlign: 'middle',
                              ...chCellProps.style,
                            }}
                          >
                            {activeCell === chCellKey
                              ? renderTableCellInput(
                                  disc.carga_horaria || '',
                                  (val) => updateDisciplineCell(idx, 'carga_horaria', val),
                                  { align: 'center', placeholder: '20h' }
                                )
                              : disc.carga_horaria}
                          </td>
                          <td
                            onClick={notaCellProps.onClick}
                            onDoubleClick={notaCellProps.onDoubleClick}
                            style={{
                              padding: `${discRowPadY}px 4px ${discRowPadY}px 8px`,
                              fontFamily: backNumbersFontCss,
                              fontSize: `${notaFontPx}px`,
                              fontWeight: 700,
                              textAlign: 'center',
                              color: navyBorder,
                              borderBottom: gridLine,
                              verticalAlign: 'middle',
                              ...notaCellProps.style,
                            }}
                          >
                            {activeCell === notaCellKey
                              ? renderTableCellInput(
                                  disc.nota || '',
                                  (val) => updateDisciplineCell(idx, 'nota', val),
                                  { align: 'center', placeholder: '10.0' }
                                )
                              : disc.nota || '-'}
                          </td>
                        </tr>
                      );
                    })
                  )}

                  {/* Total Hours Row (exact original: divider between Carga Horária and Nota stops above this row) */}
                  <tr>
                    <td
                      onClick={labelChTotalCellProps.onClick}
                      onDoubleClick={labelChTotalCellProps.onDoubleClick}
                      style={{
                        padding: `${totalRowPadY}px 10px ${totalRowPadY}px 4px`,
                        fontSize: `${totalLabelFontPx}px`,
                        fontWeight: 500,
                        borderBottom: gridLine,
                        borderRight: gridLine,
                        verticalAlign: 'middle',
                        textTransform: backTableCase,
                        ...labelChTotalCellProps.style,
                      }}
                    >
                      {activeCell === 'labelCargaTotal'
                        ? renderTableCellInput(
                            template.versoLabelCargaTotal ?? 'CARGA HORÁRIA TOTAL',
                            (val) =>
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                versoLabelCargaTotal: val,
                              })),
                            {
                              align: 'left',
                              textCase: backTableCase,
                              placeholder: 'CARGA HORÁRIA TOTAL',
                            }
                          )
                        : applyCertificateTextCase(
                            template.versoLabelCargaTotal || 'CARGA HORÁRIA TOTAL',
                            backTableCase
                          )}
                    </td>
                    <td
                      onClick={totalHorasCellProps.onClick}
                      onDoubleClick={totalHorasCellProps.onDoubleClick}
                      style={{
                        padding: `${totalRowPadY}px 8px`,
                        fontFamily: backNumbersFontCss,
                        fontSize: `${totalNumbersFontPx}px`,
                        fontWeight: 500,
                        textAlign: 'center',
                        borderBottom: gridLine,
                        verticalAlign: 'middle',
                        ...totalHorasCellProps.style,
                      }}
                    >
                      {activeCell === 'totalHorasManual'
                        ? renderTableCellInput(
                            !template.usarCalculoAutomaticoVerso &&
                              template.cargaHorariaTotalManual !== undefined
                              ? template.cargaHorariaTotalManual
                              : totalHorasLabel,
                            (val) =>
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                usarCalculoAutomaticoVerso: false,
                                cargaHorariaTotalManual: val,
                              })),
                            { align: 'center', placeholder: totalHorasLabel }
                          )
                        : totalHorasLabel}
                    </td>
                    <td
                      style={{
                        borderBottom: gridLine,
                      }}
                    />
                  </tr>

                  {/* Final Average Row (exact original: no bottom border, Média Final value centered across col 2+3) */}
                  <tr>
                    <td
                      onClick={labelMediaCellProps.onClick}
                      onDoubleClick={labelMediaCellProps.onDoubleClick}
                      style={{
                        padding: `${finalRowPadTop}px 10px ${finalRowPadBottom}px 4px`,
                        fontSize: `${totalLabelFontPx}px`,
                        fontWeight: 500,
                        borderRight: gridLine,
                        verticalAlign: 'middle',
                        textTransform: backTableCase,
                        ...labelMediaCellProps.style,
                      }}
                    >
                      {activeCell === 'labelMediaFinal'
                        ? renderTableCellInput(
                            template.versoLabelMediaFinal ?? 'MÉDIA FINAL',
                            (val) =>
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                versoLabelMediaFinal: val,
                              })),
                            { align: 'left', textCase: backTableCase, placeholder: 'MÉDIA FINAL' }
                          )
                        : applyCertificateTextCase(
                            template.versoLabelMediaFinal || 'MÉDIA FINAL',
                            backTableCase
                          )}
                    </td>
                    <td
                      colSpan={2}
                      onClick={mediaFinalCellProps.onClick}
                      onDoubleClick={mediaFinalCellProps.onDoubleClick}
                      style={{
                        padding: `${finalRowPadTop}px 8px ${finalRowPadBottom}px 8px`,
                        fontFamily: backNumbersFontCss,
                        fontSize: `${totalNumbersFontPx}px`,
                        fontWeight: 700,
                        textAlign: 'center',
                        color: navyBorder,
                        verticalAlign: 'middle',
                        ...mediaFinalCellProps.style,
                      }}
                    >
                      {activeCell === 'mediaFinalManual'
                        ? renderTableCellInput(
                            !template.usarCalculoAutomaticoVerso &&
                              template.mediaFinalManual !== undefined
                              ? template.mediaFinalManual
                              : mediaFinalLabel,
                            (val) =>
                              onUpdateTemplate?.((prev) => ({
                                ...prev,
                                usarCalculoAutomaticoVerso: false,
                                mediaFinalManual: val,
                              })),
                            { align: 'center', placeholder: mediaFinalLabel }
                          )
                        : mediaFinalLabel}
                    </td>
                  </tr>
                </tbody>
              </table>
                );
              })()}
            </div>
        </div>

        {/* Free-positioned Extra Images (Back) */}
        {renderCustomImagesForSide('back')}

        {/* Free-positioned Custom Text Boxes (Back) */}
        {renderCustomTextBoxesForSide('back')}

        {/* Live Alignment Guide Overlay on Back Sheet */}
        {isInteractiveEditor &&
          (alignmentGuides.horizontal.length > 0 || alignmentGuides.vertical.length > 0) && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                zIndex: Math.max(40, maxBackImageZ + 20),
              }}
            >
              {alignmentGuides.horizontal.map((g) => {
                const isAligned = g.variant === 'aligned';
                const isRef = g.variant === 'reference';
                const lineColor = isAligned
                  ? '#10b981'
                  : isRef
                    ? '#f59e0b'
                    : '#0284c7';
                const labelTop = g.y > 42 ? g.y - 22 : g.y + 6;
                const labelLeft = Math.min(sheetWidth - 233, Math.max(24, (g.x1 + g.x2) / 2 - 75));
                return (
                  <React.Fragment key={g.id}>
                    <div
                      style={{
                        position: 'absolute',
                        top: `${g.y}px`,
                        left: `${g.x1}px`,
                        width: `${Math.max(20, g.x2 - g.x1)}px`,
                        height: '0px',
                        borderTop: isAligned
                          ? `2px solid ${lineColor}`
                          : `1.5px dashed ${lineColor}`,
                      }}
                    />
                    {g.label && (
                      <div
                        style={{
                          position: 'absolute',
                          top: `${labelTop}px`,
                          left: `${labelLeft}px`,
                          backgroundColor: lineColor,
                          color: '#ffffff',
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: '9999px',
                          whiteSpace: 'nowrap',
                          fontFamily: '"Segoe UI", system-ui, sans-serif',
                        }}
                      >
                        {g.label}
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
              {alignmentGuides.vertical.map((g) => (
                <React.Fragment key={g.id}>
                  <div
                    style={{
                      position: 'absolute',
                      left: `${g.x}px`,
                      top: `${g.y1}px`,
                      width: '0px',
                      height: `${Math.max(20, g.y2 - g.y1)}px`,
                      borderLeft: '1.5px dashed #2563eb',
                    }}
                  />
                  {g.label && (
                    <div
                      style={{
                        position: 'absolute',
                        top: `${Math.max(16, g.y1)}px`,
                        left: `${Math.min(sheetWidth - 173, g.x + 6)}px`,
                        backgroundColor: '#2563eb',
                        color: '#ffffff',
                        fontSize: '9.5px',
                        fontWeight: 700,
                        padding: '1px 6px',
                        borderRadius: '9999px',
                        whiteSpace: 'nowrap',
                        fontFamily: '"Segoe UI", system-ui, sans-serif',
                      }}
                    >
                      {g.label}
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>
          )}
      </div>
    </div>
  );
}

function formatTodayFallback() {
  const now = new Date();
  const months = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
  ];
  return `${String(now.getDate()).padStart(2, '0')} de ${months[now.getMonth()]} de ${now.getFullYear()}`;
}

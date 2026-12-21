'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Award,
  Printer,
  Download,
  Save,
  Plus,
  Trash2,
  RefreshCw,
  Users,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  CheckCircle2,
  Loader2,
  BookmarkCheck,
  Eye,
  CheckSquare,
  Square,
  Maximize2,
  Minimize2,
  X,
  Move,
  Link2,
  Unlink,
  Pencil,
  Copy,
  MousePointerClick,
  Settings,
  FolderOpen,
  FilePlus,
  Crosshair,
  Type,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase/client';
import { useCursos, useTurmas, useDisciplinas } from '@/hooks/useCachedData';
import { useUser } from '@/lib/auth/UserContext';
import { fetchWithAuth } from '@/lib/api';
import { cn, getCleanTurmaName } from '@/lib/utils';
import { getHtml2Canvas, savePDFWithDialog } from '@/lib/printDocumentUtils';
import {
  applyPreparedMediaToRoot,
  prepareCertificateMediaSnapshot,
} from '@/lib/certificateExportUtils';
import { makeFrameCenterTransparent } from '@/lib/certificateImageUtils';
import {
  CertificateCourseScope,
  CertificateCustomImageBox,
  CertificateCustomTextBox,
  CertificateDisciplineRow,
  CertificateSelectableObject,
  CertificateStudentContext,
  CertificateTemplateConfig,
  computeBackTotals,
  createBlankTemplate,
  createFormalA4Template,
  createPresetTemplate,
  extractModuleNumberFromRow,
  formatCertificateGradePT,
  formatCourseTitleCasePT,
  formatDateExtensoPT,
  formatNameTitleCasePT,
  formatPeriodStartEndPT,
  getCertificateSheetDimensions,
  groupCertificateRowsByModule,
  groupCourseDisciplinesByModule,
  resolveBoletimDisciplineGrade,
} from '@/lib/certificateTypes';
import {
  BUILTIN_CERTIFICATE_ASSETS,
  CertificateAssetCategory,
  CertificateAssetTarget,
  CertificateLibraryAsset,
  downloadCertificateAsset,
  extractTemplateAssetsForLibrary,
  prepareUploadedAssetDataUrl,
} from '@/lib/certificateLibrary';
import dynamic from 'next/dynamic';
import type { CertificateSheetClickContext } from '@/components/CertificateSheet';
import { CertificateLibraryPanel } from '@/components/CertificateLibraryPanel';

const CertificateSheet = dynamic(
  () => import('@/components/CertificateSheet').then((m) => m.CertificateSheet),
  { ssr: false }
);
const CertificateClickMenu = dynamic(
  () => import('@/components/CertificateClickMenu').then((m) => m.CertificateClickMenu),
  { ssr: false }
);
const CertificateInspectorPanel = dynamic(
  () => import('@/components/CertificateInspectorPanel').then((m) => m.CertificateInspectorPanel),
  { ssr: false }
);

const LOCAL_TEMPLATES_KEY = 'sge_saved_certificate_templates_v1';
const LOCAL_LIBRARY_KEY = 'sge_certificate_asset_library_v1';
const LOCAL_LIBRARY_HIDDEN_KEY = 'sge_certificate_asset_library_hidden_v1';
const LOCAL_LIBRARY_RENAMED_KEY = 'sge_certificate_asset_library_names_v1';
const LAST_WORKSPACE_KEY = 'sge_certificate_last_workspace_v1';

function getAssetExclusionKey(
  asset: Pick<CertificateLibraryAsset, 'id' | 'category' | 'url' | 'frameStyle'>
): string {
  if (asset.frameStyle === 'vetorial' || asset.frameStyle === 'simples') {
    return asset.id;
  }
  return `${asset.category}:${asset.url}`;
}

function getTemplateSaveSignature(t: CertificateTemplateConfig): string {
  return JSON.stringify({
    ...t,
    id: undefined,
  });
}

interface SavedTemplateRecord {
  id: string;
  turma_id?: string | null;
  curso_id?: string | null;
  template_data: CertificateTemplateConfig;
  created_at?: string;
  data_emissao?: string;
}

type TurmaCategoryFilter =
  | 'all'
  | 'expedito'
  | 'especial'
  | 'formacao'
  | 'ead'
  | 'exterior';

interface CertificateWorkspaceSnapshot {
  template: CertificateTemplateConfig;
  turmaScopeFilter: TurmaCategoryFilter;
  selectedTurmaId: string;
  selectedStudentId: string;
  associateTurmaId: string;
  editorTab: 'frente' | 'verso' | 'visual' | 'modelos' | 'biblioteca';
  previewMode: 'both' | 'front' | 'back';
  manualZoom: number;
  customStudentRank: string;
  customStudentName: string;
  customStudentGenero?: 'masculino' | 'feminino';
  customCourseName: string;
  useTurmaStudentGrades: boolean;
  syncTurmaDatesOnAssociate: boolean;
  updatedAt: string;
}

export default function CertificadosPage() {
  const { isAdmin, isInstrutor, isConvidado } = useUser();
  const canEdit = isAdmin || isInstrutor;
  const { cursos } = useCursos();
  const { turmas, loading: loadingTurmas } = useTurmas();
  const { disciplinas } = useDisciplinas();

  // Template & Editor State
  const [template, setTemplate] = useState<CertificateTemplateConfig>(() =>
    createPresetTemplate('formacao_marinheiros')
  );
  const [editorTab, setEditorTab] = useState<
    'frente' | 'verso' | 'visual' | 'modelos' | 'biblioteca'
  >('frente');
  const [libraryCategory, setLibraryCategory] = useState<CertificateAssetCategory>('brasao');
  const [customLibraryAssets, setCustomLibraryAssets] = useState<CertificateLibraryAsset[]>([]);
  const [hiddenLibraryAssetKeys, setHiddenLibraryAssetKeys] = useState<string[]>([]);
  const [renamedLibraryAssetNames, setRenamedLibraryAssetNames] = useState<Record<string, string>>(
    {}
  );
  const [selectedObject, setSelectedObject] = useState<CertificateSelectableObject | null>(null);
  const [clickMenuContext, setClickMenuContext] = useState<CertificateSheetClickContext | null>(
    null
  );
  const [placingTextBoxId, setPlacingTextBoxId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'both' | 'front' | 'back'>('both');
  const [manualZoom, setManualZoom] = useState<number>(100);
  const [dragMoveEnabled, setDragMoveEnabled] = useState<boolean>(false);
  const [inlineTextEditMode, setInlineTextEditMode] = useState<boolean>(false);
  const [inlineEditRequest, setInlineEditRequest] = useState<{
    target: CertificateSelectableObject;
    nonce: number;
  } | null>(null);
  const [fullscreenPreview, setFullscreenPreview] = useState<boolean>(false);
  const [fullscreenLayout, setFullscreenLayout] = useState<'stacked' | 'sideBySide'>('stacked');
  const [fullscreenZoom, setFullscreenZoom] = useState<number>(100);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({
    w: 1440,
    h: 900,
  });
  const [autoFitWidth, setAutoFitWidth] = useState<number>(720);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Class & Student Selection State
  const [turmaScopeFilter, setTurmaScopeFilter] = useState<TurmaCategoryFilter>('all');
  const [selectedTurmaId, setSelectedTurmaId] = useState<string>('');
  const [turmaStudents, setTurmaStudents] = useState<any[]>([]);
  const [turmaGradesMap, setTurmaGradesMap] = useState<Record<string, any[]>>({});
  const [turmaCourseTopics, setTurmaCourseTopics] = useState<any[]>([]);
  const [loadingTurmaData, setLoadingTurmaData] = useState(false);

  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [studentSearch, setStudentSearch] = useState('');
  const [batchSelectedIds, setBatchSelectedIds] = useState<string[]>([]);
  const [showStudentsWindow, setShowStudentsWindow] = useState<boolean>(false);
  const studentsWindowRef = useRef<HTMLDivElement | null>(null);

  // Manual/standalone student override (used when no turma/student is selected, or edited directly)
  const [customStudentRank, setCustomStudentRank] = useState('1º Cabo');
  const [customStudentName, setCustomStudentName] = useState(
    'Catiana Quaresma dos Santos Espírito'
  );
  const [customStudentGenero, setCustomStudentGenero] = useState<'masculino' | 'feminino'>(
    'feminino'
  );
  const [customCourseName, setCustomCourseName] = useState('Curso de Formação de Marinheiros');
  const [useTurmaStudentGrades, setUseTurmaStudentGrades] = useState(true);

  // Saved templates & turma association
  const [savedTemplates, setSavedTemplates] = useState<SavedTemplateRecord[]>([]);
  const [showSavedSidebar, setShowSavedSidebar] = useState(true);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [showNewModelForm, setShowNewModelForm] = useState(false);
  const [newModelName, setNewModelName] = useState('');
  const [newModelStarter, setNewModelStarter] = useState<
    'blank' | 'formal_a4' | 'formacao_marinheiros' | 'expedito'
  >('blank');
  const [creatingNewModel, setCreatingNewModel] = useState(false);
  const [showSaveAsNewModal, setShowSaveAsNewModal] = useState(false);
  const [saveAsNewName, setSaveAsNewName] = useState('');
  const [savingAsNewModel, setSavingAsNewModel] = useState(false);
  const [modelSearchQuery, setModelSearchQuery] = useState('');
  const [modelFilterMode, setModelFilterMode] = useState<
    'all' | 'linked' | 'general' | 'portrait' | 'landscape'
  >('all');
  const [editingActiveModelName, setEditingActiveModelName] = useState(false);
  const [activeModelNameDraft, setActiveModelNameDraft] = useState('');
  const [renamingModelId, setRenamingModelId] = useState<string | null>(null);
  const [renamingModelValue, setRenamingModelValue] = useState('');
  const [associateTurmaId, setAssociateTurmaId] = useState<string>('');
  const [showAssociatePanel, setShowAssociatePanel] = useState<boolean>(false);
  const [associatingTurma, setAssociatingTurma] = useState(false);
  const [syncTurmaDatesOnAssociate, setSyncTurmaDatesOnAssociate] = useState(false);
  const [workspaceHydrated, setWorkspaceHydrated] = useState(false);
  const [templatesHydrated, setTemplatesHydrated] = useState(false);
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<string | null>(null);
  const skipNextTurmaAutoLoadRef = useRef(false);
  const restoredFromWorkspaceRef = useRef<boolean>(false);
  const restoredTurmaIdRef = useRef<string | null>(null);
  const preferredStudentIdRef = useRef<string | null>(null);
  const autoAppliedLatestServerRef = useRef<boolean>(false);
  const userEditedCurrentSessionRef = useRef<boolean>(false);
  const lastSavedSignatureRef = useRef<string>('');
  const initializedAutoSaveBaselineRef = useRef<boolean>(false);
  const autoSaveInFlightRef = useRef<boolean>(false);
  const autoSaveQueuedTemplateRef = useRef<CertificateTemplateConfig | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAutoSaveErrorAtRef = useRef<number>(0);
  const turmasRef = useRef<any[]>(turmas || []);
  turmasRef.current = turmas || [];
  const savedTemplatesRef = useRef<SavedTemplateRecord[]>(savedTemplates);
  savedTemplatesRef.current = savedTemplates;
  const selectedTurmaIdRef = useRef<string>(selectedTurmaId);
  selectedTurmaIdRef.current = selectedTurmaId;

  // Export states
  const [exportingPDF, setExportingPDF] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(
    null
  );
  const [batchRenderTarget, setBatchRenderTarget] = useState<{
    student: CertificateStudentContext;
  } | null>(null);

  useEffect(() => {
    if (!showStudentsWindow) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (
        studentsWindowRef.current &&
        !studentsWindowRef.current.contains(e.target as Node)
      ) {
        setShowStudentsWindow(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowStudentsWindow(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showStudentsWindow]);

  // Auto-fit preview scale based on container width
  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const syncWidth = (w: number) => {
      if (w > 200) {
        const nextW = Math.round(w - 32);
        setAutoFitWidth((prev) => (prev === nextW ? prev : nextW));
      }
    };
    syncWidth(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        syncWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [showSavedSidebar]);

  useEffect(() => {
    if (!fullscreenPreview) return;
    const updateSize = () =>
      setViewportSize({ w: window.innerWidth, h: window.innerHeight });
    updateSize();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreenPreview(false);
    };
    window.addEventListener('resize', updateSize);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [fullscreenPreview]);

  useEffect(() => {
    if (fullscreenPreview || showSaveAsNewModal) return;
    if (
      !placingTextBoxId &&
      !selectedObject &&
      editorTab !== 'modelos' &&
      editorTab !== 'biblioteca'
    ) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (clickMenuContext) {
          setClickMenuContext(null);
          return;
        }
        if (placingTextBoxId) {
          setPlacingTextBoxId(null);
          return;
        }
        setSelectedObject(null);
        setEditorTab('frente');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    fullscreenPreview,
    showSaveAsNewModal,
    clickMenuContext,
    placingTextBoxId,
    selectedObject,
    editorTab,
  ]);

  const handleSelectObjectOnSheet = useCallback((obj: CertificateSelectableObject) => {
    setPlacingTextBoxId((prev) => (obj === `caixaTexto:${prev}` ? prev : null));
    setEditorTab((prev) => (prev === 'modelos' || prev === 'biblioteca' ? 'frente' : prev));
    if (obj === 'versoTabela') {
      setTemplate((prev) =>
        prev.ocultarTabelaVerso ? { ...prev, ocultarTabelaVerso: false } : prev
      );
    }
    setSelectedObject(obj);
  }, []);

  const handleRightClickSelectObject = useCallback(
    (obj: CertificateSelectableObject) => {
      setClickMenuContext(null);
      handleSelectObjectOnSheet(obj);
    },
    [handleSelectObjectOnSheet]
  );

  const handleStartInlineEditFromMenu = useCallback(
    (target: CertificateSelectableObject) => {
      setClickMenuContext(null);
      setDragMoveEnabled(false);
      setSelectedObject(target);
      setInlineEditRequest({ target, nonce: Date.now() });
    },
    []
  );

  const {
    orientacao: sheetOrientation,
    isPortrait: isPortraitSheet,
    width: sheetW,
    height: sheetH,
    mmWidth: sheetMmW,
    mmHeight: sheetMmH,
  } = getCertificateSheetDimensions(template.orientacao);

  const handleAddCustomTextBox = useCallback(
    (lado: 'front' | 'back') => {
      const boxId = `tb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const defaultWidth = Math.min(320, Math.max(220, Math.round(sheetW * 0.36)));
      setTemplate((prev) => {
        const existing = prev.caixasTextoExtra || [];
        const sideCount = existing.filter((b) => b.lado === lado).length;
        const offsetStep = (sideCount % 5) * 26;
        const newBox: CertificateCustomTextBox = {
          id: boxId,
          lado,
          texto: 'Novo texto',
          x: Math.max(
            20,
            Math.min(sheetW - defaultWidth - 20, Math.round((sheetW - defaultWidth) / 2) + offsetStep - 26)
          ),
          y: Math.max(
            30,
            Math.min(sheetH - 80, Math.round(sheetH * 0.42) + offsetStep)
          ),
          larguraPx: defaultWidth,
          fonte: lado === 'back' ? prev.fonteVerso || 'sans' : prev.fonteCorpo || 'garamond',
          tamanhoFontePx: 16,
          entrelinha: 1.35,
          cor: '#0f172a',
          corFundo: 'transparent',
          mostrarBorda: false,
          corBorda: '#1e3a8a',
          negrito: false,
          italico: false,
          maiusculo: false,
          alinhamento: 'left',
          camadaZIndex: 20 + existing.length,
        };
        return {
          ...prev,
          caixasTextoExtra: [...existing, newBox],
        };
      });
      if (lado === 'front' && previewMode === 'back') {
        setPreviewMode('both');
      } else if (lado === 'back' && previewMode === 'front') {
        setPreviewMode('both');
      }
      setEditorTab('frente');
      setPlacingTextBoxId(null);
      setSelectedObject(`caixaTexto:${boxId}`);
      toast.success(
        `Caixa de texto adicionada (${lado === 'front' ? 'Frente' : 'Verso'}). Arraste ou clique em "Clicar na folha" para posicionar!`
      );
    },
    [previewMode, sheetH, sheetW]
  );

  const handlePlaceTextBoxAt = useCallback(
    (boxId: string, side: 'front' | 'back', relX: number, relY: number) => {
      setTemplate((prev) => ({
        ...prev,
        caixasTextoExtra: (prev.caixasTextoExtra || []).map((b) => {
          if (b.id !== boxId) return b;
          const w = b.larguraPx || 280;
          const nextX = Math.max(-40, Math.min(sheetW - 40, Math.round(relX - w / 2)));
          const nextY = Math.max(-20, Math.min(sheetH - 20, Math.round(relY - 12)));
          return {
            ...b,
            lado: side,
            x: nextX,
            y: nextY,
          };
        }),
      }));
      setPlacingTextBoxId(null);
      setSelectedObject(`caixaTexto:${boxId}`);
      toast.success(`Caixa posicionada (${side === 'front' ? 'Frente' : 'Verso'})!`);
    },
    [sheetH, sheetW]
  );

  const handleInsertCustomTextBoxAt = useCallback(
    (
      side: 'front' | 'back',
      relX: number,
      relY: number,
      preset?: Partial<CertificateCustomTextBox>
    ): string => {
      const boxId = `tb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const defaultWidth =
        preset?.larguraPx ?? Math.min(340, Math.max(220, Math.round(sheetW * 0.36)));
      const nextX = Math.max(-40, Math.min(sheetW - 40, Math.round(relX - defaultWidth / 2)));
      const nextY = Math.max(-20, Math.min(sheetH - 20, Math.round(relY - 12)));
      setTemplate((prev) => {
        const existing = prev.caixasTextoExtra || [];
        const newBox: CertificateCustomTextBox = {
          id: boxId,
          lado: side,
          texto: 'Novo texto',
          x: nextX,
          y: nextY,
          larguraPx: defaultWidth,
          fonte: side === 'back' ? prev.fonteVerso || 'sans' : prev.fonteCorpo || 'garamond',
          tamanhoFontePx: 16,
          entrelinha: 1.35,
          cor: '#0f172a',
          corFundo: 'transparent',
          mostrarBorda: false,
          corBorda: '#1e3a8a',
          negrito: false,
          italico: false,
          maiusculo: false,
          alinhamento: 'left',
          camadaZIndex: 20 + existing.length,
          ...preset,
        };
        return {
          ...prev,
          caixasTextoExtra: [...existing, newBox],
        };
      });
      setPlacingTextBoxId(null);
      setSelectedObject(`caixaTexto:${boxId}`);
      return boxId;
    },
    [sheetH, sheetW]
  );

  const handleInsertCustomImageBoxAt = useCallback(
    (
      side: 'front' | 'back',
      relX: number,
      relY: number,
      preset?: Partial<CertificateCustomImageBox>
    ): string => {
      const imgId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const tamanhoPx = preset?.tamanhoPx ?? 90;
      const nextX = Math.max(-40, Math.min(sheetW - 40, Math.round(relX - tamanhoPx / 2)));
      const nextY = Math.max(-40, Math.min(sheetH - 40, Math.round(relY - tamanhoPx / 2)));
      setTemplate((prev) => {
        const existing = prev.imagensExtra || [];
        const newImg: CertificateCustomImageBox = {
          id: imgId,
          lado: side,
          titulo: 'Imagem Extra',
          url: '/assets/aistudio/imagem_01_2da3aec8.png',
          x: nextX,
          y: nextY,
          tamanhoPx,
          larguraPct: 100,
          alturaPct: 100,
          opacidade: 1,
          camadaZIndex: 18 + existing.length,
          legenda: '',
          mostrarLegenda: false,
          ...preset,
        };
        return {
          ...prev,
          imagensExtra: [...existing, newImg],
        };
      });
      setPlacingTextBoxId(null);
      setSelectedObject(`imagemExtra:${imgId}`);
      return imgId;
    },
    [sheetH, sheetW]
  );

  const baseScale = Math.min(1, Math.max(0.28, autoFitWidth / sheetW));
  const effectiveScale = Math.min(1.15, Math.max(0.25, baseScale * (manualZoom / 100)));
  const fullscreenBaseScale =
    previewMode === 'both' && fullscreenLayout === 'sideBySide'
      ? Math.min(
          1.0,
          Math.max(
            0.28,
            Math.min((viewportSize.w - 88) / (sheetW * 2 + 24), (viewportSize.h - 170) / sheetH)
          )
        )
      : Math.min(
          1.25,
          Math.max(0.35, Math.min((viewportSize.w - 64) / sheetW, (viewportSize.h - 155) / sheetH))
        );
  const fullscreenEffectiveScale = Math.min(
    1.35,
    Math.max(0.25, fullscreenBaseScale * (fullscreenZoom / 100))
  );

  // Load saved templates and library assets together in a single request on mount
  const loadSavedTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    let localTemplates: SavedTemplateRecord[] = [];
    let localLibrary: CertificateLibraryAsset[] = [];

    try {
      const raw = localStorage.getItem(LOCAL_TEMPLATES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) localTemplates = parsed;
      }
    } catch {
      // ignore storage errors
    }

    try {
      const rawLib = localStorage.getItem(LOCAL_LIBRARY_KEY);
      if (rawLib) {
        const parsedLib = JSON.parse(rawLib);
        if (Array.isArray(parsedLib)) localLibrary = parsedLib;
      }
    } catch {
      // ignore storage errors
    }

    try {
      const res = await fetchWithAuth('/api/certificados?includeLibrary=1');
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          if (Array.isArray(json.templates) && json.templates.length > 0) {
            setSavedTemplates(json.templates);
            try {
              localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(json.templates));
            } catch {
              // ignore storage quota errors
            }
          } else {
            setSavedTemplates(localTemplates);
          }

          if (Array.isArray(json.assets)) {
            const mergedAssets = [...json.assets];
            const seen = new Set(mergedAssets.map((a: any) => `${a.category}:${a.url}`));
            localLibrary.forEach((loc) => {
              if (!seen.has(`${loc.category}:${loc.url}`)) {
                mergedAssets.push(loc);
              }
            });
            setCustomLibraryAssets(mergedAssets);
            try {
              localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify(mergedAssets));
            } catch {
              // ignore storage quota errors
            }
          } else {
            setCustomLibraryAssets(localLibrary);
          }

          setLoadingTemplates(false);
          setTemplatesHydrated(true);
          return;
        }
      }
    } catch {
      // fallback to local items
    }

    setSavedTemplates(localTemplates);
    setCustomLibraryAssets(localLibrary);
    setLoadingTemplates(false);
    setTemplatesHydrated(true);
  }, []);

  // Restore last worked certificate model, selected turma, student and UI preferences on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LAST_WORKSPACE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CertificateWorkspaceSnapshot>;
        if (parsed && parsed.template && typeof parsed.template === 'object') {
          restoredFromWorkspaceRef.current = true;
          const basePreset = createPresetTemplate(
            parsed.template.scope || 'formacao_marinheiros'
          );
          setTemplate({
            ...basePreset,
            ...parsed.template,
          });
          if (
            parsed.turmaScopeFilter === 'all' ||
            parsed.turmaScopeFilter === 'expedito' ||
            parsed.turmaScopeFilter === 'especial' ||
            parsed.turmaScopeFilter === 'formacao' ||
            parsed.turmaScopeFilter === 'ead' ||
            parsed.turmaScopeFilter === 'exterior'
          ) {
            setTurmaScopeFilter(parsed.turmaScopeFilter);
          }
          if (typeof parsed.selectedTurmaId === 'string') {
            setSelectedTurmaId(parsed.selectedTurmaId);
            if (parsed.selectedTurmaId) {
              restoredTurmaIdRef.current = parsed.selectedTurmaId;
            }
          }
          if (typeof parsed.selectedStudentId === 'string' && parsed.selectedStudentId) {
            preferredStudentIdRef.current = parsed.selectedStudentId;
          }
          if (typeof parsed.associateTurmaId === 'string') {
            setAssociateTurmaId(parsed.associateTurmaId);
          }
          if (
            parsed.editorTab === 'frente' ||
            parsed.editorTab === 'verso' ||
            parsed.editorTab === 'visual'
          ) {
            setEditorTab(parsed.editorTab);
          }
          if (
            parsed.previewMode === 'both' ||
            parsed.previewMode === 'front' ||
            parsed.previewMode === 'back'
          ) {
            setPreviewMode(parsed.previewMode);
          }
          if (typeof parsed.manualZoom === 'number' && parsed.manualZoom >= 60) {
            setManualZoom(parsed.manualZoom);
          }
          if (typeof parsed.customStudentRank === 'string') {
            setCustomStudentRank(parsed.customStudentRank);
          }
          if (typeof parsed.customStudentName === 'string') {
            setCustomStudentName(parsed.customStudentName);
          }
          if (
            parsed.customStudentGenero === 'masculino' ||
            parsed.customStudentGenero === 'feminino'
          ) {
            setCustomStudentGenero(parsed.customStudentGenero);
          }
          if (typeof parsed.customCourseName === 'string') {
            setCustomCourseName(parsed.customCourseName);
          }
          if (typeof parsed.useTurmaStudentGrades === 'boolean') {
            setUseTurmaStudentGrades(parsed.useTurmaStudentGrades);
          }
          if (typeof parsed.syncTurmaDatesOnAssociate === 'boolean') {
            setSyncTurmaDatesOnAssociate(parsed.syncTurmaDatesOnAssociate);
          }
        }
      }
    } catch {
      // ignore corrupted storage
    } finally {
      try {
        const rawHidden = localStorage.getItem(LOCAL_LIBRARY_HIDDEN_KEY);
        if (rawHidden) {
          const parsedHidden = JSON.parse(rawHidden);
          if (Array.isArray(parsedHidden)) {
            setHiddenLibraryAssetKeys(parsedHidden.filter((k) => typeof k === 'string'));
          }
        }
        const rawRenamed = localStorage.getItem(LOCAL_LIBRARY_RENAMED_KEY);
        if (rawRenamed) {
          const parsedRenamed = JSON.parse(rawRenamed);
          if (parsedRenamed && typeof parsedRenamed === 'object' && !Array.isArray(parsedRenamed)) {
            const cleanMap: Record<string, string> = {};
            Object.entries(parsedRenamed).forEach(([k, v]) => {
              if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
                cleanMap[k] = v.trim();
              }
            });
            setRenamedLibraryAssetNames(cleanMap);
          }
        }
      } catch {
        // ignore storage errors
      }
      setWorkspaceHydrated(true);
    }
  }, []);

  useEffect(() => {
    loadSavedTemplates();
  }, [loadSavedTemplates]);

  const allLibraryAssets = useMemo(() => {
    const hiddenSet = new Set(hiddenLibraryAssetKeys);
    const seenUrls = new Set<string>();
    const applyRename = (asset: CertificateLibraryAsset): CertificateLibraryAsset => {
      const override = renamedLibraryAssetNames[getAssetExclusionKey(asset)];
      return override && override.trim() ? { ...asset, name: override.trim() } : asset;
    };
    const visibleBuiltins = BUILTIN_CERTIFICATE_ASSETS.filter(
      (a) => !hiddenSet.has(getAssetExclusionKey(a))
    ).map(applyRename);
    visibleBuiltins.forEach((a) => seenUrls.add(a.url));
    const renamedCustom = customLibraryAssets.map(applyRename);
    renamedCustom.forEach((a) => seenUrls.add(a.url));
    const templateExtracted = extractTemplateAssetsForLibrary(savedTemplates, seenUrls)
      .filter((a) => !hiddenSet.has(getAssetExclusionKey(a)))
      .map(applyRename);
    return [...visibleBuiltins, ...renamedCustom, ...templateExtracted];
  }, [customLibraryAssets, savedTemplates, hiddenLibraryAssetKeys, renamedLibraryAssetNames]);

  // Continuously persist active model, selected turma, student and preferences so reopening restores exact state
  useEffect(() => {
    if (!workspaceHydrated) return;

    const snapshot: CertificateWorkspaceSnapshot = {
      template,
      turmaScopeFilter,
      selectedTurmaId,
      selectedStudentId,
      associateTurmaId,
      editorTab,
      previewMode,
      manualZoom,
      customStudentRank,
      customStudentName,
      customStudentGenero,
      customCourseName,
      useTurmaStudentGrades,
      syncTurmaDatesOnAssociate,
      updatedAt: new Date().toISOString(),
    };

    try {
      localStorage.setItem(LAST_WORKSPACE_KEY, JSON.stringify(snapshot));
    } catch {
      // Fallback if uploaded inline data URLs exceed localStorage quota: strip oversized data URLs (>250KB)
      try {
        const shrink = (url?: string) =>
          url && url.startsWith('data:') && url.length > 250_000 ? '' : url;
        const compactTemplate: CertificateTemplateConfig = {
          ...template,
          molduraFrenteUrl: shrink(template.molduraFrenteUrl),
          molduraVersoUrl: shrink(template.molduraVersoUrl),
          logoEsquerdaUrl: shrink(template.logoEsquerdaUrl) || '',
          logoCentroUrl: shrink(template.logoCentroUrl) || '',
          logoDireitaUrl: shrink(template.logoDireitaUrl) || '',
          logoEsquerdaVersoUrl: shrink(template.logoEsquerdaVersoUrl),
          logoCentroVersoUrl: shrink(template.logoCentroVersoUrl),
          logoDireitaVersoUrl: shrink(template.logoDireitaVersoUrl),
          marcaDaguaFrenteUrl: shrink(template.marcaDaguaFrenteUrl) || '',
          marcaDaguaVersoUrl: shrink(template.marcaDaguaVersoUrl) || '',
        };
        localStorage.setItem(
          LAST_WORKSPACE_KEY,
          JSON.stringify({ ...snapshot, template: compactTemplate })
        );
      } catch {
        // ignore storage quota errors
      }
    }
  }, [
    workspaceHydrated,
    template,
    turmaScopeFilter,
    selectedTurmaId,
    selectedStudentId,
    associateTurmaId,
    editorTab,
    previewMode,
    manualZoom,
    customStudentRank,
    customStudentName,
    customStudentGenero,
    customCourseName,
    useTurmaStudentGrades,
    syncTurmaDatesOnAssociate,
  ]);

  const isActiveTurma = useCallback((t: any): boolean => {
    const statusLower = String(t?.status || 'ativa').toLowerCase().trim();
    const isArquivada =
      Boolean(t?.arquivada) === true ||
      statusLower === 'arquivada' ||
      statusLower === 'arquivado';
    const isConcluida =
      statusLower === 'concluida' ||
      statusLower === 'concluída' ||
      statusLower === 'concluido' ||
      statusLower === 'concluído' ||
      statusLower === 'cancelada' ||
      statusLower === 'cancelado';
    const isPreInscrito =
      statusLower.includes('pré-inscrit') || statusLower.includes('pre-inscrit');
    return !isArquivada && !isConcluida && !isPreInscrito;
  }, []);

  const allActiveTurmas = useMemo(() => {
    return (turmas || []).filter((t: any) => isActiveTurma(t));
  }, [turmas, isActiveTurma]);

  // Filter strictly Active Turmas across all categories (Expedito, Especial, Carreira/Formação, EaD, Exterior)
  const filteredTurmas = useMemo(() => {
    if (turmaScopeFilter === 'all') {
      return allActiveTurmas;
    }

    const cursoById = new Map((cursos || []).map((c: any) => [c.id, c]));

    return allActiveTurmas.filter((t: any) => {
      const courseObj = (t.curso_id ? cursoById.get(t.curso_id) : null) || t.curso;
      const tCat = String(t.categoria || '').toLowerCase().trim();
      const cCat = String(courseObj?.categoria || '').toLowerCase().trim();
      const cName = String(courseObj?.nome || t.nome || '').toLowerCase();

      if (turmaScopeFilter === 'expedito') {
        return tCat === 'expedito' || cCat === 'expedito' || cName.includes('expedito');
      }

      if (turmaScopeFilter === 'especial') {
        return (
          tCat === 'especial' ||
          tCat === 'especiais' ||
          cCat === 'especial' ||
          cCat === 'especiais'
        );
      }

      if (turmaScopeFilter === 'formacao') {
        return (
          tCat === 'carreira' ||
          tCat === 'carreiras' ||
          cCat === 'carreira' ||
          cCat === 'carreiras' ||
          cName.includes('marinheiro') ||
          cName.includes('formação') ||
          cName.includes('formacao')
        );
      }

      if (turmaScopeFilter === 'ead') {
        return (
          tCat === 'ead' ||
          cCat === 'ead' ||
          tCat.includes('distância') ||
          tCat.includes('distancia') ||
          cCat.includes('distância') ||
          cCat.includes('distancia') ||
          cName.includes('ead')
        );
      }

      if (turmaScopeFilter === 'exterior') {
        return (
          t.internacional === true ||
          courseObj?.internacional === true ||
          tCat === 'exterior' ||
          cCat === 'exterior'
        );
      }

      return true;
    });
  }, [allActiveTurmas, cursos, turmaScopeFilter]);

  const getTurmaDisplayLabel = useCallback(
    (turmaId?: string | null) => {
      if (!turmaId) return '';
      const found = (turmas || []).find((t: any) => t.id === turmaId);
      if (!found) return '';
      return `${getCleanTurmaName(found.nome)}${found.curso?.nome ? ` — ${found.curso.nome}` : ''}${found.ano ? ` (${found.ano})` : ''}`;
    },
    [turmas]
  );

  const selectedTurmaObj = useMemo(
    () => (turmas || []).find((t: any) => t.id === selectedTurmaId) || null,
    [turmas, selectedTurmaId]
  );

  const selectedCourseObj = useMemo(() => {
    if (!selectedTurmaObj) return null;
    return (cursos || []).find((c: any) => c.id === selectedTurmaObj.curso_id) || selectedTurmaObj.curso || null;
  }, [cursos, selectedTurmaObj]);

  const turmaCourseDisciplines = useMemo(() => {
    if (!selectedTurmaObj?.curso_id) return [];
    return (disciplinas || [])
      .filter((d: any) => d.curso_id === selectedTurmaObj.curso_id && !d.deleted_at)
      .sort((a: any, b: any) => {
        const modDiff = (a.modulo_index || 1) - (b.modulo_index || 1);
        if (modDiff !== 0) return modDiff;
        return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
      });
  }, [disciplinas, selectedTurmaObj]);

  const courseTotalModules = useMemo(() => {
    const raw = selectedCourseObj?.qtd_modulos || selectedTurmaObj?.curso?.qtd_modulos || 4;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 20) : 4;
  }, [selectedCourseObj, selectedTurmaObj]);

  const turmaCourseDiscKey = useMemo(
    () =>
      turmaCourseDisciplines
        .map((d: any) => d.id)
        .filter(Boolean)
        .join(','),
    [turmaCourseDisciplines]
  );

  // Load materias_modulos topics for the selected course to resolve modulo_index when absent on disciplinas
  useEffect(() => {
    if (!turmaCourseDiscKey) {
      setTurmaCourseTopics((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let cancelled = false;
    const discIds = turmaCourseDiscKey.split(',').filter(Boolean);
    if (discIds.length === 0) return;

    supabase
      .from('materias_modulos')
      .select('id, disciplina_id, modulo_index, ordem')
      .in('disciplina_id', discIds)
      .is('deleted_at', null)
      .order('modulo_index', { ascending: true })
      .then(({ data }) => {
        if (!cancelled && data) {
          setTurmaCourseTopics(data);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [turmaCourseDiscKey]);

  const courseModuleStructureRows = useMemo(() => {
    if (!selectedTurmaObj) return null;
    return groupCourseDisciplinesByModule(
      turmaCourseDisciplines,
      [],
      turmaCourseTopics,
      courseTotalModules
    );
  }, [selectedTurmaObj, turmaCourseDisciplines, turmaCourseTopics, courseTotalModules]);

  const courseModuleSyncSignature = useMemo(() => {
    if (!courseModuleStructureRows) return '';
    return JSON.stringify(
      courseModuleStructureRows.map((r) => ({
        id: r.id,
        m: r.modulo ?? null,
        n: r.nome,
        ch: r.carga_horaria,
      }))
    );
  }, [courseModuleStructureRows]);

  // NOTE: Turma grades/disciplines for the live preview are computed non-destructively in buildStudentContext()
  // so selecting a turma to preview students never silently overwrites the open certificate template.

  // Build discipline/grade rows for any student in the selected turma faithfully matching Boletim Individual
  const buildStudentRowsFromGrades = useCallback(
    (studentId: string, gradesOverride?: any[]): CertificateDisciplineRow[] => {
      const studentGrades = gradesOverride ?? turmaGradesMap[studentId] ?? [];

      if (selectedTurmaObj || turmaCourseDisciplines.length > 0) {
        return groupCourseDisciplinesByModule(
          turmaCourseDisciplines,
          studentGrades,
          turmaCourseTopics,
          courseTotalModules
        );
      }

      const baseRows =
        template.disciplinas && template.disciplinas.length > 0
          ? template.disciplinas
          : Array.from({ length: courseTotalModules }, (_, idx) => ({
              id: `mod-${idx + 1}`,
              modulo: idx + 1,
              nome: `MÓDULO ${idx + 1}.`,
              carga_horaria: '—',
              nota: '-',
            }));

      return baseRows.map((row, idx) => {
        const modNum = extractModuleNumberFromRow(row) ?? idx + 1;
        const gradeVal = resolveBoletimDisciplineGrade(
          null,
          modNum,
          studentGrades,
          courseTotalModules
        );
        return {
          ...row,
          modulo: modNum,
          nota: formatCertificateGradePT(gradeVal),
        };
      });
    },
    [
      selectedTurmaObj,
      turmaCourseDisciplines,
      turmaGradesMap,
      turmaCourseTopics,
      courseTotalModules,
      template.disciplinas,
    ]
  );

  // Load students and grades when a turma is selected
  useEffect(() => {
    if (!selectedTurmaId) {
      setTurmaStudents((prev) => (prev.length === 0 ? prev : []));
      setTurmaGradesMap((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      setSelectedStudentId((prev) => (prev === '' ? prev : ''));
      setBatchSelectedIds((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    let cancelled = false;
    const loadTurmaData = async () => {
      setLoadingTurmaData(true);
      try {
        const [{ data: alunosData }, notasRes] = await Promise.all([
          supabase
            .from('alunos')
            .select('*')
            .eq('turma_id', selectedTurmaId)
            .is('deleted_at', null)
            .order('nome', { ascending: true }),
          fetchWithAuth(`/api/v1/notas?turmaId=${selectedTurmaId}`),
        ]);

        if (cancelled) return;

        const studentsList = alunosData || [];
        setTurmaStudents(studentsList);
        setBatchSelectedIds(studentsList.map((s: any) => s.id));
        const preferredId = preferredStudentIdRef.current;
        if (preferredId && studentsList.some((s: any) => s.id === preferredId)) {
          setSelectedStudentId(preferredId);
        } else if (studentsList.length > 0) {
          setSelectedStudentId(studentsList[0].id);
        } else {
          setSelectedStudentId('');
        }
        preferredStudentIdRef.current = null;

        let gradesArr: any[] = [];
        if (notasRes.ok) {
          gradesArr = await notasRes.json();
        }
        if (!gradesArr || gradesArr.length === 0) {
          const { data: rawNotas } = await supabase
            .from('notas')
            .select('*')
            .eq('turma_id', selectedTurmaId);
          gradesArr = rawNotas || [];
        }

        const grouped: Record<string, any[]> = {};
        for (const g of gradesArr || []) {
          if (!grouped[g.aluno_id]) grouped[g.aluno_id] = [];
          grouped[g.aluno_id].push(g);
        }
        setTurmaGradesMap(grouped);
      } catch (err) {
        console.error('Erro ao carregar alunos/notas da turma:', err);
        toast.error('Erro ao carregar alunos e notas da turma.');
      } finally {
        if (!cancelled) setLoadingTurmaData(false);
      }
    };

    loadTurmaData();
    return () => {
      cancelled = true;
    };
  }, [selectedTurmaId]);

  // Keep associateTurmaId pre-filled when selecting a turma at the top
  useEffect(() => {
    if (selectedTurmaId) {
      setAssociateTurmaId(selectedTurmaId);
    }
  }, [selectedTurmaId]);

  // If opening in a clean browser with no local workspace yet, auto-open the latest saved model once
  useEffect(() => {
    if (
      !workspaceHydrated ||
      restoredFromWorkspaceRef.current ||
      autoAppliedLatestServerRef.current ||
      userEditedCurrentSessionRef.current ||
      template.id ||
      loadingTemplates ||
      loadingTurmas ||
      savedTemplates.length === 0
    ) {
      return;
    }

    autoAppliedLatestServerRef.current = true;
    const latest = savedTemplates[0];
    if (!latest?.template_data) return;

    const linkedTurmaId = latest.turma_id || latest.template_data.turmaId || null;
    const activeTargetTurma = linkedTurmaId
      ? allActiveTurmas.find((t: any) => t.id === linkedTurmaId)
      : null;

    if (activeTargetTurma) {
      restoredTurmaIdRef.current = activeTargetTurma.id;
      setSelectedTurmaId(activeTargetTurma.id);
      setAssociateTurmaId(activeTargetTurma.id);
    }

    const basePreset = createPresetTemplate(
      latest.template_data.scope || 'formacao_marinheiros'
    );
    const loadedTemplate: CertificateTemplateConfig = {
      ...basePreset,
      ...latest.template_data,
      id: latest.id,
      turmaId: activeTargetTurma ? activeTargetTurma.id : linkedTurmaId,
    };
    lastSavedSignatureRef.current = getTemplateSaveSignature(loadedTemplate);
    initializedAutoSaveBaselineRef.current = true;
    setTemplate(loadedTemplate);
  }, [
    workspaceHydrated,
    loadingTemplates,
    loadingTurmas,
    savedTemplates,
    allActiveTurmas,
    template.id,
  ]);

  // Clear restored selectedTurmaId only if that turma no longer exists among active turmas
  useEffect(() => {
    if (!workspaceHydrated || !selectedTurmaId || (turmas || []).length === 0) return;
    const stillActive = allActiveTurmas.some((t: any) => t.id === selectedTurmaId);
    if (!stillActive) {
      setSelectedTurmaId('');
      restoredTurmaIdRef.current = null;
    }
  }, [workspaceHydrated, selectedTurmaId, turmas, allActiveTurmas]);

  // Keep preview course name in sync when switching turma — NEVER silently overwrite or switch the active template
  useEffect(() => {
    if (!selectedTurmaObj) return;
    if (restoredTurmaIdRef.current && selectedTurmaObj.id === restoredTurmaIdRef.current) {
      restoredTurmaIdRef.current = null;
    }
    const courseDisplay = selectedCourseObj?.nome || getCleanTurmaName(selectedTurmaObj.nome);
    const formattedCourseTitleCase = formatCourseTitleCasePT(courseDisplay);
    setCustomCourseName((prev) =>
      prev === formattedCourseTitleCase ? prev : formattedCourseTitleCase
    );
  }, [selectedTurmaObj, selectedCourseObj]);

  const activeSavedRecord = useMemo(
    () => (template.id ? savedTemplates.find((st) => st.id === template.id) || null : null),
    [savedTemplates, template.id]
  );

  const turmaLinkedSavedModel = useMemo(() => {
    if (!selectedTurmaId) return null;
    return (
      savedTemplates.find(
        (st) => (st.turma_id || st.template_data?.turmaId) === selectedTurmaId
      ) || null
    );
  }, [savedTemplates, selectedTurmaId]);

  const filteredSavedTemplates = useMemo(() => {
    const q = modelSearchQuery.trim().toLowerCase();
    return savedTemplates.filter((rec) => {
      const td = rec.template_data;
      const linkedTurmaId = rec.turma_id || td?.turmaId || null;
      const ori = td?.orientacao === 'portrait' ? 'portrait' : 'landscape';

      if (modelFilterMode === 'linked' && !linkedTurmaId) return false;
      if (modelFilterMode === 'general' && linkedTurmaId) return false;
      if (modelFilterMode === 'portrait' && ori !== 'portrait') return false;
      if (modelFilterMode === 'landscape' && ori !== 'landscape') return false;

      if (!q) return true;
      const linkedLabel = getTurmaDisplayLabel(linkedTurmaId).toLowerCase();
      const nomeModelo = String(td?.nomeModelo || '').toLowerCase();
      const titulo = String(td?.titulo || '').toLowerCase();
      const versoTitulo = String(td?.versoTituloCurso || '').toLowerCase();
      return (
        nomeModelo.includes(q) ||
        titulo.includes(q) ||
        versoTitulo.includes(q) ||
        linkedLabel.includes(q)
      );
    });
  }, [savedTemplates, modelSearchQuery, modelFilterMode, getTurmaDisplayLabel]);

  const handleLoadSavedTemplateRecord = useCallback(
    (rec: SavedTemplateRecord, options?: { syncPreviewTurma?: boolean; closeModal?: boolean }) => {
      const td = rec.template_data;
      if (!td) return;
      const linkedTurmaId = rec.turma_id || td.turmaId || null;
      const basePreset = createPresetTemplate(td.scope || 'formacao_marinheiros');
      const loaded: CertificateTemplateConfig = {
        ...basePreset,
        ...td,
        id: rec.id,
        turmaId: linkedTurmaId,
      };
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      lastSavedSignatureRef.current = getTemplateSaveSignature(loaded);
      initializedAutoSaveBaselineRef.current = true;
      userEditedCurrentSessionRef.current = true;

      if (options?.syncPreviewTurma && linkedTurmaId) {
        const isStillActive = allActiveTurmas.some((t: any) => t.id === linkedTurmaId);
        if (isStillActive) {
          skipNextTurmaAutoLoadRef.current = true;
          setSelectedTurmaId(linkedTurmaId);
          setAssociateTurmaId(linkedTurmaId);
        }
      }

      setTemplate(loaded);
      setSelectedObject(null);
      if (options?.closeModal) {
        setEditorTab('frente');
      }
      toast.success(`Modelo "${td.nomeModelo || 'Certificado'}" carregado!`);
    },
    [allActiveTurmas]
  );

  const filteredTurmaStudents = useMemo(() => {
    if (!studentSearch.trim()) return turmaStudents;
    const q = studentSearch.trim().toLowerCase();
    return turmaStudents.filter(
      (s: any) =>
        String(s.nome || '').toLowerCase().includes(q) ||
        String(s.posto_graduacao || '').toLowerCase().includes(q) ||
        String(s.nome_guerra || '').toLowerCase().includes(q) ||
        String(s.matricula || '').toLowerCase().includes(q)
    );
  }, [turmaStudents, studentSearch]);

  const buildStudentContext = useCallback(
    (alunoObj: any | null): CertificateStudentContext => {
      if (!alunoObj) {
        const formattedRank = formatNameTitleCasePT(customStudentRank);
        const formattedName = formatNameTitleCasePT(customStudentName);
        const display = `${formattedRank} ${formattedName}`.trim();
        return {
          nomeCompleto: formattedName,
          postoGraduacao: formattedRank,
          nomeExibicao: display,
          genero: customStudentGenero,
          cursoNome: formatCourseTitleCasePT(
            selectedCourseObj?.nome ||
              customCourseName ||
              'Curso de Formação de Marinheiros'
          ),
          turmaNome: selectedTurmaObj ? getCleanTurmaName(selectedTurmaObj.nome) : '',
          dataInicioExtenso: template.textoPeriodoInicio,
          dataFimExtenso: template.textoPeriodoFim,
          mediaFinalNumero: null,
          disciplinas:
            useTurmaStudentGrades &&
            courseModuleStructureRows &&
            courseModuleStructureRows.length > 0
              ? courseModuleStructureRows
              : template.disciplinas,
        };
      }

      const rank = formatNameTitleCasePT(String(alunoObj.posto_graduacao || '').trim());
      const fullName = formatNameTitleCasePT(String(alunoObj.nome || '').trim());
      const display = rank ? `${rank} ${fullName}` : fullName;

      const studentRows = useTurmaStudentGrades
        ? alunoObj?.id
          ? buildStudentRowsFromGrades(alunoObj.id)
          : courseModuleStructureRows && courseModuleStructureRows.length > 0
            ? courseModuleStructureRows
            : template.disciplinas
        : template.disciplinas;

      const customBodyText =
        alunoObj?.id &&
        template.textoCorpoPorAluno &&
        Object.prototype.hasOwnProperty.call(template.textoCorpoPorAluno, alunoObj.id)
          ? template.textoCorpoPorAluno[alunoObj.id]
          : undefined;

      return {
        id: alunoObj.id,
        nomeCompleto: fullName,
        postoGraduacao: rank,
        nomeExibicao: display,
        genero: alunoObj.genero || 'masculino',
        cursoNome: formatCourseTitleCasePT(
          selectedCourseObj?.nome ||
            customCourseName ||
            'Curso de Formação de Marinheiros'
        ),
        turmaNome: selectedTurmaObj ? getCleanTurmaName(selectedTurmaObj.nome) : '',
        dataInicioExtenso: template.textoPeriodoInicio,
        dataFimExtenso: template.textoPeriodoFim,
        mediaFinalNumero: null,
        disciplinas: studentRows,
        textoCorpoPersonalizado: customBodyText,
      };
    },
    [
      customStudentRank,
      customStudentName,
      customStudentGenero,
      customCourseName,
      selectedTurmaObj,
      selectedCourseObj,
      template.textoPeriodoInicio,
      template.textoPeriodoFim,
      template.disciplinas,
      template.textoCorpoPorAluno,
      useTurmaStudentGrades,
      buildStudentRowsFromGrades,
      courseModuleStructureRows,
    ]
  );

  const selectedStudentObj = useMemo(
    () => turmaStudents.find((s: any) => s.id === selectedStudentId) || null,
    [turmaStudents, selectedStudentId]
  );

  const activeStudentContext = useMemo(
    () => buildStudentContext(selectedStudentObj),
    [buildStudentContext, selectedStudentObj]
  );

  const hasCustomBodyForStudent = useCallback(
    (studentId?: string | null) =>
      Boolean(
        studentId &&
          template.textoCorpoPorAluno &&
          Object.prototype.hasOwnProperty.call(template.textoCorpoPorAluno, studentId)
      ),
    [template.textoCorpoPorAluno]
  );

  const isEditingIndividualBody = Boolean(
    selectedStudentObj?.id && hasCustomBodyForStudent(selectedStudentObj.id)
  );

  const activeBodyTextValue =
    isEditingIndividualBody && selectedStudentObj?.id
      ? (template.textoCorpoPorAluno?.[selectedStudentObj.id] ?? '')
      : template.textoCorpo;

  const customBodyStudentsCount = useMemo(() => {
    if (!template.textoCorpoPorAluno) return 0;
    if (turmaStudents.length > 0) {
      const validIds = new Set(turmaStudents.map((s: any) => s.id));
      return Object.keys(template.textoCorpoPorAluno).filter((id) => validIds.has(id)).length;
    }
    return Object.keys(template.textoCorpoPorAluno).length;
  }, [template.textoCorpoPorAluno, turmaStudents]);

  const updateActiveBodyText = useCallback(
    (updater: string | ((current: string) => string)) => {
      setTemplate((prev) => {
        const studentId = selectedStudentObj?.id;
        const hasCustom =
          Boolean(studentId) &&
          Boolean(prev.textoCorpoPorAluno) &&
          Object.prototype.hasOwnProperty.call(prev.textoCorpoPorAluno, studentId as string);

        if (hasCustom && studentId) {
          const current = prev.textoCorpoPorAluno?.[studentId] ?? '';
          const nextValue = typeof updater === 'function' ? updater(current) : updater;
          return {
            ...prev,
            textoCorpoPorAluno: {
              ...(prev.textoCorpoPorAluno || {}),
              [studentId]: nextValue,
            },
          };
        }

        const current = prev.textoCorpo || '';
        const nextValue = typeof updater === 'function' ? updater(current) : updater;
        return {
          ...prev,
          textoCorpo: nextValue,
        };
      });
    },
    [selectedStudentObj?.id]
  );

  const handleEnableIndividualBody = useCallback(() => {
    if (!selectedStudentObj?.id) return;
    const studentId = selectedStudentObj.id;
    setTemplate((prev) => {
      if (
        prev.textoCorpoPorAluno &&
        Object.prototype.hasOwnProperty.call(prev.textoCorpoPorAluno, studentId)
      ) {
        return prev;
      }
      return {
        ...prev,
        textoCorpoPorAluno: {
          ...(prev.textoCorpoPorAluno || {}),
          [studentId]: prev.textoCorpo || '',
        },
      };
    });
    requestAnimationFrame(() => {
      bodyTextareaRef.current?.focus();
    });
  }, [selectedStudentObj?.id]);

  const handleRestoreDefaultBodyForStudent = useCallback(() => {
    if (!selectedStudentObj?.id) return;
    const studentId = selectedStudentObj.id;
    setTemplate((prev) => {
      if (!prev.textoCorpoPorAluno || !Object.prototype.hasOwnProperty.call(prev.textoCorpoPorAluno, studentId)) {
        return prev;
      }
      const nextMap = { ...prev.textoCorpoPorAluno };
      delete nextMap[studentId];
      return {
        ...prev,
        textoCorpoPorAluno: nextMap,
      };
    });
    toast.success('Texto padrão da turma restaurado para este aluno.');
  }, [selectedStudentObj?.id]);

  // Sync template.disciplinas and refresh fresh Boletim grades from current student/turma
  const handleSyncDisciplinesFromTurma = async () => {
    if (!selectedTurmaObj) {
      toast.info('Selecione uma turma primeiro para sincronizar disciplinas e notas.');
      return;
    }

    let freshGrouped = turmaGradesMap;
    try {
      const notasRes = await fetchWithAuth(`/api/v1/notas?turmaId=${selectedTurmaObj.id}`);
      let gradesArr: any[] = [];
      if (notasRes.ok) {
        gradesArr = await notasRes.json();
      }
      if (!gradesArr || gradesArr.length === 0) {
        const { data: rawNotas } = await supabase
          .from('notas')
          .select('*')
          .eq('turma_id', selectedTurmaObj.id);
        gradesArr = rawNotas || [];
      }
      const grouped: Record<string, any[]> = {};
      for (const g of gradesArr || []) {
        if (!grouped[g.aluno_id]) grouped[g.aluno_id] = [];
        grouped[g.aluno_id].push(g);
      }
      freshGrouped = grouped;
      setTurmaGradesMap(grouped);
    } catch {
      // keep existing cached grades on transient network error
    }

    const freshStudentGrades = selectedStudentObj ? freshGrouped[selectedStudentObj.id] || [] : [];
    const rows = selectedStudentObj
      ? buildStudentRowsFromGrades(selectedStudentObj.id, freshStudentGrades)
      : groupCourseDisciplinesByModule(
          turmaCourseDisciplines,
          [],
          turmaCourseTopics,
          courseTotalModules
        );

    setTemplate((prev) => ({
      ...prev,
      agruparPorModulos: true,
      disciplinas: rows.length > 0 ? rows : prev.disciplinas,
    }));
    toast.success('Módulos, disciplinas, cargas horárias e notas do Boletim sincronizados!');
  };

  // Discipline row actions
  const handleAddDisciplineRow = () => {
    setTemplate((prev) => {
      const nextMod = prev.disciplinas.length + 1;
      return {
        ...prev,
        disciplinas: [
          ...prev.disciplinas,
          {
            id: `custom-${Date.now()}`,
            modulo: nextMod,
            nome: `MÓDULO ${nextMod} - NOVA DISCIPLINA.`,
            carga_horaria: '20h',
            nota: '18.0',
          },
        ],
      };
    });
  };

  const handleUpdateDisciplineRow = (
    idx: number,
    field: keyof CertificateDisciplineRow,
    val: string | number | null
  ) => {
    setTemplate((prev) => ({
      ...prev,
      disciplinas: prev.disciplinas.map((r, i) => (i === idx ? { ...r, [field]: val } : r)),
    }));
  };

  const handleConsolidateTemplateRowsByModule = () => {
    setTemplate((prev) => ({
      ...prev,
      agruparPorModulos: true,
      disciplinas: groupCertificateRowsByModule(prev.disciplinas),
    }));
    toast.success('Disciplinas consolidadas por módulo no editor!');
  };

  const handleRemoveDisciplineRow = (idx: number) => {
    setTemplate((prev) => ({
      ...prev,
      disciplinas: prev.disciplinas.filter((_, i) => i !== idx),
    }));
  };

  const handleMoveDisciplineRow = (idx: number, dir: -1 | 1) => {
    setTemplate((prev) => {
      const next = [...prev.disciplinas];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, disciplinas: next };
    });
  };

  const handleManualEditBackDisciplines = useCallback(
    (nextRows: CertificateDisciplineRow[]) => {
      setUseTurmaStudentGrades(false);
      setTemplate((prev) => ({
        ...prev,
        agruparPorModulos: false,
        disciplinas: nextRows,
      }));
    },
    []
  );

  // Image file upload helper
  const handleImageUpload = (
    field:
      | 'molduraFrenteUrl'
      | 'molduraVersoUrl'
      | 'logoEsquerdaUrl'
      | 'logoCentroUrl'
      | 'logoDireitaUrl'
      | 'logoEsquerdaVersoUrl'
      | 'logoCentroVersoUrl'
      | 'logoDireitaVersoUrl'
      | 'marcaDaguaFrenteUrl'
      | 'marcaDaguaVersoUrl',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = String(ev.target?.result || '');
      if (dataUrl) {
        const finalUrl =
          field === 'molduraFrenteUrl' || field === 'molduraVersoUrl'
            ? await makeFrameCenterTransparent(dataUrl)
            : dataUrl;
        setTemplate((prev) => ({
          ...prev,
          [field]: finalUrl,
          ...(field === 'molduraFrenteUrl'
            ? { estiloMolduraFrente: 'original', usarMolduraOriginal: true }
            : {}),
          ...(field === 'molduraVersoUrl' ? { estiloMolduraVerso: 'original' } : {}),
          ...(field === 'logoEsquerdaUrl' ? { mostrarLogoEsquerda: true } : {}),
          ...(field === 'logoCentroUrl' ? { mostrarLogoCentro: true } : {}),
          ...(field === 'logoDireitaUrl'
            ? { mostrarLogoDireita: true, mostrarLegendaLogoDireita: false }
            : {}),
          ...(field === 'logoEsquerdaVersoUrl' ? { mostrarLogoEsquerdaVerso: true } : {}),
          ...(field === 'logoCentroVersoUrl' ? { mostrarLogoCentroVerso: true } : {}),
          ...(field === 'logoDireitaVersoUrl'
            ? {
                mostrarLogoDireitaVerso: true,
                usarBrasaoPadraoDireitaVerso: false,
                mostrarLegendaLogoDireitaVerso: false,
              }
            : {}),
        }));
        toast.success(
          field === 'molduraFrenteUrl' || field === 'molduraVersoUrl'
            ? 'Moldura aplicada com centro transparente para exibir a marca d\'água!'
            : 'Imagem aplicada ao modelo do certificado!'
        );
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const persistLocalLibrary = useCallback((items: CertificateLibraryAsset[]) => {
    try {
      localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify(items));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const persistHiddenLibraryKeys = useCallback((keys: string[]) => {
    try {
      localStorage.setItem(LOCAL_LIBRARY_HIDDEN_KEY, JSON.stringify(keys));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const persistRenamedLibraryNames = useCallback((map: Record<string, string>) => {
    try {
      localStorage.setItem(LOCAL_LIBRARY_RENAMED_KEY, JSON.stringify(map));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const handleSaveAssetRecord = useCallback(
    async (assetPayload: Omit<CertificateLibraryAsset, 'id' | 'source'>) => {
      const localRecord: CertificateLibraryAsset = {
        ...assetPayload,
        id: `local-asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        source: 'custom',
        createdAt: new Date().toISOString(),
      };

      let savedRecord = localRecord;
      try {
        const res = await fetchWithAuth('/api/certificados', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            isAssetLibrary: true,
            asset_data: {
              ...assetPayload,
              source: 'custom',
            },
          }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.success && json?.data) {
            savedRecord = {
              ...localRecord,
              ...json.data,
              source: 'custom',
            };
          }
        }
      } catch {
        // keep local record fallback
      }

      const exclusionKey = getAssetExclusionKey(savedRecord);
      setHiddenLibraryAssetKeys((prev) => {
        if (!prev.includes(exclusionKey)) return prev;
        const next = prev.filter((k) => k !== exclusionKey);
        persistHiddenLibraryKeys(next);
        return next;
      });

      setCustomLibraryAssets((prev) => {
        const next = [savedRecord, ...prev];
        persistLocalLibrary(next);
        return next;
      });

      return savedRecord;
    },
    [persistHiddenLibraryKeys, persistLocalLibrary]
  );

  const handleUploadToLibrary = useCallback(
    async (category: CertificateAssetCategory, files: FileList | null, customName?: string) => {
      if (!canEdit) {
        toast.error('Usuário com acesso somente leitura.');
        return;
      }
      if (!files || files.length === 0) return;

      const fileArray = Array.from(files);
      let addedCount = 0;

      for (let i = 0; i < fileArray.length; i++) {
        const file = fileArray[i];
        try {
          const finalUrl = await prepareUploadedAssetDataUrl(file, category);
          if (!finalUrl) continue;

          const baseFileName = file.name.replace(/\.[^/.]+$/, '');
          const resolvedName =
            customName && fileArray.length === 1
              ? customName
              : customName && fileArray.length > 1
                ? `${customName} (${i + 1})`
                : baseFileName || 'Recurso Importado';

          await handleSaveAssetRecord({
            name: resolvedName,
            category,
            url: finalUrl,
            subtitle:
              category === 'moldura'
                ? 'Moldura adicionada (centro transparente)'
                : category === 'marca_dagua'
                  ? "Marca d'água personalizada"
                  : 'Brasão personalizado',
            ...(category === 'moldura' ? { frameStyle: 'original' as const } : {}),
          });
          addedCount += 1;
        } catch {
          toast.error(`Falha ao processar o arquivo "${file.name}".`);
        }
      }

      if (addedCount > 0) {
        toast.success(
          addedCount === 1
            ? 'Recurso adicionado à biblioteca!'
            : `${addedCount} recursos adicionados à biblioteca!`
        );
      }
    },
    [canEdit, handleSaveAssetRecord]
  );

  const handleSaveCurrentAssetToLibrary = useCallback(
    async (category: CertificateAssetCategory, url: string, suggestedName: string) => {
      if (!canEdit) {
        toast.error('Usuário com acesso somente leitura.');
        return;
      }
      if (!url) return;
      if (allLibraryAssets.some((a) => a.category === category && a.url === url)) {
        toast.info('Este recurso já está salvo na biblioteca.');
        return;
      }
      await handleSaveAssetRecord({
        name: suggestedName,
        category,
        url,
        subtitle: 'Salvo a partir do modelo atual',
        ...(category === 'moldura' ? { frameStyle: 'original' as const } : {}),
      });
      toast.success('Recurso salvo na biblioteca!');
    },
    [allLibraryAssets, canEdit, handleSaveAssetRecord]
  );

  const handleDeleteLibraryAsset = useCallback(
    async (asset: CertificateLibraryAsset) => {
      if (!canEdit) {
        toast.error('Usuário com acesso somente leitura.');
        return;
      }

      if (asset.source === 'custom') {
        try {
          await fetchWithAuth(`/api/certificados?id=${encodeURIComponent(asset.id)}`, {
            method: 'DELETE',
          });
        } catch {
          // continue removing from local state
        }
        setCustomLibraryAssets((prev) => {
          const next = prev.filter((a) => a.id !== asset.id);
          persistLocalLibrary(next);
          return next;
        });
      } else {
        const key = getAssetExclusionKey(asset);
        setHiddenLibraryAssetKeys((prev) => {
          if (prev.includes(key)) return prev;
          const next = [...prev, key];
          persistHiddenLibraryKeys(next);
          return next;
        });
      }

      toast.success(`"${asset.name}" excluído da biblioteca.`);
    },
    [canEdit, persistHiddenLibraryKeys, persistLocalLibrary]
  );

  const handleRestoreDefaultLibraryAssets = useCallback(() => {
    if (!canEdit) return;
    setHiddenLibraryAssetKeys([]);
    persistHiddenLibraryKeys([]);
    toast.success('Recursos padrão e de modelos restaurados na biblioteca.');
  }, [canEdit, persistHiddenLibraryKeys]);

  const handleRenameLibraryAsset = useCallback(
    async (asset: CertificateLibraryAsset, newName: string) => {
      if (!canEdit) {
        toast.error('Usuário com acesso somente leitura.');
        return;
      }
      const trimmed = newName.trim();
      if (!trimmed || trimmed === asset.name) return;

      const key = getAssetExclusionKey(asset);
      setRenamedLibraryAssetNames((prev) => {
        const next = { ...prev, [key]: trimmed };
        persistRenamedLibraryNames(next);
        return next;
      });

      if (asset.source === 'custom') {
        const updatedAsset: CertificateLibraryAsset = { ...asset, name: trimmed };
        setCustomLibraryAssets((prev) => {
          const next = prev.map((a) => (a.id === asset.id ? updatedAsset : a));
          persistLocalLibrary(next);
          return next;
        });

        try {
          await fetchWithAuth('/api/certificados', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: asset.id,
              isAssetLibrary: true,
              asset_data: {
                name: trimmed,
                category: asset.category,
                url: asset.url,
                subtitle: asset.subtitle,
                source: 'custom',
                ...(asset.frameStyle ? { frameStyle: asset.frameStyle } : {}),
                ...(asset.defaultBorderColor ? { defaultBorderColor: asset.defaultBorderColor } : {}),
                ...(asset.defaultCaption ? { defaultCaption: asset.defaultCaption } : {}),
              },
            }),
          });
        } catch {
          // local rename already applied
        }
      }

      toast.success(`Recurso renomeado para "${trimmed}".`);
    },
    [canEdit, persistLocalLibrary, persistRenamedLibraryNames]
  );

  const handleDownloadLibraryAsset = useCallback(async (asset: CertificateLibraryAsset) => {
    try {
      await downloadCertificateAsset(asset);
      toast.success(`Download de "${asset.name}" iniciado!`);
    } catch {
      toast.error('Não foi possível baixar o recurso selecionado.');
    }
  }, []);

  const handleApplyLibraryAssetToTarget = useCallback(
    (asset: CertificateLibraryAsset, target: CertificateAssetTarget) => {
      if (!canEdit) {
        toast.error('Usuário com acesso somente leitura.');
        return;
      }

      setTemplate((prev) => {
        if (target === 'brasaoEsquerdo') {
          return {
            ...prev,
            logoEsquerdaUrl: asset.url,
            mostrarLogoEsquerda: true,
          };
        }
        if (target === 'brasaoCentro') {
          return {
            ...prev,
            logoCentroUrl: asset.url,
            mostrarLogoCentro: true,
          };
        }
        if (target === 'brasaoDireito') {
          if (asset.isDefaultMarinhaCrest) {
            return {
              ...prev,
              logoDireitaUrl: '',
              usarBrasaoPadraoDireita: true,
              mostrarLogoDireita: true,
            };
          }
          return {
            ...prev,
            logoDireitaUrl: asset.url,
            usarBrasaoPadraoDireita: false,
            mostrarLogoDireita: true,
          };
        }
        if (target === 'brasaoEsquerdoVerso') {
          return {
            ...prev,
            logoEsquerdaVersoUrl: asset.url,
            mostrarLogoEsquerdaVerso: true,
          };
        }
        if (target === 'brasaoCentroVerso') {
          return {
            ...prev,
            logoCentroVersoUrl: asset.url,
            mostrarLogoCentroVerso: true,
          };
        }
        if (target === 'brasaoDireitoVerso') {
          if (asset.isDefaultMarinhaCrest) {
            return {
              ...prev,
              logoDireitaVersoUrl: '',
              usarBrasaoPadraoDireitaVerso: true,
              mostrarLogoDireitaVerso: true,
            };
          }
          return {
            ...prev,
            logoDireitaVersoUrl: asset.url,
            usarBrasaoPadraoDireitaVerso: false,
            mostrarLogoDireitaVerso: true,
          };
        }
        if (target === 'marcaDaguaFrente') {
          return {
            ...prev,
            marcaDaguaFrenteUrl: asset.url,
            mostrarMarcaDaguaFrente: true,
          };
        }
        if (target === 'marcaDaguaVerso') {
          return {
            ...prev,
            marcaDaguaVersoUrl: asset.url,
            mostrarMarcaDaguaVerso: true,
          };
        }
        if (target === 'marcaDaguaAmbas') {
          return {
            ...prev,
            marcaDaguaFrenteUrl: asset.url,
            marcaDaguaVersoUrl: asset.url,
            mostrarMarcaDaguaFrente: true,
            mostrarMarcaDaguaVerso: true,
          };
        }
        if (target === 'molduraFrente') {
          if (asset.frameStyle === 'vetorial' || asset.frameStyle === 'simples') {
            return {
              ...prev,
              estiloMolduraFrente: asset.frameStyle,
              usarMolduraOriginal: false,
              corBordaFrente: prev.corBordaFrente || asset.defaultBorderColor || '#071b3b',
            };
          }
          return {
            ...prev,
            estiloMolduraFrente: 'original',
            usarMolduraOriginal: true,
            molduraFrenteUrl: asset.url,
          };
        }
        if (target === 'molduraVerso') {
          if (asset.frameStyle === 'vetorial' || asset.frameStyle === 'simples') {
            return {
              ...prev,
              estiloMolduraVerso: asset.frameStyle,
              corBordaVerso: prev.corBordaVerso || asset.defaultBorderColor || '#071b3b',
            };
          }
          return {
            ...prev,
            estiloMolduraVerso: 'original',
            molduraVersoUrl: asset.url,
          };
        }
        return prev;
      });

      toast.success(`"${asset.name}" aplicado preservando as propriedades do modelo!`);
    },
    [canEdit]
  );

  // Persist template cleanly (used by debounced auto-save and manual save triggers)
  const persistTemplateRecord = useCallback(
    async (
      targetTemplate: CertificateTemplateConfig,
      options?: { silent?: boolean; forceNew?: boolean }
    ) => {
      if (!canEdit) {
        if (!options?.silent) {
          toast.error('Usuário com acesso somente leitura.');
        }
        return;
      }

      if (autoSaveInFlightRef.current) {
        autoSaveQueuedTemplateRef.current = targetTemplate;
        return;
      }

      autoSaveInFlightRef.current = true;
      setSavingTemplate(true);
      const targetSignature = getTemplateSaveSignature(targetTemplate);

      try {
        const currentTurmas = turmasRef.current;
        // Preserve explicit turmaId on the model (never silently bind to preview turma)
        const targetTurmaId = targetTemplate.turmaId ?? null;
        const targetTurmaForCourse = targetTurmaId
          ? currentTurmas.find((t: any) => t.id === targetTurmaId)
          : null;

        // Only update the exact model ID being edited; never hijack another saved model's ID
        const safeId = options?.forceNew
          ? undefined
          : targetTemplate.id && !String(targetTemplate.id).startsWith('preset_')
            ? targetTemplate.id
            : undefined;

        const resolvedModelName =
          (targetTemplate.nomeModelo || '').trim() ||
          `Modelo de Certificado (${targetTemplate.orientacao === 'portrait' ? 'Retrato' : 'Paisagem'})`;

        const payloadToSave: CertificateTemplateConfig = {
          ...targetTemplate,
          id: safeId,
          nomeModelo: resolvedModelName,
          turmaId: targetTurmaId,
          cursoId: targetTurmaForCourse?.curso_id || targetTemplate.cursoId || null,
        };

        const res = await fetchWithAuth('/api/certificados', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: safeId,
            turma_id: payloadToSave.turmaId,
            curso_id: payloadToSave.cursoId,
            template_data: payloadToSave,
          }),
        });

        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'Erro ao salvar modelo.');
        }

        const savedId = json.data?.id || safeId || `local-${Date.now()}`;
        const finalSavedPayload: CertificateTemplateConfig = {
          ...payloadToSave,
          id: savedId,
        };
        const record: SavedTemplateRecord = {
          id: savedId,
          turma_id: payloadToSave.turmaId,
          curso_id: payloadToSave.cursoId,
          template_data: finalSavedPayload,
          created_at: json.data?.created_at || new Date().toISOString(),
          data_emissao: json.data?.data_emissao || new Date().toISOString(),
        };

        lastSavedSignatureRef.current = getTemplateSaveSignature(finalSavedPayload);

        setTemplate((prev) => {
          if (
            prev.id === savedId &&
            prev.nomeModelo === resolvedModelName &&
            prev.turmaId === payloadToSave.turmaId &&
            prev.cursoId === payloadToSave.cursoId
          ) {
            return prev;
          }
          return {
            ...prev,
            id: savedId,
            nomeModelo: resolvedModelName,
            turmaId: payloadToSave.turmaId,
            cursoId: payloadToSave.cursoId,
          };
        });

        setSavedTemplates((prev) => {
          // Never remove unrelated saved models that share a turmaId
          const filtered = prev.filter((item) => item.id !== savedId);
          const updated = [record, ...filtered];
          try {
            localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(updated));
          } catch {
            // ignore storage quota errors on large images
          }
          return updated;
        });

        setLastAutoSavedAt(
          new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          })
        );

        if (!options?.silent) {
          toast.success(`Modelo "${resolvedModelName}" salvo em Modelos Salvos!`);
        }
      } catch (err: any) {
        console.error('Erro ao salvar certificado:', err);
        const now = Date.now();
        if (!options?.silent || now - lastAutoSaveErrorAtRef.current > 30_000) {
          lastAutoSaveErrorAtRef.current = now;
          toast.error(err?.message || 'Erro ao salvar modelo automaticamente.');
        }
      } finally {
        autoSaveInFlightRef.current = false;
        setSavingTemplate(false);

        const queued = autoSaveQueuedTemplateRef.current;
        autoSaveQueuedTemplateRef.current = null;
        if (queued && getTemplateSaveSignature(queued) !== lastSavedSignatureRef.current) {
          void persistTemplateRecord(queued, { silent: true });
        }
      }
    },
    [canEdit]
  );

  // Explicit Save button handler: persists current model immediately and confirms to the user
  const handleSaveActiveModelNow = async () => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    userEditedCurrentSessionRef.current = true;
    await persistTemplateRecord(template, { silent: false });
  };

  // Rename any saved model (or active model) cleanly
  const handleRenameSavedModel = async (recId: string, nextRawName: string) => {
    const trimmed = nextRawName.trim();
    if (!trimmed) {
      toast.error('Informe um nome válido para o modelo.');
      return;
    }

    const targetRec = savedTemplates.find((r) => r.id === recId);
    if (!targetRec) {
      if (template.id === recId || !template.id) {
        const updatedTpl = { ...template, nomeModelo: trimmed };
        setTemplate(updatedTpl);
        if (canEdit) {
          await persistTemplateRecord(updatedTpl, { silent: false });
        }
      }
      setRenamingModelId(null);
      setEditingActiveModelName(false);
      return;
    }

    const updatedData: CertificateTemplateConfig = {
      ...targetRec.template_data,
      id: targetRec.id,
      nomeModelo: trimmed,
    };

    if (template.id === recId) {
      setTemplate((prev) => ({ ...prev, nomeModelo: trimmed }));
    }

    if (canEdit) {
      try {
        await fetchWithAuth('/api/certificados', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: targetRec.id,
            turma_id: targetRec.turma_id ?? updatedData.turmaId ?? null,
            curso_id: targetRec.curso_id ?? updatedData.cursoId ?? null,
            template_data: updatedData,
          }),
        });
      } catch {
        // local state update still proceeds
      }
    }

    setSavedTemplates((prev) => {
      const updated = prev.map((item) =>
        item.id === recId
          ? {
              ...item,
              template_data: updatedData,
              data_emissao: new Date().toISOString(),
            }
          : item
      );
      try {
        localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(updated));
      } catch {
        // ignore quota errors
      }
      return updated;
    });

    if (template.id === recId) {
      lastSavedSignatureRef.current = getTemplateSaveSignature(updatedData);
    }

    setRenamingModelId(null);
    setRenamingModelValue('');
    setEditingActiveModelName(false);
    toast.success(`Modelo renomeado para "${trimmed}"!`);
  };

  // Duplicate a saved model without replacing the original
  const handleDuplicateSavedModel = async (rec: SavedTemplateRecord) => {
    const td = rec.template_data;
    if (!td) return;
    const baseName = (td.nomeModelo || 'Modelo de Certificado').trim();
    const copyName = `${baseName} (Cópia)`;
    const cloned: CertificateTemplateConfig = {
      ...td,
      disciplinas: (td.disciplinas || []).map((d) => ({ ...d })),
      textoCorpoPorAluno: { ...(td.textoCorpoPorAluno || {}) },
      caixasTextoExtra: (td.caixasTextoExtra || []).map((b) => ({ ...b })),
      imagensExtra: (td.imagensExtra || []).map((img) => ({ ...img })),
      id: undefined,
      templateKey: `custom_${Date.now()}`,
      nomeModelo: copyName,
      turmaId: null,
      cursoId: null,
    };

    if (!canEdit) {
      const localRec: SavedTemplateRecord = {
        id: `local-${Date.now()}`,
        turma_id: null,
        curso_id: null,
        template_data: cloned,
        created_at: new Date().toISOString(),
        data_emissao: new Date().toISOString(),
      };
      setSavedTemplates((prev) => {
        const updated = [localRec, ...prev];
        try {
          localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });
      toast.success(`Cópia "${copyName}" criada em Modelos Salvos!`);
      return;
    }

    try {
      const res = await fetchWithAuth('/api/certificados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          turma_id: null,
          curso_id: null,
          template_data: cloned,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Erro ao duplicar.');
      const savedId = json.data?.id || `local-${Date.now()}`;
      const record: SavedTemplateRecord = {
        id: savedId,
        turma_id: null,
        curso_id: null,
        template_data: { ...cloned, id: savedId },
        created_at: json.data?.created_at || new Date().toISOString(),
        data_emissao: json.data?.data_emissao || new Date().toISOString(),
      };
      setSavedTemplates((prev) => {
        const updated = [record, ...prev];
        try {
          localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });
      toast.success(`Cópia "${copyName}" criada em Modelos Salvos!`);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao duplicar modelo.');
    }
  };

  // Automatic debounced saving whenever certificate template is edited
  useEffect(() => {
    if (!workspaceHydrated || !templatesHydrated) return;

    const currentSig = getTemplateSaveSignature(template);

    if (!initializedAutoSaveBaselineRef.current) {
      initializedAutoSaveBaselineRef.current = true;
      const currentSaved = savedTemplatesRef.current;
      const matchingById = template.id
        ? currentSaved.find((st) => st.id === template.id)
        : undefined;

      if (
        (matchingById?.template_data &&
          getTemplateSaveSignature(matchingById.template_data) === currentSig) ||
        (!restoredFromWorkspaceRef.current && !template.id)
      ) {
        lastSavedSignatureRef.current = currentSig;
        return;
      }
    }

    if (currentSig === lastSavedSignatureRef.current) return;
    userEditedCurrentSessionRef.current = true;

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      if (!canEdit) return;
      void persistTemplateRecord(template, { silent: true });
    }, 900);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [template, workspaceHydrated, templatesHydrated, canEdit, persistTemplateRecord]);

  // Create a brand-new standalone model from scratch inside "Modelos Salvos"
  const handleCreateNewModelFromScratch = async () => {
    const trimmedName = newModelName.trim();
    const fallbackName =
      newModelStarter === 'formal_a4'
        ? 'Certificado Formal A4 (Respiro Visual)'
        : newModelStarter === 'expedito'
          ? 'Novo Modelo — Cursos Expeditos'
          : newModelStarter === 'formacao_marinheiros'
            ? 'Novo Modelo — Formação de Marinheiros'
            : 'Novo Modelo de Certificado';
    const resolvedName = trimmedName || fallbackName;

    const newTemplate: CertificateTemplateConfig =
      newModelStarter === 'blank'
        ? createBlankTemplate(resolvedName, 'geral', sheetOrientation)
        : newModelStarter === 'formal_a4'
          ? createFormalA4Template(resolvedName, 'geral', sheetOrientation)
          : {
              ...createPresetTemplate(newModelStarter),
              id: undefined,
              templateKey: `custom_${Date.now()}`,
              nomeModelo: resolvedName,
              orientacao: sheetOrientation,
              turmaId: null,
              cursoId: null,
              textoCorpoPorAluno: {},
            };

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    if (selectedTurmaIdRef.current) {
      skipNextTurmaAutoLoadRef.current = true;
    }

    lastSavedSignatureRef.current = getTemplateSaveSignature(newTemplate);
    initializedAutoSaveBaselineRef.current = true;
    setTemplate(newTemplate);

    setCreatingNewModel(true);
    try {
      if (canEdit) {
        await persistTemplateRecord(newTemplate, { silent: true });
      } else {
        const localRecord: SavedTemplateRecord = {
          id: `local-${Date.now()}`,
          turma_id: null,
          curso_id: null,
          template_data: newTemplate,
          created_at: new Date().toISOString(),
        };
        setSavedTemplates((prev) => {
          const updated = [localRecord, ...prev];
          try {
            localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(updated));
          } catch {
            // ignore storage quota errors
          }
          return updated;
        });
      }

      setShowNewModelForm(false);
      setNewModelName('');
      setNewModelStarter('blank');
      setEditorTab('frente');
      setSelectedObject(null);
      toast.success('Novo modelo criado! Clique nos campos da folha para editar.');
    } finally {
      setCreatingNewModel(false);
    }
  };

  // Start a clean blank A4 sheet immediately for a brand-new edition without altering saved models
  const handleStartBlankSheet = () => {
    const blankTemplate = createBlankTemplate(
      `Folha em Branco (${isPortraitSheet ? 'Retrato' : 'Paisagem'})`,
      'geral',
      sheetOrientation
    );

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    if (selectedTurmaIdRef.current) {
      skipNextTurmaAutoLoadRef.current = true;
    }

    lastSavedSignatureRef.current = getTemplateSaveSignature(blankTemplate);
    initializedAutoSaveBaselineRef.current = true;
    setTemplate(blankTemplate);
    setEditorTab('frente');
    setSelectedObject(null);
    setClickMenuContext(null);
    toast.success(
      'Folha em branco pronta! Clique nos espaços da folha ou nos atalhos acima para montar sua nova edição.'
    );
  };

  // Clone and save the current working certificate configuration as a brand-new standalone model
  const openSaveAsNewModal = () => {
    const baseName = (template.nomeModelo || 'Modelo de Certificado').trim();
    setSaveAsNewName(`${baseName} (Novo)`);
    setShowSaveAsNewModal(true);
  };

  const handleSaveCurrentAsNewModel = async () => {
    const baseName = (template.nomeModelo || 'Modelo de Certificado').trim();
    const resolvedName = saveAsNewName.trim() || `${baseName} (Novo)`;

    const clonedTemplate: CertificateTemplateConfig = {
      ...template,
      disciplinas: (template.disciplinas || []).map((d) => ({ ...d })),
      textoCorpoPorAluno: { ...(template.textoCorpoPorAluno || {}) },
      caixasTextoExtra: (template.caixasTextoExtra || []).map((b) => ({ ...b })),
      imagensExtra: (template.imagensExtra || []).map((img) => ({ ...img })),
      id: undefined,
      templateKey: `custom_${Date.now()}`,
      nomeModelo: resolvedName,
      turmaId: null,
      cursoId: null,
    };

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    if (selectedTurmaIdRef.current) {
      skipNextTurmaAutoLoadRef.current = true;
    }

    lastSavedSignatureRef.current = getTemplateSaveSignature(clonedTemplate);
    initializedAutoSaveBaselineRef.current = true;
    setTemplate(clonedTemplate);

    setSavingAsNewModel(true);
    try {
      if (canEdit) {
        await persistTemplateRecord(clonedTemplate, { silent: true });
      } else {
        const localRecord: SavedTemplateRecord = {
          id: `local-${Date.now()}`,
          turma_id: null,
          curso_id: null,
          template_data: clonedTemplate,
          created_at: new Date().toISOString(),
        };
        setSavedTemplates((prev) => {
          const updated = [localRecord, ...prev];
          try {
            localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(updated));
          } catch {
            // ignore storage quota errors
          }
          return updated;
        });
      }

      setShowSaveAsNewModal(false);
      setSaveAsNewName('');
      toast.success(`Novo modelo "${resolvedName}" salvo em Modelos Salvos!`);
    } finally {
      setSavingAsNewModel(false);
    }
  };

  // Associate the current working model (or a specific saved model) with any chosen Turma
  const handleAssociateTemplateToTurma = async (
    targetTurmaIdParam?: string,
    overrideTemplate?: CertificateTemplateConfig
  ) => {
    const targetTurmaId = targetTurmaIdParam || associateTurmaId;
    if (!targetTurmaId) {
      toast.info('Selecione a turma que deseja associar a este modelo.');
      return;
    }

    const targetTurmaObj = (turmas || []).find((t: any) => t.id === targetTurmaId);
    if (!targetTurmaObj) {
      toast.error('Turma selecionada não encontrada.');
      return;
    }

    const baseTemplate = overrideTemplate || template;
    const targetCourseObj =
      (cursos || []).find((c: any) => c.id === targetTurmaObj.curso_id) ||
      targetTurmaObj.curso ||
      null;
    const tCat = String(targetTurmaObj.categoria || '').toLowerCase();
    const cCat = String(targetCourseObj?.categoria || '').toLowerCase();
    const cName = String(targetCourseObj?.nome || targetTurmaObj.nome || '').toLowerCase();
    const isExpedito = tCat === 'expedito' || cCat === 'expedito' || cName.includes('expedito');
    const targetScope: CertificateCourseScope = isExpedito ? 'expedito' : 'formacao_marinheiros';
    const courseDisplay = targetCourseObj?.nome || getCleanTurmaName(targetTurmaObj.nome);

    let associatedTemplate: CertificateTemplateConfig = {
      ...baseTemplate,
      scope: targetScope,
      turmaId: targetTurmaId,
      cursoId: targetTurmaObj.curso_id || null,
    };

    if (syncTurmaDatesOnAssociate) {
      const period = formatPeriodStartEndPT(targetTurmaObj.data_inicio, targetTurmaObj.data_fim);
      const targetDisciplines = (disciplinas || [])
        .filter((d: any) => d.curso_id === targetTurmaObj.curso_id)
        .sort((a: any, b: any) => {
          const modDiff = (a.modulo_index || 1) - (b.modulo_index || 1);
          if (modDiff !== 0) return modDiff;
          return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
        });

      const targetTotalModulesRaw = Number(
        targetCourseObj?.qtd_modulos || targetTurmaObj?.curso?.qtd_modulos || 4
      );
      const targetTotalModules =
        Number.isFinite(targetTotalModulesRaw) && targetTotalModulesRaw > 0
          ? Math.min(targetTotalModulesRaw, 20)
          : 4;
      const targetModuleRows = groupCourseDisciplinesByModule(
        targetDisciplines,
        [],
        [],
        targetTotalModules
      );

      associatedTemplate = {
        ...associatedTemplate,
        agruparPorModulos: true,
        textoPeriodoInicio: period.inicio,
        textoPeriodoFim: period.fim,
        dataEmissaoExtenso: period.fim || associatedTemplate.dataEmissaoExtenso,
        versoTituloCurso: courseDisplay.toUpperCase(),
        disciplinas:
          targetModuleRows.length > 0 ? targetModuleRows : associatedTemplate.disciplinas,
      };
    }

    if (!canEdit) {
      skipNextTurmaAutoLoadRef.current = true;
      setTemplate(associatedTemplate);
      setSelectedTurmaId(targetTurmaId);
      setAssociateTurmaId(targetTurmaId);
      setCustomCourseName(formatCourseTitleCasePT(courseDisplay));
      toast.success(
        `Modelo aplicado na sessão para a turma ${getCleanTurmaName(targetTurmaObj.nome)}!`
      );
      return;
    }

    setAssociatingTurma(true);
    try {
      const targetRecordId =
        baseTemplate.id && !String(baseTemplate.id).startsWith('preset_')
          ? baseTemplate.id
          : undefined;

      const payloadToSave: CertificateTemplateConfig = {
        ...associatedTemplate,
        id: targetRecordId,
      };

      const res = await fetchWithAuth('/api/certificados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: targetRecordId,
          turma_id: targetTurmaId,
          curso_id: targetTurmaObj.curso_id || null,
          template_data: payloadToSave,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Erro ao associar modelo à turma.');
      }

      const savedId = json.data?.id || targetRecordId || `local-${Date.now()}`;
      const finalTemplate: CertificateTemplateConfig = {
        ...payloadToSave,
        id: savedId,
      };
      const record: SavedTemplateRecord = {
        id: savedId,
        turma_id: targetTurmaId,
        curso_id: targetTurmaObj.curso_id || null,
        template_data: finalTemplate,
        created_at: json.data?.created_at || new Date().toISOString(),
        data_emissao: json.data?.data_emissao || new Date().toISOString(),
      };

      skipNextTurmaAutoLoadRef.current = true;
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      if (!overrideTemplate || template.id === savedId) {
        lastSavedSignatureRef.current = getTemplateSaveSignature(finalTemplate);
        initializedAutoSaveBaselineRef.current = true;
        setTemplate(finalTemplate);
      }
      setLastAutoSavedAt(
        new Date().toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
      setSavedTemplates((prev) => {
        const filtered = prev.filter((item) => item.id !== savedId);
        const updated = [record, ...filtered];
        try {
          localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });
      setSelectedTurmaId(targetTurmaId);
      setAssociateTurmaId(targetTurmaId);
      setShowAssociatePanel(false);
      setCustomCourseName(formatCourseTitleCasePT(courseDisplay));

      toast.success(
        `Modelo associado e salvo para a turma "${getCleanTurmaName(targetTurmaObj.nome)}"!`
      );
    } catch (err: any) {
      console.error('Erro ao associar modelo à turma:', err);
      toast.error(err?.message || 'Erro ao associar modelo à turma.');
    } finally {
      setAssociatingTurma(false);
    }
  };

  const handleUnlinkTemplateTurma = async () => {
    const prevTurmaId = template.turmaId;
    const unlinkedTemplate: CertificateTemplateConfig = {
      ...template,
      turmaId: null,
    };

    if (canEdit && template.id && prevTurmaId) {
      try {
        const res = await fetchWithAuth('/api/certificados', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: template.id,
            turma_id: null,
            curso_id: template.cursoId || null,
            template_data: unlinkedTemplate,
          }),
        });
        if (res.ok) {
          setSavedTemplates((prev) => {
            const updated = prev.map((item) =>
              item.id === template.id
                ? { ...item, turma_id: null, template_data: unlinkedTemplate }
                : item
            );
            try {
              localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(updated));
            } catch {
              // ignore
            }
            return updated;
          });
        }
      } catch {
        // ignore network unlink error; still unlink in editor
      }
    }

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    lastSavedSignatureRef.current = getTemplateSaveSignature(unlinkedTemplate);
    initializedAutoSaveBaselineRef.current = true;
    setTemplate(unlinkedTemplate);
    toast.success('Turma desvinculada deste modelo.');
  };

  const handleDeleteSavedTemplate = async (id: string) => {
    if (!canEdit) return;
    try {
      const res = await fetchWithAuth(`/api/certificados?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error || 'Erro ao excluir.');
      }

      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }

      if (template.id === id) {
        const detached: CertificateTemplateConfig = {
          ...template,
          id: undefined,
          turmaId: null,
        };
        lastSavedSignatureRef.current = getTemplateSaveSignature(detached);
        initializedAutoSaveBaselineRef.current = true;
        setTemplate(detached);
      }

      setSavedTemplates((prev) => {
        const updated = prev.filter((item) => item.id !== id);
        try {
          localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });
      toast.success('Modelo excluído.');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao excluir modelo.');
    }
  };

  // Helper to capture an export element ID into a PDF page
  const captureElementToPdfPage = async (
    pdf: any,
    elementId: string,
    html2canvas: any,
    addPageBefore: boolean
  ) => {
    const el = document.getElementById(elementId);
    if (!el) throw new Error(`Elemento ${elementId} não encontrado`);

    const preparedMedia = await prepareCertificateMediaSnapshot(el);

    const canvas = await html2canvas(el, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      width: sheetW,
      height: sheetH,
      windowWidth: sheetW,
      windowHeight: sheetH,
      scrollX: 0,
      scrollY: 0,
      onclone: async (_clonedDoc: Document, clonedEl: HTMLElement) => {
        await applyPreparedMediaToRoot(clonedEl, preparedMedia);
      },
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.96);
    if (addPageBefore) {
      pdf.addPage('a4', sheetOrientation);
    }
    pdf.addImage(imgData, 'JPEG', 0, 0, sheetMmW, sheetMmH, undefined, 'FAST');
  };

  // Download Single PDF (Frente + Verso)
  const handleDownloadIndividualPDF = async () => {
    if (exportingPDF) return;
    setExportingPDF(true);
    const toastId = toast.loading('Gerando Certificado PDF (Frente e Verso)...');

    try {
      const html2canvas = await getHtml2Canvas();
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({
        orientation: sheetOrientation,
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      if (previewMode === 'back') {
        await captureElementToPdfPage(pdf, 'cert-export-back', html2canvas, false);
      } else if (previewMode === 'front') {
        await captureElementToPdfPage(pdf, 'cert-export-front', html2canvas, false);
      } else {
        await captureElementToPdfPage(pdf, 'cert-export-front', html2canvas, false);
        await captureElementToPdfPage(pdf, 'cert-export-back', html2canvas, true);
      }

      const safeName = (activeStudentContext.nomeCompleto || 'certificado')
        .toLowerCase()
        .replace(/[^a-z0-9]/gi, '_');
      await savePDFWithDialog(pdf, `certificado_${safeName}.pdf`);
      toast.success('Certificado PDF gerado com sucesso!', { id: toastId });
    } catch (err: any) {
      console.error('PDF export error:', err);
      toast.error(err?.message || 'Erro ao gerar PDF do certificado.', { id: toastId });
    } finally {
      setExportingPDF(false);
    }
  };

  // Download Batch PDF for checked students
  const handleDownloadBatchPDF = async () => {
    if (exportingPDF || batchSelectedIds.length === 0) return;
    setExportingPDF(true);

    const targets = turmaStudents.filter((s) => batchSelectedIds.includes(s.id));
    if (targets.length === 0) {
      setExportingPDF(false);
      return;
    }

    const toastId = toast.loading(`Preparando lote de ${targets.length} certificado(s)...`);
    try {
      const html2canvas = await getHtml2Canvas();
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({
        orientation: sheetOrientation,
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      let firstPage = true;
      for (let i = 0; i < targets.length; i++) {
        setBatchProgress({ current: i + 1, total: targets.length });
        const stCtx = buildStudentContext(targets[i]);
        setBatchRenderTarget({ student: stCtx });

        // Wait 2 animation frames for DOM to update cleanly
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80)))
        );

        await captureElementToPdfPage(pdf, 'cert-batch-front', html2canvas, !firstPage);
        firstPage = false;
        await captureElementToPdfPage(pdf, 'cert-batch-back', html2canvas, true);
      }

      const turmaSlug = selectedTurmaObj?.nome
        ? getCleanTurmaName(selectedTurmaObj.nome)
            .toLowerCase()
            .replace(/[^a-z0-9]/gi, '_')
        : 'turma';
      await savePDFWithDialog(pdf, `certificados_lote_${turmaSlug}.pdf`);
      toast.success(`Lote de ${targets.length} certificado(s) (Frente e Verso) salvo!`, {
        id: toastId,
      });
    } catch (err: any) {
      console.error('Batch PDF error:', err);
      toast.error(err?.message || 'Erro ao gerar lote de certificados.', { id: toastId });
    } finally {
      setBatchRenderTarget(null);
      setBatchProgress(null);
      setExportingPDF(false);
    }
  };

  // Print Front & Back using dedicated isolated iframe with fully inlined crests/images
  const handlePrintCertificate = async () => {
    const frontEl = document.getElementById('cert-export-front');
    const backEl = document.getElementById('cert-export-back');
    if (!frontEl && !backEl) {
      toast.error('Pré-visualização do certificado não encontrada.');
      return;
    }

    const toastId = toast.loading('Preparando brasões e impressão do certificado...');

    try {
      const prepareSideHtml = async (sourceEl: HTMLElement): Promise<string> => {
        const prepared = await prepareCertificateMediaSnapshot(sourceEl);
        const clone = sourceEl.cloneNode(true) as HTMLElement;
        await applyPreparedMediaToRoot(clone, prepared);
        return `<div class="cert-page">${clone.outerHTML}</div>`;
      };

      const pageParts: string[] = [];
      if (previewMode !== 'back' && frontEl) {
        pageParts.push(await prepareSideHtml(frontEl));
      }
      if (previewMode !== 'front' && backEl) {
        pageParts.push(await prepareSideHtml(backEl));
      }
      const pagesHtml = pageParts.join('');

      const existing = document.getElementById('cert-print-iframe');
      if (existing) existing.remove();

      const iframe = document.createElement('iframe');
      iframe.id = 'cert-print-iframe';
      iframe.style.position = 'fixed';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.visibility = 'hidden';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document || iframe.contentDocument;
      if (!doc) {
        toast.dismiss(toastId);
        window.print();
        return;
      }

      doc.open();
      doc.write(`
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="utf-8" />
        <title>Certificado - ${activeStudentContext.nomeCompleto}</title>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700;800&family=EB+Garamond:ital,wght@0,400..800;1,400..800&family=Great+Vibes&family=Lora:ital,wght@0,400..700;1,400..700&display=swap" />
        <style>
          @page {
            size: A4 ${sheetOrientation};
            margin: 0;
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          html, body {
            margin: 0;
            padding: 0;
            background: #ffffff;
          }
          .cert-page {
            width: ${sheetMmW}mm;
            height: ${sheetMmH}mm;
            overflow: hidden;
            page-break-after: always;
            break-after: page;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .cert-page:last-child {
            page-break-after: auto;
            break-after: auto;
          }
          .cert-page > div {
            width: ${sheetW}px !important;
            height: ${sheetH}px !important;
            box-shadow: none !important;
            transform: scale(1) !important;
          }
        </style>
      </head>
      <body>${pagesHtml}</body>
      </html>
    `);
      doc.close();

      const waitImages = Promise.all(
        Array.from(doc.querySelectorAll('img')).map((img) => {
          if (img.complete) {
            return typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
          }
          return new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 4000);
            const done = () => {
              clearTimeout(timer);
              if (typeof img.decode === 'function') {
                img.decode().catch(() => {}).finally(resolve);
              } else {
                resolve();
              }
            };
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', () => {
              clearTimeout(timer);
              resolve();
            }, { once: true });
          });
        })
      );

      const waitFonts = doc.fonts?.ready
        ? Promise.race([doc.fonts.ready, new Promise<void>((r) => setTimeout(r, 2500))])
        : Promise.resolve();

      await Promise.all([waitImages, waitFonts]);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 80)))
      );

      toast.dismiss(toastId);
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      }
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao preparar impressão do certificado.', { id: toastId });
    }
  };

  const insertPlaceholder = (token: string) => {
    const ta = bodyTextareaRef.current;
    if (!ta) {
      updateActiveBodyText((prevText) => `${prevText}${!prevText || prevText.endsWith(' ') || prevText.endsWith('\n') ? '' : ' '}${token}`);
      return;
    }
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    updateActiveBodyText((prevText) => {
      const before = prevText.slice(0, start);
      const needsLeadingSpace = before.length > 0 && !before.endsWith(' ') && !before.endsWith('\n');
      return `${before}${needsLeadingSpace ? ' ' : ''}${token}${prevText.slice(end)}`;
    });
  };

  const applyInlineBodyFormat = (marker: '**' | '*' | '***') => {
    const ta = bodyTextareaRef.current;
    const currentText = activeBodyTextValue || '';
    if (!ta) {
      updateActiveBodyText((prevText) => `${prevText} ${marker}trecho destacado${marker}`);
      return;
    }

    const start = ta.selectionStart ?? currentText.length;
    const end = ta.selectionEnd ?? currentText.length;
    const selected = currentText.slice(start, end);

    if (!selected) {
      const sample = marker === '**' ? 'trecho em negrito' : marker === '*' ? 'trecho em itálico' : 'trecho destacado';
      const insertion = `${marker}${sample}${marker}`;
      const updated = `${currentText.slice(0, start)}${insertion}${currentText.slice(end)}`;
      updateActiveBodyText(updated);
      requestAnimationFrame(() => {
        ta.focus();
        ta.setSelectionRange(start + marker.length, start + marker.length + sample.length);
      });
      return;
    }

    let replacement: string;
    if (selected.startsWith(marker) && selected.endsWith(marker) && selected.length > marker.length * 2) {
      replacement = selected.slice(marker.length, -marker.length);
    } else {
      replacement = `${marker}${selected}${marker}`;
    }

    const updated = `${currentText.slice(0, start)}${replacement}${currentText.slice(end)}`;
    updateActiveBodyText(updated);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(start, start + replacement.length);
    });
  };

  const currentStudentIndex = turmaStudents.findIndex((s) => s.id === selectedStudentId);
  const rawBackPreviewRows =
    activeStudentContext.disciplinas.length > 0
      ? activeStudentContext.disciplinas
      : template.disciplinas;
  const effectiveBackPreviewRows =
    template.agruparPorModulos !== false
      ? groupCertificateRowsByModule(rawBackPreviewRows)
      : rawBackPreviewRows;
  const { totalHorasLabel, mediaFinalLabel } = computeBackTotals(
    effectiveBackPreviewRows,
    template
  );

  return (
    <div className="space-y-6">
      {/* Page Header & Active Model Identity Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-blue-900 to-indigo-700 text-white flex items-center justify-center shadow-md shrink-0">
              <Award size={22} />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                Editor e Emissor de Certificados
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Personalize frente, verso, brasões, assinaturas e notas. O modelo em edição permanece fixo até você escolher outro.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={handleSaveActiveModelNow}
                  disabled={savingTemplate}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  title="Salvar imediatamente todas as alterações deste modelo em Modelos Salvos"
                >
                  {savingTemplate ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Save size={14} />
                  )}
                  <span>
                    {savingTemplate
                      ? 'Salvando...'
                      : activeSavedRecord
                        ? 'Salvar Alterações'
                        : 'Salvar em Modelos'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={openSaveAsNewModal}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 transition-all cursor-pointer flex items-center gap-1.5"
                  title="Salvar uma cópia com outro nome sem alterar este modelo"
                >
                  <Copy size={13} />
                  <span>Salvar como Novo</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedObject(null);
                setEditorTab((prev) => (prev === 'modelos' ? 'frente' : 'modelos'));
              }}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-blue-900 hover:bg-blue-950 text-white shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
              title="Abrir catálogo de Modelos Salvos para localizar, renomear, duplicar ou trocar modelos"
            >
              <BookmarkCheck size={14} />
              <span>Modelos Salvos ({savedTemplates.length})</span>
            </button>
          </div>
        </div>

        {/* Active Model Bar: Identity, Quick Switcher, Rename & Save Status */}
        <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/80 px-3.5 py-2.5 rounded-xl border border-slate-200/80">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 shrink-0">
              Modelo Ativo:
            </span>

            {editingActiveModelName ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={activeModelNameDraft}
                  onChange={(e) => setActiveModelNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (template.id) {
                        void handleRenameSavedModel(template.id, activeModelNameDraft);
                      } else if (activeModelNameDraft.trim()) {
                        setTemplate((prev) => ({
                          ...prev,
                          nomeModelo: activeModelNameDraft.trim(),
                        }));
                        setEditingActiveModelName(false);
                      }
                    } else if (e.key === 'Escape') {
                      setEditingActiveModelName(false);
                    }
                  }}
                  placeholder="Nome deste modelo..."
                  className="px-2.5 py-1 bg-white border border-blue-300 rounded-lg text-xs font-bold text-slate-900 w-56 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (template.id) {
                      void handleRenameSavedModel(template.id, activeModelNameDraft);
                    } else if (activeModelNameDraft.trim()) {
                      setTemplate((prev) => ({
                        ...prev,
                        nomeModelo: activeModelNameDraft.trim(),
                      }));
                      setEditingActiveModelName(false);
                    }
                  }}
                  className="px-2 py-1 rounded-lg bg-blue-900 text-white text-[11px] font-bold cursor-pointer"
                >
                  OK
                </button>
                <button
                  type="button"
                  onClick={() => setEditingActiveModelName(false)}
                  className="p-1 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
                >
                  <X size={13} />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs sm:text-sm font-black text-slate-900 truncate max-w-[260px] sm:max-w-[340px]">
                  {template.nomeModelo || 'Modelo de Certificado'}
                </span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModelNameDraft(template.nomeModelo || 'Modelo de Certificado');
                      setEditingActiveModelName(true);
                    }}
                    className="p-1 rounded-md hover:bg-slate-200/80 text-slate-500 hover:text-slate-800 cursor-pointer shrink-0"
                    title="Renomear modelo atual"
                  >
                    <Pencil size={12} />
                  </button>
                )}
              </div>
            )}

            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-700 shrink-0">
              A4 {isPortraitSheet ? 'Retrato' : 'Paisagem'}
            </span>

            {activeSavedRecord ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-800 shrink-0">
                <CheckCircle2 size={11} />
                <span>
                  {lastAutoSavedAt
                    ? `Salvo às ${lastAutoSavedAt}`
                    : 'Salvo em Modelos'}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800 shrink-0">
                <span>Rascunho — clique em &ldquo;Salvar em Modelos&rdquo;</span>
              </span>
            )}
          </div>

          {/* Quick Saved-Model Switcher Dropdown */}
          <div className="flex items-center gap-2 shrink-0">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap">
              Abrir Salvo:
            </label>
            <select
              value={activeSavedRecord?.id || ''}
              onChange={(e) => {
                const chosen = savedTemplates.find((st) => st.id === e.target.value);
                if (chosen) {
                  handleLoadSavedTemplateRecord(chosen, { syncPreviewTurma: !selectedTurmaId });
                }
              }}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 max-w-[260px] focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="">
                {savedTemplates.length === 0
                  ? '-- Nenhum modelo salvo ainda --'
                  : '-- Trocar para outro modelo salvo... --'}
              </option>
              {savedTemplates.map((rec, idx) => {
                const td = rec.template_data;
                const oriLabel = td?.orientacao === 'portrait' ? 'Retrato' : 'Paisagem';
                const linkedLabel = getTurmaDisplayLabel(rec.turma_id || td?.turmaId);
                return (
                  <option key={rec.id} value={rec.id}>
                    {idx + 1}. {td?.nomeModelo || 'Modelo'} ({oriLabel}
                    {linkedLabel ? ` • ${linkedLabel}` : ' • Geral'})
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      </div>

      {isConvidado && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center gap-2">
          <Eye size={14} className="shrink-0" />
          <span>
            Modo de visualização: você pode testar pré-visualizações, baixar PDFs e imprimir, mas alterações de modelo não são salvas no servidor.
          </span>
        </div>
      )}

      {/* Turma & Alunos Bar (Pré-visualização de Alunos + Vínculo opcional do Modelo) */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 flex-1 min-w-0">
            {/* Filtro de Curso */}
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Categoria da Turma
              </label>
              <select
                value={turmaScopeFilter}
                onChange={(e) => {
                  setTurmaScopeFilter(e.target.value as TurmaCategoryFilter);
                  setSelectedTurmaId('');
                }}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="all">Todas (Ativas)</option>
                <option value="expedito">Expedito</option>
                <option value="especial">Especial</option>
                <option value="formacao">Carreira / Formação</option>
                <option value="ead">EaD</option>
                <option value="exterior">Exterior</option>
              </select>
            </div>

            {/* Turma Principal (Apenas Alunos/Notas — não troca o modelo aberto) */}
            <div className="sm:col-span-5 space-y-1">
              <label
                className="block text-[10px] font-bold uppercase tracking-wider text-slate-500"
                title="Seleciona os alunos e notas para visualizar/emitir usando o modelo aberto acima, sem trocar seu certificado"
              >
                Turma para Alunos e Notas (Pré-visualização)
              </label>
              <select
                value={selectedTurmaId}
                onChange={(e) => setSelectedTurmaId(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="">
                  {filteredTurmas.length === 0
                    ? '-- Modo Livre (Nenhuma turma ativa nesta categoria) --'
                    : '-- Modo Livre (Sem turma) --'}
                </option>
                {filteredTurmas.map((turma: any, idx: number) => (
                  <option key={turma.id} value={turma.id}>
                    {idx + 1}. {getCleanTurmaName(turma.nome)} —{' '}
                    {turma.curso?.nome || 'Curso'} ({turma.ano || ''})
                  </option>
                ))}
              </select>
            </div>

            {/* Vínculo Compacto do Modelo */}
            <div className="sm:col-span-4 space-y-1">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Vínculo do Modelo
              </label>
              {template.turmaId ? (
                <div className="h-[34px] px-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-1.5 text-emerald-800 text-xs font-bold">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <CheckCircle2 size={13} className="shrink-0 text-emerald-600" />
                    <span className="truncate" title={getTurmaDisplayLabel(template.turmaId) || ''}>
                      {getTurmaDisplayLabel(template.turmaId) || 'Vinculado'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowAssociatePanel((v) => !v)}
                      className="px-1.5 py-0.5 rounded-md bg-white/80 hover:bg-white border border-emerald-200 text-[10px] font-bold text-emerald-800 cursor-pointer"
                      title="Vincular este modelo a outra turma"
                    >
                      Trocar
                    </button>
                    <button
                      type="button"
                      onClick={handleUnlinkTemplateTurma}
                      className="p-1 rounded-md hover:bg-emerald-200/70 text-emerald-900 cursor-pointer"
                      title="Desvincular turma deste modelo"
                    >
                      <Unlink size={12} />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="h-[34px] flex items-center gap-1.5">
                  {selectedTurmaId ? (
                    <button
                      type="button"
                      onClick={() => handleAssociateTemplateToTurma(selectedTurmaId)}
                      disabled={associatingTurma}
                      className="flex-1 h-full px-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 truncate"
                      title="Salvar vínculo do modelo atual com a turma selecionada"
                    >
                      {associatingTurma ? (
                        <Loader2 size={13} className="animate-spin shrink-0" />
                      ) : (
                        <Link2 size={13} className="shrink-0" />
                      )}
                      <span className="truncate">Vincular a esta turma</span>
                    </button>
                  ) : (
                    <div className="flex-1 h-full px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-xs font-semibold flex items-center truncate">
                      Modelo livre
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAssociatePanel((v) => !v)}
                    className={cn(
                      'h-full px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-colors',
                      showAssociatePanel
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                    )}
                    title="Escolher turma e opções de sincronização"
                  >
                    <Link2 size={12} />
                    <span>{selectedTurmaId ? 'Outra' : 'Vincular'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Non-destructive prompt if selected Turma already has a linked saved model */}
        {turmaLinkedSavedModel && turmaLinkedSavedModel.id !== template.id && (
          <div className="px-3 py-2 rounded-xl bg-blue-50/80 border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-blue-950 font-semibold min-w-0">
              <BookmarkCheck size={14} className="text-blue-700 shrink-0" />
              <span className="truncate">
                Esta turma possui um modelo vinculado:{' '}
                <strong>{turmaLinkedSavedModel.template_data?.nomeModelo || 'Modelo da Turma'}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleLoadSavedTemplateRecord(turmaLinkedSavedModel)}
              className="px-2.5 py-1 rounded-lg bg-blue-900 hover:bg-blue-950 text-white text-[11px] font-bold cursor-pointer shrink-0"
            >
              Abrir modelo desta turma
            </button>
          </div>
        )}

        {/* Painel compacto sob demanda para escolher turma de associação */}
        {showAssociatePanel && (
          <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/90 p-2.5 rounded-xl">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
              <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1 shrink-0">
                <Link2 size={13} className="text-blue-700" />
                Associar modelo à:
              </span>
              <select
                value={associateTurmaId}
                onChange={(e) => setAssociateTurmaId(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 min-w-[210px] max-w-xs flex-1 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="">-- Escolha a turma --</option>
                {allActiveTurmas.map((turma: any, idx: number) => (
                  <option key={turma.id} value={turma.id}>
                    {idx + 1}. {getCleanTurmaName(turma.nome)} — {turma.curso?.nome || 'Curso'} (
                    {turma.ano || ''})
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer px-2 py-1 rounded-lg bg-white border border-slate-200">
                <input
                  type="checkbox"
                  checked={syncTurmaDatesOnAssociate}
                  onChange={(e) => setSyncTurmaDatesOnAssociate(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Sincronizar datas e disciplinas</span>
              </label>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleAssociateTemplateToTurma()}
                disabled={associatingTurma || !associateTurmaId}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-800 hover:bg-blue-900 text-white shadow-2xs transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {associatingTurma ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <CheckCircle2 size={13} />
                )}
                <span>Confirmar</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAssociatePanel(false)}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 cursor-pointer"
                title="Fechar opções de vínculo"
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}

        {/* Seletor Compacto + Janela Empilhada de Alunos (quando acionada) */}
        {selectedTurmaId && (
          <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-end justify-between gap-2.5">
            <div className="flex flex-wrap items-end gap-2 min-w-0">
              {/* Trigger que abre a janela vertical empilhada de alunos */}
              <div ref={studentsWindowRef} className="relative space-y-1">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Selecionar Aluno
                </span>
                <button
                  type="button"
                  onClick={() => setShowStudentsWindow((v) => !v)}
                  className={cn(
                    'h-[34px] px-3 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition-all',
                    showStudentsWindow
                      ? 'bg-blue-900 text-white border-blue-950 shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                  )}
                  title="Abrir janela com a lista empilhada de alunos da turma"
                >
                  <Users
                    size={14}
                    className={showStudentsWindow ? 'text-blue-200 shrink-0' : 'text-blue-700 shrink-0'}
                  />
                  <span>Alunos ({turmaStudents.length})</span>
                  {selectedStudentObj && (
                    <span
                      className={cn(
                        'hidden sm:inline-block max-w-[200px] truncate font-semibold pl-2 border-l',
                        showStudentsWindow
                          ? 'border-blue-700 text-blue-100'
                          : 'border-slate-300 text-slate-600'
                      )}
                    >
                      {currentStudentIndex >= 0 ? `${currentStudentIndex + 1}. ` : ''}
                      {selectedStudentObj.posto_graduacao
                        ? `${selectedStudentObj.posto_graduacao} ${selectedStudentObj.nome}`
                        : selectedStudentObj.nome}
                    </span>
                  )}
                  <ChevronDown
                    size={14}
                    className={cn(
                      'shrink-0 transition-transform duration-150',
                      showStudentsWindow && 'rotate-180'
                    )}
                  />
                </button>

                {/* Janela empilhada verticalmente acionada ao clicar */}
                {showStudentsWindow && (
                  <div className="absolute left-0 top-full mt-2 w-[340px] sm:w-[440px] max-w-[calc(100vw-2rem)] z-40 bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
                    {/* Cabeçalho da Janela */}
                    <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Users size={14} className="text-blue-800" />
                        <span className="text-xs font-black uppercase tracking-wider text-slate-800">
                          Alunos da Turma ({turmaStudents.length})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowStudentsWindow(false)}
                        className="p-1 rounded-lg hover:bg-slate-200/70 text-slate-500 cursor-pointer"
                        title="Fechar janela de alunos"
                      >
                        <X size={14} />
                      </button>
                    </div>

                    {/* Busca e Seleção em Lote */}
                    <div className="p-2.5 border-b border-slate-100 flex flex-wrap items-center gap-2 bg-white">
                      <div className="relative flex-1 min-w-[150px]">
                        <Search
                          size={13}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                          type="text"
                          value={studentSearch}
                          onChange={(e) => setStudentSearch(e.target.value)}
                          placeholder="Buscar aluno..."
                          autoFocus
                          className="w-full pl-7 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                        />
                      </div>

                      {turmaStudents.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (batchSelectedIds.length === turmaStudents.length) {
                              setBatchSelectedIds([]);
                            } else {
                              setBatchSelectedIds(turmaStudents.map((s) => s.id));
                            }
                          }}
                          className="px-2.5 py-1.5 text-[11px] font-bold rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer shrink-0"
                        >
                          {batchSelectedIds.length === turmaStudents.length
                            ? 'Desmarcar'
                            : 'Marcar todos'}
                        </button>
                      )}
                    </div>

                    {/* Lista Vertical Empilhada de Alunos */}
                    {loadingTurmaData ? (
                      <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                        <Loader2 size={14} className="animate-spin" />
                        <span>Carregando alunos e notas...</span>
                      </div>
                    ) : turmaStudents.length === 0 ? (
                      <div className="p-4 text-center text-xs text-amber-800 bg-amber-50/70">
                        Nenhum aluno matriculado nesta turma. Você ainda pode editar o modelo base normalmente.
                      </div>
                    ) : filteredTurmaStudents.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-500">
                        Nenhum aluno encontrado para &ldquo;{studentSearch}&rdquo;.
                      </div>
                    ) : (
                      <div className="flex flex-col divide-y divide-slate-100 max-h-[320px] overflow-y-auto custom-scrollbar">
                        {filteredTurmaStudents.map((st: any, idx: number) => {
                          const isActive = st.id === selectedStudentId;
                          const isBatchChecked = batchSelectedIds.includes(st.id);
                          const hasCustomText = hasCustomBodyForStudent(st.id);
                          const display = st.posto_graduacao
                            ? `${st.posto_graduacao} ${st.nome}`
                            : st.nome;
                          return (
                            <div
                              key={st.id}
                              className={cn(
                                'flex items-center gap-2.5 px-3 py-2 text-xs transition-colors',
                                isActive
                                  ? 'bg-blue-50 text-blue-950'
                                  : 'bg-white text-slate-700 hover:bg-slate-50'
                              )}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setBatchSelectedIds((prev) =>
                                    prev.includes(st.id)
                                      ? prev.filter((id) => id !== st.id)
                                      : [...prev, st.id]
                                  );
                                }}
                                className={cn(
                                  'cursor-pointer shrink-0 p-0.5 rounded transition-colors',
                                  isBatchChecked
                                    ? 'text-blue-700'
                                    : 'text-slate-400 hover:text-slate-600'
                                )}
                                title="Marcar/desmarcar aluno para o Lote PDF"
                              >
                                {isBatchChecked ? (
                                  <CheckSquare size={15} />
                                ) : (
                                  <Square size={15} />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedStudentId(st.id);
                                  setShowStudentsWindow(false);
                                }}
                                className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={cn(
                                      'w-5 h-5 rounded-md text-[10px] font-black flex items-center justify-center shrink-0',
                                      isActive
                                        ? 'bg-blue-900 text-white'
                                        : 'bg-slate-100 text-slate-600'
                                    )}
                                  >
                                    {idx + 1}
                                  </span>
                                  <span
                                    className={cn(
                                      'truncate',
                                      isActive ? 'font-bold text-blue-950' : 'font-medium text-slate-800'
                                    )}
                                  >
                                    {display}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {hasCustomText && (
                                    <span
                                      title="Este aluno possui texto individual personalizado"
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold"
                                    >
                                      <Pencil size={9} />
                                      <span>Texto</span>
                                    </span>
                                  )}
                                  {isActive && (
                                    <span className="text-[10px] font-bold text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded">
                                      Ativo
                                    </span>
                                  )}
                                </div>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Rodapé da Janela */}
                    {turmaStudents.length > 0 && (
                      <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-600">
                          {batchSelectedIds.length} marcado(s) para lote
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowStudentsWindow(false);
                            void handleDownloadBatchPDF();
                          }}
                          disabled={exportingPDF || batchSelectedIds.length === 0}
                          className="px-3 py-1 rounded-lg text-[11px] font-bold bg-blue-800 hover:bg-blue-900 text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Download size={12} />
                          <span>Gerar Lote ({batchSelectedIds.length})</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Navegação Rápida Anterior / Próximo */}
              {turmaStudents.length > 1 && (
                <div className="flex items-center gap-0.5 border border-slate-200 rounded-xl px-1 py-1 bg-slate-50 h-[34px]">
                  <button
                    type="button"
                    onClick={() => {
                      const prevIdx =
                        (currentStudentIndex - 1 + turmaStudents.length) %
                        turmaStudents.length;
                      setSelectedStudentId(turmaStudents[prevIdx].id);
                    }}
                    className="p-1 hover:bg-slate-200 rounded-lg cursor-pointer text-slate-700"
                    title="Aluno anterior"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="text-[11px] font-bold text-slate-700 px-1.5">
                    {currentStudentIndex >= 0 ? currentStudentIndex + 1 : 1}/{turmaStudents.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = (currentStudentIndex + 1) % turmaStudents.length;
                      setSelectedStudentId(turmaStudents[nextIdx].id);
                    }}
                    className="p-1 hover:bg-slate-200 rounded-lg cursor-pointer text-slate-700"
                    title="Próximo aluno"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              )}

              {customBodyStudentsCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                  <Pencil size={10} />
                  <span>{customBodyStudentsCount} texto individual</span>
                </span>
              )}

              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl h-[34px]">
                <input
                  type="checkbox"
                  checked={useTurmaStudentGrades}
                  onChange={(e) => setUseTurmaStudentGrades(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Notas do Boletim no Verso</span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Workspace: Always Full-Width Large Certificate Presentation (Overlays for Modelos/Biblioteca/Config. Modelo never shrink preview) */}
      {(() => {
        const showSidePanel =
          editorTab === 'modelos' ||
          editorTab === 'biblioteca' ||
          selectedObject === 'modeloGeral';
        return (
          <div className="space-y-4">
            {/* Floating Overlay Modal when user explicitly opens Modelos Salvos, Biblioteca, or Config. Modelo */}
            {showSidePanel && (
              <div
                className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) {
                    setEditorTab('frente');
                    setSelectedObject((prev) => (prev === 'modeloGeral' ? null : prev));
                  }
                }}
              >
                <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
                {editorTab === 'modelos' ? (
                  <div className="flex flex-col max-h-[86vh]">
                    <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0">
                          <BookmarkCheck size={15} />
                        </div>
                        <div>
                          <h2 className="text-xs font-black uppercase tracking-wider text-slate-900">
                            Modelos Salvos ({savedTemplates.length})
                          </h2>
                          <p className="text-[10px] text-slate-500">
                            Localize pelo nome, filtre por turma ou orientação, renomeie e gerencie seus modelos
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditorTab('frente')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        title="Fechar modelos (ESC)"
                      >
                        <X size={13} />
                        <span>Fechar</span>
                      </button>
                    </div>
                    <div className="p-4 sm:p-5 space-y-4 overflow-y-auto custom-scrollbar">
                      {/* Save Current Model As Brand-New Saved Copy */}
                <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-indigo-950">
                      <Copy size={14} />
                      <span>Salvar Modelo Atual como Novo</span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Cria uma cópia independente do layout atual em Modelos Salvos sem alterar o modelo original.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openSaveAsNewModal}
                    className="px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Copy size={12} />
                    <span>Salvar como Novo Modelo</span>
                  </button>
                </div>

                {/* Create Brand-New Model From Scratch */}
                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-950">
                      <Plus size={14} />
                      <span>Inserir Novo Modelo do Zero</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowNewModelForm((prev) => !prev)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors',
                        showNewModelForm
                          ? 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                          : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      )}
                    >
                      {showNewModelForm ? (
                        <>
                          <X size={12} />
                          <span>Fechar</span>
                        </>
                      ) : (
                        <>
                          <Plus size={12} />
                          <span>Novo Modelo do Zero</span>
                        </>
                      )}
                    </button>
                  </div>

                  {!showNewModelForm ? (
                    <p className="text-[11px] text-slate-600">
                      Crie um certificado totalmente novo em branco ou partindo de uma estrutura inicial, salvo separadamente em Modelos Salvos.
                    </p>
                  ) : (
                    <div className="space-y-2.5 pt-1">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                          Nome do Novo Modelo
                        </label>
                        <input
                          type="text"
                          value={newModelName}
                          onChange={(e) => setNewModelName(e.target.value)}
                          placeholder="Ex: Certificado Curso Especial 2026"
                          className="w-full px-2.5 py-1.5 bg-white border border-emerald-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/25"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                          Ponto de Partida
                        </label>
                        <select
                          value={newModelStarter}
                          onChange={(e) =>
                            setNewModelStarter(
                              e.target.value as
                                | 'blank'
                                | 'formal_a4'
                                | 'formacao_marinheiros'
                                | 'expedito'
                            )
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-emerald-200 rounded-lg text-xs font-semibold text-slate-800"
                        >
                          <option value="blank">Folha em Branco (totalmente limpa do zero)</option>
                          <option value="formal_a4">
                            Layout Formal (A4 Paisagem — Respiro Visual)
                          </option>
                          <option value="formacao_marinheiros">
                            Base Formação de Marinheiros
                          </option>
                          <option value="expedito">Base Cursos Expeditos</option>
                        </select>
                      </div>
                      <p className="text-[10px] text-slate-600 leading-snug">
                        O novo modelo será adicionado como um registro independente em Modelos Salvos sem alterar os modelos já vinculados às turmas.
                      </p>
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={handleCreateNewModelFromScratch}
                          disabled={creatingNewModel}
                          className="flex-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {creatingNewModel ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Plus size={13} />
                          )}
                          <span>Criar Modelo e Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowNewModelForm(false);
                            setNewModelName('');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Search & Filters for Saved Models */}
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                        Localizar Modelos Salvos ({filteredSavedTemplates.length}/{savedTemplates.length})
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Busque por nome, título, turma ou filtre por tipo e orientação.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={loadSavedTemplates}
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer shrink-0"
                      title="Atualizar lista"
                    >
                      <RefreshCw size={14} />
                    </button>
                  </div>

                  <div className="relative">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={modelSearchQuery}
                      onChange={(e) => setModelSearchQuery(e.target.value)}
                      placeholder="Buscar modelo por nome, título ou turma..."
                      className="w-full pl-8 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    {modelSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setModelSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        title="Limpar busca"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: 'all' as const, label: 'Todos' },
                      { id: 'linked' as const, label: 'Com Turma' },
                      { id: 'general' as const, label: 'Gerais' },
                      { id: 'portrait' as const, label: 'Retrato' },
                      { id: 'landscape' as const, label: 'Paisagem' },
                    ].map((flt) => (
                      <button
                        key={flt.id}
                        type="button"
                        onClick={() => setModelFilterMode(flt.id)}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer',
                          modelFilterMode === flt.id
                            ? 'bg-blue-900 text-white border-blue-950'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        )}
                      >
                        {flt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {loadingTemplates ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 size={16} className="animate-spin" />
                    <span>Carregando modelos...</span>
                  </div>
                ) : savedTemplates.length === 0 ? (
                  <div className="p-6 text-center rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 space-y-2.5">
                    <BookmarkCheck size={24} className="mx-auto text-slate-400" />
                    <p>Nenhum modelo personalizado salvo ainda.</p>
                    <p className="text-[11px]">
                      Clique em &ldquo;Salvar em Modelos&rdquo; no topo ou crie um novo modelo abaixo.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowNewModelForm(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus size={13} />
                      <span>Inserir Novo Modelo do Zero</span>
                    </button>
                  </div>
                ) : filteredSavedTemplates.length === 0 ? (
                  <div className="p-6 text-center rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 space-y-2">
                    <p>Nenhum modelo encontrado para o filtro atual.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setModelSearchQuery('');
                        setModelFilterMode('all');
                      }}
                      className="px-3 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold hover:bg-slate-100 cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredSavedTemplates.map((rec, idx) => {
                      const td = rec.template_data;
                      const linkedTurmaId = rec.turma_id || td?.turmaId || null;
                      const linkedTurmaLabel = getTurmaDisplayLabel(linkedTurmaId);
                      const isActiveModel = Boolean(template.id && rec.id === template.id);
                      const isPortraitModel = td?.orientacao === 'portrait';
                      const savedTimestamp = rec.data_emissao || rec.created_at;
                      const isRenamingThis = renamingModelId === rec.id;

                      return (
                        <div
                          key={rec.id}
                          className={cn(
                            'p-3 rounded-xl border space-y-2 transition-colors',
                            isActiveModel
                              ? 'bg-blue-50/80 border-blue-400 shadow-2xs'
                              : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                          )}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <span
                                className={cn(
                                  'w-6 h-6 rounded-lg text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5',
                                  isActiveModel
                                    ? 'bg-blue-900 text-white'
                                    : 'bg-slate-200 text-slate-700'
                                )}
                              >
                                {idx + 1}
                              </span>
                              <div className="min-w-0 flex-1 space-y-1">
                                {isRenamingThis ? (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      autoFocus
                                      value={renamingModelValue}
                                      onChange={(e) => setRenamingModelValue(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          void handleRenameSavedModel(rec.id, renamingModelValue);
                                        } else if (e.key === 'Escape') {
                                          setRenamingModelId(null);
                                        }
                                      }}
                                      className="flex-1 px-2 py-1 bg-white border border-blue-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleRenameSavedModel(rec.id, renamingModelValue)
                                      }
                                      className="px-2 py-1 rounded-lg bg-blue-900 text-white text-[10px] font-bold cursor-pointer"
                                    >
                                      Salvar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setRenamingModelId(null)}
                                      className="p-1 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="text-xs font-black text-slate-900 truncate">
                                      {td?.nomeModelo || 'Modelo de Certificado'}
                                    </p>
                                    {isActiveModel && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black uppercase">
                                        Editando agora
                                      </span>
                                    )}
                                  </div>
                                )}

                                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600">
                                  <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-bold text-slate-700">
                                    {isPortraitModel ? 'Retrato' : 'Paisagem'}
                                  </span>
                                  <span>
                                    {td?.scope === 'expedito'
                                      ? 'Cursos Expeditos'
                                      : td?.scope === 'geral'
                                        ? 'Modelo Geral'
                                        : 'Formação de Marinheiros'}
                                  </span>
                                  {savedTimestamp && (
                                    <span>
                                      • Salvo em{' '}
                                      {new Date(savedTimestamp).toLocaleDateString('pt-BR')}{' '}
                                      às{' '}
                                      {new Date(savedTimestamp).toLocaleTimeString('pt-BR', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </span>
                                  )}
                                </div>

                                {td?.titulo && (
                                  <p className="text-[10px] text-slate-500 truncate">
                                    Título: &ldquo;{td.titulo}&rdquo;
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  handleLoadSavedTemplateRecord(rec, {
                                    syncPreviewTurma: !selectedTurmaId,
                                    closeModal: true,
                                  })
                                }
                                className={cn(
                                  'px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors',
                                  isActiveModel
                                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                    : 'bg-blue-900 hover:bg-blue-950 text-white'
                                )}
                              >
                                {isActiveModel ? 'Em uso' : 'Abrir'}
                              </button>
                              {canEdit && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRenamingModelId(rec.id);
                                      setRenamingModelValue(td?.nomeModelo || 'Modelo de Certificado');
                                    }}
                                    className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                                    title="Renomear modelo"
                                  >
                                    <Pencil size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateSavedModel(rec)}
                                    className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-indigo-50 text-indigo-700 cursor-pointer"
                                    title="Duplicar modelo"
                                  >
                                    <Copy size={12} />
                                  </button>
                                </>
                              )}
                              {associateTurmaId && associateTurmaId !== linkedTurmaId && canEdit && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAssociateTemplateToTurma(associateTurmaId, {
                                      ...td,
                                      id: rec.id,
                                    })
                                  }
                                  disabled={associatingTurma}
                                  className="px-2 py-1 rounded-lg bg-white border border-blue-200 hover:bg-blue-50 text-blue-800 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                                  title="Associar este modelo salvo à turma selecionada"
                                >
                                  <Link2 size={11} />
                                  <span>Vincular</span>
                                </button>
                              )}
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSavedTemplate(rec.id)}
                                  className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                                  title="Excluir modelo"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 text-[10px]">
                            <Link2
                              size={11}
                              className={linkedTurmaLabel ? 'text-emerald-700' : 'text-slate-400'}
                            />
                            <span
                              className={
                                linkedTurmaLabel
                                  ? 'font-bold text-emerald-800 truncate'
                                  : 'text-slate-500'
                              }
                            >
                              {linkedTurmaLabel
                                ? `Turma vinculada: ${linkedTurmaLabel}`
                                : 'Sem turma vinculada (modelo geral)'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                    </div>
                  </div>
            ) : editorTab === 'biblioteca' ? (
              <CertificateLibraryPanel
                assets={allLibraryAssets}
                template={template}
                activeCategory={libraryCategory}
                onChangeCategory={setLibraryCategory}
                onClose={() => setEditorTab('frente')}
                onApplyAsset={handleApplyLibraryAssetToTarget}
                onUploadToLibrary={handleUploadToLibrary}
                onDownloadAsset={handleDownloadLibraryAsset}
                onRenameAsset={handleRenameLibraryAsset}
                onDeleteAsset={handleDeleteLibraryAsset}
                hiddenAssetsCount={hiddenLibraryAssetKeys.length}
                onRestoreDefaultAssets={handleRestoreDefaultLibraryAssets}
                canEdit={canEdit}
              />
            ) : selectedObject === 'modeloGeral' ? (
              <CertificateInspectorPanel
                selectedObject={selectedObject}
                template={template}
                setTemplate={setTemplate}
                onSelectObject={handleSelectObjectOnSheet}
                onClose={() => setSelectedObject(null)}
                dragMoveEnabled={dragMoveEnabled}
                onToggleDragMove={() => setDragMoveEnabled((v) => !v)}
                selectedStudentObj={selectedStudentObj}
                activeStudentContext={activeStudentContext}
                isEditingIndividualBody={isEditingIndividualBody}
                activeBodyTextValue={activeBodyTextValue}
                updateActiveBodyText={updateActiveBodyText}
                handleEnableIndividualBody={handleEnableIndividualBody}
                handleRestoreDefaultBodyForStudent={handleRestoreDefaultBodyForStudent}
                applyInlineBodyFormat={applyInlineBodyFormat}
                insertPlaceholder={insertPlaceholder}
                bodyTextareaRef={bodyTextareaRef}
                customStudentRank={customStudentRank}
                setCustomStudentRank={setCustomStudentRank}
                customStudentName={customStudentName}
                setCustomStudentName={setCustomStudentName}
                customStudentGenero={customStudentGenero}
                setCustomStudentGenero={setCustomStudentGenero}
                customCourseName={customCourseName}
                setCustomCourseName={setCustomCourseName}
                handleImageUpload={handleImageUpload}
                effectiveBackPreviewRows={effectiveBackPreviewRows}
                totalHorasLabel={totalHorasLabel}
                mediaFinalLabel={mediaFinalLabel}
                useTurmaStudentGrades={useTurmaStudentGrades}
                handleSyncDisciplinesFromTurma={handleSyncDisciplinesFromTurma}
                handleConsolidateTemplateRowsByModule={handleConsolidateTemplateRowsByModule}
                handleAddDisciplineRow={handleAddDisciplineRow}
                handleUpdateDisciplineRow={handleUpdateDisciplineRow}
                handleRemoveDisciplineRow={handleRemoveDisciplineRow}
                handleMoveDisciplineRow={handleMoveDisciplineRow}
                libraryAssets={allLibraryAssets}
                onApplyLibraryAsset={handleApplyLibraryAssetToTarget}
                onDownloadLibraryAsset={handleDownloadLibraryAsset}
                onRenameLibraryAsset={canEdit ? handleRenameLibraryAsset : undefined}
                onDeleteLibraryAsset={canEdit ? handleDeleteLibraryAsset : undefined}
                onSaveCurrentAssetToLibrary={handleSaveCurrentAssetToLibrary}
                onOpenLibrary={(category) => {
                  setLibraryCategory(category);
                  setSelectedObject(null);
                  setEditorTab('biblioteca');
                }}
                onAddCustomTextBox={handleAddCustomTextBox}
                placingTextBoxId={placingTextBoxId}
                onTogglePlaceTextBox={(id) => setPlacingTextBoxId(id)}
              />
            ) : null}
                </div>
              </div>
            )}

        {/* SIDE-BY-SIDE WORKSPACE: Relação de Certificados Salvos + Controles Laterais ao lado do Certificado */}
        <div className="grid grid-cols-1 gap-4 items-start lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
          <aside
            aria-label="Certificados Salvos e Controles Laterais"
            className="w-full flex flex-col gap-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto custom-scrollbar lg:pr-0.5"
          >
            {/* Card 1: Relação de Certificados Salvos (recolhível sem ocultar os controles abaixo) */}
            <div className="w-full bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col shrink-0">
              <div
                className={cn(
                  'px-3.5 py-2.5 bg-slate-50/70 flex items-center justify-between gap-2 shrink-0',
                  showSavedSidebar && 'border-b border-slate-200'
                )}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <BookmarkCheck size={15} className="text-blue-900 shrink-0" />
                    <h2 className="text-xs font-black uppercase tracking-wider text-slate-900 truncate">
                      Certificados Salvos
                    </h2>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {savedTemplates.length}{' '}
                    {savedTemplates.length === 1 ? 'modelo salvo' : 'modelos salvos'}
                    {showSavedSidebar ? ' · clique para exibir' : ' · recolhido'}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={loadSavedTemplates}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                    title="Atualizar lista de certificados salvos"
                  >
                    <RefreshCw size={13} className={loadingTemplates ? 'animate-spin' : ''} />
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedObject(null);
                        setShowNewModelForm(true);
                        setEditorTab('modelos');
                      }}
                      className="px-2 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-900"
                      title="Criar novo certificado do zero"
                    >
                      <Plus size={12} />
                      <span>Novo</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowSavedSidebar((prev) => !prev)}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                    title={showSavedSidebar ? 'Recolher lista de salvos' : 'Expandir lista de salvos'}
                    aria-label={
                      showSavedSidebar
                        ? 'Recolher relação de certificados salvos'
                        : 'Expandir relação de certificados salvos'
                    }
                    aria-expanded={showSavedSidebar}
                  >
                    {showSavedSidebar ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
                  </button>
                </div>
              </div>

              {showSavedSidebar && (
                <>
                  <div className="p-2.5 border-b border-slate-100 space-y-2 shrink-0">
                    <div className="relative">
                      <Search
                        size={13}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        value={modelSearchQuery}
                        onChange={(e) => setModelSearchQuery(e.target.value)}
                        placeholder="Buscar certificado salvo..."
                        className="w-full pl-8 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                      {modelSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setModelSearchQuery('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                          title="Limpar busca"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-lg">
                      {[
                        { id: 'all' as const, label: 'Todos' },
                        { id: 'linked' as const, label: 'Turma' },
                        { id: 'general' as const, label: 'Gerais' },
                      ].map((flt) => (
                        <button
                          key={flt.id}
                          type="button"
                          onClick={() => setModelFilterMode(flt.id)}
                          className={cn(
                            'px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer',
                            modelFilterMode === flt.id
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          )}
                        >
                          {flt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-2 space-y-1.5 overflow-y-auto custom-scrollbar max-h-[195px] xl:max-h-[220px]">
                    {loadingTemplates ? (
                      <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                        <Loader2 size={15} className="animate-spin" />
                        <span>Carregando certificados...</span>
                      </div>
                    ) : savedTemplates.length === 0 ? (
                      <div className="p-3.5 text-center rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 space-y-2">
                        <p>Nenhum certificado salvo ainda.</p>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={handleSaveActiveModelNow}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold cursor-pointer"
                          >
                            <Save size={12} />
                            <span>Salvar Certificado Atual</span>
                          </button>
                        )}
                      </div>
                    ) : filteredSavedTemplates.length === 0 ? (
                      <div className="p-3.5 text-center rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 space-y-2">
                        <p>Nenhum certificado corresponde ao filtro.</p>
                        <button
                          type="button"
                          onClick={() => {
                            setModelSearchQuery('');
                            setModelFilterMode('all');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold hover:bg-slate-100 cursor-pointer"
                        >
                          Limpar filtros
                        </button>
                      </div>
                    ) : (
                      filteredSavedTemplates.map((rec, idx) => {
                        const td = rec.template_data;
                        const linkedTurmaId = rec.turma_id || td?.turmaId || null;
                        const linkedTurmaLabel = getTurmaDisplayLabel(linkedTurmaId);
                        const isActiveModel = Boolean(template.id && rec.id === template.id);
                        const isPortraitModel = td?.orientacao === 'portrait';
                        const isRenamingThis = renamingModelId === rec.id;

                        return (
                          <div
                            key={rec.id}
                            className={cn(
                              'rounded-xl border transition-all',
                              isActiveModel
                                ? 'bg-blue-50/85 border-blue-900 shadow-2xs'
                                : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/80'
                            )}
                          >
                            {isRenamingThis ? (
                              <div className="p-2 flex items-center gap-1.5">
                                <input
                                  type="text"
                                  autoFocus
                                  value={renamingModelValue}
                                  onChange={(e) => setRenamingModelValue(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleRenameSavedModel(rec.id, renamingModelValue);
                                    } else if (e.key === 'Escape') {
                                      setRenamingModelId(null);
                                    }
                                  }}
                                  className="flex-1 min-w-0 px-2 py-1 bg-white border border-blue-400 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleRenameSavedModel(rec.id, renamingModelValue)
                                  }
                                  className="px-2 py-1 rounded-lg bg-blue-900 text-white text-[10px] font-bold cursor-pointer shrink-0"
                                >
                                  Salvar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenamingModelId(null)}
                                  className="p-1 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer shrink-0"
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-stretch gap-1 p-1.5">
                                <button
                                  type="button"
                                  aria-pressed={isActiveModel}
                                  onClick={() =>
                                    handleLoadSavedTemplateRecord(rec, {
                                      syncPreviewTurma: !selectedTurmaId,
                                    })
                                  }
                                  className="flex-1 min-w-0 text-left rounded-lg px-1.5 py-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-900"
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span
                                      className={cn(
                                        'text-xs font-bold truncate',
                                        isActiveModel ? 'text-blue-950' : 'text-slate-900'
                                      )}
                                    >
                                      {idx + 1}. {td?.nomeModelo || 'Modelo de Certificado'}
                                    </span>
                                    {isActiveModel && (
                                      <span className="text-[10px] font-black text-blue-900 shrink-0">
                                        Em exibição
                                      </span>
                                    )}
                                  </div>

                                  <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                                    <span>{isPortraitModel ? 'Retrato' : 'Paisagem'}</span>
                                    <span aria-hidden="true"> · </span>
                                    <span className={linkedTurmaLabel ? 'text-slate-700 font-medium' : ''}>
                                      {linkedTurmaLabel || 'Modelo geral'}
                                    </span>
                                  </div>

                                  {td?.titulo && (
                                    <p className="mt-0.5 text-[10px] text-slate-400 truncate">
                                      {td.titulo}
                                    </p>
                                  )}
                                </button>

                                {canEdit && (
                                  <div className="flex flex-col justify-center gap-0.5 shrink-0 border-l border-slate-100 pl-1">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setRenamingModelId(rec.id);
                                        setRenamingModelValue(
                                          td?.nomeModelo || 'Modelo de Certificado'
                                        );
                                      }}
                                      className="p-1 rounded hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 cursor-pointer"
                                      title="Renomear certificado salvo"
                                    >
                                      <Pencil size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleDuplicateSavedModel(rec);
                                      }}
                                      className="p-1 rounded hover:bg-indigo-100 text-slate-500 hover:text-indigo-800 cursor-pointer"
                                      title="Duplicar certificado salvo"
                                    >
                                      <Copy size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleDeleteSavedTemplate(rec.id);
                                      }}
                                      className="p-1 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-700 cursor-pointer"
                                      title="Excluir certificado salvo"
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="px-3 py-2 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedObject(null);
                        setEditorTab('modelos');
                      }}
                      className="text-[11px] font-bold text-blue-900 hover:underline cursor-pointer"
                    >
                      Gerenciar / Criar do zero
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={openSaveAsNewModal}
                        className="text-[11px] font-bold text-slate-600 hover:text-slate-900 cursor-pointer flex items-center gap-1"
                        title="Salvar cópia independente do certificado atual"
                      >
                        <Copy size={11} />
                        <span>Salvar Cópia</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Card 2: Controles de Visualização, Edição & Modelos e Exportação PDF (sempre visíveis ao lado do certificado) */}
            <div className="w-full bg-white rounded-2xl border border-slate-200 shadow-xs p-3 space-y-3 shrink-0">
              {/* Subseção 1: Visualização & Navegação */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                    Visualização
                  </span>
                  {turmaStudents.length > 1 && (
                    <div className="inline-flex items-center gap-1 border border-slate-200 rounded-md px-1 py-0.5 bg-slate-50">
                      <button
                        type="button"
                        onClick={() => {
                          const prevIdx =
                            (currentStudentIndex - 1 + turmaStudents.length) %
                            turmaStudents.length;
                          setSelectedStudentId(turmaStudents[prevIdx].id);
                        }}
                        className="p-0.5 hover:bg-slate-200/70 rounded cursor-pointer text-slate-600"
                        title="Aluno anterior"
                      >
                        <ChevronLeft size={13} />
                      </button>
                      <span className="text-[10px] font-bold text-slate-700 px-1 tabular-nums">
                        Aluno {currentStudentIndex >= 0 ? currentStudentIndex + 1 : 1}/{turmaStudents.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const nextIdx = (currentStudentIndex + 1) % turmaStudents.length;
                          setSelectedStudentId(turmaStudents[nextIdx].id);
                        }}
                        className="p-0.5 hover:bg-slate-200/70 rounded cursor-pointer text-slate-600"
                        title="Próximo aluno"
                      >
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  )}
                </div>

                <div
                  className="grid grid-cols-3 gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200/80"
                  role="group"
                  aria-label="Modo de visualização da folha"
                >
                  {[
                    { id: 'both', label: 'Frente e Verso', tip: 'Exibir frente e verso juntos' },
                    { id: 'front', label: 'Somente Frente', tip: 'Exibir apenas a frente do certificado' },
                    { id: 'back', label: 'Somente Verso', tip: 'Exibir apenas o verso do certificado' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPreviewMode(m.id as any)}
                      title={m.tip}
                      className={cn(
                        'px-1 py-1.5 rounded-md text-[10.5px] font-bold transition-all cursor-pointer text-center leading-tight',
                        previewMode === m.id
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div
                  className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200/80"
                  role="group"
                  aria-label="Orientação da folha A4"
                >
                  {[
                    { id: 'landscape' as const, label: 'Paisagem', tip: 'Folha A4 na horizontal (29,7 × 21 cm)' },
                    { id: 'portrait' as const, label: 'Retrato', tip: 'Folha A4 na vertical (21 × 29,7 cm)' },
                  ].map((ori) => (
                    <button
                      key={ori.id}
                      type="button"
                      onClick={() =>
                        setTemplate((prev) => ({
                          ...prev,
                          orientacao: ori.id,
                        }))
                      }
                      title={ori.tip}
                      className={cn(
                        'px-2 py-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5',
                        sheetOrientation === ori.id
                          ? 'bg-blue-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'border-[1.5px] rounded-[2px] shrink-0',
                          ori.id === 'landscape' ? 'w-3.5 h-2.5' : 'w-2.5 h-3.5',
                          sheetOrientation === ori.id ? 'border-white' : 'border-slate-500'
                        )}
                      />
                      <span>{ori.label}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <div
                    className="flex-1 min-w-0 inline-flex items-center gap-1.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5"
                    title="Ajustar zoom da pré-visualização"
                  >
                    <Eye size={13} className="text-slate-500 shrink-0" />
                    <input
                      type="range"
                      min={60}
                      max={115}
                      step={5}
                      value={manualZoom}
                      onChange={(e) => setManualZoom(Number(e.target.value))}
                      className="flex-1 min-w-0 accent-slate-800 cursor-pointer"
                    />
                    <span className="font-mono text-[11px] font-bold w-8 text-right tabular-nums shrink-0">
                      {manualZoom}%
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setFullscreenZoom(100);
                      setFullscreenPreview(true);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white hover:bg-slate-900 text-slate-800 hover:text-white border border-slate-200 hover:border-slate-900 transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0"
                    title="Abrir visualização do certificado em tela toda (Frente e Verso)"
                  >
                    <Maximize2 size={13} />
                    <span>Tela Toda</span>
                  </button>
                </div>
              </div>

              {/* Subseção 2: Edição & Modelos */}
              <div className="border-t border-slate-100 pt-2.5 space-y-2">
                <span className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                  Edição &amp; Modelos
                </span>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDragMoveEnabled((v) => {
                        const next = !v;
                        if (next) setInlineTextEditMode(false);
                        return next;
                      });
                    }}
                    className={cn(
                      'px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 border text-center',
                      dragMoveEnabled
                        ? 'bg-blue-700 text-white border-blue-800 shadow-xs'
                        : 'bg-white text-blue-800 border-blue-200 hover:bg-blue-50'
                    )}
                    title="Exibe guias pontilhadas em todos os itens móveis; você também pode clicar e arrastar qualquer item diretamente na folha"
                  >
                    <Move size={13} className="shrink-0" />
                    <span className="truncate">{dragMoveEnabled ? 'Guias Visíveis' : 'Mover na Folha'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setInlineTextEditMode((v) => {
                        const next = !v;
                        if (next) {
                          setDragMoveEnabled(false);
                          setClickMenuContext(null);
                        }
                        return next;
                      });
                    }}
                    className={cn(
                      'px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 border text-center',
                      inlineTextEditMode
                        ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                        : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50'
                    )}
                    title="Clique diretamente em qualquer texto do certificado para digitar e editar com o teclado e o mouse"
                  >
                    <Type size={13} className="shrink-0" />
                    <span className="truncate">
                      {inlineTextEditMode ? 'Digitando na Folha' : 'Digitar Texto'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (selectedObject === 'modeloGeral' && editorTab !== 'modelos') {
                        setSelectedObject(null);
                      } else {
                        setEditorTab('frente');
                        setSelectedObject('modeloGeral');
                      }
                    }}
                    className={cn(
                      'px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 border text-center',
                      selectedObject === 'modeloGeral' && editorTab !== 'modelos'
                        ? 'bg-slate-800 text-white border-slate-900 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    )}
                    title="Abrir ou fechar configurações gerais do modelo"
                  >
                    <Settings size={13} className="shrink-0" />
                    <span className="truncate">Config. Modelo</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (editorTab === 'modelos') {
                        setEditorTab('frente');
                      } else {
                        setSelectedObject(null);
                        setEditorTab('modelos');
                      }
                    }}
                    className={cn(
                      'px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 border text-center',
                      editorTab === 'modelos'
                        ? 'bg-blue-900 text-white border-blue-950 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    )}
                    title="Abrir ou fechar Modelos Salvos"
                  >
                    <BookmarkCheck size={13} className="shrink-0" />
                    <span className="truncate">Modelos Salvos</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (editorTab === 'biblioteca') {
                        setEditorTab('frente');
                      } else {
                        setSelectedObject(null);
                        setEditorTab('biblioteca');
                      }
                    }}
                    className={cn(
                      'px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 border text-center',
                      editorTab === 'biblioteca'
                        ? 'bg-blue-900 text-white border-blue-950 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    )}
                    title="Abrir ou fechar Biblioteca de Brasões, Marcas d'Água e Molduras"
                  >
                    <FolderOpen size={13} className="shrink-0" />
                    <span className="truncate">Biblioteca</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleStartBlankSheet}
                    className="px-2 py-1.5 rounded-lg text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5 text-center"
                    title="Abrir uma folha A4 totalmente em branco para iniciar uma nova edição sem alterar modelos salvos"
                  >
                    <FilePlus size={13} className="shrink-0" />
                    <span className="truncate">Folha em Branco</span>
                  </button>

                  <button
                    type="button"
                    onClick={openSaveAsNewModal}
                    className="col-span-2 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 hover:border-emerald-700 shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    title="Salvar uma cópia do modelo atual como um novo modelo independente"
                  >
                    <Copy size={13} className="shrink-0" />
                    <span>Salvar como Novo</span>
                  </button>
                </div>
              </div>

              {/* Subseção 3: Exportação em PDF */}
              <div className="border-t border-slate-100 pt-2.5 space-y-2">
                <span className="block text-[10px] font-black uppercase tracking-wider text-indigo-800/80">
                  Exportar PDF
                </span>

                <div
                  className={cn(
                    'grid gap-1.5',
                    selectedTurmaId && turmaStudents.length > 0 ? 'grid-cols-2' : 'grid-cols-1'
                  )}
                >
                  <button
                    type="button"
                    onClick={handleDownloadIndividualPDF}
                    disabled={exportingPDF}
                    className="px-2.5 py-2 rounded-lg text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                    title="Baixar PDF do aluno selecionado (Frente e Verso)"
                  >
                    {exportingPDF && !batchProgress ? (
                      <Loader2 size={13} className="animate-spin shrink-0" />
                    ) : (
                      <Download size={13} className="shrink-0" />
                    )}
                    <span>PDF do Aluno</span>
                  </button>

                  {selectedTurmaId && turmaStudents.length > 0 && (
                    <button
                      type="button"
                      onClick={handleDownloadBatchPDF}
                      disabled={exportingPDF || batchSelectedIds.length === 0}
                      className="px-2.5 py-2 rounded-lg text-[11px] font-bold bg-blue-800 hover:bg-blue-900 text-white shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                      title="Baixar todos os certificados da turma selecionada em lote"
                    >
                      {batchProgress ? (
                        <>
                          <Loader2 size={13} className="animate-spin shrink-0" />
                          <span>
                            {batchProgress.current}/{batchProgress.total}
                          </span>
                        </>
                      ) : (
                        <>
                          <Download size={13} className="shrink-0" />
                          <span className="truncate">
                            Turma ({batchSelectedIds.length})
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </aside>

        {/* ALWAYS FULL-WIDTH LARGE PREVIEW (Frente e Verso — Certificado no topo) */}
        <div
          ref={previewContainerRef}
          className="w-full min-w-0 bg-slate-100 rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4"
        >
          {dragMoveEnabled && (
            <div className="px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-[11px] font-semibold text-blue-900 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Move size={13} className="shrink-0" />
                Guias de movimentação visíveis: clique e arraste livremente por toda a folha ({isPortraitSheet ? 'A4 Retrato' : 'A4 Paisagem'}) os Brasões, Marca d&apos;Água, Título, Texto Principal, Data, Assinaturas e Quadro do Verso.
              </span>
              <button
                type="button"
                onClick={() => setDragMoveEnabled(false)}
                className="px-2 py-0.5 rounded bg-white border border-blue-200 text-[10px] font-bold text-blue-800 hover:bg-blue-100 cursor-pointer shrink-0"
              >
                Concluir
              </button>
            </div>
          )}

          {inlineTextEditMode && (
            <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-950 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Type size={13} className="shrink-0 text-emerald-700" />
                Modo Digitar no Certificado ativo: clique com o mouse em qualquer texto (Título, Corpo, Data, Assinaturas, Caixas ou Tabela do Verso) para digitar com o teclado. Use Esc ou clique fora para confirmar.
              </span>
              <button
                type="button"
                onClick={() => setInlineTextEditMode(false)}
                className="px-2 py-0.5 rounded bg-white border border-emerald-300 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer shrink-0"
              >
                Concluir
              </button>
            </div>
          )}

          {placingTextBoxId && (
            <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-[11px] font-semibold text-amber-950 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Crosshair size={14} className="shrink-0 text-amber-700" />
                Modo Posicionar Caixa de Texto ativo: clique em qualquer lugar da Frente ou do Verso para posicionar a caixa selecionada.
              </span>
              <button
                type="button"
                onClick={() => setPlacingTextBoxId(null)}
                className="px-2 py-0.5 rounded bg-white border border-amber-300 text-[10px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer shrink-0"
              >
                Cancelar
              </button>
            </div>
          )}

          {!template.titulo?.trim() && !template.textoCorpo?.trim() && (
            <div className="px-3.5 py-2 rounded-xl bg-white border border-blue-200/80 shadow-2xs flex items-center gap-2 text-xs text-slate-700">
              <MousePointerClick size={15} className="text-blue-700 shrink-0" />
              <span>
                <strong>Folha em Branco:</strong> clique com o <strong>botão esquerdo</strong>{' '}
                em qualquer ponto da folha para abrir o popup de opções; com o{' '}
                <strong>botão direito</strong>, selecione os itens para trabalhar direto na folha sem abrir o popup.
              </span>
            </div>
          )}

          {/* Preview Sheets */}
          <div className="flex flex-col items-center gap-6 overflow-x-auto pb-2">
            {(previewMode === 'both' || previewMode === 'front') && (
              <div className="space-y-1.5 flex flex-col items-center">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  Página 1 — Frente do Certificado (A4 {isPortraitSheet ? 'Retrato' : 'Paisagem'})
                </span>
                <CertificateSheet
                  template={template}
                  student={activeStudentContext}
                  side="front"
                  scale={effectiveScale}
                  interactiveDrag={dragMoveEnabled}
                  textEditMode={inlineTextEditMode}
                  selectedObject={selectedObject}
                  onSelectObject={handleSelectObjectOnSheet}
                  onOpenClickMenu={setClickMenuContext}
                  onCloseClickMenu={() => setClickMenuContext(null)}
                  onRightClickSelectObject={handleRightClickSelectObject}
                  onUpdateTemplate={setTemplate}
                  inlineEditRequest={inlineEditRequest}
                  placingTextBoxId={placingTextBoxId}
                  onPlaceTextBoxAt={handlePlaceTextBoxAt}
                />
              </div>
            )}

            {(previewMode === 'both' || previewMode === 'back') && (
              <div className="space-y-1.5 flex flex-col items-center">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  Página 2 — Verso do Certificado (A4 {isPortraitSheet ? 'Retrato' : 'Paisagem'} • Disciplinas e Notas)
                </span>
                <CertificateSheet
                  template={template}
                  student={activeStudentContext}
                  side="back"
                  scale={effectiveScale}
                  interactiveDrag={dragMoveEnabled}
                  textEditMode={inlineTextEditMode}
                  selectedObject={selectedObject}
                  onSelectObject={handleSelectObjectOnSheet}
                  onOpenClickMenu={setClickMenuContext}
                  onCloseClickMenu={() => setClickMenuContext(null)}
                  onRightClickSelectObject={handleRightClickSelectObject}
                  onUpdateTemplate={setTemplate}
                  onManualEditBackDisciplines={handleManualEditBackDisciplines}
                  inlineEditRequest={inlineEditRequest}
                  placingTextBoxId={placingTextBoxId}
                  onPlaceTextBoxAt={handlePlaceTextBoxAt}
                />
              </div>
            )}
          </div>
        </div>
        </div>
          </div>
        );
      })()}

      {/* Fullscreen Finalization Preview Overlay (Frente e Verso em Tela Toda) */}
      {fullscreenPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-sm flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Visualização em Tela Toda do Certificado"
        >
          <div className="bg-slate-900/95 border-b border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-white shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-blue-600/20 border border-blue-500/30 text-blue-300 flex items-center justify-center shrink-0">
                <Award size={16} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-black uppercase tracking-wider text-white truncate">
                  {activeStudentContext.nomeExibicao}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {activeStudentContext.cursoNome}
                  {activeStudentContext.turmaNome ? ` • ${activeStudentContext.turmaNome}` : ''}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl border border-slate-700">
                {[
                  { id: 'both', label: 'Frente e Verso' },
                  { id: 'front', label: 'Frente' },
                  { id: 'back', label: 'Verso' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPreviewMode(m.id as 'both' | 'front' | 'back')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                      previewMode === m.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-300 hover:text-white hover:bg-slate-700'
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {previewMode === 'both' && (
                <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl border border-slate-700">
                  <button
                    type="button"
                    onClick={() => setFullscreenLayout('stacked')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                      fullscreenLayout === 'stacked'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-slate-700'
                    )}
                  >
                    Em Pilha
                  </button>
                  <button
                    type="button"
                    onClick={() => setFullscreenLayout('sideBySide')}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                      fullscreenLayout === 'sideBySide'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-slate-700'
                    )}
                  >
                    Lado a Lado
                  </button>
                </div>
              )}

              {turmaStudents.length > 1 && (
                <div className="flex items-center gap-1 bg-slate-800 border border-slate-700 rounded-xl px-2 py-1">
                  <button
                    type="button"
                    onClick={() => {
                      const prevIdx =
                        (currentStudentIndex - 1 + turmaStudents.length) % turmaStudents.length;
                      setSelectedStudentId(turmaStudents[prevIdx].id);
                    }}
                    className="p-0.5 hover:bg-slate-700 rounded cursor-pointer text-slate-200"
                    title="Aluno anterior"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <span className="text-[11px] font-bold text-slate-200 px-1.5">
                    {currentStudentIndex >= 0 ? currentStudentIndex + 1 : 1}/{turmaStudents.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = (currentStudentIndex + 1) % turmaStudents.length;
                      setSelectedStudentId(turmaStudents[nextIdx].id);
                    }}
                    className="p-0.5 hover:bg-slate-700 rounded cursor-pointer text-slate-200"
                    title="Próximo aluno"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs">
                <Eye size={13} className="text-slate-400" />
                <input
                  type="range"
                  min={60}
                  max={135}
                  step={5}
                  value={fullscreenZoom}
                  onChange={(e) => setFullscreenZoom(Number(e.target.value))}
                  className="w-24 accent-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setFullscreenZoom(100)}
                  className="font-mono text-[11px] font-bold text-slate-200 hover:text-white cursor-pointer w-10 text-right"
                  title="Ajustar à tela (100%)"
                >
                  {fullscreenZoom}%
                </button>
              </div>

              <button
                type="button"
                onClick={handleDownloadIndividualPDF}
                disabled={exportingPDF}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {exportingPDF && !batchProgress ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Download size={13} />
                )}
                <span>PDF</span>
              </button>

              <button
                type="button"
                onClick={handlePrintCertificate}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-700 hover:bg-slate-600 text-white transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Printer size={13} />
                <span>Imprimir</span>
              </button>

              <button
                type="button"
                onClick={() => setFullscreenPreview(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-all cursor-pointer flex items-center gap-1.5"
                title="Fechar visualização em tela toda (ESC)"
              >
                <Minimize2 size={13} />
                <span>Sair</span>
                <X size={13} className="opacity-80" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-4 sm:p-6">
            <div
              className={cn(
                'min-h-full flex items-center justify-center',
                previewMode === 'both' && fullscreenLayout === 'sideBySide'
                  ? 'flex-row flex-wrap gap-6 items-start content-center'
                  : 'flex-col gap-8'
              )}
            >
              {(previewMode === 'both' || previewMode === 'front') && (
                <div className="flex flex-col items-center gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                    Página 1 — Frente do Certificado (A4 {isPortraitSheet ? 'Retrato' : 'Paisagem'})
                  </span>
                  <CertificateSheet
                    template={template}
                    student={activeStudentContext}
                    side="front"
                    scale={fullscreenEffectiveScale}
                    interactiveDrag={false}
                  />
                </div>
              )}

              {(previewMode === 'both' || previewMode === 'back') && (
                <div className="flex flex-col items-center gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                    Página 2 — Verso do Certificado (A4 {isPortraitSheet ? 'Retrato' : 'Paisagem'})
                  </span>
                  <CertificateSheet
                    template={template}
                    student={activeStudentContext}
                    side="back"
                    scale={fullscreenEffectiveScale}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Save Current Model As New Model Modal */}
      {showSaveAsNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-900 text-white flex items-center justify-center shrink-0">
                  <Copy size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    Salvar Modelo Atual como Novo
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Será salvo como um novo registro independente em Modelos Salvos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSaveAsNewModal(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                title="Fechar"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700">
                Nome do Novo Modelo
              </label>
              <input
                type="text"
                autoFocus
                value={saveAsNewName}
                onChange={(e) => setSaveAsNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !savingAsNewModel) {
                    e.preventDefault();
                    void handleSaveCurrentAsNewModel();
                  }
                }}
                placeholder="Ex: Modelo Curso Especial 2026"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
              />
              <p className="text-[10px] text-slate-500 leading-snug">
                Mantém todas as configurações atuais de frente, verso, brasões, marca d&apos;água e assinaturas sem sobrescrever o modelo anterior.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowSaveAsNewModal(false)}
                className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveCurrentAsNewModel}
                disabled={savingAsNewModel}
                className="px-4 py-2 rounded-xl bg-blue-900 hover:bg-blue-950 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingAsNewModel ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Copy size={13} />
                )}
                <span>Salvar como Novo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Off-screen Full-Resolution Export Targets (1:1 pixel accuracy for PDF & Print) */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-99999px',
          top: '0px',
          width: `${sheetW}px`,
          pointerEvents: 'none',
          opacity: 1,
          zIndex: -9999,
        }}
      >
        <CertificateSheet
          template={template}
          student={activeStudentContext}
          side="front"
          elementId="cert-export-front"
          scale={1}
        />
        <CertificateSheet
          template={template}
          student={activeStudentContext}
          side="back"
          elementId="cert-export-back"
          scale={1}
        />
        {batchRenderTarget && (
          <>
            <CertificateSheet
              template={template}
              student={batchRenderTarget.student}
              side="front"
              elementId="cert-batch-front"
              scale={1}
            />
            <CertificateSheet
              template={template}
              student={batchRenderTarget.student}
              side="back"
              elementId="cert-batch-back"
              scale={1}
            />
          </>
        )}
      </div>

      {clickMenuContext && !fullscreenPreview && (
        <CertificateClickMenu
          clickContext={clickMenuContext}
          template={template}
          setTemplate={setTemplate}
          onClose={() => setClickMenuContext(null)}
          onSelectObject={handleSelectObjectOnSheet}
          onStartInlineEdit={handleStartInlineEditFromMenu}
          onInsertCustomTextBoxAt={handleInsertCustomTextBoxAt}
          onInsertCustomImageBoxAt={handleInsertCustomImageBoxAt}
          activeBodyTextValue={activeBodyTextValue}
          updateActiveBodyText={updateActiveBodyText}
          isEditingIndividualBody={isEditingIndividualBody}
          libraryAssets={allLibraryAssets}
          onApplyLibraryAsset={handleApplyLibraryAssetToTarget}
        />
      )}
    </div>
  );
}

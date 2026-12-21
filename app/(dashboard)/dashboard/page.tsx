'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback, Fragment } from 'react';
import { useRouter } from 'next/navigation';
import { useI18n } from '@/lib/i18n/LanguageContext';
import { useUser } from '@/lib/auth/UserContext';
import { useDashboardStats } from '@/hooks/useCachedData';
import { supabase } from '@/lib/supabase/client';
import { fetchWithAuth } from '@/lib/api';
import { cn, getCleanTurmaName } from '@/lib/utils';
import Link from 'next/link';
import { 
  Users, 
  BookOpen, 
  GraduationCap,
  Layers as LayersIcon,
  X,
  BookMarked,
  Award,
  KeyRound,
  ArrowRight,
  Quote,
  Sparkles,
  Pencil,
  Check,
  Loader2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MousePointerClick,
  Trash2,
  Maximize2,
  Copy,
  Sprout,
  Lightbulb,
  Filter,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Search,
  RotateCcw,
  FileText,
  Calendar,
  FolderTree,
  LayoutGrid,
  SortAsc,
  Monitor,
  Archive,
  Download,
  Printer,
  ShieldCheck
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import ExchangeRateTicker from '@/components/ExchangeRateTicker';
import HolidaysWidget from '@/components/HolidaysWidget';
import DashboardThoughtWidget from '@/components/DashboardThoughtWidget';
import dynamic from 'next/dynamic';
import { EnergyLoadingBar } from '@/components/EnergyLoadingBar';
const StudentWorkspace = dynamic(
  () => import('@/components/StudentWorkspace').then((m) => m.StudentWorkspace),
  { ssr: false }
);
const AcompanhanteWorkspace = dynamic(
  () => import('@/components/AcompanhanteWorkspace').then((m) => m.AcompanhanteWorkspace),
  { ssr: false }
);
const StudentDetailEditModal = dynamic(
  () => import('@/components/StudentDetailEditModal'),
  { ssr: false }
);
import Image from 'next/image';
import navalMissionLogo from '@/src/assets/images/regenerated_image_1782409801823.png';
import { toast } from 'sonner';
import { downloadElementAsPDF, printElementIsolated } from '@/lib/printDocumentUtils';
import maleAvatar from '@/src/assets/images/avatar_male_1778977230783.png';
import femaleAvatar from '@/src/assets/images/avatar_female_1778977246051.png';
import militaryMaleAvatar from '@/src/assets/images/avatar_military_male_1779964887322.png';
import militaryFemaleAvatar from '@/src/assets/images/avatar_military_female_1779964903107.png';

export default function DashboardPage() {
  const { profile, authLoading, isAcompanhante } = useUser();
  const isStudentUser = profile?.role === 'aluno' || Boolean(profile?.isNifStudent);
  const isAcompanhanteUser = isAcompanhante || profile?.role === 'acompanhante';

  if (authLoading) {
    return <EnergyLoadingBar />;
  }

  if (isStudentUser) {
    return <StudentWorkspace />;
  }

  if (isAcompanhanteUser) {
    return <AcompanhanteWorkspace />;
  }

  return <StaffDashboardContent />;
}

function StaffDashboardContent() {
  const { t, language } = useI18n();
  const isPt = language === 'pt';
  const { profile, isAdmin } = useUser();
  const router = useRouter();
  
  const { dashboardData, loading, mutate: refreshDashboard } = useDashboardStats();
  
  const { 
    stats = {
      alunosExterior: 0,
      turmasExpedito: 0,
      turmasCarreira: 0,
      turmasEspeciais: 0,
      turmasEad: 0,
      turmasPreInscritas: 0,
      turmasArquivadas: 0,
    }, 
    alunosExterior = [],
    turmasExpeditoList = [],
    turmasCarreiraList = [],
    turmasEspeciaisList = [],
    turmasEadList = [],
    turmasPreInscritasList = [],
    turmasArquivadasList = [],
  } = dashboardData || {};

  const [selectedCard, setSelectedCard] = useState<string>('');
  const [hasUserSelectedCard, setHasUserSelectedCard] = useState<boolean>(false);
  const [itemsPerPage, setItemsPerPage] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [selectedAlunoForEdit, setSelectedAlunoForEdit] = useState<any | null>(null);
  const [highlightedTurmaId, setHighlightedTurmaId] = useState<string | null>(null);
  const [isDownloadingExteriorPDF, setIsDownloadingExteriorPDF] = useState<boolean>(false);

  const handleDownloadExteriorPDF = async () => {
    try {
      setIsDownloadingExteriorPDF(true);
      const filterSuffix = selectedDocumentoFilter !== 'all' 
        ? `_${selectedDocumentoFilter.replace(/[/\\?%*:|"<>]/g, '_').replace(/\s+/g, '_')}`
        : '';
      const filename = `relacao_alunos_missao_exterior${filterSuffix}.pdf`;

      toast.loading(language === 'pt' ? 'Gerando PDF da relação...' : 'Generating PDF...');
      const success = await downloadElementAsPDF('print-exterior-sheet', {
        orientation: 'landscape',
        filename,
        scale: 2,
      });
      toast.dismiss();
      if (success) {
        toast.success(language === 'pt' ? 'Relação baixada em PDF!' : 'Roster downloaded as PDF!');
      }
    } catch (err: any) {
      toast.dismiss();
      toast.error(language === 'pt' ? 'Erro ao gerar PDF.' : 'Error generating PDF.');
    } finally {
      setIsDownloadingExteriorPDF(false);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const cardParam = params.get('card');
      const highlightParam = params.get('highlightTurma');
      if (highlightParam) {
        setHighlightedTurmaId(highlightParam);
      }
      if (cardParam && ['exterior', 'expedito', 'carreira', 'especial', 'ead', 'pre_inscritos', 'arquivadas'].includes(cardParam)) {
        setSelectedCard(cardParam);
        setHasUserSelectedCard(true);
      }
    }
  }, []);

  // Auto-select correct category if highlightTurma is provided
  useEffect(() => {
    if (highlightedTurmaId && dashboardData) {
      if (turmasExpeditoList?.some((t: any) => t.id === highlightedTurmaId)) {
        setSelectedCard('expedito');
        setHasUserSelectedCard(true);
      } else if (turmasCarreiraList?.some((t: any) => t.id === highlightedTurmaId)) {
        setSelectedCard('carreira');
        setHasUserSelectedCard(true);
      } else if (turmasEspeciaisList?.some((t: any) => t.id === highlightedTurmaId)) {
        setSelectedCard('especial');
        setHasUserSelectedCard(true);
      } else if (turmasEadList?.some((t: any) => t.id === highlightedTurmaId)) {
        setSelectedCard('ead');
        setHasUserSelectedCard(true);
      } else if (turmasPreInscritasList?.some((t: any) => t.id === highlightedTurmaId)) {
        setSelectedCard('pre_inscritos');
        setHasUserSelectedCard(true);
      } else if (turmasArquivadasList?.some((t: any) => t.id === highlightedTurmaId)) {
        setSelectedCard('arquivadas');
        setHasUserSelectedCard(true);
      }
    }
  }, [highlightedTurmaId, dashboardData, turmasExpeditoList, turmasCarreiraList, turmasEspeciaisList, turmasEadList, turmasPreInscritasList, turmasArquivadasList]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('items_per_page_dashboard_alunos');
      if (saved) {
        setTimeout(() => {
          setItemsPerPage(Number(saved));
        }, 0);
      }
    }
  }, []);

  // Filter state for Alunos no Exterior (Grouped by Document)
  const [selectedDocumentoFilter, setSelectedDocumentoFilter] = useState<string>('all');

  // Helper to extract student document safely
  const getAlunoDocumento = useCallback((aluno: any): string => {
    const turmaData = Array.isArray(aluno.turma) ? aluno.turma[0] : aluno.turma;
    const curso = Array.isArray(turmaData?.curso) ? turmaData.curso[0] : turmaData?.curso;
    const doc = (aluno.documento_criacao || turmaData?.documento_criacao || curso?.documento_criacao || '').trim();
    return doc || (language === 'pt' ? 'Sem Documento Cadastrado' : 'No Document Specified');
  }, [language]);

  // Distinct documents among exterior students
  const availableDocumentosExterior = useMemo(() => {
    const map = new Map<string, number>();
    alunosExterior.forEach((aluno: any) => {
      const doc = getAlunoDocumento(aluno);
      map.set(doc, (map.get(doc) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([documento, count]) => ({ documento, count }))
      .sort((a, b) => a.documento.localeCompare(b.documento, 'pt-BR'));
  }, [alunosExterior, getAlunoDocumento]);

  // Grouped students abroad list by document (alphabetical inside each group)
  const groupedAlunosExteriorByDoc = useMemo(() => {
    let list = [...alunosExterior];
    if (selectedDocumentoFilter !== 'all') {
      list = list.filter((aluno: any) => getAlunoDocumento(aluno) === selectedDocumentoFilter);
    }

    // Sort alphabetically by name within each group
    list.sort((a: any, b: any) => {
      const nomeA = (a.nome || a.nome_guerra || '').trim().toLowerCase();
      const nomeB = (b.nome || b.nome_guerra || '').trim().toLowerCase();
      return nomeA.localeCompare(nomeB, 'pt-BR');
    });

    const groupsMap = new Map<string, any[]>();
    list.forEach((aluno: any) => {
      const doc = getAlunoDocumento(aluno);
      if (!groupsMap.has(doc)) {
        groupsMap.set(doc, []);
      }
      groupsMap.get(doc)!.push(aluno);
    });

    return Array.from(groupsMap.entries())
      .map(([documento, alunos]) => ({
        documento,
        alunos
      }))
      .sort((a, b) => a.documento.localeCompare(b.documento, 'pt-BR'));
  }, [alunosExterior, selectedDocumentoFilter, getAlunoDocumento]);

  const totalFilteredAlunosExterior = useMemo(() => {
    return groupedAlunosExteriorByDoc.reduce((acc, g) => acc + g.alunos.length, 0);
  }, [groupedAlunosExteriorByDoc]);

  const [expandedPhoto, setExpandedPhoto] = useState<{url: string, name: string} | null>(null);
  const detailsRef = useRef<HTMLDivElement>(null);

  // Auto-select category if none selected
  useEffect(() => {
    if (!hasUserSelectedCard && !selectedCard && stats) {
      if ((stats.alunosExterior || 0) > 0) {
        setSelectedCard('exterior');
      } else if ((stats.turmasCarreira || 0) > 0) {
        setSelectedCard('carreira');
      } else if ((stats.turmasExpedito || 0) > 0) {
        setSelectedCard('expedito');
      } else if ((stats.turmasEspeciais || 0) > 0) {
        setSelectedCard('especial');
      } else {
        setSelectedCard('carreira');
      }
    }
  }, [hasUserSelectedCard, selectedCard, stats]);

  const isCategoryVisible = useCallback((catId: string) => {
    return selectedCard === catId;
  }, [selectedCard]);

  const handleCardClick = (cardId: string) => {
    setSelectedCard(cardId);
    setHasUserSelectedCard(true);
    setCurrentPage(1);
    setTimeout(() => {
      detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  const handleDeleteTurma = async (id: string) => {
    if (!isAdmin) {
      toast.error(language === 'pt' ? 'Você não tem permissão para remover esta turma.' : 'You do not have permission to remove this class.');
      return;
    }
    
    const confirmDelete = window.confirm(
      language === 'pt' 
        ? 'Aviso: Deseja realmente remover esta turma? Isso a ocultará permanentemente do painel.' 
        : 'Warning: Are you sure you want to remove this class? This will permanently hide it from the dashboard.'
    );
    if (!confirmDelete) return;

    try {
      const { error } = await supabase
        .from('turmas')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id);
        
      if (error) throw error;
      toast.success(language === 'pt' ? 'Turma removida!' : 'Class removed!');
      await refreshDashboard();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const statCards = [
    { 
      id: 'exterior',
      name: t.dashboard.studentsAbroad, 
      value: stats.alunosExterior, 
      studentsCount: stats.alunosExterior,
      unit: language === 'pt' ? 'alunos' : 'students',
      icon: GraduationCap, 
      color: 'bg-purple-600',
      shouldShow: (stats.alunosExterior || 0) > 0
    },
    { 
      id: 'expedito',
      name: t.dashboard.turmasExpedito, 
      value: stats.turmasExpedito, 
      studentsCount: stats.studentsExpedito,
      unit: language === 'pt' ? 'turmas' : 'classes',
      icon: BookOpen, 
      color: 'bg-amber-500',
      shouldShow: (stats.turmasExpedito || 0) > 0
    },
    { 
      id: 'carreira',
      name: t.dashboard.turmasCarreira, 
      value: stats.turmasCarreira, 
      studentsCount: stats.studentsCarreira,
      unit: language === 'pt' ? 'turmas' : 'classes',
      icon: BookMarked, 
      color: 'bg-emerald-600',
      shouldShow: (stats.turmasCarreira || 0) > 0
    },
    { 
      id: 'especial',
      name: t.dashboard.turmasEspeciais, 
      value: stats.turmasEspeciais, 
      studentsCount: stats.studentsEspeciais,
      unit: language === 'pt' ? 'turmas' : 'classes',
      icon: Award, 
      color: 'bg-blue-600',
      shouldShow: (stats.turmasEspeciais || 0) > 0
    },
    { 
      id: 'ead',
      name: t.dashboard.turmasEad || (isPt ? 'Turmas de Cursos EaD' : 'EaD Course Classes'), 
      value: stats.turmasEad || 0, 
      studentsCount: stats.studentsEad || 0,
      unit: language === 'pt' ? 'turmas' : 'classes',
      icon: Monitor, 
      color: 'bg-cyan-600',
      shouldShow: (stats.turmasEad || 0) > 0
    },
    { 
      id: 'pre_inscritos',
      name: isPt ? 'Turmas Pré-Inscritas' : 'Pre-registered Classes', 
      value: stats.turmasPreInscritas || 0, 
      studentsCount: stats.studentsPreInscritos || 0,
      unit: language === 'pt' ? 'turmas' : 'classes',
      icon: Users, 
      color: 'bg-red-600',
      shouldShow: (stats.turmasPreInscritas || 0) > 0
    },
    { 
      id: 'arquivadas',
      name: isPt ? 'Turmas Arquivadas' : 'Archived Classes', 
      value: stats.turmasArquivadas || 0, 
      studentsCount: stats.studentsArquivadas || 0,
      unit: language === 'pt' ? 'turmas' : 'classes',
      icon: Archive, 
      color: 'bg-slate-600',
      shouldShow: (stats.turmasArquivadas || 0) > 0 || (turmasArquivadasList?.length || 0) > 0
    }
  ];

  return (
    <div className="w-full max-w-full min-w-0 space-y-5 sm:space-y-6">
      <ExchangeRateTicker />
      <HolidaysWidget />
      <DashboardThoughtWidget />
      {isAdmin && profile && !profile.has_changed_password && (
        <motion.div
          initial={{ opacity: 0, y: -15, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="relative bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-amber-500/10 border-2 border-amber-500/30 rounded-2xl p-6 shadow-md overflow-hidden"
        >
          {/* Decorative glowing background */}
          <div className="absolute top-0 right-0 w-48 h-48 bg-amber-500/10 rounded-full blur-3xl pointer-events-none -mr-16 -mt-16" />
          
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative z-10">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-amber-500 shadow-lg shadow-amber-500/20 text-white flex items-center justify-center shrink-0 border border-amber-400">
                <KeyRound size={24} className="animate-pulse" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-amber-500 text-white px-2 py-0.5 rounded-full">
                    Atenção
                  </span>
                  <span className="text-xs font-bold text-amber-700 font-mono">
                    Segurança da Conta
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-800 tracking-tight">
                  Proteja seu acesso: Altere sua senha temporária!
                </h3>
                <p className="text-xs text-slate-600 max-w-2xl leading-relaxed font-medium">
                  Para maior segurança dos seus dados de boletins e cursos, é recomendado atualizar a sua senha de primeiro acesso. Esta redefinição autônoma poderá ser feita **somente uma vez** diretamente por você.
                </p>
              </div>
            </div>
            
            <Link 
              href="/configuracoes"
              className="flex items-center gap-2 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-bold px-6 py-3 rounded-xl text-xs shadow-lg shadow-amber-500/20 active:scale-95 transition-all group shrink-0"
            >
              Alterar Minha Senha
              <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </motion.div>
      )}

      {statCards.filter((c: any) => c.shouldShow).length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 sm:gap-5">
          {statCards.filter((c: any) => c.shouldShow).map((card: any, i: number) => {
            const isSelected = selectedCard === card.id;
            return (
              <motion.div
                key={card.name}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1 }}
                onClick={() => handleCardClick(card.id)}
                className={`min-w-0 p-4 sm:p-5 rounded-xl border transition-all cursor-pointer relative overflow-hidden active:scale-[0.96] hover:shadow-md hover:-translate-y-0.5 duration-200 ${
                  isSelected 
                    ? 'bg-indigo-50/10 border-indigo-600 shadow-md ring-2 ring-indigo-600/10' 
                    : 'bg-white border-slate-200 hover:border-indigo-400 hover:bg-slate-50/30 shadow-sm'
                }`}
              >
                {/* Visual selected accent pill/glow */}
                {isSelected && (
                  <div className={`absolute top-0 left-0 right-0 h-1.5 ${card.color}`} />
                )}
                
                <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
                  <div className={`p-2 rounded-lg ${card.color} text-white shadow-sm shrink-0`}>
                    <card.icon size={20} />
                  </div>
                  {isSelected && (
                    <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0">
                      <Check size={10} strokeWidth={3} />
                      {isPt ? 'Ativo' : 'Active'}
                    </span>
                  )}
                </div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1 break-words">{card.name}</p>
                <div className="flex flex-wrap items-baseline gap-2 mb-2">
                  <span className="text-2xl sm:text-3xl font-black text-slate-800 tracking-tight">{card.value}</span>
                  <span className="text-xs font-bold text-slate-400 uppercase">{card.unit}</span>
                  {card.id !== 'exterior' && card.studentsCount !== undefined && (
                    <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md ml-auto border border-indigo-100/60 flex items-center gap-1 shrink-0">
                      <Users size={11} className="text-indigo-500" />
                      {card.studentsCount} {language === 'pt' ? 'alunos' : 'students'}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                  <span className="text-[10px] text-slate-400 font-medium">
                    {isSelected ? (isPt ? 'Visualizando turmas' : 'Viewing classes') : (isPt ? 'Clique para filtrar' : 'Click to filter')}
                  </span>
                  <span className={`text-[10px] font-bold flex items-center gap-1.5 group px-2 py-0.5 rounded transition-colors shrink-0 ${
                    isSelected ? 'text-indigo-700 bg-indigo-50 border border-indigo-100 font-extrabold' : 'text-slate-500 hover:text-indigo-600 bg-slate-50'
                  }`}>
                    <MousePointerClick size={10} className="text-indigo-500" />
                    {language === 'pt' ? 'Detalhar' : 'Detail'} 
                    <ArrowRight size={10} className="text-indigo-500 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      <div ref={detailsRef} className="scroll-mt-24" />

      {/* RENDERIZAÇÃO DOS DETALHES DAS CATEGORIAS */}
      <div className="space-y-6">

        {isCategoryVisible('exterior') && (
          <motion.div
            key="exterior"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
            className="bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col overflow-hidden"
          >
            <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 print:hidden">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-slate-700 flex items-center gap-2">
                  <Users size={16} className="text-slate-400" />
                  {t.dashboard.studentsAbroad}
                </h3>
                <span className="text-xs text-slate-550 font-bold bg-slate-100 px-3 py-1 rounded-full border border-slate-200/50">
                  {totalFilteredAlunosExterior === alunosExterior.length ? (
                    `${alunosExterior.length} ${language === 'pt' ? 'Alunos' : 'Students'}`
                  ) : (
                    `${totalFilteredAlunosExterior} de ${alunosExterior.length} ${language === 'pt' ? 'Alunos' : 'Students'}`
                  )}
                </span>
                <span className="text-xs text-indigo-600 font-bold bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-100">
                  {availableDocumentosExterior.length} {availableDocumentosExterior.length === 1 ? (language === 'pt' ? 'Portaria' : 'Document') : (language === 'pt' ? 'Portarias' : 'Documents')}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => printElementIsolated('print-exterior-sheet', { title: 'relacao_alunos_missao_exterior', orientation: 'landscape' })}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-bold transition-colors shadow-2xs border border-slate-300 cursor-pointer active:scale-95"
                  title={language === 'pt' ? 'Imprimir Relação no Navegador' : 'Print Roster in Browser'}
                >
                  <Printer size={14} />
                  <span>{language === 'pt' ? 'Imprimir' : 'Print'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadExteriorPDF}
                  disabled={isDownloadingExteriorPDF}
                  className="flex items-center gap-2 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors shadow-sm cursor-pointer disabled:opacity-50 active:scale-95"
                  title={language === 'pt' ? 'Baixar Relação em PDF' : 'Download Roster PDF'}
                >
                  {isDownloadingExteriorPDF ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                  <span>{language === 'pt' ? 'Baixar Relação (PDF)' : 'Download Roster (PDF)'}</span>
                </button>
              </div>
            </div>

            {/* BARRA DE FILTRO ÚNICO: AGRUPAR / FILTRAR POR DOCUMENTO */}
            <div className="p-3.5 bg-slate-50/90 border-b border-slate-200/90 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 text-xs print:hidden min-w-0">
              <div className="flex items-start sm:items-center gap-2.5 flex-1 min-w-0">
                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg border border-indigo-100 shadow-2xs shrink-0">
                  <FileText size={15} />
                </div>
                <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-2">
                  <span className="font-bold text-slate-700 text-xs shrink-0">
                    {language === 'pt' ? 'Filtrar / Agrupar por Documento:' : 'Filter / Group by Document:'}
                  </span>
                  <select
                    value={selectedDocumentoFilter}
                    onChange={(e) => setSelectedDocumentoFilter(e.target.value)}
                    className="w-full min-w-0 max-w-full sm:max-w-[420px] truncate bg-white border border-slate-200 text-slate-800 font-semibold text-xs rounded-lg px-3 py-1.5 shadow-2xs outline-none cursor-pointer focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  >
                    <option value="all">
                      {language === 'pt'
                        ? `📋 Todos os Documentos (${availableDocumentosExterior.length} portarias • ${alunosExterior.length} alunos)`
                        : `📋 All Documents (${availableDocumentosExterior.length} orders • ${alunosExterior.length} students)`}
                    </option>
                    {availableDocumentosExterior.map((d, idx) => (
                      <option key={d.documento} value={d.documento}>
                        📄 {idx + 1}. {d.documento} ({d.count} {d.count === 1 ? (language === 'pt' ? 'aluno' : 'student') : (language === 'pt' ? 'alunos' : 'students')})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedDocumentoFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedDocumentoFilter('all')}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-slate-600 hover:text-slate-900 bg-slate-200/70 hover:bg-slate-200 rounded-lg text-xs font-bold transition cursor-pointer self-start sm:self-auto shrink-0"
                  title={language === 'pt' ? 'Mostrar todos os documentos' : 'Show all documents'}
                >
                  <RotateCcw size={12} />
                  <span>{language === 'pt' ? 'Ver Todos os Documentos' : 'View All Documents'}</span>
                </button>
              )}
            </div>

            {/* Chips Rápidos de Documentos / Portarias */}
            {availableDocumentosExterior.length > 1 && (
              <div className="px-4 py-2 bg-slate-50/40 border-b border-slate-100 flex flex-wrap items-center gap-1.5 text-[11px] print:hidden">
                <span className="text-slate-400 font-bold uppercase text-[9px] mr-1 shrink-0">
                  {language === 'pt' ? 'Portarias:' : 'Documents:'}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedDocumentoFilter('all')}
                  className={cn(
                    "px-2.5 py-0.5 rounded-full font-bold transition cursor-pointer border text-[11px]",
                    selectedDocumentoFilter === 'all'
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                  )}
                >
                  {language === 'pt' ? 'Todas' : 'All'} ({availableDocumentosExterior.length})
                </button>
                {availableDocumentosExterior.map((d, idx) => (
                  <button
                    key={`pill-doc-${d.documento}`}
                    type="button"
                    onClick={() => setSelectedDocumentoFilter(d.documento === selectedDocumentoFilter ? 'all' : d.documento)}
                    className={cn(
                      "px-2.5 py-0.5 rounded-full font-bold transition cursor-pointer border text-[11px] break-words text-left max-w-full",
                      selectedDocumentoFilter === d.documento
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                    )}
                  >
                    {idx + 1}. {d.documento} ({d.count})
                  </button>
                ))}
              </div>
            )}

            {/* LISTA AGRUPADA POR DOCUMENTO */}
            {groupedAlunosExteriorByDoc.length === 0 ? (
              <div className="p-12 text-center text-slate-500">
                <div className="italic text-slate-400">
                  {t.common.noInternationalStudents}
                </div>
              </div>
            ) : (
              <div className="p-4 space-y-5 bg-slate-50/40">
                {groupedAlunosExteriorByDoc.map((group, gIdx) => (
                  <div 
                    key={group.documento} 
                    className="bg-white border border-slate-200/90 rounded-xl shadow-2xs overflow-hidden"
                  >
                    {/* Cabeçalho do Grupo por Documento */}
                    <div className="px-5 py-3 bg-slate-100/70 border-b border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="p-1.5 bg-indigo-50 text-indigo-600 rounded-lg border border-indigo-100 shadow-2xs">
                          <FileText size={15} />
                        </div>
                        <div>
                          <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                            <span className="font-mono text-xs text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-1.5 py-0.5 rounded">
                              {gIdx + 1}
                            </span>
                            <span>{group.documento}</span>
                          </h4>
                          <p className="text-[11px] text-slate-400 font-medium">
                            {language === 'pt' ? 'Portaria / Documento de Autorização' : 'Authorization / Creation Document'}
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-0.5 bg-indigo-50 text-indigo-700 font-bold text-xs rounded-full border border-indigo-200/60 shadow-2xs">
                        {group.alunos.length} {group.alunos.length === 1 ? (language === 'pt' ? 'aluno' : 'student') : (language === 'pt' ? 'alunos' : 'students')}
                      </span>
                    </div>

                    {/* Lista Responsiva em Cards para Mobile/Tablet (sem arrastar para o lado) */}
                    <div className="md:hidden divide-y divide-slate-100">
                      {group.alunos.map((aluno: any, alIdx: number) => {
                        const turmaData = Array.isArray(aluno.turma) ? aluno.turma[0] : aluno.turma;
                        const curso = Array.isArray(turmaData?.curso) ? turmaData.curso[0] : turmaData?.curso;
                        const isPreInscrito = turmaData?.status?.toLowerCase() === 'pré-inscrito';
                        const startDate = turmaData?.internacional
                          ? (aluno.data_inicio_curso?.trim() ? aluno.data_inicio_curso.split('-').reverse().join('/') : (turmaData?.data_inicio?.trim() ? turmaData.data_inicio.split('-').reverse().join('/') : '—'))
                          : (turmaData?.data_inicio ? turmaData.data_inicio.split('-').reverse().join('/') : '—');
                        const endDate = turmaData?.internacional
                          ? (aluno.data_fim_curso?.trim() ? aluno.data_fim_curso.split('-').reverse().join('/') : (turmaData?.data_fim?.trim() ? turmaData.data_fim.split('-').reverse().join('/') : '—'))
                          : (turmaData?.data_fim ? turmaData.data_fim.split('-').reverse().join('/') : '—');

                        return (
                          <div
                            key={`mob-ext-${aluno.id}`}
                            className="p-3.5 space-y-2.5 cursor-pointer hover:bg-slate-50 transition-colors"
                            onClick={() => setSelectedAlunoForEdit(aluno)}
                          >
                            <div className="flex items-start gap-3">
                              <span className="inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 bg-indigo-50 border border-indigo-200/70 rounded-md font-mono text-[11px] font-bold text-indigo-700 shrink-0">
                                {alIdx + 1}
                              </span>
                              {aluno.foto_url ? (
                                <div
                                  className="w-10 h-13 rounded-lg overflow-hidden border border-slate-200 shrink-0 shadow-xs relative bg-slate-100"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedPhoto({ url: aluno.foto_url, name: aluno.nome });
                                  }}
                                >
                                  <Image
                                    src={aluno.foto_url}
                                    alt={aluno.nome}
                                    fill
                                    className="object-cover"
                                    referrerPolicy="no-referrer"
                                    sizes="40px"
                                  />
                                </div>
                              ) : (
                                <div className="w-10 h-13 rounded-lg overflow-hidden border border-slate-200 shrink-0 shadow-xs relative bg-slate-100">
                                  <Image
                                    src={
                                      aluno.tipo_aluno === 'civil'
                                        ? (aluno.genero === 'feminino' ? femaleAvatar : maleAvatar)
                                        : (aluno.genero === 'feminino' ? militaryFemaleAvatar : militaryMaleAvatar)
                                    }
                                    alt={aluno.nome}
                                    fill
                                    className="object-cover opacity-60"
                                    referrerPolicy="no-referrer"
                                    sizes="40px"
                                  />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className={cn("font-bold text-xs sm:text-sm break-words", isPreInscrito ? "text-red-600" : "text-slate-800")}>
                                  {aluno.posto_graduacao || aluno.nome_guerra ? `${aluno.posto_graduacao || ''} ${aluno.nome_guerra || aluno.nome}`.trim() : aluno.nome}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono uppercase">
                                  {aluno.om || '-'}
                                </div>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 gap-1.5 text-xs pl-9">
                              <div>
                                <span className={cn("font-semibold break-words", isPreInscrito ? "text-red-500" : "text-slate-700")}>
                                  {curso?.nome || aluno.curso_nome || '-'}
                                </span>
                                {turmaData?.localizacao && (
                                  <span className="block text-[10px] text-slate-400 uppercase font-bold">{turmaData.localizacao}</span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                                <span className="text-slate-600 font-semibold break-all">
                                  {language === 'pt' ? 'Doc:' : 'Doc:'} {turmaData?.documento_criacao || curso?.documento_criacao || aluno.documento_criacao || '-'}
                                </span>
                                <span className={cn("font-bold", isPreInscrito ? "text-red-600" : "text-slate-800")}>
                                  {startDate} a {endDate}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Tabela de Alunos do Documento para Desktop */}
                    <div className="hidden md:block">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="text-[10px] font-bold text-slate-400 border-b border-slate-100 uppercase tracking-wider bg-slate-50/50">
                            <th className="px-3 py-3 w-12 text-center">Nº</th>
                            <th className="px-4 py-3">{t.students?.name || (language === 'pt' ? 'Nome Completo' : 'Full Name')}</th>
                            <th className="px-4 py-3">{t.dashboard.courseLocation}</th>
                            <th className="px-4 py-3">{language === 'pt' ? 'Documento' : 'Document'}</th>
                            <th className="px-4 py-3 text-center">{t.dashboard.startEnd}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50 text-sm">
                          {group.alunos.map((aluno: any, alIdx: number) => {
                            const turmaData = Array.isArray(aluno.turma) ? aluno.turma[0] : aluno.turma;
                            const curso = Array.isArray(turmaData?.curso) ? turmaData.curso[0] : turmaData?.curso;
                            const isPreInscrito = turmaData?.status?.toLowerCase() === 'pré-inscrito';
                            return (
                              <tr 
                                key={aluno.id} 
                                className="transition-colors cursor-pointer hover:bg-slate-50"
                                onClick={() => setSelectedAlunoForEdit(aluno)}
                              >
                                <td className="px-3 py-3 text-center font-mono text-xs font-bold text-indigo-700">
                                  <span className="inline-flex items-center justify-center min-w-[28px] h-7 px-1.5 bg-indigo-50 border border-indigo-200/70 rounded-lg">
                                    {alIdx + 1}
                                  </span>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-3">
                                    {aluno.foto_url ? (
                                      <div 
                                        className="w-10 h-13 rounded-lg overflow-hidden border border-slate-200 shrink-0 shadow-xs hover:scale-105 transition-transform cursor-pointer relative bg-slate-100 group"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setExpandedPhoto({ url: aluno.foto_url, name: aluno.nome });
                                        }}
                                      >
                                        <Image 
                                          src={aluno.foto_url} 
                                          alt={aluno.nome} 
                                          fill 
                                          className="object-cover" 
                                          referrerPolicy="no-referrer" 
                                          sizes="40px"
                                        />
                                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                                          <LayersIcon size={13} className="text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="w-10 h-13 rounded-lg overflow-hidden border border-slate-200 shrink-0 shadow-xs relative bg-slate-100">
                                        <Image 
                                          src={
                                            aluno.tipo_aluno === 'civil'
                                              ? (aluno.genero === 'feminino' ? femaleAvatar : maleAvatar)
                                              : (aluno.genero === 'feminino' ? militaryFemaleAvatar : militaryMaleAvatar)
                                          } 
                                          alt={aluno.nome} 
                                          fill 
                                          className="object-cover opacity-60" 
                                          referrerPolicy="no-referrer" 
                                          sizes="40px"
                                        />
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <div className={cn("font-bold text-xs sm:text-sm break-words", isPreInscrito ? "text-red-600" : "text-slate-800")}>
                                        {aluno.posto_graduacao || aluno.nome_guerra ? `${aluno.posto_graduacao || ''} ${aluno.nome_guerra || aluno.nome}`.trim() : aluno.nome}
                                      </div>
                                      <div className="text-[10px] text-slate-400 font-mono uppercase">
                                        {aluno.om || '-'}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className={cn("font-medium text-xs break-words", isPreInscrito ? "text-red-500" : "text-slate-700")}>{curso?.nome || aluno.curso_nome || '-'}</div>
                                  <div className="text-[10px] text-slate-400 uppercase font-bold">{turmaData?.localizacao || '-'}</div>
                                </td>
                                <td className="px-4 py-3 text-slate-600 font-mono text-xs font-semibold break-words">
                                  {turmaData?.documento_criacao || curso?.documento_criacao || aluno.documento_criacao || '-'}
                                </td>
                                <td className="px-4 py-3 text-center text-slate-600 font-mono text-xs">
                                  {turmaData?.internacional ? (
                                    <div className="flex flex-col items-center justify-center leading-tight">
                                      <span className={cn("font-bold whitespace-nowrap", isPreInscrito ? "text-red-600" : "text-slate-800")}>
                                        {aluno.data_inicio_curso?.trim() ? aluno.data_inicio_curso.split('-').reverse().join('/') : (turmaData?.data_inicio?.trim() ? turmaData.data_inicio.split('-').reverse().join('/') : '—')}
                                      </span>
                                      <span className="text-[9px] text-slate-400 font-sans uppercase font-extrabold my-0.5">a</span>
                                      <span className={cn("font-bold whitespace-nowrap", isPreInscrito ? "text-red-600" : "text-slate-800")}>
                                        {aluno.data_fim_curso?.trim() ? aluno.data_fim_curso.split('-').reverse().join('/') : (turmaData?.data_fim?.trim() ? turmaData.data_fim.split('-').reverse().join('/') : '—')}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="flex flex-col items-center justify-center leading-tight">
                                      <span className={cn("font-bold whitespace-nowrap", isPreInscrito ? "text-red-600" : "text-slate-800")}>
                                        {turmaData?.data_inicio ? turmaData.data_inicio.split('-').reverse().join('/') : '—'}
                                      </span>
                                      <span className="text-[9px] text-slate-400 font-sans uppercase font-extrabold my-0.5">a</span>
                                      <span className={cn("font-bold whitespace-nowrap", isPreInscrito ? "text-red-600" : "text-slate-800")}>
                                        {turmaData?.data_fim ? turmaData.data_fim.split('-').reverse().join('/') : '—'}
                                      </span>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* RODAPÉ COM CONTAGEM DE ALUNOS NO EXTERIOR DE ACORDO COM O FILTRO SELECIONADO - FUNDO BRANCO E LETRAS PRETAS */}
            <div className="p-4 sm:p-5 bg-white border-t border-slate-200 text-slate-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shrink-0 shadow-xs print:hidden">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0 shadow-xs">
                  <GraduationCap size={22} className="text-slate-700" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-black tracking-tight text-slate-900 uppercase">
                      {language === 'pt' ? 'Total de Alunos no Exterior' : 'Total Students Abroad'}
                    </span>
                    {selectedDocumentoFilter !== 'all' ? (
                      <span className="text-[10px] bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full font-bold">
                        {language === 'pt' ? 'Filtro Ativo' : 'Filtered'}
                      </span>
                    ) : (
                      <span className="text-[10px] bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full font-bold">
                        {language === 'pt' ? 'Todos os Documentos' : 'All Documents'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 font-medium mt-0.5">
                    {selectedDocumentoFilter !== 'all' 
                      ? (language === 'pt' ? `Documento Selecionado: ${selectedDocumentoFilter}` : `Selected Document: ${selectedDocumentoFilter}`)
                      : (language === 'pt' ? `Distribuídos em ${availableDocumentosExterior.length} portarias/documentos oficiais` : `Distributed across ${availableDocumentosExterior.length} official documents`)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4 self-end sm:self-center bg-slate-50 px-4 py-2 rounded-xl border border-slate-200">
                <div className="text-right">
                  <div className="text-[10px] text-slate-500 font-black uppercase tracking-wider">
                    {language === 'pt' ? 'Quantidade de Alunos' : 'Student Count'}
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-slate-900 leading-none">
                    {totalFilteredAlunosExterior}
                    <span className="text-xs font-bold text-slate-600 ml-1.5">
                      {totalFilteredAlunosExterior === 1 ? (language === 'pt' ? 'aluno' : 'student') : (language === 'pt' ? 'alunos' : 'students')}
                    </span>
                  </div>
                </div>
              </div>
            </div>
            
          </motion.div>
        )}


        {isCategoryVisible('expedito') && (
          <motion.div
            key="expedito"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
          >
            <TurmasListTable 
              turmas={turmasExpeditoList} 
              title={t.dashboard.turmasExpedito} 
              onDelete={handleDeleteTurma}
              selectedCard="expedito"
              highlightedTurmaId={highlightedTurmaId}
              onSelectStudent={setSelectedAlunoForEdit}
              onExpandPhoto={setExpandedPhoto}
            />
          </motion.div>
        )}

        {isCategoryVisible('carreira') && (
          <motion.div
            key="carreira"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
          >
            <TurmasListTable 
              turmas={turmasCarreiraList} 
              title={t.dashboard.turmasCarreira} 
              onDelete={handleDeleteTurma}
              selectedCard="carreira"
              highlightedTurmaId={highlightedTurmaId}
              onSelectStudent={setSelectedAlunoForEdit}
              onExpandPhoto={setExpandedPhoto}
            />
          </motion.div>
        )}

        {isCategoryVisible('especial') && (
          <motion.div
            key="especial"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
          >
            <TurmasListTable 
              turmas={turmasEspeciaisList} 
              title={t.dashboard.turmasEspeciais} 
              onDelete={handleDeleteTurma}
              selectedCard="especial"
              highlightedTurmaId={highlightedTurmaId}
              onSelectStudent={setSelectedAlunoForEdit}
              onExpandPhoto={setExpandedPhoto}
            />
          </motion.div>
        )}

        {isCategoryVisible('ead') && (
          <motion.div
            key="ead"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
          >
            <TurmasListTable 
              turmas={turmasEadList} 
              title={t.dashboard.turmasEad || (isPt ? 'Turmas de Cursos EaD' : 'EaD Course Classes')} 
              onDelete={handleDeleteTurma}
              selectedCard="ead"
              highlightedTurmaId={highlightedTurmaId}
              onSelectStudent={setSelectedAlunoForEdit}
              onExpandPhoto={setExpandedPhoto}
            />
          </motion.div>
        )}

        {isCategoryVisible('pre_inscritos') && (
          <motion.div
            key="pre_inscritos"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
          >
            <TurmasListTable 
              turmas={turmasPreInscritasList} 
              title={isPt ? 'Turmas Pré-Inscritas' : 'Pre-registered Classes'} 
              onDelete={handleDeleteTurma}
              selectedCard="pre_inscritos"
              highlightedTurmaId={highlightedTurmaId}
              onSelectStudent={setSelectedAlunoForEdit}
              onExpandPhoto={setExpandedPhoto}
            />
          </motion.div>
        )}

        {isCategoryVisible('arquivadas') && (
          <motion.div
            key="arquivadas"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
          >
            <TurmasListTable 
              turmas={turmasArquivadasList} 
              title={isPt ? 'Turmas Arquivadas' : 'Archived Classes'} 
              onDelete={handleDeleteTurma}
              selectedCard="arquivadas"
              highlightedTurmaId={highlightedTurmaId}
              onSelectStudent={setSelectedAlunoForEdit}
              onExpandPhoto={setExpandedPhoto}
            />
          </motion.div>
        )}
      </div>

      <AnimatePresence>
        {expandedPhoto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[rgba(15,23,42,0.9)]"
            onClick={() => setExpandedPhoto(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative max-w-full max-h-full flex flex-col items-center"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                className="absolute -top-12 right-0 p-2 text-white bg-[rgba(255,255,255,0.1)] hover:bg-[rgba(255,255,255,0.2)] rounded-full transition-colors"
                onClick={() => setExpandedPhoto(null)}
              >
                <X size={24} />
              </button>
              
              <div className="bg-white p-2 rounded-2xl shadow-2xl relative">
                <div className="relative w-[90vw] h-[80vh] sm:w-[500px] sm:h-[667px] rounded-xl overflow-hidden bg-slate-50 border border-slate-100">
                  <Image
                    src={expandedPhoto.url}
                    alt={expandedPhoto.name}
                    fill
                    className="object-contain"
                    referrerPolicy="no-referrer"
                    sizes="(max-width: 640px) 90vw, 500px"
                    priority
                  />
                </div>
                <div className="mt-4 text-center pb-2">
                  <h4 className="text-xl font-bold text-slate-800">{expandedPhoto.name}</h4>
                  <p className="text-slate-500 font-mono text-xs uppercase mt-1 tracking-widest border-t border-slate-100 pt-2 mx-4">Foto Identificação 3x4</p>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
  
      {alunosExterior.length > 0 && (
        <>
          {/* PRINT LAYOUT FOR ALUNOS EXTERIOR */}
          <div id="print-exterior-sheet" className="hidden print:block text-black font-sans w-full max-w-full bg-white p-2">
            <style dangerouslySetInnerHTML={{__html: `
              @media print {
                @page {
                  size: A4 portrait;
                  margin: 10mm 12mm;
                }
                html, body {
                  background: #ffffff !important;
                  color: #000000 !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  width: 100% !important;
                  height: auto !important;
                  min-height: 0 !important;
                  overflow: visible !important;
                }
                header, nav, aside, footer, button, .print\\:hidden, .no-print {
                  display: none !important;
                  height: 0 !important;
                  width: 0 !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  overflow: hidden !important;
                }
                main, div {
                  overflow: visible !important;
                }
                body:not(.printing-student-ficha) * {
                  visibility: hidden !important;
                }
                body:not(.printing-student-ficha) #print-exterior-sheet,
                body:not(.printing-student-ficha) #print-exterior-sheet * {
                  visibility: visible !important;
                }
                body:not(.printing-student-ficha) #print-exterior-sheet {
                  display: block !important;
                  position: absolute !important;
                  left: 0 !important;
                  top: 0 !important;
                  width: 100% !important;
                  height: auto !important;
                  min-height: 0 !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  background: #ffffff !important;
                  box-shadow: none !important;
                  border: none !important;
                }
                body.printing-student-ficha #print-exterior-sheet {
                  display: none !important;
                  visibility: hidden !important;
                  height: 0 !important;
                  overflow: hidden !important;
                }
                table {
                  page-break-inside: auto !important;
                  width: 100% !important;
                  border-collapse: collapse !important;
                }
                tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }
                thead {
                  display: table-header-group !important;
                }
              }
            `}} />
            <div className="flex items-center gap-6 mb-6 border-b-2 border-black pb-4">
              <div className="w-28 h-28 shrink-0 flex items-center justify-center">
                <img
                  src={typeof navalMissionLogo === 'string' ? navalMissionLogo : (navalMissionLogo as any)?.src || navalMissionLogo}
                  alt="Logo Missão de Assessoria Naval"
                  className="w-28 h-28 object-contain"
                  style={{ width: '112px', height: '112px' }}
                />
              </div>
              <div className="flex-1 text-left">
                <h1 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-slate-900">
                  {language === 'pt' ? 'MISSÃO DE ASSESSORIA NAVAL DO BRASIL EM SÃO TOMÉ E PRÍNCIPE' : 'NAVAL ADVISORY MISSION OF BRAZIL IN SÃO TOMÉ AND PRÍNCIPE'}
                </h1>
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800 mt-1">
                  {language === 'pt' ? 'RELAÇÃO DE ALUNOS NO EXTERIOR' : 'STUDENTS ABROAD ROSTER'}
                </h2>
                <div className="text-[10px] font-semibold text-slate-700 mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-0.5">
                  <span>
                    <strong>FILTRO / PORTARIA:</strong>{' '}
                    {selectedDocumentoFilter !== 'all' ? selectedDocumentoFilter.toUpperCase() : (language === 'pt' ? 'TODOS OS DOCUMENTOS' : 'ALL DOCUMENTS')}
                  </span>
                  <span><strong>TOTAL:</strong> {totalFilteredAlunosExterior} {totalFilteredAlunosExterior === 1 ? (language === 'pt' ? 'ALUNO' : 'STUDENT') : (language === 'pt' ? 'ALUNOS' : 'STUDENTS')}</span>
                  <span><strong>PORTARIAS:</strong> {groupedAlunosExteriorByDoc.length}</span>
                </div>
              </div>
            </div>
            
            {groupedAlunosExteriorByDoc.length === 0 ? (
              <div className="p-4 text-center italic border border-black mb-4 text-black text-xs">
                {t.common.noInternationalStudents}
              </div>
            ) : (
              groupedAlunosExteriorByDoc.map((group, gIdx) => (
                <div 
                  key={`print-group-${group.documento}-${gIdx}`} 
                  className={`mb-6 print-group-block ${gIdx > 0 ? 'print-page-break page-break-before' : ''}`}
                >
                  <table className="w-full text-left border-collapse border border-black mb-2 text-black">
                    <thead>
                      <tr className="border-b border-black bg-gray-200 text-xs font-bold uppercase print-avoid-break print-avoid-break-after">
                        <th colSpan={6} className="p-2 border-b border-black bg-gray-200 text-black">
                          <div className="flex items-center justify-between">
                            <span className="font-extrabold tracking-wide">DOCUMENTO / PORTARIA: {group.documento}</span>
                            <span className="bg-white px-2 py-0.5 border border-black rounded-xs text-[10px]">
                              {group.alunos.length} {group.alunos.length === 1 ? 'ALUNO' : 'ALUNOS'}
                            </span>
                          </div>
                        </th>
                      </tr>
                      <tr className="border-b border-black bg-gray-100 text-[11px]">
                        <th className="p-2 border-r border-black font-bold uppercase w-[35px] text-center">#</th>
                        <th className="p-2 border-r border-black font-bold uppercase w-[60px] text-center">{language === 'pt' ? 'Foto' : 'Photo'}</th>
                        <th className="p-2 border-r border-black font-bold uppercase">{t.students?.name || (language === 'pt' ? 'Nome Completo' : 'Full Name')}</th>
                        <th className="p-2 border-r border-black font-bold uppercase">{t.dashboard.courseLocation}</th>
                        <th className="p-2 border-r border-black font-bold uppercase">{language === 'pt' ? 'Documento' : 'Document'}</th>
                        <th className="p-2 font-bold uppercase text-center">{t.dashboard.startEnd}</th>
                      </tr>
                    </thead>
                    <tbody className="text-[11px]">
                      {group.alunos.map((aluno: any, idx: number) => {
                        const turmaData = Array.isArray(aluno.turma) ? aluno.turma[0] : aluno.turma;
                        const curso = Array.isArray(turmaData?.curso) ? turmaData.curso[0] : turmaData?.curso;
                        
                        const photoSrc = aluno.foto_url ||
                          (aluno.tipo_aluno === 'civil'
                            ? (aluno.genero === 'feminino' ? femaleAvatar : maleAvatar)
                            : (aluno.genero === 'feminino' ? militaryFemaleAvatar : militaryMaleAvatar));
                        const fallbackSrc = aluno.tipo_aluno === 'civil'
                          ? (aluno.genero === 'feminino' ? femaleAvatar : maleAvatar)
                          : (aluno.genero === 'feminino' ? militaryFemaleAvatar : militaryMaleAvatar);

                        const photoUrlString = typeof photoSrc === 'string' ? photoSrc : (photoSrc?.src || '');
                        const fallbackUrlString = typeof fallbackSrc === 'string' ? fallbackSrc : (fallbackSrc?.src || '');
                        const isPreInscrito = turmaData?.status?.toLowerCase() === 'pré-inscrito';

                        return (
                          <tr key={`print-ext-${aluno.id || idx}`} className={cn("border-b border-black", isPreInscrito ? "text-red-700" : "")}>
                            <td className="p-1 border-r border-black text-center font-mono font-bold align-middle">
                              {idx + 1}
                            </td>
                            <td className="p-1.5 border-r border-black text-center align-middle">
                              <div className="w-[42px] h-[56px] mx-auto border border-black rounded-sm overflow-hidden bg-slate-100 flex items-center justify-center relative">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={photoUrlString}
                                  alt={aluno.nome}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.src = fallbackUrlString;
                                  }}
                                />
                              </div>
                            </td>
                            <td className="p-2 border-r border-black align-middle">
                              <div className="font-bold text-xs uppercase">
                                {aluno.posto_graduacao || aluno.nome_guerra ? `${aluno.posto_graduacao || ''} ${aluno.nome_guerra || aluno.nome}`.trim() : aluno.nome}
                              </div>
                              <div className={cn("text-[9px] uppercase mt-0.5 font-medium", isPreInscrito ? "text-red-600" : "text-slate-600")}>
                                {aluno.om || '-'}
                              </div>
                            </td>
                            <td className="p-2 border-r border-black align-middle">
                              <div className="font-bold text-xs uppercase">{curso?.nome || '-'}</div>
                              <div className={cn("text-[9px] uppercase mt-0.5 font-medium", isPreInscrito ? "text-red-600" : "text-slate-600")}>
                                {(() => {
                                  const cleanTurma = getCleanTurmaName(turmaData, curso?.nome, '');
                                  const location = turmaData?.localizacao || '-';
                                  if (cleanTurma && cleanTurma !== 'Turma Única') {
                                    return `${cleanTurma} • ${location}`;
                                  }
                                  return location;
                                })()}
                              </div>
                            </td>
                            <td className="p-2 border-r border-black align-middle text-center font-mono font-bold">
                              {getAlunoDocumento(aluno)}
                            </td>
                            <td className="p-2 text-center align-middle border-black">
                              {turmaData?.internacional ? (
                                <div>
                                  <span className="font-bold whitespace-nowrap">
                                    {aluno.data_inicio_curso?.trim() ? aluno.data_inicio_curso.split('-').reverse().join('/') : (turmaData?.data_inicio?.trim() ? turmaData.data_inicio.split('-').reverse().join('/') : '—')}
                                  </span>
                                  <span className="text-[9px] uppercase font-bold mx-1">a</span>
                                  <span className="font-bold whitespace-nowrap">
                                    {aluno.data_fim_curso?.trim() ? aluno.data_fim_curso.split('-').reverse().join('/') : (turmaData?.data_fim?.trim() ? turmaData.data_fim.split('-').reverse().join('/') : '—')}
                                  </span>
                                </div>
                              ) : (
                                <div>
                                  <span className="font-bold whitespace-nowrap">
                                    {turmaData?.data_inicio ? turmaData.data_inicio.split('-').reverse().join('/') : '—'}
                                  </span>
                                  <span className="text-[9px] uppercase font-bold mx-1">a</span>
                                  <span className="font-bold whitespace-nowrap">
                                    {turmaData?.data_fim ? turmaData.data_fim.split('-').reverse().join('/') : '—'}
                                  </span>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))
            )}
            <div className="flex items-center justify-between text-[10px] font-bold border-t border-black pt-2 mt-1">
              <div>
                {language === 'pt' ? 'Total de Alunos Listados:' : 'Total Students Listed:'} <span className="font-black">{totalFilteredAlunosExterior}</span> {totalFilteredAlunosExterior === 1 ? (language === 'pt' ? 'aluno' : 'student') : (language === 'pt' ? 'alunos' : 'students')}
              </div>
              <div className="text-[9px] text-right font-semibold">
                {language === 'pt' ? 'Gerado em' : 'Generated on'} {new Date().toLocaleDateString(language === 'pt' ? 'pt-BR' : 'en-US')}
              </div>
            </div>
          </div>
        </>
      )}

      {!!selectedAlunoForEdit && (
        <StudentDetailEditModal
          isOpen={!!selectedAlunoForEdit}
          onClose={() => setSelectedAlunoForEdit(null)}
          aluno={selectedAlunoForEdit}
          onSave={async () => {
            await refreshDashboard();
            setSelectedAlunoForEdit(null);
          }}
        />
      )}
    </div>
  );
}

function TurmasListTable({ 
  turmas, 
  title, 
  onDelete, 
  selectedCard,
  highlightedTurmaId,
  onSelectStudent,
  onExpandPhoto
}: { 
  turmas: any[], 
  title: string, 
  onDelete?: (id: string) => void, 
  selectedCard?: string,
  highlightedTurmaId?: string | null,
  onSelectStudent?: (student: any) => void,
  onExpandPhoto?: (photo: { url: string; name: string }) => void
}) {
  const { t, language } = useI18n();
  const { isAdmin } = useUser();
  const router = useRouter();
  const isPt = language === 'pt';

  const [itemsPerPage, setItemsPerPage] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [activeHighlight, setActiveHighlight] = useState<string | null>(highlightedTurmaId || null);
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Multi-selection states for courses and turmas
  const [selectedCourses, setSelectedCourses] = useState<string[]>([]);
  const [selectedTurmas, setSelectedTurmas] = useState<string[]>([]);
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState<boolean>(false);
  const [expandedTurmaIds, setExpandedTurmaIds] = useState<Set<string>>(new Set());
  const [loadedStudentsByTurma, setLoadedStudentsByTurma] = useState<Record<string, any[]>>({});
  const [loadingTurmaStudents, setLoadingTurmaStudents] = useState<Record<string, boolean>>({});
  const [monitorsByTurma, setMonitorsByTurma] = useState<Record<string, string>>({});

  useEffect(() => {
    let mounted = true;
    fetchWithAuth('/api/turmas/acompanhante')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted || !Array.isArray(data?.monitors)) return;
        const map: Record<string, string> = {};
        data.monitors.forEach((m: any) => {
          if (m.turma_id && m.full_name) {
            map[String(m.turma_id)] = m.full_name;
          }
        });
        setMonitorsByTurma(map);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Helper to extract course name safely from any turma object structure
  const getCursoNome = useCallback((t: any): string => {
    if (!t) return '';
    const cObj = Array.isArray(t.curso) ? t.curso[0] : (t.curso && typeof t.curso === 'object' ? t.curso : null);
    const directName = cObj?.nome || t.curso_nome || t.nome_curso || t.cursoNome;
    if (typeof directName === 'string' && directName.trim()) {
      return directName.trim();
    }
    if (typeof t.curso === 'string' && t.curso.trim() && !t.curso.includes('-')) {
      return t.curso.trim();
    }
    if (t.nome && typeof t.nome === 'string') {
      return t.nome.trim();
    }
    return '';
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('items_per_page_dashboard_turmas');
      if (saved) {
        setTimeout(() => {
          setItemsPerPage(Number(saved));
        }, 0);
      }
    }
  }, []);

  // Distinct courses available in this category
  const availableCourses = useMemo(() => {
    const map = new Map<string, { nome: string; count: number; totalAlunos: number }>();
    turmas.forEach((t) => {
      const cursoNome = getCursoNome(t);
      if (cursoNome) {
        const existingKey = Array.from(map.keys()).find(k => k.toLowerCase() === cursoNome.toLowerCase()) || cursoNome;
        const current = map.get(existingKey) || { nome: cursoNome, count: 0, totalAlunos: 0 };
        current.count += 1;
        current.totalAlunos += Number(t.alunos?.length ?? t.alunos_count ?? t.total_alunos ?? 0);
        map.set(existingKey, current);
      }
    });
    return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [turmas, getCursoNome]);

  // Distinct turmas available (or filtered by selected courses if any)
  const availableTurmasOptions = useMemo(() => {
    const list = selectedCourses.length > 0
      ? turmas.filter((t) => {
          const cNome = getCursoNome(t);
          return selectedCourses.some((sc) => sc.trim().toLowerCase() === cNome.trim().toLowerCase());
        })
      : turmas;

    const map = new Map<string, { id: string; nome: string; cleanNome: string; cursoNome: string; alunosCount: number }>();
    list.forEach((t) => {
      if (t.id) {
        const cNome = getCursoNome(t);
        const cleanName = getCleanTurmaName(t, cNome, t.nome || 'Turma');
        map.set(String(t.id), {
          id: String(t.id),
          nome: t.nome || cleanName,
          cleanNome: cleanName,
          cursoNome: cNome,
          alunosCount: Number(t.alunos?.length ?? t.alunos_count ?? t.total_alunos ?? 0)
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [turmas, selectedCourses, getCursoNome]);

  // Handlers for toggling multi-selection
  const toggleCourseFilter = (courseName: string) => {
    setSelectedCourses((prev) => {
      const isSelected = prev.some((c) => c.toLowerCase() === courseName.toLowerCase());
      const next = isSelected 
        ? prev.filter((c) => c.toLowerCase() !== courseName.toLowerCase()) 
        : [...prev, courseName];
      
      // Auto clean selectedTurmas that don't belong to the updated selected courses
      if (next.length > 0) {
        setSelectedTurmas((prevTurmas) =>
          prevTurmas.filter((tId) => {
            const turmaObj = turmas.find((t) => String(t.id) === String(tId));
            if (!turmaObj) return false;
            const cNome = getCursoNome(turmaObj);
            return next.some((sc) => sc.toLowerCase() === cNome.toLowerCase());
          })
        );
      }
      return next;
    });
    setCurrentPage(1);
  };

  const toggleTurmaFilter = (turmaId: string) => {
    setSelectedTurmas((prev) => {
      const targetId = String(turmaId);
      const next = prev.some((id) => String(id) === targetId) 
        ? prev.filter((id) => String(id) !== targetId) 
        : [...prev, targetId];
      return next;
    });
    setCurrentPage(1);
  };

  const clearAllMultiFilters = () => {
    setSelectedCourses([]);
    setSelectedTurmas([]);
    setSearchTerm('');
    setCurrentPage(1);
  };

  const toggleTurmaExpansion = async (turmaId: string) => {
    const idStr = String(turmaId);
    setExpandedTurmaIds((prev) => {
      const next = new Set(prev);
      if (next.has(idStr)) {
        next.delete(idStr);
      } else {
        next.add(idStr);
      }
      return next;
    });

    const targetTurma = turmas.find(t => String(t.id) === idStr);
    const existingAlunos = (targetTurma?.alunos && targetTurma.alunos.length > 0) 
      ? targetTurma.alunos 
      : loadedStudentsByTurma[idStr];

    if (!existingAlunos || existingAlunos.length === 0) {
      setLoadingTurmaStudents(prev => ({ ...prev, [idStr]: true }));
      try {
        const { data, error } = await supabase
          .from('alunos')
          .select('*')
          .eq('turma_id', turmaId)
          .is('deleted_at', null)
          .order('nome');
        if (!error && data) {
          setLoadedStudentsByTurma(prev => ({ ...prev, [idStr]: data }));
        }
      } catch (err) {
        console.error('Error fetching students for expanded turma:', err);
      } finally {
        setLoadingTurmaStudents(prev => ({ ...prev, [idStr]: false }));
      }
    }
  };

  const toggleAllExpansions = async () => {
    if (expandedTurmaIds.size > 0) {
      setExpandedTurmaIds(new Set());
    } else {
      const allIds = new Set<string>(filteredTurmas.map((t) => String(t.id)).filter(Boolean));
      setExpandedTurmaIds(allIds);

      // Load any missing students for the filtered turmas in batch
      const missingTurmaIds = filteredTurmas
        .filter(t => (!t.alunos || t.alunos.length === 0) && !loadedStudentsByTurma[String(t.id)])
        .map(t => String(t.id));

      if (missingTurmaIds.length > 0) {
        try {
          const { data, error } = await supabase
            .from('alunos')
            .select('*')
            .in('turma_id', missingTurmaIds)
            .is('deleted_at', null)
            .order('nome');
          if (!error && data) {
            const grouped: Record<string, any[]> = {};
            data.forEach((al: any) => {
              if (al.turma_id) {
                if (!grouped[al.turma_id]) grouped[al.turma_id] = [];
                grouped[al.turma_id].push(al);
              }
            });
            setLoadedStudentsByTurma(prev => ({ ...prev, ...grouped }));
          }
        } catch (err) {
          console.error('Error batch loading students:', err);
        }
      }
    }
  };

  const hasActiveMultiFilters = selectedCourses.length > 0 || selectedTurmas.length > 0 || searchTerm.trim().length > 0;

  // Filter turmas based on search term and combined multi-selection of Courses AND Turmas
  const filteredTurmas = useMemo(() => {
    let result = turmas;

    // Filter by selected courses (OR among selected courses)
    if (selectedCourses.length > 0) {
      result = result.filter((t) => {
        const cNome = getCursoNome(t);
        return selectedCourses.some((sc) => sc.trim().toLowerCase() === cNome.trim().toLowerCase());
      });
    }

    // Filter by selected turmas (OR among selected turmas)
    if (selectedTurmas.length > 0) {
      result = result.filter((t) => selectedTurmas.some((st) => String(st).trim() === String(t.id).trim()));
    }

    // Filter by search term
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase().trim();
      result = result.filter((t) => {
        const cNome = getCursoNome(t);
        const nomeTurma = (t.nome || '').toLowerCase();
        const nomeCurso = (cNome || '').toLowerCase();
        const categoria = (t.curso?.categoria || t.categoria || '').toLowerCase();
        const instrutor = (t.instrutor || '').toLowerCase();
        const localizacao = (t.localizacao || '').toLowerCase();
        const doc = (t.documento_criacao || t.curso?.documento_criacao || '').toLowerCase();
        const ano = (t.ano || '').toString().toLowerCase();
        const grupo = (t.grupo_responsavel || t.curso?.grupo_responsavel || '').toLowerCase();
        const studentsMatch = Array.isArray(t.alunos) && t.alunos.some((al: any) => {
          const sName = (al.nome || al.nome_guerra || '').toLowerCase();
          const sOm = (al.om || '').toLowerCase();
          return sName.includes(term) || sOm.includes(term);
        });

        return (
          nomeTurma.includes(term) ||
          nomeCurso.includes(term) ||
          categoria.includes(term) ||
          instrutor.includes(term) ||
          localizacao.includes(term) ||
          doc.includes(term) ||
          ano.includes(term) ||
          grupo.includes(term) ||
          studentsMatch
        );
      });
    }

    return result;
  }, [turmas, selectedCourses, selectedTurmas, searchTerm, getCursoNome]);

  // Total student count across all filtered turmas
  const totalFilteredAlunos = useMemo(() => {
    return filteredTurmas.reduce((acc, t) => {
      const count = Number(t.alunos?.length ?? t.alunos_count ?? t.total_alunos ?? 0);
      return acc + (isNaN(count) ? 0 : count);
    }, 0);
  }, [filteredTurmas]);

  const totalFilteredTurmas = filteredTurmas.length;

  // Ensure pagination is automatically on the page that contains the highlighted class
  useEffect(() => {
    if (highlightedTurmaId && filteredTurmas.length > 0) {
      setActiveHighlight(highlightedTurmaId);
      const targetIndex = filteredTurmas.findIndex(t => String(t.id) === String(highlightedTurmaId));
      if (targetIndex !== -1) {
        const targetPage = Math.floor(targetIndex / itemsPerPage) + 1;
        setCurrentPage(targetPage);
      }
    }
  }, [highlightedTurmaId, filteredTurmas, itemsPerPage]);

  // Smoothly scroll and focus on the chosen class row when loaded
  useEffect(() => {
    if (activeHighlight) {
      const scrollTimer = setTimeout(() => {
        const rowEl = document.getElementById(`turma-row-${activeHighlight}`);
        if (rowEl) {
          rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          rowEl.focus();
        }
      }, 250);

      // Auto fade the ring after 5 seconds
      const fadeTimer = setTimeout(() => {
        setActiveHighlight(null);
      }, 5000);

      return () => {
        clearTimeout(scrollTimer);
        clearTimeout(fadeTimer);
      };
    }
  }, [activeHighlight, currentPage]);

  const totalItems = filteredTurmas.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalItems);
  const paginatedTurmas = filteredTurmas.slice(startIndex, endIndex);

  return (
    <div className="w-full max-w-full min-w-0 bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col overflow-hidden">
      {/* Header com Título, Contadores e Busca */}
      <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="text-sm font-bold text-slate-700 flex items-center gap-2">
            {selectedCard === 'arquivadas' ? (
              <Archive size={16} className="text-slate-500" />
            ) : (
              <BookOpen size={16} className="text-slate-400" />
            )}
            {title}
          </h3>
          <span className="text-xs text-slate-600 font-bold bg-slate-100 px-3 py-1 rounded-full border border-slate-200/50">
            {totalFilteredTurmas} {totalFilteredTurmas === 1 ? (isPt ? 'Turma' : 'Class') : (isPt ? 'Turmas' : 'Classes')}
          </span>
          <span className="text-xs text-indigo-700 font-bold bg-indigo-50 px-3 py-1 rounded-full border border-indigo-100 flex items-center gap-1.5 shadow-2xs">
            <Users size={13} className="text-indigo-600" />
            {totalFilteredAlunos} {totalFilteredAlunos === 1 ? (isPt ? 'Aluno' : 'Student') : (isPt ? 'Alunos' : 'Students')}
          </span>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap sm:flex-nowrap">
          {/* Botão para Expandir/Recolher todos os Alunos das Turmas */}
          <button
            type="button"
            onClick={toggleAllExpansions}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-2xs border bg-white hover:bg-slate-100 text-slate-700 border-slate-200 cursor-pointer shrink-0"
            title={expandedTurmaIds.size > 0 ? (isPt ? 'Recolher relação nominal' : 'Collapse nominal rosters') : (isPt ? 'Expandir todos os alunos na tela' : 'Expand all students on screen')}
          >
            <Users size={13} className="text-indigo-600" />
            <span>
              {expandedTurmaIds.size > 0 
                ? (isPt ? 'Recolher Alunos' : 'Collapse Rosters') 
                : (isPt ? 'Listar Alunos na Tela' : 'List Students on Screen')}
            </span>
          </button>

          {/* Botão de Expansão dos Filtros de Cursos e Turmas */}
          <button
            type="button"
            onClick={() => setIsFilterPanelOpen((prev) => !prev)}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-2xs border shrink-0 cursor-pointer",
              hasActiveMultiFilters
                ? "bg-indigo-600 text-white border-indigo-700 shadow-indigo-200"
                : isFilterPanelOpen
                ? "bg-slate-200 text-slate-800 border-slate-300"
                : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
            )}
          >
            <Filter size={13} />
            <span>{isPt ? 'Filtrar Cursos' : 'Filter Courses'}</span>
            {hasActiveMultiFilters && (
              <span className="w-5 h-5 rounded-full bg-white text-indigo-700 text-[10px] font-black flex items-center justify-center ml-0.5">
                {selectedCourses.length + selectedTurmas.length}
              </span>
            )}
            <ChevronDown
              size={13}
              className={cn("transition-transform duration-200", isFilterPanelOpen ? "rotate-180" : "")}
            />
          </button>

          {/* Campo de Busca Rápida na Tabela */}
          <div className="w-full sm:w-56 relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder={isPt ? "Buscar aluno, curso, OM..." : "Search student, class, OM..."}
              className="w-full pl-9 pr-8 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition shadow-2xs"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* PAINEL DE FILTROS: CURSOS & TURMAS */}
      <AnimatePresence>
        {isFilterPanelOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="border-b border-slate-200 bg-slate-50/90 p-4 space-y-4 overflow-hidden"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-md bg-indigo-100 text-indigo-700 text-xs font-bold">
                  <FolderTree size={14} />
                </span>
                <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                  {isPt ? 'Filtrar por Curso ou Turma' : 'Filter by Course or Class'}
                </span>
              </div>
              {hasActiveMultiFilters && (
                <button
                  type="button"
                  onClick={clearAllMultiFilters}
                  className="flex items-center gap-1 text-[11px] font-bold text-red-600 hover:text-red-700 hover:bg-red-50 px-2 py-1 rounded-md transition cursor-pointer self-start sm:self-auto"
                >
                  <RotateCcw size={11} />
                  <span>{isPt ? 'Limpar Todos os Filtros' : 'Clear All Filters'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* SEÇÃO DE CURSOS (MÚLTIPLA ESCOLHA) */}
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <BookMarked size={14} className="text-indigo-600" />
                    <span>{isPt ? 'Cursos Disponíveis' : 'Available Courses'}</span>
                    <span className="text-[10px] text-slate-400 font-mono">({availableCourses.length})</span>
                  </div>
                  {selectedCourses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedCourses([])}
                      className="text-[10px] font-bold text-slate-500 hover:text-slate-800 transition cursor-pointer"
                    >
                      {isPt ? 'Desmarcar todos' : 'Uncheck all'}
                    </button>
                  )}
                </div>

                {availableCourses.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-1">{isPt ? 'Nenhum curso disponível nesta categoria.' : 'No courses available in this category.'}</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1 custom-scrollbar">
                    {availableCourses.map((c, cIdx) => {
                      const isSelected = selectedCourses.includes(c.nome);
                      return (
                        <button
                          key={`filter-curso-${c.nome}`}
                          type="button"
                          onClick={() => toggleCourseFilter(c.nome)}
                          className={cn(
                            "px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border text-left",
                            isSelected
                              ? "bg-indigo-600 text-white border-indigo-700 shadow-xs"
                              : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                          )}
                        >
                          <span className={cn(
                            "w-3.5 h-3.5 rounded flex items-center justify-center text-[10px] border transition-colors shrink-0",
                            isSelected ? "bg-white text-indigo-600 border-white" : "border-slate-300 bg-white"
                          )}>
                            {isSelected && <Check size={10} strokeWidth={3} />}
                          </span>
                          <span className={cn("text-[10px] font-mono font-bold shrink-0", isSelected ? "text-indigo-100" : "text-slate-400")}>
                            {cIdx + 1}.
                          </span>
                          <span className="truncate max-w-[200px]">{c.nome}</span>
                          <span className={cn("text-[10px] font-bold px-1 rounded", isSelected ? "bg-indigo-700 text-indigo-100" : "bg-slate-200 text-slate-600")}>
                            {c.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* SEÇÃO DE TURMAS (MÚLTIPLA ESCOLHA) */}
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <LayoutGrid size={14} className="text-indigo-600" />
                    <span>{isPt ? 'Turmas Correspondentes' : 'Matching Classes'}</span>
                    <span className="text-[10px] text-slate-400 font-mono">({availableTurmasOptions.length})</span>
                  </div>
                  {selectedTurmas.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedTurmas([])}
                      className="text-[10px] font-bold text-slate-500 hover:text-slate-800 transition cursor-pointer"
                    >
                      {isPt ? 'Desmarcar todas' : 'Uncheck all'}
                    </button>
                  )}
                </div>

                {availableTurmasOptions.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-1">
                    {selectedCourses.length > 0 
                      ? (isPt ? 'Nenhuma turma encontrada para os cursos selecionados.' : 'No classes found for the selected courses.')
                      : (isPt ? 'Nenhuma turma disponível nesta categoria.' : 'No classes available in this category.')}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1 custom-scrollbar">
                    {availableTurmasOptions.map((t, tIdx) => {
                      const isSelected = selectedTurmas.includes(t.id);
                      return (
                        <button
                          key={`filter-turma-${t.id}`}
                          type="button"
                          onClick={() => toggleTurmaFilter(t.id)}
                          className={cn(
                            "px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border text-left",
                            isSelected
                              ? "bg-indigo-600 text-white border-indigo-700 shadow-xs"
                              : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                          )}
                        >
                          <span className={cn(
                            "w-3.5 h-3.5 rounded flex items-center justify-center text-[10px] border transition-colors shrink-0",
                            isSelected ? "bg-white text-indigo-600 border-white" : "border-slate-300 bg-white"
                          )}>
                            {isSelected && <Check size={10} strokeWidth={3} />}
                          </span>
                          <span className={cn("text-[10px] font-mono font-bold shrink-0", isSelected ? "text-indigo-100" : "text-slate-400")}>
                            {tIdx + 1}.
                          </span>
                          <span className="truncate max-w-[220px]">{t.cleanNome}</span>
                          <span className={cn("text-[10px] font-bold px-1 rounded", isSelected ? "bg-indigo-700 text-indigo-100" : "bg-slate-200 text-slate-600")}>
                            {t.alunosCount}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* BARRA DE RESUMO DAS SELEÇÕES ATIVAS */}
            {hasActiveMultiFilters && (
              <div className="flex flex-wrap items-center gap-2 pt-2 text-xs">
                <span className="text-slate-500 font-bold text-[11px] uppercase tracking-wider">
                  {isPt ? 'Filtros ativos:' : 'Active filters:'}
                </span>
                {selectedCourses.map((c) => (
                  <span
                    key={`pill-active-c-${c}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 border border-indigo-200 font-semibold text-[11px]"
                  >
                    <BookMarked size={11} className="text-indigo-600" />
                    <span className="truncate max-w-[150px]">{c}</span>
                    <button
                      type="button"
                      onClick={() => toggleCourseFilter(c)}
                      className="hover:text-indigo-950 p-0.5 rounded-full"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
                {selectedTurmas.map((tid) => {
                  const tObj = availableTurmasOptions.find((o) => o.id === tid) || turmas.find((o) => o.id === tid);
                  return (
                    <span
                      key={`pill-active-t-${tid}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 border border-blue-200 font-semibold text-[11px]"
                    >
                      <LayoutGrid size={11} className="text-blue-600" />
                      <span className="truncate max-w-[150px]">{tObj?.cleanNome || tObj?.nome || tid}</span>
                      <button
                        type="button"
                        onClick={() => toggleTurmaFilter(tid)}
                        className="hover:text-blue-950 p-0.5 rounded-full"
                      >
                        <X size={11} />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* CHIPS RÁPIDOS DE FILTRAGEM (QUANDO O PAINEL ESTÁ FECHADO MAS HÁ SELEÇÃO) */}
      {!isFilterPanelOpen && hasActiveMultiFilters && (
        <div className="px-4 py-2 bg-indigo-50/50 border-b border-indigo-100 flex items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-indigo-800 font-bold text-[11px] flex items-center gap-1">
              <Filter size={11} />
              {isPt ? 'Filtrando por:' : 'Filtered by:'}
            </span>
            {selectedCourses.map((c) => (
              <span
                key={`chip-c-${c}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-indigo-800 font-semibold text-[11px] shadow-2xs"
              >
                <span>Curso: {c}</span>
                <button
                  type="button"
                  onClick={() => toggleCourseFilter(c)}
                  className="hover:text-red-600"
                >
                  <X size={10} />
                </button>
              </span>
            ))}
            {selectedTurmas.map((tid) => {
              const tObj = availableTurmasOptions.find((o) => o.id === tid) || turmas.find((o) => o.id === tid);
              return (
                <span
                  key={`chip-t-${tid}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-blue-200 text-blue-800 font-semibold text-[11px] shadow-2xs"
                >
                  <span>Turma: {tObj?.cleanNome || tObj?.nome || tid}</span>
                  <button
                    type="button"
                    onClick={() => toggleTurmaFilter(tid)}
                    className="hover:text-red-600"
                  >
                    <X size={10} />
                  </button>
                </span>
              );
            })}
          </div>

          <button
            type="button"
            onClick={clearAllMultiFilters}
            className="text-[11px] font-bold text-red-600 hover:text-red-700 transition cursor-pointer shrink-0"
          >
            {isPt ? 'Limpar Filtros' : 'Clear Filters'}
          </button>
        </div>
      )}

      {/* VISUALIZAÇÃO RESPONSIVA EM CARDS PARA MOBILE / TABLET / TELAS MENORES QUE XL (SEM ARRASTAR PARA O LADO) */}
      <div className="xl:hidden divide-y divide-slate-100">
        {filteredTurmas.length === 0 ? (
          <div className="px-6 py-10 text-center text-slate-400 italic font-medium text-sm">
            {searchTerm || hasActiveMultiFilters
              ? (isPt ? 'Nenhuma turma encontrada para a combinação de filtros selecionada.' : 'No classes found for the selected filter combination.')
              : (isPt ? 'Nenhuma turma ativa encontrada para esta categoria.' : 'No active classes found for this category.')}
          </div>
        ) : (
          paginatedTurmas.map((turma, turmaIdx) => {
            const statusLower = (turma.status || 'ativa').toString().toLowerCase().trim();
            const isArquivada = Boolean(turma.arquivada) === true || statusLower === 'arquivada' || statusLower === 'arquivado';
            const isPreInscrito = !isArquivada && (statusLower.includes('pré-inscrit') || statusLower.includes('pre-inscrit'));
            const isHighlighted = turma.id === activeHighlight;
            const cursoNome = getCursoNome(turma);
            const cleanName = getCleanTurmaName(turma, cursoNome, turma.nome || 'Turma');
            const rawAlunos = (turma.alunos && turma.alunos.length > 0)
              ? turma.alunos
              : (loadedStudentsByTurma[String(turma.id)] || []);
            const isLoadingThisTurma = Boolean(loadingTurmaStudents[String(turma.id)]);
            const alunoCount = rawAlunos.length > 0 ? rawAlunos.length : Number(turma.alunos?.length ?? turma.alunos_count ?? turma.total_alunos ?? 0);
            const capacidadeMax = Number(turma.capacidade_max || 40);
            const isExpanded = expandedTurmaIds.has(String(turma.id));
            const turmaRowNumber = startIndex + turmaIdx + 1;

            const sortedAlunos = [...rawAlunos].sort((a: any, b: any) => {
              const nomeA = (a.nome || a.nome_guerra || '').trim().toLowerCase();
              const nomeB = (b.nome || b.nome_guerra || '').trim().toLowerCase();
              return nomeA.localeCompare(nomeB, 'pt-BR');
            });

            return (
              <div
                key={`card-${turma.id}`}
                id={`turma-card-${turma.id}`}
                onClick={() => toggleTurmaExpansion(turma.id)}
                className={cn(
                  "p-4 space-y-3 transition-colors cursor-pointer",
                  isHighlighted
                    ? "bg-amber-50/90 ring-2 ring-amber-500"
                    : isExpanded
                    ? "bg-indigo-50/30"
                    : "hover:bg-slate-50/80"
                )}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <span className="inline-flex items-center justify-center min-w-[28px] h-7 px-1.5 rounded-lg bg-slate-100 text-slate-700 font-mono text-xs font-bold border border-slate-200/70 shrink-0">
                      {turmaRowNumber}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isHighlighted && (
                          <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider bg-amber-500 text-white px-2 py-0.5 rounded-full">
                            👉 Turma Escolhida
                          </span>
                        )}
                        <div className={cn("font-bold text-sm break-words", isArquivada ? "text-slate-600" : isPreInscrito ? "text-red-600" : "text-slate-800")}>
                          {cleanName}
                        </div>
                      </div>
                      <div className="text-[11px] font-semibold text-slate-700 break-words mt-0.5">
                        {cursoNome || '-'} {(turma.curso?.categoria || turma.categoria) ? `• ${turma.curso?.categoria || turma.categoria}` : ''}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono uppercase mt-0.5">
                        ANO: {turma.ano || '-'} {turma.grupo_responsavel ? `• GRUPO: ${turma.grupo_responsavel}` : ''}
                      </div>
                      {turma.documento_criacao && (
                        <div className="text-[10px] text-slate-500 font-mono mt-0.5 break-all">
                          Doc: {turma.documento_criacao}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        router.push(`/turmas?action=view-students&turmaId=${turma.id}&returnTo=dashboard&card=${selectedCard || 'expedito'}`);
                      }}
                      className="px-2.5 py-1.5 bg-slate-100 hover:bg-indigo-600 hover:text-white text-slate-700 rounded-lg text-xs font-bold transition cursor-pointer border border-slate-200/60"
                    >
                      {isPt ? 'Gerenciar' : 'Manage'}
                    </button>
                    {isAdmin && onDelete && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(turma.id);
                        }}
                        className="p-1.5 bg-slate-100 hover:bg-red-600 hover:text-white border border-slate-200/50 rounded-lg transition-colors text-slate-500 cursor-pointer"
                        title={isPt ? "Apagar Turma" : "Delete Class"}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pl-9">
                  <div className="space-y-0.5">
                    <div className="text-slate-700 font-medium break-words">
                      {turma.localizacao || '-'} {turma.periodo ? `• ${turma.periodo}` : ''}
                    </div>
                    {(turma.data_inicio || turma.data_fim) && (
                      <div className="text-[10px] text-blue-600 font-bold tracking-wider font-mono">
                        {turma.data_inicio ? turma.data_inicio.split('-').reverse().join('/') : '—'} a {turma.data_fim ? turma.data_fim.split('-').reverse().join('/') : '—'}
                      </div>
                    )}
                  </div>

                  <div className="space-y-0.5">
                    <div className={cn("font-medium break-words", isArquivada ? "text-slate-600" : isPreInscrito ? "text-red-600" : "text-slate-700")}>
                      {isPt ? 'Instrutor:' : 'Instructor:'} {turma.instrutor || '-'}
                    </div>
                    {(monitorsByTurma[String(turma.id)] || turma.acompanhante_nome) && (
                      <div className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-700">
                        <ShieldCheck size={11} className="shrink-0 text-teal-600" />
                        <span>{isPt ? 'Monitor:' : 'Monitor:'} {monitorsByTurma[String(turma.id)] || turma.acompanhante_nome}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pl-9">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleTurmaExpansion(turma.id);
                      }}
                      className={cn(
                        "inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-lg transition cursor-pointer border shadow-2xs",
                        isExpanded
                          ? "bg-indigo-600 text-white border-indigo-700"
                          : "text-indigo-700 bg-indigo-50 border-indigo-100 hover:bg-indigo-100"
                      )}
                    >
                      <Users size={12} className={isExpanded ? "text-white" : "text-indigo-600"} />
                      <span>{alunoCount}</span>
                      <span className="font-medium">{alunoCount === 1 ? (isPt ? 'aluno' : 'student') : (isPt ? 'alunos' : 'students')}</span>
                      <ChevronDown size={11} className={cn("transition-transform duration-200", isExpanded ? "rotate-180" : "")} />
                    </button>
                    <span className="text-[10px] text-slate-400 font-semibold">
                      {capacidadeMax} {isPt ? 'vagas' : 'seats'}
                    </span>
                  </div>

                  <div className={cn(
                    "text-[10px] font-bold uppercase flex items-center gap-1", 
                    isArquivada ? "text-slate-500" : isPreInscrito ? "text-red-600" : "text-green-600"
                  )}>
                    <span className={cn(
                      "w-1.5 h-1.5 rounded-full", 
                      isArquivada ? "bg-slate-400" : isPreInscrito ? "bg-red-500 animate-pulse" : "bg-green-500 animate-pulse"
                    )} />
                    {isArquivada ? (isPt ? 'Turma Arquivada' : 'Archived Class') : isPreInscrito ? (isPt ? 'Pré-inscrita' : 'Pre-registered') : (isPt ? 'Turma Ativa' : 'Active Class')}
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-2 bg-white rounded-xl border border-indigo-100 shadow-sm overflow-hidden" onClick={(e) => e.stopPropagation()}>
                    <div className="px-4 py-3 bg-slate-100/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 text-xs">
                        {isPt ? `Relação Nominal — ${cleanName}` : `Nominal Roster — ${cleanName}`} ({sortedAlunos.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => router.push(`/turmas?action=view-students&turmaId=${turma.id}&returnTo=dashboard&card=${selectedCard || 'expedito'}`)}
                        className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 px-2.5 py-1 bg-indigo-50 rounded-lg border border-indigo-100 cursor-pointer"
                      >
                        <span>{isPt ? 'Gerenciar Alunos' : 'Manage Students'}</span>
                        <ArrowRight size={12} />
                      </button>
                    </div>
                    {isLoadingThisTurma ? (
                      <div className="py-8 flex flex-col items-center justify-center gap-2 text-slate-400">
                        <Loader2 size={22} className="animate-spin text-indigo-600" />
                        <span className="text-xs font-semibold">{isPt ? 'Carregando alunos...' : 'Loading students...'}</span>
                      </div>
                    ) : sortedAlunos.length === 0 ? (
                      <div className="p-6 text-center text-slate-400 italic text-xs">
                        {isPt ? 'Nenhum aluno matriculado nesta turma até o momento.' : 'No students enrolled in this class yet.'}
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {sortedAlunos.map((aluno: any, alIdx: number) => {
                          const displayName = aluno.posto_graduacao || aluno.nome_guerra
                            ? `${aluno.posto_graduacao || ''} ${aluno.nome_guerra || aluno.nome}`.trim()
                            : aluno.nome;
                          const photoSrc = aluno.foto_url ||
                            (aluno.tipo_aluno === 'civil'
                              ? (aluno.genero === 'feminino' ? femaleAvatar : maleAvatar)
                              : (aluno.genero === 'feminino' ? militaryFemaleAvatar : militaryMaleAvatar));
                          return (
                            <div
                              key={`card-al-${aluno.id || alIdx}`}
                              onClick={() => onSelectStudent && onSelectStudent(aluno)}
                              className="p-3 flex items-start gap-3 hover:bg-slate-50 cursor-pointer"
                            >
                              <span className="bg-indigo-50 border border-indigo-200/70 px-1.5 py-0.5 rounded-md font-mono text-[11px] font-bold text-indigo-700 shrink-0">
                                {alIdx + 1}
                              </span>
                              <div
                                className="w-10 h-13 rounded-lg overflow-hidden border border-slate-200 shrink-0 relative bg-slate-100"
                                onClick={(e) => {
                                  if (aluno.foto_url && onExpandPhoto) {
                                    e.stopPropagation();
                                    onExpandPhoto({ url: aluno.foto_url, name: displayName });
                                  }
                                }}
                              >
                                <Image
                                  src={photoSrc}
                                  alt={displayName}
                                  fill
                                  className={cn("object-cover", !aluno.foto_url && "opacity-60")}
                                  referrerPolicy="no-referrer"
                                  sizes="40px"
                                />
                              </div>
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className={cn("font-bold text-xs break-words", isPreInscrito ? "text-red-600" : "text-slate-800")}>
                                  {displayName}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono uppercase">
                                  {aluno.om || '-'} {aluno.nip ? `• NIP: ${aluno.nip}` : ''}
                                </div>
                                <div className="text-[10px] text-slate-600 font-mono">
                                  {turma.documento_criacao || aluno.documento_criacao || '-'} • {turma.data_inicio ? turma.data_inicio.split('-').reverse().join('/') : '—'} até {turma.data_fim ? turma.data_fim.split('-').reverse().join('/') : '—'}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* TABELA DE TURMAS E LISTA NOMINAL DE ALUNOS (TELAS XL+) */}
      <div className="hidden xl:block">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="text-[10px] font-bold text-slate-400 border-b border-slate-100 uppercase tracking-wider bg-slate-50/40">
              <th className="px-3 py-3.5 w-12 text-center">Nº</th>
              <th className="px-3 2xl:px-5 py-3.5">{isPt ? 'Identificador da Turma' : 'Class Identifier'}</th>
              <th className="px-3 2xl:px-5 py-3.5">{isPt ? 'Curso / Categoria' : 'Course Name / Category'}</th>
              <th className="px-3 2xl:px-5 py-3.5">{isPt ? 'Localização / Período' : 'Location / Period'}</th>
              <th className="px-3 2xl:px-5 py-3.5 text-center">{isPt ? 'Alunos / Capacidade' : 'Students / Capacity'}</th>
              <th className="px-3 2xl:px-5 py-3.5">{isPt ? 'Instrutor Responsável' : 'Responsible Instructor'}</th>
              <th className="px-3 2xl:px-5 py-3.5 text-right">{isPt ? 'Ações' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50 text-sm">
            {filteredTurmas.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-6 py-10 text-center text-slate-400 italic font-medium">
                  {searchTerm || hasActiveMultiFilters
                    ? (isPt ? 'Nenhuma turma encontrada para a combinação de filtros selecionada.' : 'No classes found for the selected filter combination.')
                    : (isPt ? 'Nenhuma turma ativa encontrada para esta categoria.' : 'No active classes found for this category.')}
                </td>
              </tr>
            ) : (
              paginatedTurmas.map((turma, turmaIdx) => {
                const statusLower = (turma.status || 'ativa').toString().toLowerCase().trim();
                const isArquivada = Boolean(turma.arquivada) === true || statusLower === 'arquivada' || statusLower === 'arquivado';
                const isPreInscrito = !isArquivada && (statusLower.includes('pré-inscrit') || statusLower.includes('pre-inscrit'));
                const isHighlighted = turma.id === activeHighlight;
                const cursoNome = getCursoNome(turma);
                const cleanName = getCleanTurmaName(turma, cursoNome, turma.nome || 'Turma');
                const rawAlunos = (turma.alunos && turma.alunos.length > 0)
                  ? turma.alunos
                  : (loadedStudentsByTurma[String(turma.id)] || []);
                const isLoadingThisTurma = Boolean(loadingTurmaStudents[String(turma.id)]);
                const alunoCount = rawAlunos.length > 0 ? rawAlunos.length : Number(turma.alunos?.length ?? turma.alunos_count ?? turma.total_alunos ?? 0);
                const capacidadeMax = Number(turma.capacidade_max || 40);
                const isExpanded = expandedTurmaIds.has(String(turma.id));
                const turmaRowNumber = startIndex + turmaIdx + 1;

                // Ordenar os alunos ordenadamente (alfabeticamente por nome ou nome de guerra)
                const sortedAlunos = [...rawAlunos].sort((a: any, b: any) => {
                  const nomeA = (a.nome || a.nome_guerra || '').trim().toLowerCase();
                  const nomeB = (b.nome || b.nome_guerra || '').trim().toLowerCase();
                  return nomeA.localeCompare(nomeB, 'pt-BR');
                });

                return (
                  <React.Fragment key={turma.id}>
                    <tr 
                      id={`turma-row-${turma.id}`}
                      tabIndex={0}
                      onClick={() => toggleTurmaExpansion(turma.id)}
                      className={cn(
                        "transition-all duration-300 outline-none cursor-pointer select-none",
                        isHighlighted
                          ? "bg-amber-50/90 ring-2 ring-amber-500 ring-offset-2 shadow-md scale-[1.003]"
                          : isExpanded
                          ? "bg-indigo-50/40 border-b border-indigo-100"
                          : "hover:bg-slate-50 focus:bg-slate-50 focus:ring-1 focus:ring-blue-400"
                      )}
                    >
                      <td className="px-3 py-3.5 text-center">
                        <span className="inline-flex items-center justify-center min-w-[28px] h-7 px-1.5 rounded-lg bg-slate-100 text-slate-700 font-mono text-xs font-bold border border-slate-200/70">
                          {turmaRowNumber}
                        </span>
                      </td>
                      <td className="px-3 2xl:px-5 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isHighlighted && (
                            <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider bg-amber-500 text-white px-2 py-0.5 rounded-full shadow-xs animate-bounce">
                              👉 Turma Escolhida
                            </span>
                          )}
                          <div className={cn("font-bold text-sm break-words", isArquivada ? "text-slate-600" : isPreInscrito ? "text-red-600" : "text-slate-800")}>
                            {cleanName}
                          </div>
                        </div>
                        <div className={cn("text-[10px] font-mono uppercase", isArquivada ? "text-slate-400" : isPreInscrito ? "text-red-500" : "text-slate-400")}>
                          ANO: {turma.ano || '-'} {turma.grupo_responsavel ? `• GRUPO: ${turma.grupo_responsavel}` : ''}
                        </div>
                        {turma.documento_criacao && (
                          <div className="text-[9px] text-slate-500 font-mono mt-0.5 break-words">
                            Doc: {turma.documento_criacao}
                          </div>
                        )}
                      </td>
                      <td className="px-3 2xl:px-5 py-3.5">
                        <div className={cn("font-semibold break-words", isArquivada ? "text-slate-600" : isPreInscrito ? "text-red-600" : "text-slate-700")}>
                          {cursoNome || '-'}
                        </div>
                        <div className="text-[10px] text-slate-400 uppercase font-black tracking-wider">
                          {turma.curso?.categoria || turma.categoria || '-'}
                        </div>
                      </td>
                      <td className="px-3 2xl:px-5 py-3.5">
                        <div className="text-slate-650 font-medium break-words">{turma.localizacao || '-'}</div>
                        <div className="text-[10px] text-slate-400 uppercase font-bold">
                           {turma.periodo || '-'}
                        </div>
                        {(turma.data_inicio || turma.data_fim) && (
                          <div className="text-[10px] text-blue-500 uppercase font-bold mt-0.5 tracking-wider">
                            {turma.data_inicio ? turma.data_inicio.split('-').reverse().join('/') : '—'} - {turma.data_fim ? turma.data_fim.split('-').reverse().join('/') : '—'}
                          </div>
                        )}
                      </td>
                      <td className="px-3 2xl:px-5 py-3.5 text-center">
                        <div className="flex flex-col items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleTurmaExpansion(turma.id);
                            }}
                            className={cn(
                              "inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-lg transition cursor-pointer border shadow-2xs",
                              isExpanded
                                ? "bg-indigo-600 text-white border-indigo-700"
                                : "text-indigo-700 bg-indigo-50 border-indigo-100 hover:bg-indigo-100"
                            )}
                            title={isExpanded ? (isPt ? "Recolher alunos" : "Collapse students") : (isPt ? "Ver relação nominal de alunos" : "View student roster")}
                          >
                            <Users size={12} className={isExpanded ? "text-white" : "text-indigo-600"} />
                            <span>{alunoCount}</span>
                            <span className="font-medium">{alunoCount === 1 ? (isPt ? 'aluno' : 'student') : (isPt ? 'alunos' : 'students')}</span>
                            <ChevronDown size={11} className={cn("transition-transform duration-200", isExpanded ? "rotate-180" : "")} />
                          </button>
                          <span className="text-[10px] text-slate-400 font-semibold">
                            {capacidadeMax} {isPt ? 'vagas' : 'seats'}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 2xl:px-5 py-3.5">
                        <div className={cn("font-medium break-words", isArquivada ? "text-slate-600" : isPreInscrito ? "text-red-600" : "text-slate-650")}>{turma.instrutor || '-'}</div>
                        {(monitorsByTurma[String(turma.id)] || turma.acompanhante_nome) && (
                          <div className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-700 mt-0.5">
                            <ShieldCheck size={11} className="shrink-0 text-teal-600" />
                            <span>{isPt ? 'Monitor:' : 'Monitor:'} {monitorsByTurma[String(turma.id)] || turma.acompanhante_nome}</span>
                          </div>
                        )}
                        <div className={cn(
                          "text-[10px] font-bold uppercase flex items-center gap-1 mt-0.5", 
                          isArquivada ? "text-slate-500" : isPreInscrito ? "text-red-600" : "text-green-600"
                        )}>
                          <span className={cn(
                            "w-1.5 h-1.5 rounded-full", 
                            isArquivada ? "bg-slate-400" : isPreInscrito ? "bg-red-500 animate-pulse" : "bg-green-500 animate-pulse"
                          )} />
                          {isArquivada ? (isPt ? 'Turma Arquivada' : 'Archived Class') : isPreInscrito ? (isPt ? 'Pré-inscrita' : 'Pre-registered') : (isPt ? 'Turma Ativa' : 'Active Class')}
                        </div>
                      </td>
                      <td className="px-3 2xl:px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              router.push(`/turmas?action=view-students&turmaId=${turma.id}&returnTo=dashboard&card=${selectedCard || 'expedito'}`);
                            }}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-indigo-600 hover:text-white text-slate-700 rounded-lg text-xs font-bold transition cursor-pointer border border-slate-200/60"
                            title={isPt ? "Abrir Gestão da Turma" : "Manage Class"}
                          >
                            {isPt ? 'Gerenciar' : 'Manage'}
                          </button>

                          {isAdmin && onDelete && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onDelete(turma.id);
                              }}
                              className="p-1.5 bg-slate-100 hover:bg-red-600 hover:text-white border border-slate-200/50 rounded-lg transition-colors text-slate-500 cursor-pointer inline-flex items-center justify-center font-bold"
                              title={isPt ? "Apagar Turma" : "Delete Class"}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* RELAÇÃO NOMINAL DE ALUNOS EXPANDIDA NA TELA — IGUAL AOS ALUNOS NO EXTERIOR */}
                    {isExpanded && (
                      <tr className="bg-indigo-50/20 border-b-2 border-indigo-200">
                        <td colSpan={7} className="p-3 sm:p-5">
                          <div className="bg-white rounded-xl border border-indigo-100 shadow-sm overflow-hidden">
                            {/* Cabeçalho do Card da Turma */}
                            <div className="px-5 py-3.5 bg-slate-100/70 border-b border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5">
                                <div className="p-1.5 bg-indigo-50 text-indigo-600 rounded-lg border border-indigo-100 shadow-2xs">
                                  <Users size={16} />
                                </div>
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h4 className="font-bold text-slate-800 text-sm">
                                      {isPt ? `Relação Nominal de Alunos — ${cleanName}` : `Nominal Student Roster — ${cleanName}`}
                                    </h4>
                                    <span className="px-2.5 py-0.5 bg-indigo-50 text-indigo-700 font-bold text-xs rounded-full border border-indigo-200/60 shadow-2xs">
                                      {sortedAlunos.length} {sortedAlunos.length === 1 ? (isPt ? 'aluno' : 'student') : (isPt ? 'alunos' : 'students')}
                                    </span>
                                    {(monitorsByTurma[String(turma.id)] || turma.acompanhante_nome) && (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-teal-50 text-teal-800 font-bold text-xs rounded-full border border-teal-200/80 shadow-2xs">
                                        <ShieldCheck size={12} className="text-teal-600 shrink-0" />
                                        {isPt ? 'Monitor da Turma:' : 'Class Monitor:'}{' '}
                                        {monitorsByTurma[String(turma.id)] || turma.acompanhante_nome}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-400 font-medium">
                                    {cursoNome ? `Curso: ${cursoNome}` : ''} {turma.localizacao ? `• Localização: ${turma.localizacao}` : ''}
                                  </p>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  router.push(`/turmas?action=view-students&turmaId=${turma.id}&returnTo=dashboard&card=${selectedCard || 'expedito'}`);
                                }}
                                className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 rounded-lg border border-indigo-100 transition cursor-pointer self-start sm:self-auto"
                              >
                                <span>{isPt ? 'Gerenciar Alunos na Turma' : 'Manage Students in Class'}</span>
                                <ArrowRight size={12} />
                              </button>
                            </div>

                            {/* Conteúdo da Tabela de Alunos com Foto ao Lado (Igual a Alunos no Exterior) */}
                            {isLoadingThisTurma ? (
                              <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-400">
                                <Loader2 size={24} className="animate-spin text-indigo-600" />
                                <span className="text-xs font-semibold">{isPt ? 'Carregando alunos da turma...' : 'Loading students...'}</span>
                              </div>
                            ) : sortedAlunos.length === 0 ? (
                              <div className="p-8 text-center text-slate-400 italic text-xs">
                                {isPt ? 'Nenhum aluno matriculado nesta turma até o momento.' : 'No students enrolled in this class yet.'}
                              </div>
                            ) : (
                              <div>
                                <table className="w-full text-left border-collapse">
                                  <thead>
                                    <tr className="text-[10px] font-bold text-slate-400 border-b border-slate-100 uppercase tracking-wider bg-slate-50/50">
                                      <th className="px-3 py-3 w-12 text-center">Nº</th>
                                      <th className="px-4 py-3">{t.students?.name || (isPt ? 'Nome Completo' : 'Full Name')}</th>
                                      <th className="px-4 py-3">{t.dashboard.courseLocation}</th>
                                      <th className="px-4 py-3">{isPt ? 'Documento' : 'Document'}</th>
                                      <th className="px-4 py-3 text-center">{t.dashboard.startEnd}</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-50 text-sm">
                                    {sortedAlunos.map((aluno: any, alIdx: number) => {
                                      const displayName = aluno.posto_graduacao || aluno.nome_guerra
                                        ? `${aluno.posto_graduacao || ''} ${aluno.nome_guerra || aluno.nome}`.trim()
                                        : aluno.nome;
                                      const photoSrc = aluno.foto_url ||
                                        (aluno.tipo_aluno === 'civil'
                                          ? (aluno.genero === 'feminino' ? femaleAvatar : maleAvatar)
                                          : (aluno.genero === 'feminino' ? militaryFemaleAvatar : militaryMaleAvatar));

                                      return (
                                        <tr
                                          key={`expanded-aluno-${aluno.id || alIdx}`}
                                          onClick={() => onSelectStudent && onSelectStudent(aluno)}
                                          className="transition-colors cursor-pointer hover:bg-slate-50"
                                        >
                                          <td className="px-3 py-3 text-center font-mono text-xs font-bold text-indigo-700">
                                            <span className="bg-indigo-50 border border-indigo-200/70 px-2 py-0.5 rounded-md">
                                              {alIdx + 1}
                                            </span>
                                          </td>
                                          <td className="px-4 py-3">
                                            <div className="flex items-center gap-3">
                                              {aluno.foto_url ? (
                                                <div
                                                  className="w-10 h-13 rounded-lg overflow-hidden border border-slate-200 shrink-0 shadow-xs hover:scale-105 transition-transform cursor-pointer relative bg-slate-100 group"
                                                  onClick={(e) => {
                                                    if (onExpandPhoto) {
                                                      e.stopPropagation();
                                                      onExpandPhoto({ url: aluno.foto_url, name: displayName });
                                                    }
                                                  }}
                                                  title={isPt ? "Clique para ampliar foto" : "Click to enlarge photo"}
                                                >
                                                  <Image
                                                    src={aluno.foto_url}
                                                    alt={displayName}
                                                    fill
                                                    className="object-cover"
                                                    referrerPolicy="no-referrer"
                                                    sizes="40px"
                                                  />
                                                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                                                    <LayersIcon size={13} className="text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                                  </div>
                                                </div>
                                              ) : (
                                                <div className="w-10 h-13 rounded-lg overflow-hidden border border-slate-200 shrink-0 shadow-xs relative bg-slate-100">
                                                  <Image
                                                    src={photoSrc}
                                                    alt={displayName}
                                                    fill
                                                    className="object-cover opacity-60"
                                                    referrerPolicy="no-referrer"
                                                    sizes="40px"
                                                  />
                                                </div>
                                              )}
                                              <div className="min-w-0">
                                                <div className={cn("font-bold text-xs sm:text-sm break-words", isPreInscrito ? "text-red-600" : "text-slate-800")}>
                                                  {displayName}
                                                </div>
                                                <div className="text-[10px] text-slate-400 font-mono uppercase">
                                                  {aluno.om || '-'}
                                                </div>
                                                {aluno.nip && (
                                                  <div className="text-[9px] text-slate-400 font-mono">
                                                    NIP: {aluno.nip}
                                                  </div>
                                                )}
                                              </div>
                                            </div>
                                          </td>
                                          <td className="px-4 py-3">
                                            <div className={cn("font-medium text-xs break-words", isPreInscrito ? "text-red-500" : "text-slate-700")}>
                                              {cursoNome || aluno.curso_nome || '-'}
                                            </div>
                                            <div className="text-[10px] text-slate-400 uppercase font-bold">
                                              {turma.localizacao || '-'}
                                            </div>
                                          </td>
                                          <td className="px-4 py-3 text-slate-600 font-mono text-xs font-semibold break-words">
                                            <div>
                                              {turma.documento_criacao || aluno.documento_criacao || '-'}
                                            </div>
                                            {aluno.passaporte && (
                                              <div className="text-[9px] text-amber-700 font-bold mt-0.5">
                                                🛂 {aluno.passaporte}
                                              </div>
                                            )}
                                          </td>
                                          <td className="px-4 py-3 text-center text-slate-600 font-mono text-xs">
                                            <div className="font-semibold text-slate-700">
                                              {turma.data_inicio ? turma.data_inicio.split('-').reverse().join('/') : (aluno.data_inicio_curso ? aluno.data_inicio_curso.split('-').reverse().join('/') : '—')}
                                            </div>
                                            <div className="text-[10px] text-slate-400">
                                              até {turma.data_fim ? turma.data_fim.split('-').reverse().join('/') : (aluno.data_fim_curso ? aluno.data_fim_curso.split('-').reverse().join('/') : '—')}
                                            </div>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Painel de Paginação de Turmas */}
      {totalItems > 0 && (
        <div className="px-4 sm:px-6 py-4 bg-slate-50/50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-sans text-slate-500 font-semibold shrink-0">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span>{isPt ? 'Exibir:' : 'Show:'}</span>
            <select
              value={itemsPerPage}
              onChange={(e) => {
                const val = Number(e.target.value);
                setItemsPerPage(val);
                setCurrentPage(1);
                if (typeof window !== 'undefined') {
                  localStorage.setItem('items_per_page_dashboard_turmas', String(val));
                }
              }}
              className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-slate-700 outline-none focus:ring-1 focus:ring-indigo-500 font-bold cursor-pointer"
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={15}>15</option>
              <option value={20}>20</option>
            </select>
            <span>{isPt ? 'registros por página' : 'records per page'}</span>
          </div>

          <div className="font-medium text-slate-400 font-mono text-center">
            {isPt 
              ? `Exibindo ${totalItems > 0 ? startIndex + 1 : 0}-${endIndex} de ${totalItems} registros`
              : `Showing ${totalItems > 0 ? startIndex + 1 : 0}-${endIndex} of ${totalItems} records`}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
              className="p-1 px-2 hover:bg-slate-100 disabled:opacity-45 rounded-lg border border-slate-200 text-slate-500 transition cursor-pointer flex items-center justify-center disabled:cursor-not-allowed"
              title={isPt ? 'Anterior' : 'Previous'}
            >
              <ChevronLeft size={14} />
            </button>
            
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setCurrentPage(p)}
                className={`p-1 px-3 rounded-lg text-xs font-bold transition-colors select-none ${
                  currentPage === p
                    ? 'bg-indigo-600 border border-indigo-600 text-white shadow-sm'
                    : 'bg-white border border-slate-200 hover:bg-slate-50 text-slate-600'
                }`}
              >
                {p}
              </button>
            ))}

            <button
              type="button"
              disabled={currentPage === totalPages || totalPages === 0}
              onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
              className="p-1 px-2 hover:bg-slate-100 disabled:opacity-45 rounded-lg border border-slate-200 text-slate-500 transition cursor-pointer flex items-center justify-center disabled:cursor-not-allowed"
              title={isPt ? 'Próximo' : 'Next'}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* RODAPÉ COM CONTAGEM TOTAL DE ALUNOS E TURMAS DE ACORDO COM O FILTRO SELECIONADO - FUNDO BRANCO E LETRAS PRETAS */}
      <div className="p-4 sm:p-5 bg-white border-t border-slate-200 text-slate-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shrink-0 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0 shadow-xs">
            <Users size={22} className="text-slate-700" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs sm:text-sm font-black tracking-tight text-slate-900 uppercase">
                {isPt ? 'Contagem Total de Alunos no Filtro' : 'Total Students in Filter'}
              </span>
              <span className="text-[10px] bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-full font-bold">
                {title}
              </span>
              {hasActiveMultiFilters && (
                <span className="text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-full font-bold">
                  {isPt ? 'Filtro Combinado Ativo' : 'Combined Filter Active'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 font-medium mt-0.5">
              {isPt 
                ? `Total de alunos matriculados nas ${totalFilteredTurmas} turmas selecionadas` 
                : `Total enrolled students across the ${totalFilteredTurmas} selected classes`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 sm:gap-6 self-end sm:self-center bg-slate-50 px-4 sm:px-5 py-2.5 rounded-xl border border-slate-200">
          <div className="text-right">
            <div className="text-[10px] text-slate-500 font-black uppercase tracking-wider">
              {isPt ? 'Turmas' : 'Classes'}
            </div>
            <div className="text-lg sm:text-xl font-black text-slate-900 leading-none">
              {totalFilteredTurmas}
            </div>
          </div>

          <div className="h-8 w-px bg-slate-200" />

          <div className="text-right">
            <div className="text-[10px] text-slate-500 font-black uppercase tracking-wider">
              {isPt ? 'Total de Alunos' : 'Total Students'}
            </div>
            <div className="text-xl sm:text-2xl font-black text-slate-900 leading-none flex items-center gap-1.5 justify-end">
              <span>{totalFilteredAlunos}</span>
              <span className="text-xs font-bold text-slate-600">
                {totalFilteredAlunos === 1 ? (isPt ? 'aluno' : 'student') : (isPt ? 'alunos' : 'students')}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

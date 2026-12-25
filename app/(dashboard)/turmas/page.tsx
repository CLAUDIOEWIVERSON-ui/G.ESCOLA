'use client';

import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { mutate as globalMutate } from 'swr';
import { supabase } from '@/lib/supabase/client';
import { useTurmas, useCursos, useDisciplinas } from '@/hooks/useCachedData';
import { useI18n } from '@/lib/i18n/LanguageContext';
import { useUser } from '@/lib/auth/UserContext';
import { Plus, Search, Layers as LayersIcon, Library, Calendar, Clock, MapPin, Pencil, Trash2, Loader2, CheckCircle2, RefreshCcw, Users, Mail, Phone, Building, Camera, MessageCircle, XCircle, FileText, X, GraduationCap, School, ChevronLeft, ChevronRight, Monitor, Globe, Anchor, Swords, Download, Archive, Printer, QrCode, ShieldCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn, getCleanTurmaName, calculateStudentCoursePercentage } from '@/lib/utils';
import { isTurmaEmVigorPermitida } from '@/lib/turmaFilters';
import { fetchWithAuth } from '@/lib/api';
import { downloadElementAsPDF } from '@/lib/printDocumentUtils';
import dynamic from 'next/dynamic';
import Modal from '@/components/Modal';
import type { TurmaMonitorInfo } from '@/components/TurmaMonitorQrModal';

const StudentDetailEditModal = dynamic(
  () => import('@/components/StudentDetailEditModal'),
  { ssr: false }
);
const BatchTurmaFichasModal = dynamic(
  () => import('@/components/BatchTurmaFichasModal'),
  { ssr: false }
);
const TurmaMonitorQrModal = dynamic(
  () => import('@/components/TurmaMonitorQrModal'),
  { ssr: false }
);
import { getCardStyleForItem, getCardColorSettings, CardColorSettings } from '@/lib/cardColors';
import Image from 'next/image';
import maleAvatar from '@/src/assets/images/avatar_male_1778977230783.png';
import femaleAvatar from '@/src/assets/images/avatar_female_1778977246051.png';
import militaryMaleAvatar from '@/src/assets/images/avatar_military_male_1779964887322.png';
import militaryFemaleAvatar from '@/src/assets/images/avatar_military_female_1779964903107.png';
import navalMissionLogo from '@/src/assets/images/regenerated_image_1782409801823.png';

import { toast } from 'sonner';

function TurmasContent() {
  const { t, language } = useI18n();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const categoryParam = searchParams ? searchParams.get('cat') : null;
  
  const { isAdmin, isConvidado, profile } = useUser();
  const isReadOnly = isConvidado || !isAdmin;
  const { turmas, loading: loadingTurmas, mutate: revalidateTurmas } = useTurmas();
  const { cursos, loading: loadingCursos } = useCursos();
  const { disciplinas, loading: loadingDisciplinas } = useDisciplinas();
  const loading = loadingTurmas || loadingCursos || loadingDisciplinas;

  const canEditTurma = useCallback((turma: any) => {
    if (isConvidado) return false;
    if (isAdmin) return true;
    if (profile?.role === 'instrutor' && profile?.grupo_responsavel) {
      const selectedCourse = cursos.find((c: any) => c.id === turma.curso_id);
      const courseGroup = selectedCourse?.grupo_responsavel || turma.grupo_responsavel;

      if (!courseGroup) return false;
      if (profile.grupo_responsavel === 'AMBOS') {
        return courseGroup === 'MAN' || courseGroup === 'GAT';
      }
      return profile.grupo_responsavel === courseGroup;
    }
    return false;
  }, [isAdmin, isConvidado, profile, cursos]);

  const [colorSettings, setColorSettings] = useState<CardColorSettings>(() => getCardColorSettings());
  const [refreshing, setRefreshing] = useState(false);
  const [itemsPerPage, setItemsPerPage] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('items_per_page_turmas');
      if (saved) {
        setTimeout(() => {
          setItemsPerPage(Number(saved));
        }, 0);
      }
    }
  }, []);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [currentTurma, setCurrentTurma] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [savingStudent, setSavingStudent] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deletingStudent, setDeletingStudent] = useState<string | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [isStudentsModalOpen, setIsStudentsModalOpen] = useState(false);
  const [isStudentFormOpen, setIsStudentFormOpen] = useState(false);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkData, setBulkData] = useState('');
  const [skipHeader, setSkipHeader] = useState(false);
  const [viewingTurma, setViewingTurma] = useState<any>(null);
  const [alunosInTurma, setAlunosInTurma] = useState<any[]>([]);
  const [currentAluno, setCurrentAluno] = useState<any>(null);
  const [loadingAlunos, setLoadingAlunos] = useState(false);
  const [expandedPhoto, setExpandedPhoto] = useState<{url: string, name: string} | null>(null);
  const [studentAccess, setStudentAccess] = useState<any>(null);
  const [allInstructors, setAllInstructors] = useState<any[]>([]);
  const [monitorsByTurma, setMonitorsByTurma] = useState<Record<string, TurmaMonitorInfo>>({});
  const [monitorModalTurma, setMonitorModalTurma] = useState<any | null>(null);
  const [modalMonitorName, setModalMonitorName] = useState('');
  const [modalMonitorEmail, setModalMonitorEmail] = useState('');

  const canEditViewingTurma = viewingTurma ? (isAdmin || canEditTurma(viewingTurma)) : false;

  const loadMonitors = useCallback(async () => {
    try {
      const res = await fetchWithAuth('/api/turmas/acompanhante');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.monitors)) {
        const nextMap: Record<string, TurmaMonitorInfo> = {};
        data.monitors.forEach((m: TurmaMonitorInfo) => {
          if (m.turma_id) nextMap[m.turma_id] = m;
        });
        setMonitorsByTurma(nextMap);
      }
    } catch (err) {
      console.error('Error loading class monitors:', err);
    }
  }, []);

  const handleMonitorChanged = useCallback((turmaId: string, monitor: TurmaMonitorInfo | null) => {
    setMonitorsByTurma((prev) => {
      const next = { ...prev };
      if (monitor) {
        next[turmaId] = monitor;
      } else {
        delete next[turmaId];
      }
      return next;
    });
  }, []);

  useEffect(() => {
    loadMonitors();
    async function loadInstructors() {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, grupo_responsavel, role')
          .eq('role', 'instrutor');
        if (!error && data) {
          setAllInstructors(data);
        }
      } catch (err) {
        console.error('Error loading instructors:', err);
      }
    }
    loadInstructors();
  }, [loadMonitors]);
  
  const isCiabaOrCiaga = viewingTurma?.nome ? (viewingTurma.nome.toUpperCase().includes('CIABA') || viewingTurma.nome.toUpperCase().includes('CIAGA') || viewingTurma.internacional) : false;
  
  // Dedicated States for Folha de Frequência (Mensal & Semanal)
  const [isPrintAttendanceOpen, setIsPrintAttendanceOpen] = useState(false);
  const [printTurma, setPrintTurma] = useState<any>(null);
  const [printAlunos, setPrintAlunos] = useState<any[]>([]);
  const [loadingPrintAlunos, setLoadingPrintAlunos] = useState(false);
  const [printProfessorName, setPrintProfessorName] = useState('');
  const [printPeriod, setPrintPeriod] = useState('');
  const [printClassName, setPrintClassName] = useState('');
  const [printSheetType, setPrintSheetType] = useState<'mensal' | 'semanal'>('mensal');
  const [selectedWeekIndex, setSelectedWeekIndex] = useState<number | null>(null);
  const [printFrequencia, setPrintFrequencia] = useState<any[]>([]);
  const [printCourseFrequencia, setPrintCourseFrequencia] = useState<any[]>([]);
  const [loadingFrequencia, setLoadingFrequencia] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [isGeneratingRosterPDF, setIsGeneratingRosterPDF] = useState(false);

  const effectivePrintStartDate = useMemo(() => printTurma?.data_inicio || printTurma?.curso?.data_inicio || null, [printTurma]);
  const effectivePrintEndDate = useMemo(() => printTurma?.data_postergacao || printTurma?.data_fim || printTurma?.curso?.data_fim || null, [printTurma]);

  // Student Roster Print state
  const [isPrintRosterOpen, setIsPrintRosterOpen] = useState(false);
  const [rosterTurma, setRosterTurma] = useState<any>(null);
  const [rosterAlunos, setRosterAlunos] = useState<any[]>([]);
  const [loadingRosterAlunos, setLoadingRosterAlunos] = useState(false);
  const [rosterProfessorName, setRosterProfessorName] = useState('');

  // Batch Student Registration Sheets Print state
  const [isPrintAllFichasOpen, setIsPrintAllFichasOpen] = useState(false);
  const [printAllFichasTurma, setPrintAllFichasTurma] = useState<any>(null);
  const [initialBlankFichasMode, setInitialBlankFichasMode] = useState(true);

  const handleOpenPrintAllFichas = (turma: any, blankMode: boolean = true) => {
    if (!turma) return;
    setPrintAllFichasTurma(turma);
    setInitialBlankFichasMode(blankMode);
    setIsPrintAllFichasOpen(true);
  };

  const isBlockedLegacySignature = (val?: string | null) =>
    Boolean(val && /munaretto|heitor\s+marco/i.test(val));

  const loadTurmaForAttendancePrint = async (turma: any, type?: 'mensal' | 'semanal') => {
    if (!turma) return;
    setPrintTurma(turma);
    const rawInstrutor =
      typeof turma.instrutor === 'string'
        ? turma.instrutor.trim()
        : (turma.instrutor?.nome || '').trim();
    setPrintProfessorName(isBlockedLegacySignature(rawInstrutor) ? '' : rawInstrutor);
    setPrintClassName(turma.nome || '');
    if (type) {
      setPrintSheetType(type);
    }
    setSelectedWeekIndex(null);

    let defaultMonthYear = '';
    if (turma.data_inicio) {
      const parts = turma.data_inicio.split('-');
      if (parts.length >= 2) {
        defaultMonthYear = `${parts[1]}/${parts[0]}`;
      }
    }
    if (!defaultMonthYear) {
      defaultMonthYear = `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`;
    }
    setPrintPeriod(defaultMonthYear);
    setIsPrintAttendanceOpen(true);
    setLoadingPrintAlunos(true);

    try {
      const { data, error } = await supabase
        .from('alunos')
        .select('*')
        .eq('turma_id', turma.id)
        .is('deleted_at', null)
        .order('nome');
      if (error) throw error;
      setPrintAlunos(data || []);
    } catch (err: any) {
      console.error('Error fetching students for print:', err.message);
      setPrintAlunos([]);
    } finally {
      setLoadingPrintAlunos(false);
    }
  };

  useEffect(() => {
    if (!isPrintAttendanceOpen || !printTurma?.id || !printPeriod) {
      setPrintFrequencia([]);
      setPrintCourseFrequencia([]);
      return;
    }
    
    const fetchFrequenciesForPrint = async () => {
      setLoadingFrequencia(true);
      try {
        const parts = printPeriod.split('/');
        if (parts.length >= 2) {
          const month = parseInt(parts[0], 10);
          const year = parseInt(parts[1], 10);
          
          // Expand buffer range to include days from adjacent months in weekly sheets
          const firstDate = new Date(year, month - 1, 1);
          firstDate.setDate(firstDate.getDate() - 10);
          const lastDate = new Date(year, month, 0);
          lastDate.setDate(lastDate.getDate() + 10);

          const startDate = `${firstDate.getFullYear()}-${String(firstDate.getMonth() + 1).padStart(2, '0')}-${String(firstDate.getDate()).padStart(2, '0')}`;
          const endDate = `${lastDate.getFullYear()}-${String(lastDate.getMonth() + 1).padStart(2, '0')}-${String(lastDate.getDate()).padStart(2, '0')}`;
          
          const { data, error } = await supabase
            .from('frequencia')
            .select('*')
            .eq('turma_id', printTurma.id)
            .gte('data', startDate)
            .lte('data', endDate);
            
          if (error) throw error;
          setPrintFrequencia(data || []);

          // Also fetch all frequencies for this class across the entire course period
          const { data: allData, error: allErr } = await supabase
            .from('frequencia')
            .select('*')
            .eq('turma_id', printTurma.id);

          if (!allErr) {
            setPrintCourseFrequencia(allData || []);
          }
        }
      } catch (err) {
        console.error('Error fetching frequencies for print:', err);
      } finally {
        setLoadingFrequencia(false);
      }
    };
    
    fetchFrequenciesForPrint();
  }, [isPrintAttendanceOpen, printTurma?.id, printPeriod]);

  const handleOpenPrintAttendance = (turma: any) => {
    loadTurmaForAttendancePrint(turma);
  };

  const handleDirectPrintAttendance = (turma: any) => {
    loadTurmaForAttendancePrint(turma, 'mensal');
  };

  const getStudentPhoto = (student: any) => {
    if (student?.foto_url) return student.foto_url;
    if (student?.tipo_aluno === 'civil') {
      return student?.genero === 'feminino' ? femaleAvatar : maleAvatar;
    }
    return student?.genero === 'feminino' ? militaryFemaleAvatar : militaryMaleAvatar;
  };

  const handleOpenPrintRoster = async (turma: any) => {
    if (!turma) return;
    setRosterTurma(turma);
    setRosterProfessorName(turma.instrutor || '');
    setIsPrintRosterOpen(true);
    setLoadingRosterAlunos(true);
    try {
      const { data, error } = await supabase
        .from('alunos')
        .select('*')
        .eq('turma_id', turma.id)
        .is('deleted_at', null)
        .order('nome');
        
      if (error) throw error;
      setRosterAlunos(data || []);
    } catch (err: any) {
      console.error('Error fetching students for roster print:', err.message);
      toast.error(language === 'pt' ? 'Erro ao carregar alunos para impressão' : 'Error loading students for print');
    } finally {
      setLoadingRosterAlunos(false);
    }
  };

  const handlePrintQRCode = (studentName: string, accessCode: string, turmaNome: string) => {
    const w = window.open('', '_blank');
    if (w) {
      const hStart = '<' + 'html' + '>';
      const hEnd = '</' + 'html' + '>';
      const hdStart = '<' + 'head' + '>';
      const hdEnd = '</' + 'head' + '>';
      const bdStart = '<' + 'body onload="window.print()"' + '>';
      const bdEnd = '</' + 'body' + '>';

      w.document.write(`
        ${hStart}
          ${hdStart}
            <title>QR Code de Acesso - ${studentName}</title>
            <style>
              body { font-family: sans-serif; padding: 40px; color: #334155; text-align: center; background: #f8fafc; }
              .card { position: relative; overflow: hidden; border: 2.5px dashed #1e3a8a; padding: 30px; border-radius: 16px; max-width: 380px; margin: 40px auto; text-align: center; background: white; box-shadow: 0 4px 6px rgba(0,0,0,0.05); }
              h2 { margin: 0 0 5px 0; color: #1e3a8a; font-size: 22px; }
              p { line-height: 1.5; margin: 6px 0; font-size: 14px; color: #475569; }
              .qr-container { margin: 20px 0; }
              .code { font-family: monospace; font-size: 20px; font-weight: bold; background: rgba(241, 245, 249, 0.88); padding: 8px 16px; display: inline-block; border-radius: 6px; border: 1px solid #cbd5e1; color: #1d4ed8; letter-spacing: 1px; }
              .footer { font-size: 11px; color: #64748b; margin-top: 30px; border-top: 1px solid #e2e8f0; padding-top: 15px; }
              @media print {
                * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
                body { background: white; padding: 0; }
                .card { margin: 0 auto; box-shadow: none; border-color: #334155; }
              }
            </style>
          ${hdEnd}
          ${bdStart}
            <div class="card">
              <img src="${window.location.origin}/assets/aistudio/WhatsApp_Image_2026-02-11_at_22.02.18_8edf921e.jpeg" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; object-position: center; padding: 12px; box-sizing: border-box; opacity: 0.18; pointer-events: none; z-index: 0;" />
              <div style="position: relative; z-index: 1;">
                <h2>CARTEIRINHA ESCOLAR</h2>
                <p style="text-transform: uppercase; font-size: 10px; font-weight: bold; letter-spacing: 1px; color: #475569; margin-bottom: 20px;">Área do Aluno • Login por QR Code</p>
                <p><strong>Aluno:</strong> ${studentName}</p>
                <p><strong>Turma:</strong> ${turmaNome}</p>
                <div class="qr-container">
                  <div style="position: relative; display: inline-flex; align-items: center; justify-content: center; width: 152px; height: 152px; border: 1px solid #cbd5e1; padding: 6px; border-radius: 8px; background: transparent; overflow: hidden; box-sizing: border-box;">
                    <img src="https://api.qrserver.com/v1/create-qr-code/?size=150x150&ecc=H&data=${encodeURIComponent(`${window.location.origin}/login?code=${accessCode}`)}" alt="QR Code" style="width: 138px; height: 138px; mix-blend-mode: multiply;" />
                  </div>
                </div>
                <div class="code">${accessCode}</div>
                <p style="font-size: 11px; color: #64748b; margin-top: 15px;">Aponte o leitor de QR Code para esta imagem para entrar.</p>
                <div class="footer">Escola Digital © ${new Date().getFullYear()}</div>
              </div>
            </div>
          ${bdEnd}
        ${hEnd}
      `);
      w.document.close();
    }
  };

  interface PrintDay {
    dayNum: number;
    month: number;
    year: number;
    isCurrentMonth: boolean;
  }

  const getDaysInMonth = () => {
    if (!printPeriod) return 31;
    const parts = printPeriod.split('/');
    if (parts.length < 2) return 31;
    const month = parseInt(parts[0], 10) - 1; // 0-based month
    const year = parseInt(parts[1], 10);
    if (isNaN(month) || isNaN(year)) return 31;
    return new Date(year, month + 1, 0).getDate();
  };

  const getWeeksOfMonth = (
    month: number, 
    year: number,
    startDateStr?: string | null,
    endDateStr?: string | null
  ): { days: PrintDay[] }[] => {
    const firstDayOfMonth = new Date(year, month, 1);
    const dayOfWeek = firstDayOfMonth.getDay(); // 0 = Sunday, 1 = Monday, ...
    const diff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const firstMonday = new Date(year, month, 1 + diff);

    const lastDayOfMonth = new Date(year, month + 1, 0);

    const weeks: { days: PrintDay[] }[] = [];
    const currentMonday = new Date(firstMonday);

    while (currentMonday <= lastDayOfMonth) {
      const allDays: PrintDay[] = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(currentMonday);
        d.setDate(currentMonday.getDate() + i);
        allDays.push({
          dayNum: d.getDate(),
          month: d.getMonth(),
          year: d.getFullYear(),
          isCurrentMonth: d.getMonth() === month,
        });
      }

      // Filter days strictly within the course period
      const validDays = allDays.filter((d) => {
        const dStr = `${d.year}-${String(d.month + 1).padStart(2, '0')}-${String(d.dayNum).padStart(2, '0')}`;
        if (startDateStr && dStr < startDateStr) return false;
        if (endDateStr && dStr > endDateStr) return false;
        return true;
      });

      if (validDays.length > 0) {
        weeks.push({ days: validDays });
      }
      currentMonday.setDate(currentMonday.getDate() + 7);
    }
    return weeks;
  };

  const getWeeksList = () => {
    if (!printPeriod) return [];
    const parts = printPeriod.split('/');
    if (parts.length < 2) return [];
    const month = parseInt(parts[0], 10) - 1; // 0-based month
    const year = parseInt(parts[1], 10);
    if (isNaN(month) || isNaN(year)) return [];

    const effectiveStart = printTurma?.data_inicio || printTurma?.curso?.data_inicio || null;
    const effectiveEnd = printTurma?.data_postergacao || printTurma?.data_fim || printTurma?.curso?.data_fim || null;

    const weeks = getWeeksOfMonth(month, year, effectiveStart, effectiveEnd);
    return weeks.map((w, idx) => {
      const firstDay = w.days[0];
      const lastDay = w.days[w.days.length - 1];
      const formatDay = (d: number) => String(d).padStart(2, '0');
      const formatMonth = (m: number) => String(m + 1).padStart(2, '0');
      return {
        label: `${language === 'pt' ? 'Semana' : 'Week'} ${idx + 1} (${formatDay(firstDay.dayNum)}/${formatMonth(firstDay.month)} a ${formatDay(lastDay.dayNum)}/${formatMonth(lastDay.month)})`,
        days: w.days,
        index: idx
      };
    });
  };

  const getWeekdayName = (dayOfWeek: number) => {
    const weekdaysPt = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const weekdaysEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    return language === 'pt' ? weekdaysPt[dayOfWeek] : weekdaysEn[dayOfWeek];
  };

  const getDayStatus = (dayNum: number, targetMonth?: number, targetYear?: number, studentId?: string) => {
    if (!printPeriod) return { label: '', bgClass: '', isValid: true };
    const parts = printPeriod.split('/');
    if (parts.length < 2) return { label: '', bgClass: '', isValid: true };
    const defaultMonth = parseInt(parts[0], 10) - 1; // 0-based month
    const defaultYear = parseInt(parts[1], 10);
    
    const month = targetMonth !== undefined ? targetMonth : defaultMonth;
    const year = targetYear !== undefined ? targetYear : defaultYear;
    
    if (isNaN(month) || isNaN(year)) return { label: '', bgClass: '', isValid: true };

    const maxDays = new Date(year, month + 1, 0).getDate();
    if (dayNum > maxDays || dayNum < 1) {
      return { label: '-', bgClass: 'bg-neutral-100 text-neutral-400 font-bold', isValid: false };
    }

    const date = new Date(year, month, dayNum);
    const dayOfWeek = date.getDay(); // 0 = Sunday, 6 = Saturday
    const isSunday = dayOfWeek === 0;
    const isSaturday = dayOfWeek === 6;

    // São Tomé and Príncipe national holidays
    const holidays = [
      { m: 0, d: 1, name: 'Ano Novo' },
      { m: 1, d: 3, name: 'Dia dos Mártires' },
      { m: 4, d: 1, name: 'Dia do Trabalhador' },
      { m: 5, d: 1, name: 'Dia da Criança' },
      { m: 6, d: 12, name: 'Dia da Independência' },
      { m: 8, d: 6, name: 'Dia das Forças Armadas' },
      { m: 8, d: 30, name: 'Reforma Agrária / Nacionalizações' },
      { m: 11, d: 21, name: 'Dia de São Tomé' },
      { m: 11, d: 25, name: 'Natal' }
    ];

    const isHoliday = holidays.some(h => h.m === month && h.d === dayNum);

    // If studentId is specified, check if there's an attendance record in printFrequencia
    if (studentId) {
      const dayStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const record = printFrequencia.find(r => {
        if (!r || !r.data) return false;
        const dbDate = typeof r.data === 'string' ? r.data.substring(0, 10) : '';
        return r.aluno_id === studentId && dbDate === dayStr;
      });
      if (record) {
        const statusVal = record.observacao || (record.presente ? 'P' : 'F');
        let bgClass = '';
        if (statusVal === 'P') bgClass = 'bg-emerald-50 text-emerald-700 print:text-emerald-800 print:bg-emerald-50/20';
        else if (statusVal === 'F') bgClass = 'bg-rose-50 text-rose-700 print:text-rose-800 print:bg-rose-50/20';
        else if (statusVal === 'FJ') bgClass = 'bg-amber-50 text-amber-700 print:text-amber-800 print:bg-amber-50/20';
        else if (statusVal === 'A') bgClass = 'bg-orange-50 text-orange-700 print:text-orange-800 print:bg-orange-50/20';
        else if (statusVal === 'D') bgClass = 'bg-sky-50 text-sky-700 print:text-sky-800 print:bg-sky-50/20';
        else if (statusVal === 'LE') bgClass = 'bg-purple-50 text-purple-700 print:text-purple-800 print:bg-purple-50/20';
        
        return { label: statusVal, bgClass: `${bgClass} font-black`, isValid: true };
      }
    }

    if (isHoliday) {
      return { label: 'FE', bgClass: 'bg-red-50 text-red-700 font-black', isValid: true };
    }
    if (isSaturday) {
      return { label: 'S', bgClass: 'bg-neutral-100 text-neutral-500 font-bold', isValid: true };
    }
    if (isSunday) {
      return { label: 'D', bgClass: 'bg-neutral-100 text-neutral-500 font-bold', isValid: true };
    }

    return { label: '', bgClass: '', isValid: true };
  };

  const getMonthHolidays = () => {
    if (!printPeriod) return [];
    const parts = printPeriod.split('/');
    if (parts.length < 2) return [];
    const month = parseInt(parts[0], 10) - 1; // 0-based month
    const year = parseInt(parts[1], 10);
    if (isNaN(month) || isNaN(year)) return [];

    const holidays = [
      { 
        m: 0, 
        d: 1, 
        name: 'Ano Novo', 
        meaning: 'Celebração universal do início do ano novo civil.' 
      },
      { 
        m: 1, 
        d: 3, 
        name: 'Dia dos Mártires', 
        meaning: 'Homenagem aos mártires do Massacre de Batepá (1953), símbolo histórico de resistência nacional contra a opressão colonial.' 
      },
      { 
        m: 4, 
        d: 1, 
        name: 'Dia do Trabalhador', 
        meaning: 'Celebração internacional da classe trabalhadora, seus direitos e conquistas sociais laborais.' 
      },
      { 
        m: 5, 
        d: 1, 
        name: 'Dia da Criança', 
        meaning: 'Data comemorativa visando à sensibilização pública para a proteção contínua dos direitos básicos das crianças santomenses.' 
      },
      { 
        m: 6, 
        d: 12, 
        name: 'Dia da Independência', 
        meaning: 'Aniversário da Proclamação da Independência Nacional de São Tomé e Príncipe em 12 de julho de 1975.' 
      },
      { 
        m: 8, 
        d: 6, 
        name: 'Dia das Forças Armadas', 
        meaning: 'Reconhecimento oficial e de agradecimento às Forças Armadas de São Tomé e Príncipe (FASTP).' 
      },
      { 
        m: 8, 
        d: 30, 
        name: 'Reforma Agrária / Nacionalizações', 
        meaning: 'Celebração da nacionalização histórica das grandes plantações agrícolas (roças) pós-independência em 1975.' 
      },
      { 
        m: 11, 
        d: 21, 
        name: 'Dia de São Tomé', 
        meaning: 'Dia em honra do padroeiro nacional do país e do descobrimento histórico da ilha de São Tomé no ano de 1470.' 
      },
      { 
        m: 11, 
        d: 25, 
        name: 'Natal', 
        meaning: 'Celebração cristã solene do nascimento de Jesus Cristo, também festejada como o Dia da Família.' 
      }
    ];

    return holidays
      .filter(h => h.m === month)
      .map(h => ({
        day: h.d,
        name: h.name,
        meaning: h.meaning
      }));
  };

  const getHolidaysForDays = (days: { dayNum: number; month: number; year: number }[]) => {
    const holidaysMeaning = [
      { m: 0, d: 1, name: 'Ano Novo', meaning: 'Celebração universal do início do ano novo civil.' },
      { m: 1, d: 3, name: 'Dia dos Mártires', meaning: 'Homenagem aos mártires do Massacre de Batepá (1953), símbolo histórico de resistência nacional contra a opressão colonial.' },
      { m: 4, d: 1, name: 'Dia do Trabalhador', meaning: 'Celebração internacional da classe trabalhadora, seus direitos e conquistas sociais laborais.' },
      { m: 5, d: 1, name: 'Dia da Criança', meaning: 'Data comemorativa visando à sensibilização pública para a proteção contínua dos direitos básicos das crianças santomenses.' },
      { m: 6, d: 12, name: 'Dia da Independência', meaning: 'Aniversário da Proclamação da Independência Nacional de São Tomé e Príncipe em 12 de julho de 1975.' },
      { m: 8, d: 6, name: 'Dia das Forças Armadas', meaning: 'Reconhecimento oficial e de agradecimento às Forças Armadas de São Tomé e Príncipe (FASTP).' },
      { m: 8, d: 30, name: 'Reforma Agrária / Nacionalizações', meaning: 'Celebração da nacionalização histórica das grandes plantações agrícolas (roças) pós-independência em 1975.' },
      { m: 11, d: 21, name: 'Dia de São Tomé', meaning: 'Dia em honra do padroeiro nacional do país e do descobrimento histórico da ilha de São Tomé no ano de 1470.' },
      { m: 11, d: 25, name: 'Natal', meaning: 'Celebração cristã solene do nascimento de Jesus Cristo, também festejada como o Dia da Família.' }
    ];

    const result: { day: number; name: string; meaning: string; month: number }[] = [];
    days.forEach((day) => {
      const h = holidaysMeaning.find((hm) => hm.m === day.month && hm.d === day.dayNum);
      if (h) {
        if (!result.some(r => r.day === day.dayNum && r.month === day.month)) {
          result.push({
            day: day.dayNum,
            name: h.name,
            meaning: h.meaning,
            month: day.month
          });
        }
      }
    });
    return result;
  };
  
  const isTurmaArchived = useCallback((turmaItem: any) => {
    const statusLower = (turmaItem?.status || '').toString().toLowerCase().trim();
    const arquivadaFlag = turmaItem?.arquivada;
    const isFlagArchived =
      arquivadaFlag === true ||
      arquivadaFlag === 1 ||
      (typeof arquivadaFlag === 'string' && arquivadaFlag.toLowerCase().trim() === 'true');
    return isFlagArchived || statusLower === 'arquivada' || statusLower === 'arquivado';
  }, []);

  const groupParam = searchParams ? searchParams.get('group') : null;
  const isSingleGroupInstructor =
    profile?.role === 'instrutor' &&
    (profile?.grupo_responsavel === 'MAN' || profile?.grupo_responsavel === 'GAT');
  const defaultGroup: 'ALL' | 'MAN' | 'GAT' = isSingleGroupInstructor
    ? (profile?.grupo_responsavel as 'MAN' | 'GAT')
    : 'ALL';
  const normalizedGroupParam = groupParam ? groupParam.toUpperCase() : null;
  const activeGroup: 'ALL' | 'MAN' | 'GAT' = isSingleGroupInstructor
    ? defaultGroup
    : normalizedGroupParam && ['ALL', 'TODAS', 'GAT', 'MAN'].includes(normalizedGroupParam)
      ? ((normalizedGroupParam === 'TODAS' ? 'ALL' : normalizedGroupParam) as 'ALL' | 'MAN' | 'GAT')
      : defaultGroup;

  const setActiveGroup = (grp: 'ALL' | 'MAN' | 'GAT') => {
    const params = new URLSearchParams(searchParams ? searchParams.toString() : '');
    params.set('group', grp);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    setCurrentPage(1);
  };
  
  const normalizedCategoryParam = categoryParam ? categoryParam.toLowerCase().trim() : null;
  const activeCategory = (normalizedCategoryParam && ['all', 'expedito', 'especial', 'carreira', 'exterior', 'arquivadas'].includes(normalizedCategoryParam)) 
    ? (normalizedCategoryParam as 'all' | 'expedito' | 'especial' | 'carreira' | 'exterior' | 'arquivadas') 
    : 'all';

  const setActiveCategory = (cat: string) => {
    const params = new URLSearchParams(searchParams ? searchParams.toString() : '');
    params.set('cat', cat);
    if (cat === 'all' && !isSingleGroupInstructor) {
      params.set('group', 'ALL');
    }
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    setCurrentPage(1);
  };

  const searchParamsStr = searchParams ? searchParams.toString() : '';
  const [prevSearchParams, setPrevSearchParams] = useState(searchParamsStr);
  if (searchParamsStr !== prevSearchParams) {
    setPrevSearchParams(searchParamsStr);
    setCurrentPage(1);
  }

  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    confirmVariant?: 'danger' | 'archive';
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const refreshData = () => {
    setRefreshing(true);
    revalidateTurmas().finally(() => {
      setRefreshing(false);
    });
  };

  
  const handleToggleArchive = async (id: string, archive: boolean) => {
    const executeToggle = async () => {
      try {
        setRefreshing(true);
        const { error } = await supabase.from('turmas').update({ arquivada: archive }).eq('id', id);
        if (error) throw error;
        toast.success(language === 'pt' 
          ? (archive ? 'Turma arquivada com sucesso!' : 'Turma desarquivada com sucesso!') 
          : (archive ? 'Class archived successfully!' : 'Class unarchived successfully!'));
        refreshData();
        globalMutate((key) => Array.isArray(key) && key[0] === 'supabase:dashboardStats');
      } catch (err: any) {
        toast.error(err.message || (language === 'pt' ? 'Erro ao arquivar turma' : 'Error archiving class'));
        setRefreshing(false);
      }
    };

    if (archive) {
      setConfirmConfig({
        isOpen: true,
        title: language === 'pt' ? 'Arquivar Turma' : 'Archive Class',
        message: language === 'pt'
          ? 'Deseja arquivar esta turma? Ela será movida para a aba "Arquivadas" e poderá ser desarquivada a qualquer momento.'
          : 'Do you want to archive this class? It will be moved to the "Archived" tab and can be unarchived at any time.',
        confirmLabel: language === 'pt' ? 'Arquivar' : 'Archive',
        confirmVariant: 'archive',
        onConfirm: async () => {
          setConfirmConfig(prev => ({ ...prev, isOpen: false }));
          await executeToggle();
        }
      });
      return;
    }

    await executeToggle();
  };

  const handleOpenModal = (turma: any = null) => {
    if (turma) {
      if (!isAdmin && !canEditTurma(turma)) {
        toast.error(language === 'pt' ? 'Você não tem permissão para editar esta turma.' : 'You do not have permission to edit this class.');
        return;
      }
    } else {
      if (!isAdmin) {
        toast.error(language === 'pt' ? 'Apenas administradores podem criar turmas.' : 'Only administrators can create classes.');
        return;
      }
    }
    setCurrentTurma(turma || { 
      nome: '', 
      curso_id: '', 
      documento_criacao: '',
      categoria:
        activeCategory === 'all' || activeCategory === 'exterior' || activeCategory === 'arquivadas'
          ? 'expedito'
          : activeCategory,
      ano: new Date().getFullYear(), 
      periodo: 'manhã', 
      capacidade_max: 40, 
      instrutor: '', 
      status: 'ativa',
      data_inicio: '',
      data_fim: '',
      data_postergacao: '',
      internacional: activeCategory === 'exterior',
      localizacao: '',
      grupo_responsavel: activeGroup === 'ALL' ? 'MAN' : activeGroup,
      liberar_formularios: false
    });
    const existingMonitor = turma?.id ? monitorsByTurma[turma.id] : null;
    setModalMonitorName(existingMonitor?.full_name || turma?.acompanhante_nome || '');
    setModalMonitorEmail(existingMonitor?.email || '');
    setIsModalOpen(true);
  };

  const handleViewStudents = async (turma: any) => {
    setViewingTurma(turma);
    setIsStudentsModalOpen(true);
    setLoadingAlunos(true);
    
    try {
      const { data, error } = await supabase
        .from('alunos')
        .select('*')
        .eq('turma_id', turma.id)
        .is('deleted_at', null)
        .order('nome');
        
      if (error) throw error;
      setAlunosInTurma(data || []);
    } catch (err: any) {
      console.error('Error fetching students:', err.message);
    } finally {
      setLoadingAlunos(false);
    }
  };

  const [openedFromTurmaId, setOpenedFromTurmaId] = useState<string | null>(null);

  const handleCloseStudentsModal = () => {
    setIsStudentsModalOpen(false);
    const returnTo = searchParams ? searchParams.get('returnTo') : null;
    const returnCard = searchParams ? searchParams.get('card') : null;
    const tId = viewingTurma?.id || openedFromTurmaId || (searchParams ? searchParams.get('turmaId') : null);
    if (returnTo === 'dashboard') {
      router.push(`/dashboard${returnCard ? `?card=${returnCard}` : ''}${tId ? `&highlightTurma=${tId}` : ''}`);
    }
  };

  const handleCloseStudentDetailModal = () => {
    setIsStudentFormOpen(false);
    const returnTo = searchParams ? searchParams.get('returnTo') : null;
    const returnCard = searchParams ? searchParams.get('card') : null;
    const tId = viewingTurma?.id || openedFromTurmaId || (searchParams ? searchParams.get('turmaId') : null);
    if (returnTo === 'dashboard') {
      setIsStudentsModalOpen(false);
      router.push(`/dashboard${returnCard ? `?card=${returnCard}` : ''}${tId ? `&highlightTurma=${tId}` : ''}`);
    }
  };

  useEffect(() => {
    if (loading || !turmas || turmas.length === 0) return;

    const action = searchParams ? searchParams.get('action') : null;
    const turmaId = searchParams ? searchParams.get('turmaId') : null;
    const studentId = searchParams ? searchParams.get('studentId') : null;

    if (!action) return;

    const clearParams = () => {
      const newParams = new URLSearchParams(searchParams ? searchParams.toString() : '');
      newParams.delete('action');
      newParams.delete('turmaId');
      newParams.delete('studentId');
      router.replace(`${pathname}?${newParams.toString()}`);
    };

    if (action === 'edit-class' && turmaId) {
      const targetTurma = turmas.find((t: any) => t.id === turmaId);
      if (targetTurma) {
        setTimeout(() => {
          handleOpenModal(targetTurma);
        }, 0);
      }
      clearParams();
    } else if (action === 'view-students' && turmaId) {
      setOpenedFromTurmaId(turmaId);
      const targetTurma = turmas.find((t: any) => t.id === turmaId);
      if (targetTurma) {
        setTimeout(() => {
          setViewingTurma(targetTurma);
          handleViewStudents(targetTurma);
        }, 0);
      }
      const newParams = new URLSearchParams(searchParams ? searchParams.toString() : '');
      newParams.delete('action');
      newParams.delete('turmaId');
      router.replace(`${pathname}?${newParams.toString()}`);
    } else if (action === 'edit-student' && studentId) {
      const targetTurma = turmaId ? turmas.find((t: any) => t.id === turmaId) : null;
      if (targetTurma) {
        setTimeout(() => {
          setViewingTurma(targetTurma);
          handleViewStudents(targetTurma);
          
          supabase
            .from('alunos')
            .select('*')
            .eq('id', studentId)
            .maybeSingle()
            .then(({ data, error }: { data: any; error: any }) => {
              if (!error && data) {
                setStudentAccess(null);
                setCurrentAluno(data);
                setIsStudentFormOpen(true);
                
                if (isAdmin) {
                  supabase
                    .from('student_access_codes')
                    .select('*')
                    .eq('student_id', data.id)
                    .maybeSingle()
                    .then(({ data: accessData, error: accessError }: { data: any; error: any }) => {
                      if (!accessError && accessData) {
                        setStudentAccess(accessData);
                      }
                    });
                }
              }
            });
        }, 0);
      }
      clearParams();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, turmas, searchParams, pathname, router, isAdmin]);

  const handleOpenStudentModal = (aluno: any = null) => {
    if (!canEditViewingTurma) return;
    setStudentAccess(null);
    const mockOrRealAluno = aluno || { 
      nome: '', 
      email: '', 
      matricula: '', 
      turma_id: viewingTurma?.id || '', 
      status: 'ativa',
      genero: 'masculino',
      tipo_aluno: 'militar',
      nif: '',
      rg: '',
      om: '',
      posto_graduacao: '',
      ano_admissao: new Date().getFullYear(),
      telefone: '',
      whatsapp: '',
      foto_url: '',
      data_inicio_curso: '',
      data_fim_curso: '',
      data_nascimento: '',
      passaporte: '',
      funcao: '',
      observacoes: ''
    };
    setCurrentAluno(mockOrRealAluno);
    setIsStudentFormOpen(true);

    if (aluno && aluno.id && isAdmin) {
      supabase
        .from('student_access_codes')
        .select('*')
        .eq('student_id', aluno.id)
        .maybeSingle()
        .then(({ data, error }: { data: any, error: any }) => {
          if (!error && data) {
            setStudentAccess(data);
          }
        });
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error(language === 'pt' ? 'Por favor, selecione uma imagem válida (JPG, PNG, WebP).' : 'Please select a valid image file.');
      return;
    }

    setSavingStudent(true);
    const toastId = toast.loading(language === 'pt' ? 'Carregando foto...' : 'Uploading photo...');
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (currentAluno?.id) {
        formData.append('alunoId', currentAluno.id);
      }

      const res = await fetch('/api/alunos/foto', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success || !data.publicUrl) {
        throw new Error(data.error || 'Falha ao processar o upload da foto.');
      }

      setCurrentAluno({ ...currentAluno, foto_url: data.publicUrl });
      toast.dismiss(toastId);
      toast.success(language === 'pt' ? 'Foto carregada com sucesso!' : 'Photo uploaded successfully!');
    } catch (err: any) {
      toast.dismiss(toastId);
      toast.error(t.common.uploadError + ': ' + (err.message || ''));
    } finally {
      setSavingStudent(false);
      e.target.value = '';
    }
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditViewingTurma) return;
    setSavingStudent(true);

    try {
      if (!currentAluno.nome || currentAluno.nome.trim().length < 2) {
        throw new Error(language === 'pt' ? 'Nome é obrigatório (mínimo 3 caracteres)' : 'Name is required (min 3 characters)');
      }

      let matricula = currentAluno.matricula;
      if (!matricula || matricula.length < 2) {
        matricula = `MAT${new Date().getFullYear()}${Math.floor(100000 + Math.random() * 899999)}`;
      }

      const dataToSave: any = {
        nome: currentAluno.nome,
        matricula: matricula,
        turma_id: viewingTurma?.id,
      };

      dataToSave.email = (currentAluno.email && currentAluno.email.includes('@')) ? currentAluno.email : null;
      if (currentAluno.tipo_aluno) {
        dataToSave.tipo_aluno = currentAluno.tipo_aluno;
      } else {
        dataToSave.tipo_aluno = 'militar';
      }
      if (currentAluno.posto_graduacao) dataToSave.posto_graduacao = currentAluno.posto_graduacao;
      if (currentAluno.rg) dataToSave.rg = currentAluno.rg;
      if (currentAluno.titulo_eleitor) dataToSave.titulo_eleitor = currentAluno.titulo_eleitor;
      if (currentAluno.nome_pai) dataToSave.nome_pai = currentAluno.nome_pai;
      if (currentAluno.nome_mae) dataToSave.nome_mae = currentAluno.nome_mae;
      if (currentAluno.om) dataToSave.om = currentAluno.om;
      if (currentAluno.genero) dataToSave.genero = currentAluno.genero;
      if (currentAluno.telefone) dataToSave.telefone = currentAluno.telefone;
      if (currentAluno.whatsapp) dataToSave.whatsapp = currentAluno.whatsapp;
      if (currentAluno.foto_url) dataToSave.foto_url = currentAluno.foto_url;
      if (currentAluno.passaporte) dataToSave.passaporte = currentAluno.passaporte.trim();
      
      if (currentAluno.data_nascimento !== undefined) {
        dataToSave.data_nascimento = currentAluno.data_nascimento ? currentAluno.data_nascimento : null;
      }
      if (currentAluno.funcao !== undefined) {
        dataToSave.funcao = currentAluno.funcao ? currentAluno.funcao : null;
      }
      if (currentAluno.observacoes !== undefined) {
        dataToSave.observacoes = currentAluno.observacoes ? currentAluno.observacoes : null;
      }
      
      dataToSave.data_inicio_curso = null;
      dataToSave.data_fim_curso = null;
      
      const parsedAno = currentAluno.ano_admissao ? parseInt(currentAluno.ano_admissao.toString()) : NaN;
      if (!isNaN(parsedAno)) dataToSave.ano_admissao = parsedAno;

      let saveError;
      if (currentAluno.id) {
        const { error } = await supabase
          .from('alunos')
          .update(dataToSave)
          .eq('id', currentAluno.id);
        saveError = error;
      } else {
        const { error } = await supabase
          .from('alunos')
          .insert([dataToSave]);
        saveError = error;
      }

      if (saveError) throw saveError;

      // Sincronizar via API de salvamento com permissão administrativa para garantir atualização de perfil
      try {
        fetch('/api/alunos/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: currentAluno.id || null, dataToSave })
        }).catch(() => {});
      } catch (syncE) {
        // ignora
      }

      // Refresh list
      const { data } = await supabase
        .from('alunos')
        .select('*')
        .eq('turma_id', viewingTurma?.id)
        .is('deleted_at', null)
        .order('nome');
      
      if (data) setAlunosInTurma(data);
      setIsStudentFormOpen(false);
      refreshData(); // Refresh class count
      toast.success(language === 'pt' ? 'Aluno salvo com sucesso!' : 'Student saved successfully!');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSavingStudent(false);
    }
  };

  const handleDeleteStudent = async (id: string) => {
    if (!canEditViewingTurma) return;
    setConfirmConfig({
      isOpen: true,
      title: t.common.delete,
      message: t.common.delete + '?',
      onConfirm: async () => {
        setConfirmConfig(prev => ({ ...prev, isOpen: false }));
        setDeletingStudent(id);
        
        try {
          const { error } = await supabase
            .from('alunos')
            .delete()
            .eq('id', id);
            
          if (error) throw error;
          
          setAlunosInTurma(alunosInTurma.filter(a => a.id !== id));
          refreshData(); // Refresh class count
          toast.success(language === 'pt' ? 'Aluno removido!' : 'Student removed!');
        } catch (err: any) {
          toast.error(err.message);
        } finally {
          setDeletingStudent(null);
        }
      }
    });
  };

  const handleDeleteAllStudents = async () => {
    if (!viewingTurma || alunosInTurma.length === 0 || !canEditViewingTurma) return;
    
    setConfirmConfig({
      isOpen: true,
      title: t.common.deleteAll,
      message: t.common.deleteAllConfirm,
      onConfirm: async () => {
        setConfirmConfig(prev => ({ ...prev, isOpen: false }));
        setDeletingAll(true);
        try {
          const { error } = await supabase
            .from('alunos')
            .delete()
            .eq('turma_id', viewingTurma.id);
            
          if (error) throw error;
          
          setAlunosInTurma([]);
          refreshData();
          toast.success(language === 'pt' ? 'Todos os alunos foram removidos!' : 'All students were removed!');
        } catch (err: any) {
          toast.error(err.message);
        } finally {
          setDeletingAll(false);
        }
      }
    });
  };

  const handleBulkSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkData.trim() || !viewingTurma || !canEditViewingTurma) return;
    setSavingStudent(true);

    try {
      const rawLines = bulkData.split(/\r?\n/).filter(line => line.trim());
      if (rawLines.length === 0) throw new Error(t.common.parseError);

      const firstLine = rawLines[0];
      let separator = ',';
      if (firstLine.includes('\t')) separator = '\t';
      else if (firstLine.includes(';')) separator = ';';

      const dataLines = skipHeader ? rawLines.slice(1) : rawLines;
      
      const studentsToInsert = dataLines.map((line, index) => {
        const lineTrimmed = line.trim();
        if (!lineTrimmed) return null;

        let nome, email, matricula, nif, rg, om, posto_graduacao, ano_admissao, telefone, whatsapp, data_nascimento;
        
        if (!line.includes(separator)) {
          nome = lineTrimmed;
        } else {
          const parts = line.split(separator).map(s => s.trim());
          [nome, email, matricula, nif, rg, om, posto_graduacao, ano_admissao, telefone, whatsapp, data_nascimento] = parts;
        }
        
        const cleanNome = (nome || '').trim().replace(/['"]/g, '');
        if (!cleanNome) return null;

        const fallbackMatricula = `MAT${new Date().getFullYear()}${Math.floor(100000 + Math.random() * 899999)}`;

        const studentData: any = {
          nome: cleanNome,
          matricula: (matricula && matricula.length > 2) ? matricula.replace(/['"]/g, '') : fallbackMatricula,
          turma_id: viewingTurma.id,
          status: 'ativa'
        };

        if (email && email.includes('@')) studentData.email = email.replace(/['"]/g, '');
        if (rg) studentData.rg = rg;
        if (om) studentData.om = om;
        if (posto_graduacao) studentData.posto_graduacao = posto_graduacao;
        if (telefone) studentData.telefone = telefone;
        if (whatsapp) studentData.whatsapp = whatsapp;
        if (data_nascimento && data_nascimento.length >= 8) studentData.data_nascimento = data_nascimento;

        const parsedAno = parseInt(ano_admissao || '');
        if (!isNaN(parsedAno)) studentData.ano_admissao = parsedAno;

        return studentData;
      }).filter(Boolean) as any[];

      if (studentsToInsert.length === 0) throw new Error(t.common.parseError);

      const { data, error } = await supabase
        .from('alunos')
        .insert(studentsToInsert)
        .select();
      
      if (error) throw error;

      // Refresh list
      const { data: newData } = await supabase
        .from('alunos')
        .select('*')
        .eq('turma_id', viewingTurma.id)
        .is('deleted_at', null)
        .order('nome');
      
      if (newData) setAlunosInTurma(newData);
      setIsBulkModalOpen(false);
      setBulkData('');
      refreshData();
      
      const successCount = data?.length || 0;
      toast.success(t.common.processedSuccess.replace('{count}', successCount.toString()));
    } catch (err: any) {
      toast.error(t.common.importErrorMsg + ': ' + (err.message || ''));
    } finally {
      setSavingStudent(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const canSave = currentTurma?.id 
      ? (isAdmin || canEditTurma(currentTurma)) 
      : (isAdmin || (profile?.role === 'instrutor' && profile?.grupo_responsavel));
    if (!canSave) {
      toast.error(language === 'pt' ? 'Você não tem permissão para salvar esta turma.' : 'You do not have permission to save this class.');
      return;
    }
    setSaving(true);

    try {
      if (!currentTurma.curso_id) {
        throw new Error(language === 'pt' ? 'Por favor, selecione um curso.' : 'Please select a course.');
      }

      const selectedCourse = cursos.find((c: any) => c.id === currentTurma.curso_id);
      let targetGroup = currentTurma.grupo_responsavel || (selectedCourse ? selectedCourse.grupo_responsavel : null);
      if (profile?.role === 'instrutor' && profile?.grupo_responsavel) {
        if (profile.grupo_responsavel !== 'AMBOS') {
          targetGroup = profile.grupo_responsavel;
        } else if (!targetGroup || (targetGroup !== 'MAN' && targetGroup !== 'GAT' && targetGroup !== 'AMBOS')) {
          targetGroup = 'AMBOS';
        }
      }

      const rawStatus = String(currentTurma.status || 'ativa').toLowerCase().trim();
      let dbStatus: 'ativa' | 'concluída' | 'cancelada' | 'pré-inscrito' = 'ativa';
      let dbAtiva = true;

      if (rawStatus === 'concluída' || rawStatus === 'concluido' || rawStatus === 'concluida') {
        dbStatus = 'concluída';
        dbAtiva = false;
      } else if (rawStatus === 'cancelada' || rawStatus === 'cancelado') {
        dbStatus = 'cancelada';
        dbAtiva = false;
      } else if (rawStatus.includes('pré-inscrit') || rawStatus.includes('pre-inscrit')) {
        dbStatus = 'pré-inscrito';
        dbAtiva = false;
      } else {
        dbStatus = 'ativa';
        dbAtiva = true;
      }

      const payload = {
        nome: currentTurma.nome || '',
        curso_id: currentTurma.curso_id,
        documento_criacao: typeof currentTurma.documento_criacao === 'string' ? currentTurma.documento_criacao.trim() || null : null,
        categoria: currentTurma.categoria || 'expedito',
        ano: currentTurma.ano || new Date().getFullYear(),
        periodo: currentTurma.periodo || 'manhã',
        capacidade_max: currentTurma.capacidade_max || 40,
        instrutor: currentTurma.instrutor || '',
        status: dbStatus,
        ativa: dbAtiva,
        data_inicio: typeof currentTurma.data_inicio === 'string' ? currentTurma.data_inicio.trim() || null : null,
        data_fim: typeof currentTurma.data_fim === 'string' ? currentTurma.data_fim.trim() || null : null,
        data_postergacao: typeof currentTurma.data_postergacao === 'string' ? currentTurma.data_postergacao.trim() || null : null,
        internacional: currentTurma.internacional || false,
        localizacao: currentTurma.localizacao || '',
        grupo_responsavel: targetGroup,
        liberar_formularios: !!currentTurma.liberar_formularios
      };

      let savedTurmaId: string | null = currentTurma.id || null;

      if (currentTurma.id) {
        const { error } = await supabase
          .from('turmas')
          .update(payload)
          .eq('id', currentTurma.id);
        if (error) throw new Error(error.message + (error.details ? ` (${error.details})` : ''));
      } else {
        const { data: insertedTurma, error } = await supabase
          .from('turmas')
          .insert([payload])
          .select('id')
          .single();
        if (error) throw new Error(error.message + (error.details ? ` (${error.details})` : ''));
        savedTurmaId = insertedTurma?.id || null;
      }

      if (savedTurmaId && modalMonitorName.trim()) {
        const monitorRes = await fetchWithAuth('/api/turmas/acompanhante', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            turma_id: savedTurmaId,
            full_name: modalMonitorName.trim(),
            email: modalMonitorEmail.trim() || undefined,
          }),
        });
        const monitorJson = await monitorRes.json().catch(() => null);
        if (!monitorRes.ok) {
          toast.error(
            monitorJson?.error ||
              (language === 'pt'
                ? 'Turma salva, mas houve erro ao vincular o monitor.'
                : 'Class saved, but failed to assign class monitor.')
          );
        } else if (monitorJson?.monitor) {
          handleMonitorChanged(savedTurmaId, monitorJson.monitor);
        }
      }

      await refreshData();
      await loadMonitors();
      setIsModalOpen(false);
      toast.success(language === 'pt' ? 'Turma salva com sucesso!' : 'Class saved successfully!');
    } catch (err: any) {
      console.error('Error saving class (full error):', err);
      // Construct a better error message showing detail, hint or message
      const errorMsg = err.message || err.details || err.hint || String(err);
      toast.error(language === 'pt' ? `Erro ao salvar: ${errorMsg}` : `Error saving: ${errorMsg}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const turmaObj = turmas.find((t: any) => t.id === id);
    if (!isAdmin && !canEditTurma(turmaObj)) {
      toast.error(language === 'pt' ? 'Você não tem permissão para remover esta turma.' : 'You do not have permission to remove this class.');
      return;
    }
    setConfirmConfig({
      isOpen: true,
      title: t.common.delete,
      message: t.common.delete + '?',
      onConfirm: async () => {
        setConfirmConfig(prev => ({ ...prev, isOpen: false }));
        setDeleting(id);
        
        try {
          const { error } = await supabase
            .from('turmas')
            .update({ deleted_at: new Date().toISOString() })
            .eq('id', id);
            
          if (error) throw error;
          await refreshData();
          toast.success(language === 'pt' ? 'Turma removida!' : 'Class removed!');
        } catch (err: any) {
          toast.error(err.message);
        } finally {
          setDeleting(null);
        }
      }
    });
  };

  const activeWeeksList = getWeeksList();
  
  const activeWeekIndex = selectedWeekIndex !== null 
    ? (selectedWeekIndex >= activeWeeksList.length ? 0 : selectedWeekIndex)
    : 0;

  const activeWeekObj = activeWeeksList[activeWeekIndex];
  
  const getDaysOfCurrentMonth = (): PrintDay[] => {
    if (!printPeriod) return [];
    const parts = printPeriod.split('/');
    if (parts.length < 2) return [];
    const month = parseInt(parts[0], 10) - 1;
    const year = parseInt(parts[1], 10);
    if (isNaN(month) || isNaN(year)) return [];

    const effectiveStart = printTurma?.data_inicio || printTurma?.curso?.data_inicio || null;
    const effectiveEnd = printTurma?.data_postergacao || printTurma?.data_fim || printTurma?.curso?.data_fim || null;

    const daysCount = new Date(year, month + 1, 0).getDate();
    const days: PrintDay[] = [];
    for (let i = 1; i <= daysCount; i++) {
      const dStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      if (effectiveStart && dStr < effectiveStart) continue;
      if (effectiveEnd && dStr > effectiveEnd) continue;
      days.push({
        dayNum: i,
        month: month,
        year: year,
        isCurrentMonth: true
      });
    }
    return days;
  };

  const daysToRender = printSheetType === 'semanal' 
    ? (activeWeekObj?.days || []) 
    : getDaysOfCurrentMonth();

  const q = searchParams ? (searchParams.get('q')?.toLowerCase() || '') : '';

  const filteredTurmas = turmas.filter((t: any) => {
    const archived = isTurmaArchived(t);
    if (activeCategory === 'arquivadas') {
      if (!archived) return false;
    } else {
      if (archived) return false;
    }
    const finalGroup = t.grupo_responsavel || t.curso?.grupo_responsavel;
    if (activeGroup !== 'ALL' && finalGroup && finalGroup !== activeGroup && finalGroup !== 'AMBOS') {
      return false;
    }
    if (q) {
      const nomeMatch = t.nome?.toLowerCase().includes(q);
      const cursoMatch = t.curso?.nome?.toLowerCase().includes(q);
      const instrutorMatch = t.instrutor?.toLowerCase().includes(q);
      if (!nomeMatch && !cursoMatch && !instrutorMatch) {
        return false;
      }
    }
    if (activeCategory === 'all' || activeCategory === 'arquivadas') {
      return true;
    }
    if (activeCategory === 'exterior') {
      return t.internacional === true;
    }
    return (t.categoria || 'expedito') === activeCategory;
  });

  const totalTurmas = filteredTurmas.length;
  const totalPagesTurmas = Math.ceil(totalTurmas / itemsPerPage) || 1;
  const startIndexTurmas = (currentPage - 1) * itemsPerPage;
  const endIndexTurmas = Math.min(startIndexTurmas + itemsPerPage, totalTurmas);
  const paginatedTurmas = filteredTurmas.slice(startIndexTurmas, endIndexTurmas);

  return (
    <div className="space-y-8 pb-20">
      {/* Header with Stats Overview potentially here */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <School className="text-blue-600" size={24} />
            <h1 className="text-3xl font-black text-slate-900 tracking-tight">{t.classes.title}</h1>
          </div>
          <p className="text-slate-500 text-sm italic font-medium">{t.classes.subtitle}</p>
        </div>
        <div className="flex flex-col items-end gap-3 w-full xl:w-auto">
          <div className="flex flex-col xl:flex-row items-center gap-3 w-full">
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl shadow-sm border border-slate-200 w-max max-w-full overflow-x-auto">
              {(isSingleGroupInstructor ? [defaultGroup] : (['MAN', 'GAT'] as const)).map((grp) => (
                <button
                  key={grp}
                  onClick={() => {
                    if (!isSingleGroupInstructor && activeGroup === grp) {
                      setActiveGroup('ALL');
                    } else {
                      setActiveGroup(grp);
                    }
                  }}
                  className={cn(
                    "px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer text-center flex items-center justify-center gap-1.5 shrink-0",
                    activeGroup === grp
                      ? "bg-blue-600 text-white shadow-md shadow-blue-200"
                      : "text-slate-400 hover:text-slate-600 hover:bg-slate-50"
                  )}
                >
                  {grp}
                </button>
              ))}
            </div>
            <div className="h-10 w-[1px] bg-slate-200 mx-1 hidden xl:block" />
            <div className="w-full xl:w-auto overflow-x-auto pb-1 max-w-full">
              <div className="flex items-center gap-1 bg-white p-1 rounded-xl shadow-sm border border-slate-200 w-max xl:w-auto">
                {(['all', 'expedito', 'especial', 'carreira', 'exterior', 'arquivadas'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setActiveCategory(cat)}
                    className={cn(
                      "px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-lg text-[10px] sm:text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer text-center flex items-center justify-center gap-1.5 shrink-0",
                      activeCategory === cat 
                        ? "bg-blue-600 text-white shadow-md shadow-blue-200"
                        : "text-slate-400 hover:text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    {cat === 'arquivadas' ? (
                      <>
                        <Archive size={12} className="shrink-0" />
                        <span>{language === 'pt' ? 'Arquivadas' : 'Archived'}</span>
                      </>
                    ) : (
                      t.classes[`category${cat.charAt(0).toUpperCase() + cat.slice(1)}` as keyof typeof t.classes]
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 w-full">
            <button 
              onClick={refreshData}
              className="p-2.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all border border-transparent hover:border-blue-100"
              title={t.common.refresh}
            >
              <RefreshCcw size={20} className={refreshing ? "animate-spin" : ""} />
            </button>
            {!isReadOnly && (
              <button 
                onClick={() => handleOpenModal()}
                className="flex items-center justify-center gap-2 bg-slate-900 text-white px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-slate-800 transition-all shadow-xl shadow-slate-200 w-full sm:w-auto"
              >
                <Plus size={18} />
                {t.classes.add}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className={cn(
        "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6",
        loading && "opacity-50 pointer-events-none"
      )}>
        {loading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white h-64 rounded-3xl border border-slate-100 animate-pulse flex flex-col p-6 space-y-4">
              <div className="flex justify-between">
                <div className="w-12 h-12 bg-slate-100 rounded-2xl" />
                <div className="w-20 h-6 bg-slate-100 rounded-full" />
              </div>
              <div className="space-y-2">
                <div className="w-3/4 h-6 bg-slate-100 rounded" />
                <div className="w-1/2 h-4 bg-slate-100 rounded" />
              </div>
              <div className="mt-auto h-12 bg-slate-50 rounded-2xl" />
            </div>
          ))
        ) : totalTurmas > 0 ? (
          paginatedTurmas.map((turma: any, i: number) => {
            const finalGroup = turma.grupo_responsavel || turma.curso?.grupo_responsavel;
            const cardStyle = getCardStyleForItem({
              categoria: turma.categoria,
              internacional: turma.internacional,
              grupo_responsavel: turma.grupo_responsavel
            }, colorSettings);

            return (
              <motion.div 
                key={turma.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05, ease: [0.23, 1, 0.32, 1] }}
                onClick={() => handleViewStudents(turma)}
                className={cn(
                  "rounded-3xl border shadow-sm relative overflow-hidden group hover:shadow-xl hover:-translate-y-1 transition-all cursor-pointer flex flex-col p-6",
                  cardStyle.bg,
                  cardStyle.hoverBg,
                  cardStyle.border,
                  cardStyle.hoverBorder,
                  "shadow-slate-500/5 hover:shadow-slate-500/10"
                )}
              >
                {/* Category Indicator Line */}
                <div className={cn(
                  "absolute top-0 left-0 w-full h-1.5",
                  cardStyle.line
                )} />

                <div className="flex justify-between items-start mb-6">
                  <div className={cn(
                    "w-14 h-14 rounded-2xl flex items-center justify-center transition-colors shadow-inner",
                    cardStyle.avatarBg
                  )}>
                    {turma.internacional ? <Globe size={28} /> :
                     turma.categoria === 'expedito' ? <LayersIcon size={28} /> :
                     turma.categoria === 'especial' ? <GraduationCap size={28} /> :
                     <Library size={28} />}
                  </div>
                  
                  <div className="flex flex-col items-end gap-2">
                    <span className={cn(
                      "text-[9px] font-black uppercase tracking-widest px-3 py-1 rounded-full border flex items-center gap-1 shadow-2xs",
                      isTurmaArchived(turma) ? "bg-slate-100 text-slate-700 border-slate-300 font-black" :
                      turma.status?.toLowerCase() === 'concluída' ? "bg-emerald-50 text-emerald-600 border-emerald-100" :
                      turma.status?.toLowerCase() === 'cancelada' ? "bg-red-50 text-red-600 border-red-100" :
                      turma.status?.toLowerCase() === 'pré-inscrito' ? "bg-red-50 text-red-600 border-red-100" :
                      "bg-blue-50 text-blue-600 border-blue-100"
                    )}>
                      {isTurmaArchived(turma) ? (
                        <>
                          <Archive size={10} className="shrink-0" />
                          <span>{language === 'pt' ? 'ARQUIVADA' : 'ARCHIVED'}</span>
                        </>
                      ) : turma.status?.toLowerCase() === 'concluída' ? t.classes.completed : 
                       turma.status?.toLowerCase() === 'cancelada' ? t.classes.cancelled : 
                       turma.status?.toLowerCase() === 'pré-inscrito' ? 'PRÉ-INSCRITO(A)' : t.classes.active}
                    </span>
                    {turma.internacional && (
                      <span className={cn(
                        "flex items-center gap-1.5 text-[8px] font-bold px-2.5 py-1 rounded-md uppercase tracking-wider border",
                        getCardStyleForItem({ internacional: true }, colorSettings).badge
                      )}>
                        <MapPin size={10} />
                        {t.courses.international}
                      </span>
                    )}
                    {finalGroup && (
                      <span className={cn(
                        "flex items-center gap-1 text-[8px] font-black px-2.5 py-1 rounded-md uppercase tracking-wider border",
                        cardStyle.badge
                      )}>
                        {finalGroup === 'GAT' && <Swords size={9} />}
                        {finalGroup === 'MAN' && <Anchor size={9} />}
                        Grupo: {finalGroup}
                      </span>
                    )}
                    {turma.liberar_formularios && (
                      <span className="flex items-center gap-1.5 text-[8px] font-black px-2.5 py-1 rounded-md uppercase tracking-wider border bg-emerald-50 text-emerald-600 border-emerald-100 shadow-sm">
                        <FileText size={9} className="text-emerald-500 animate-pulse" />
                        Formulário Liberado
                      </span>
                    )}
                  </div>
                </div>

              <div className="flex-1 min-w-0 mb-6">
                {finalGroup === 'GAT' && (
                  <div className="flex items-center gap-1.5 mb-2.5 bg-rose-500/10 text-rose-700 border border-rose-500/25 px-2.5 py-1 rounded-xl text-[10px] font-black tracking-wider uppercase w-fit shadow-[0_0_12px_rgba(244,63,94,0.15)] select-none" id={`turma-emblem-gat-${turma.id}`}>
                    <span className="flex items-center justify-center bg-rose-600 text-white rounded-lg p-1">
                      <Swords size={11} className="text-white" />
                    </span>
                    <span className="font-sans">GAT • FUZILEIRO NAVAL 🪖</span>
                  </div>
                )}
                {finalGroup === 'MAN' && (
                  <div className="flex items-center gap-1.5 mb-2.5 bg-cyan-500/10 text-cyan-800 border border-cyan-500/25 px-2.5 py-1 rounded-xl text-[10px] font-black tracking-wider uppercase w-fit shadow-[0_0_12px_rgba(6,182,212,0.15)] select-none" id={`turma-emblem-man-${turma.id}`}>
                    <span className="flex items-center justify-center bg-cyan-600 text-white rounded-lg p-1">
                      <Anchor size={11} className="text-white" />
                    </span>
                    <span className="font-sans">MAN ⚓</span>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <p className={cn("text-[10px] font-bold uppercase tracking-[0.2em] truncate", turma.status?.toLowerCase() === 'pré-inscrito' ? 'text-red-500' : 'text-slate-400')}>{turma.curso?.nome}</p>
                  {(turma.documento_criacao || turma.curso?.documento_criacao) && (
                    <span className={cn("px-1.5 py-0.5 text-[8px] font-bold uppercase rounded border flex-shrink-0 font-mono", turma.status?.toLowerCase() === 'pré-inscrito' ? 'bg-red-50 text-red-700 border-red-100' : 'bg-blue-50 text-blue-700 border-blue-100')}>
                      Doc: {turma.documento_criacao || turma.curso?.documento_criacao}
                    </span>
                  )}
                </div>
                <h3 className={cn("text-xl font-black tracking-tight leading-tight transition-colors", turma.status?.toLowerCase() === 'pré-inscrito' ? 'text-red-600 group-hover:text-red-700' : 'text-slate-800 group-hover:text-blue-600')}>{turma.nome}</h3>
                
                <div className="mt-4 grid grid-cols-2 gap-y-3 gap-x-2">
                  <div className={cn("flex items-center gap-2", turma.status?.toLowerCase() === 'pré-inscrito' ? 'text-red-500' : 'text-slate-500')}>
                    <Calendar size={14} className={turma.status?.toLowerCase() === 'pré-inscrito' ? 'text-red-400' : 'text-slate-300'} />
                    <span className="text-[10px] font-bold uppercase tracking-wider">{turma.ano}</span>
                  </div>
                  <div className={cn("flex items-center gap-2", turma.status?.toLowerCase() === 'pré-inscrito' ? 'text-red-500' : 'text-slate-500')}>
                    <Clock size={14} className={turma.status?.toLowerCase() === 'pré-inscrito' ? 'text-red-400' : 'text-slate-300'} />
                    <span className="text-[10px] font-bold uppercase tracking-wider capitalize">
                      {turma.periodo === 'manhã' ? t.common.morning : 
                       turma.periodo === 'tarde' ? t.common.afternoon : 
                       turma.periodo === 'noite' ? t.common.night : turma.periodo}
                    </span>
                  </div>
                  {(turma.data_inicio || turma.data_fim) && (
                    <div className={cn("flex items-center gap-2 col-span-2", turma.status?.toLowerCase() === 'pré-inscrito' ? 'text-red-500' : 'text-slate-500')}>
                      <Calendar size={14} className={turma.status?.toLowerCase() === 'pré-inscrito' ? 'text-red-500' : 'text-blue-500'} />
                      <span className={cn("text-[10px] font-black uppercase tracking-wider", turma.status?.toLowerCase() === 'pré-inscrito' ? 'text-red-600' : 'text-slate-700')}>
                        {turma.data_inicio ? turma.data_inicio.split('-').reverse().join('/') : '—'} - {turma.data_fim ? turma.data_fim.split('-').reverse().join('/') : '—'}
                      </span>
                    </div>
                  )}
                  <div className={cn("flex items-center gap-2 col-span-2", turma.status?.toLowerCase() === 'pré-inscrito' ? 'text-red-500' : 'text-slate-500')}>
                    <Users size={14} className={turma.status?.toLowerCase() === 'pré-inscrito' ? 'text-red-400' : 'text-slate-300'} />
                    <span className="text-[10px] font-bold uppercase tracking-wider">{turma.instrutor || "S/ Instrutor"}</span>
                  </div>
                  {(monitorsByTurma[turma.id]?.full_name || turma.acompanhante_nome) && (
                    <div className="flex items-center gap-2 col-span-2 text-teal-700">
                      <ShieldCheck size={14} className="text-teal-600 shrink-0" />
                      <span className="text-[10px] font-black uppercase tracking-wider truncate">
                        Monitor: {monitorsByTurma[turma.id]?.full_name || turma.acompanhante_nome}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2 pt-5 border-t border-slate-50 mt-auto">
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    handleViewStudents(turma);
                  }}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl bg-slate-50 group/btn hover:bg-blue-600 transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-slate-600 group-hover/btn:text-white transition-colors">
                    <Users size={15} />
                    <span className="text-[9px] font-black uppercase tracking-widest">{t.classes.manageStudents}</span>
                  </div>
                  <ChevronRight size={13} className="text-slate-300 group-hover/btn:text-white transition-colors" />
                </button>

                {(isAdmin || canEditTurma(turma)) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMonitorModalTurma(turma);
                    }}
                    className="w-full flex items-center justify-between p-2.5 rounded-xl bg-teal-50 text-teal-800 hover:bg-teal-600 hover:text-white group/mon transition-all cursor-pointer border border-teal-200/80 shadow-2xs"
                    title={language === 'pt' ? 'Adicionar / Gerenciar Monitor da Turma e QR Code Exclusivo' : 'Assign / Manage Class Monitor & Exclusive QR Code'}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <QrCode size={14} className="shrink-0" />
                      <span className="text-[9px] font-black uppercase tracking-widest truncate">
                        {(monitorsByTurma[turma.id]?.full_name || turma.acompanhante_nome)
                          ? (language === 'pt' ? 'QR Code do Monitor' : 'Monitor QR Code')
                          : (language === 'pt' ? '+ Adicionar Monitor (QR Code)' : '+ Assign Monitor (QR Code)')}
                      </span>
                    </div>
                    <ChevronRight size={13} className="text-teal-500 group-hover/mon:text-white transition-colors shrink-0" />
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenPrintRoster(turma);
                    }}
                    className="flex items-center justify-between p-2 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white group/print-roster transition-all cursor-pointer border border-indigo-100/80 shadow-2xs"
                    title={language === 'pt' ? 'Baixar Relação de Alunos em PDF (com Foto)' : 'Download Student Roster PDF (with Photos)'}
                  >
                    <div className="flex items-center gap-1.5 text-indigo-700 group-hover/print-roster:text-white transition-colors truncate">
                      <FileText size={13} className="shrink-0" />
                      <span className="text-[8px] font-black uppercase tracking-wider truncate">
                        {language === 'pt' ? 'Relação (Fotos)' : 'Roster (PDF)'}
                      </span>
                    </div>
                  </button>

                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenPrintAllFichas(turma, true);
                    }}
                    className="flex items-center justify-between p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 group/print-fichas transition-all cursor-pointer shadow-2xs"
                    title={language === 'pt' ? 'Ficha de Cadastro do Aluno (Preenchimento manual ou preenchida)' : 'Student Registration Form (Manual blank or filled)'}
                  >
                    <div className="flex items-center gap-1.5 text-black transition-colors truncate">
                      <Printer size={13} className="shrink-0 text-black" style={{ color: '#000000' }} />
                      <span 
                        className="text-[8px] font-black uppercase tracking-wider truncate text-black"
                        style={{ color: '#000000' }}
                      >
                        {language === 'pt' ? 'Ficha de Cadastro do Aluno' : 'Student Registration Form'}
                      </span>
                    </div>
                  </button>
                </div>

                {!turma.internacional && (
                  <div>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDirectPrintAttendance(turma, 'mensal');
                      }}
                      className="w-full flex items-center justify-between p-2.5 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white group/print transition-all cursor-pointer border border-emerald-100/80 shadow-2xs"
                      title={language === 'pt' ? 'Baixar Folha Mensal em PDF' : 'Download Monthly Sheet PDF'}
                    >
                      <div className="flex items-center gap-1.5 text-emerald-700 group-hover/print:text-white transition-colors">
                        <FileText size={13} />
                        <span className="text-[8.5px] font-black uppercase tracking-wider">
                          {language === 'pt' ? 'Folha Mensal de Frequência (PDF)' : 'Monthly Attendance Sheet (PDF)'}
                        </span>
                      </div>
                      <ChevronRight size={13} className="text-emerald-400 group-hover/print:text-white transition-colors" />
                    </button>
                  </div>
                )}

                <div className="space-y-1.5 px-1 pt-1">
                  <div className="flex justify-between items-center text-[8px] font-black uppercase tracking-widest text-slate-400">
                    <span>{t.classes.capacity}</span>
                    <span className="text-slate-900">{turma.alunos_matriculados} / {turma.capacidade_max}</span>
                  </div>
                  <div className="h-1 bg-slate-50 rounded-full overflow-hidden p-0.5 border border-slate-100 shadow-inner">
                    <div 
                      className={cn(
                        "h-full rounded-full transition-all duration-1000 ease-out",
                        (turma.alunos_matriculados / (turma.capacidade_max || 1)) > 0.9 ? "bg-red-500" : "bg-blue-500"
                      )}
                      style={{ width: `${Math.min(100, (turma.alunos_matriculados / (turma.capacidade_max || 1)) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Actions Bar (Permanently visible) */}
              {(isAdmin || canEditTurma(turma)) && (
                <div 
                  className="pt-3 mt-3 border-t border-slate-100/80 flex items-center justify-end gap-1.5 z-10" 
                  onClick={(e) => e.stopPropagation()}
                >
                  {!isTurmaArchived(turma) && (
                    <button 
                      type="button"
                      onClick={() => handleToggleArchive(turma.id, true)}
                      className="px-2.5 py-2 bg-amber-50 hover:bg-amber-600 hover:text-white text-amber-700 rounded-xl border border-amber-200/80 shadow-xs transition-all duration-250 cursor-pointer flex items-center justify-center gap-1.5 font-black text-[10px] uppercase tracking-wider"
                      title={language === 'pt' ? 'Arquivar Turma' : 'Archive Class'}
                    >
                      <Archive size={13} strokeWidth={2.5} />
                      <span>{language === 'pt' ? 'Arquivar' : 'Archive'}</span>
                    </button>
                  )}
                  {isTurmaArchived(turma) && (
                    <button 
                      type="button"
                      onClick={() => handleToggleArchive(turma.id, false)}
                      className="px-2.5 py-2 bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-700 rounded-xl border border-emerald-200/80 shadow-xs transition-all duration-250 cursor-pointer flex items-center justify-center gap-1.5 font-black text-[10px] uppercase tracking-wider"
                      title={language === 'pt' ? 'Desarquivar Turma' : 'Unarchive Class'}
                    >
                      <RefreshCcw size={13} strokeWidth={2.5} />
                      <span>{language === 'pt' ? 'Desarquivar' : 'Unarchive'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleOpenModal(turma)}
                    className="p-2 bg-slate-100 hover:bg-blue-600 hover:text-white text-blue-600 rounded-xl border border-slate-200/50 shadow-xs transition-all duration-250 cursor-pointer flex items-center justify-center font-bold"
                    title={t.common.edit}
                  >
                    <Pencil size={13} strokeWidth={2.5} />
                  </button>
                  {isAdmin && (
                    <button 
                      type="button"
                      disabled={deleting === turma.id}
                      onClick={() => handleDelete(turma.id)}
                      className="p-2 bg-slate-100 hover:bg-red-600 hover:text-white text-red-600 rounded-xl border border-slate-200/50 shadow-xs transition-all duration-250 cursor-pointer flex items-center justify-center font-bold disabled:opacity-50"
                      title={t.common.delete}
                    >
                      {deleting === turma.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} strokeWidth={2.5} />}
                    </button>
                  )}
                </div>
              )}
            </motion.div>
          )})
        ) : (
          <div className="col-span-full py-32 flex flex-col items-center justify-center text-center bg-white rounded-[40px] border border-dashed border-slate-200">
            <div className="w-24 h-24 bg-slate-50 rounded-full flex items-center justify-center mb-6 text-slate-200">
              <LayersIcon size={48} strokeWidth={1} />
            </div>
            <h3 className="text-2xl font-black text-slate-800 tracking-tight">{t.common.noneFound}</h3>
            <p className="text-slate-400 text-sm max-w-xs mt-2 font-medium italic">{t.classes.noClassesInCategory}</p>
            {!isReadOnly && (
              <button 
                onClick={() => handleOpenModal()}
                className="mt-8 flex items-center gap-2 text-blue-600 bg-blue-50 px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-blue-100 transition-all"
              >
                <Plus size={18} />
                {t.classes.add}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Painel de Paginação de Turmas */}
      {!loading && totalTurmas > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-sans text-slate-500 font-semibold shadow-sm">
          <div className="flex items-center gap-2">
            <span>{language === 'pt' ? 'Exibir:' : 'Show:'}</span>
            <select
              value={itemsPerPage}
              onChange={(e) => {
                const val = Number(e.target.value);
                setItemsPerPage(val);
                setCurrentPage(1);
                if (typeof window !== 'undefined') {
                  localStorage.setItem('items_per_page_turmas', String(val));
                }
              }}
              className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-slate-700 outline-none focus:ring-1 focus:ring-blue-500 font-bold cursor-pointer"
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={15}>15</option>
              <option value={20}>20</option>
            </select>
            <span>{language === 'pt' ? 'turmas por página' : 'classes per page'}</span>
          </div>

          <div className="font-medium text-slate-400 font-mono">
            {language === 'pt' 
              ? `Exibindo ${totalTurmas > 0 ? startIndexTurmas + 1 : 0}-${endIndexTurmas} de ${totalTurmas} turmas`
              : `Showing ${totalTurmas > 0 ? startIndexTurmas + 1 : 0}-${endIndexTurmas} of ${totalTurmas} classes`}
          </div>

          <div className="flex items-center gap-1.5 font-sans">
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
              className="p-1 px-2 hover:bg-slate-100 disabled:opacity-45 rounded-lg border border-slate-200 text-slate-500 transition cursor-pointer flex items-center justify-center disabled:cursor-not-allowed font-bold"
              title={language === 'pt' ? 'Anterior' : 'Previous'}
            >
              <ChevronLeft size={14} />
            </button>
            
            {Array.from({ length: totalPagesTurmas }, (_, i) => i + 1).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setCurrentPage(p)}
                className={`p-1 px-3 rounded-lg text-xs font-bold transition-colors select-none ${
                  currentPage === p
                    ? 'bg-blue-600 border border-blue-600 text-white shadow-sm'
                    : 'bg-white border border-slate-200 hover:bg-slate-50 text-slate-600'
                }`}
              >
                {p}
              </button>
            ))}

            <button
              type="button"
              disabled={currentPage === totalPagesTurmas || totalPagesTurmas === 0}
              onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPagesTurmas))}
              className="p-1 px-2 hover:bg-slate-100 disabled:opacity-45 rounded-lg border border-slate-200 text-slate-500 transition cursor-pointer flex items-center justify-center disabled:cursor-not-allowed font-bold"
              title={language === 'pt' ? 'Próximo' : 'Next'}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={currentTurma?.id ? t.common.edit : t.classes.add}
        className="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-6 max-h-[60vh] overflow-y-auto pr-2 custom-scrollbar">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="md:col-span-2">
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">{t.classes.name}</label>
              <input
                required
                type="text"
                value={currentTurma?.nome || ''}
                onChange={(e) => setCurrentTurma({ ...currentTurma, nome: e.target.value })}
                className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 placeholder:text-slate-300 shadow-sm"
                placeholder="Ex: Turma Alfa 2024"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">
                {language === 'pt' ? 'Documento (Ordem Interna / Portaria / CENPEM / ROV / PGI)' : 'Document (Internal Order / Decree / CENPEM / ROV / PGI)'}
              </label>
              <input
                type="text"
                value={currentTurma?.documento_criacao || ''}
                onChange={(e) => setCurrentTurma({ ...currentTurma, documento_criacao: e.target.value })}
                className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 placeholder:text-slate-300 shadow-sm"
                placeholder={language === 'pt' ? 'Ex: Ordem Interna nº 123/2024, Portaria 45/2024, CENPEM...' : 'Ex: Internal Order 123/2024, Decree 45/2024...'}
              />
            </div>

            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">{t.classes.category}</label>
              <select
                required
                value={currentTurma?.categoria || 'expedito'}
                onChange={(e) => setCurrentTurma({ ...currentTurma, categoria: e.target.value })}
                className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 appearance-none cursor-pointer shadow-sm"
              >
                <option value="expedito">{t.classes.categoryExpedito}</option>
                <option value="especial">{t.classes.categoryEspecial}</option>
                <option value="carreira">{t.classes.categoryCarreira}</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">{t.classes.instructor}</label>
              {(() => {
                const selectedCourse = cursos.find((c: any) => c.id === currentTurma?.curso_id);
                const courseGroup = selectedCourse?.grupo_responsavel || currentTurma?.grupo_responsavel;

                const filteredInstructors = allInstructors.filter((inst: any) => {
                  if (!courseGroup) return true;
                  if (courseGroup === 'MAN') {
                    return inst.grupo_responsavel === 'MAN' || inst.grupo_responsavel === 'AMBOS';
                  }
                  if (courseGroup === 'GAT') {
                    return inst.grupo_responsavel === 'GAT' || inst.grupo_responsavel === 'AMBOS';
                  }
                  return true;
                });

                const isCustomInstructor = currentTurma?.instrutor && currentTurma.instrutor !== '' && currentTurma.instrutor !== 'Novo' && !filteredInstructors.some(inst => inst.full_name === currentTurma.instrutor);

                return (
                  <div className="space-y-2">
                    <select
                      value={isCustomInstructor ? 'custom_input' : (currentTurma?.instrutor || '')}
                      onChange={(e) => {
                        if (e.target.value === 'custom_input') {
                          setCurrentTurma({ ...currentTurma, instrutor: 'Novo' });
                        } else {
                          setCurrentTurma({ ...currentTurma, instrutor: e.target.value });
                        }
                      }}
                      className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 appearance-none cursor-pointer shadow-sm"
                    >
                      <option value="">{language === 'pt' ? 'Selecione um Instrutor' : 'Select an Instructor'}</option>
                      {filteredInstructors.map(inst => (
                        <option key={inst.id} value={inst.full_name}>
                          {inst.full_name} ({inst.grupo_responsavel || 'Sem Grupo'})
                        </option>
                      ))}
                      <option value="custom_input">{language === 'pt' ? 'Outro (Digitar Nome)' : 'Other (Type Name)'}</option>
                    </select>

                    {(isCustomInstructor || currentTurma?.instrutor === 'Novo') && (
                      <input
                        type="text"
                        value={currentTurma?.instrutor === 'Novo' ? '' : (currentTurma?.instrutor || '')}
                        onChange={(e) => setCurrentTurma({ ...currentTurma, instrutor: e.target.value })}
                        placeholder={language === 'pt' ? 'Ex: Cel Sobrenome' : 'Ex: Col Surname'}
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 placeholder:text-slate-300 shadow-sm animate-fadeIn"
                      />
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="md:col-span-2 bg-teal-50/70 border border-teal-200/80 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={16} className="text-teal-700" />
                  <span className="text-[11px] font-black text-teal-900 uppercase tracking-wider">
                    {language === 'pt'
                      ? 'Monitor da Turma (Opcional)'
                      : 'Class Monitor (Optional)'}
                  </span>
                </div>
                {currentTurma?.id && monitorsByTurma[currentTurma.id]?.access_code && (
                  <button
                    type="button"
                    onClick={() => setMonitorModalTurma(currentTurma)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition"
                  >
                    <QrCode size={13} />
                    <span>{language === 'pt' ? 'Ver / Imprimir QR Code' : 'View / Print QR Code'}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-teal-800 uppercase tracking-wider mb-1">
                    {language === 'pt' ? 'Nome do Monitor' : 'Monitor Name'}
                  </label>
                  <input
                    type="text"
                    value={modalMonitorName}
                    onChange={(e) => setModalMonitorName(e.target.value)}
                    placeholder={language === 'pt' ? 'Ex: SO-FN João Silva' : 'Ex: John Smith'}
                    className="w-full px-4 py-3 bg-white border border-teal-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-teal-800 uppercase tracking-wider mb-1">
                    {language === 'pt' ? 'E-mail (Opcional)' : 'Email (Optional)'}
                  </label>
                  <input
                    type="email"
                    value={modalMonitorEmail}
                    onChange={(e) => setModalMonitorEmail(e.target.value)}
                    placeholder={language === 'pt' ? 'Vazio = acesso direto via QR Code' : 'Empty = direct QR Code access'}
                    className="w-full px-4 py-3 bg-white border border-teal-200 rounded-xl text-sm font-medium text-slate-800 outline-none focus:border-teal-500"
                  />
                </div>
              </div>

              <p className="text-[11px] text-teal-800 leading-relaxed">
                {language === 'pt'
                  ? 'Ao salvar com um nome preenchido, será criado automaticamente um QR Code exclusivo de acesso. Na Relação da Turma, o monitor aparecerá somente como indicação de quem é o monitor da turma.'
                  : 'Saving with a name automatically creates an exclusive QR Code. In the class roster, the monitor appears strictly to indicate who the class monitor is.'}
              </p>
            </div>

            <div className="md:col-span-2">
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">{t.nav.courses}</label>
              <select
                required
                value={currentTurma?.curso_id || ''}
                onChange={(e) => {
                  const selectedC = cursos.find((c: any) => c.id === e.target.value);
                  setCurrentTurma({ 
                    ...currentTurma, 
                    curso_id: e.target.value,
                    documento_criacao: currentTurma?.documento_criacao || selectedC?.documento_criacao || ''
                  });
                }}
                className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 appearance-none cursor-pointer shadow-sm"
              >
                <option value="">{t.courses.selectCourse}</option>
                {cursos.filter((c: any) => activeGroup === 'ALL' || !c.grupo_responsavel || c.grupo_responsavel === activeGroup || c.grupo_responsavel === 'AMBOS').map((curso: any) => (
                  <option key={curso.id} value={curso.id}>
                    {curso.nome} {curso.codigo ? `(${curso.codigo})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {currentTurma?.curso_id && (
              <div className="md:col-span-2 bg-slate-50 border border-slate-100 rounded-2xl p-4 shadow-inner">
                <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <Library size={14} className="text-blue-600" />
                  {language === 'pt' ? 'Quantidade de Disciplinas por Módulo' : 'Number of Disciplines by Module'}
                </h4>
                {(() => {
                  const courseDisciplines = (disciplinas || []).filter((d: any) => d.curso_id === currentTurma.curso_id && !d.deleted_at);
                  if (courseDisciplines.length === 0) {
                    return (
                      <p className="text-[11px] text-slate-400 italic">
                        {language === 'pt' ? 'Nenhuma disciplina cadastrada para este curso.' : 'No disciplines registered for this course.'}
                      </p>
                    );
                  }
                  
                  // Group by modulo_index
                  const modulesGroup: { [key: number]: any[] } = {};
                  courseDisciplines.forEach((d: any) => {
                    const mod = d.modulo_index || 1;
                    if (!modulesGroup[mod]) {
                      modulesGroup[mod] = [];
                    }
                    modulesGroup[mod].push(d);
                  });

                  const sortedModules = Object.keys(modulesGroup).map(Number).sort((a, b) => a - b);

                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {sortedModules.map((mod) => (
                        <div key={mod} className="bg-white border border-slate-100 rounded-xl p-3 text-center shadow-sm">
                          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">
                            {language === 'pt' ? `Módulo ${mod}` : `Module ${mod}`}
                          </span>
                          <span className="text-lg font-extrabold text-slate-700 block">
                            {modulesGroup[mod].length}
                          </span>
                          <span className="text-[9px] text-slate-400 block font-medium">
                            {modulesGroup[mod].length === 1 
                              ? (language === 'pt' ? 'disciplina' : 'discipline') 
                              : (language === 'pt' ? 'disciplinas' : 'disciplines')}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}

            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">{t.classes.year}</label>
              <input
                required
                type="number"
                value={currentTurma?.ano || ''}
                onChange={(e) => {
                  const val = parseInt(e.target.value);
                  setCurrentTurma({ ...currentTurma, ano: isNaN(val) ? new Date().getFullYear() : val });
                }}
                className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 shadow-sm"
              />
            </div>
            
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">{t.classes.period}</label>
              <select
                required
                value={currentTurma?.periodo || 'manhã'}
                onChange={(e) => setCurrentTurma({ ...currentTurma, periodo: e.target.value })}
                className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 appearance-none cursor-pointer shadow-sm"
              >
                <option value="manhã">{t.common.morning}</option>
                <option value="tarde">{t.common.afternoon}</option>
                <option value="noite">{t.common.night}</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">{t.classes.capacity}</label>
              <input
                required
                type="number"
                value={currentTurma?.capacidade_max || ''}
                onChange={(e) => {
                  const val = parseInt(e.target.value);
                  setCurrentTurma({ ...currentTurma, capacidade_max: isNaN(val) ? 40 : val });
                }}
                className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 shadow-sm"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">{t.classes.status}</label>
              <select
                required
                value={currentTurma?.status || 'ativa'}
                onChange={(e) => setCurrentTurma({ ...currentTurma, status: e.target.value })}
                className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 appearance-none cursor-pointer shadow-sm"
              >
                <option value="ativa">{t.classes.active}</option>
                <option value="concluída">{t.classes.completed}</option>
                <option value="cancelada">{t.classes.cancelled}</option>
                <option value="pré-inscrito">{language === 'pt' ? 'Pré-inscrito(a)' : 'Pre-registered'}</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">
                {language === 'pt' ? 'Grupo Responsável' : 'Responsible Group'}
              </label>
              <input
                type="text"
                list="grupos-responsavel-turmas"
                placeholder={language === 'pt' ? 'Digite ou selecione o grupo (Ex: MAN, GAT, AMBOS)' : 'Type or select group (E.g.: MAN, GAT, AMBOS)'}
                value={currentTurma?.grupo_responsavel || ''}
                onChange={(e) => setCurrentTurma({ ...currentTurma, grupo_responsavel: e.target.value || null })}
                className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 shadow-sm"
              />
              <datalist id="grupos-responsavel-turmas">
                <option value="MAN" />
                <option value="GAT" />
                <option value="AMBOS" />
              </datalist>
            </div>

            
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">{t.classes.startDate}</label>
                  <input
                    type="date"
                    value={currentTurma?.data_inicio || ''}
                    onChange={(e) => setCurrentTurma({ ...currentTurma, data_inicio: e.target.value })}
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 shadow-sm"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">{t.classes.endDate}</label>
                  <input
                    type="date"
                    value={currentTurma?.data_fim || ''}
                    onChange={(e) => setCurrentTurma({ ...currentTurma, data_fim: e.target.value })}
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 shadow-sm"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">
                    {language === 'pt' ? 'Data de Postergação (Opcional)' : 'Postponement Date (Optional)'}
                  </label>
                  <input
                    type="date"
                    value={currentTurma?.data_postergacao || ''}
                    onChange={(e) => setCurrentTurma({ ...currentTurma, data_postergacao: e.target.value || null })}
                    className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 shadow-sm"
                  />
                  <p className="text-[10px] text-slate-400 mt-1 font-medium leading-normal">
                    {language === 'pt' 
                      ? 'Adia o encerramento do curso, o acesso de alunos e o preenchimento do questionário pós-curso.' 
                      : 'Extends class closure, student access and final survey completion.'}
                  </p>
                </div>

            <div className="md:col-span-2 space-y-4 pt-4 border-t border-slate-100">
               <label className="flex items-center gap-4 cursor-pointer group p-4 border border-slate-100 rounded-2xl hover:bg-slate-50 transition-all">
                <input
                  type="checkbox"
                  checked={currentTurma?.internacional || false}
                  onChange={(e) => setCurrentTurma({ ...currentTurma, internacional: e.target.checked })}
                  className="w-5 h-5 rounded-lg text-blue-600 focus:ring-blue-500 border-slate-300"
                />
                <div className="flex flex-col">
                  <span className="text-xs font-black text-slate-800 uppercase tracking-widest group-hover:text-blue-600 transition-all">{t.courses.international}</span>
                  <p className="text-[10px] text-slate-400 font-medium">Turma vinculada a localizações externas</p>
                </div>
              </label>

               <label className="flex items-center gap-4 cursor-pointer group p-4 border border-slate-100 rounded-2xl hover:bg-slate-50 transition-all">
                <input
                  type="checkbox"
                  checked={currentTurma?.liberar_formularios || false}
                  onChange={(e) => setCurrentTurma({ ...currentTurma, liberar_formularios: e.target.checked })}
                  className="w-5 h-5 rounded-lg text-blue-600 focus:ring-blue-500 border-slate-300"
                />
                <div className="flex flex-col">
                  <span className="text-xs font-black text-slate-800 uppercase tracking-widest group-hover:text-blue-600 transition-all">
                    {language === 'pt' ? 'Liberar Formulário de Avaliação pós-escolar' : 'Release Post-School Evaluation Form'}
                  </span>
                  <p className="text-[10px] text-slate-400 font-medium">
                    {language === 'pt' 
                      ? 'Habilita o preenchimento do formulário de avaliação pós-escolar pelos alunos desta turma' 
                      : 'Enables filling out the post-school evaluation form for students of this class'}
                  </p>
                </div>
              </label>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">{t.courses.location}</label>
                <input
                  type="text"
                  value={currentTurma?.localizacao || ''}
                  onChange={(e) => setCurrentTurma({ ...currentTurma, localizacao: e.target.value })}
                  className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all outline-none text-sm font-bold text-slate-800 placeholder:text-slate-300 shadow-sm"
                  placeholder="Ex: Luanda, Angola"
                />
              </div>
            </div>
          </div>

          <div className="flex gap-4 pt-8">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="flex-1 px-5 py-4 border border-slate-200 text-slate-500 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-50 transition-all"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-3 px-5 py-4 bg-blue-600 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-blue-700 transition-all shadow-xl shadow-blue-100 flex items-center justify-center gap-2 disabled:opacity-70"
            >
              {saving ? <Loader2 size={18} className="animate-spin" /> : <CheckCircle2 size={18} />}
              {t.common.save}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={isStudentsModalOpen}
        onClose={handleCloseStudentsModal}
        title={`${t.nav.students} - ${viewingTurma?.nome}`}
      >
        <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-black text-indigo-800 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-lg uppercase tracking-wide">
              {language === 'pt' ? `Total para Contagem: ${alunosInTurma.length} alunos` : `Total Count: ${alunosInTurma.length} students`}
            </span>
            {(viewingTurma?.id && (monitorsByTurma[viewingTurma.id]?.full_name || viewingTurma?.acompanhante_nome)) && (
              <span className="inline-flex items-center gap-1.5 text-xs font-black text-teal-800 bg-teal-50 border border-teal-200 px-3 py-1 rounded-lg uppercase tracking-wide">
                <ShieldCheck size={13} className="text-teal-600 shrink-0" />
                {language === 'pt' ? 'Monitor da Turma:' : 'Class Monitor:'}{' '}
                {monitorsByTurma[viewingTurma.id]?.full_name || viewingTurma?.acompanhante_nome}
              </span>
            )}
            {viewingTurma?.internacional && (
              <span className="bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black uppercase px-2.5 py-1 rounded-lg">
                {language === 'pt' ? 'Exterior' : 'International'}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {canEditViewingTurma && viewingTurma && (
              <button
                type="button"
                onClick={() => setMonitorModalTurma(viewingTurma)}
                className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider bg-teal-50 text-teal-800 border border-teal-200 px-3 py-1.5 rounded-lg hover:bg-teal-100 transition-all cursor-pointer shadow-sm"
                title={language === 'pt' ? 'Definir Monitor da Turma e Gerar QR Code Exclusivo' : 'Assign Class Monitor & Exclusive QR Code'}
              >
                <QrCode size={13} strokeWidth={2.5} />
                <span>{language === 'pt' ? 'Monitor / QR Code' : 'Monitor / QR Code'}</span>
              </button>
            )}
            <button
              onClick={() => handleOpenPrintRoster(viewingTurma)}
              className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-100 px-3 py-1.5 rounded-lg hover:bg-indigo-100 hover:text-indigo-800 transition-all cursor-pointer shadow-sm shadow-indigo-100"
              title={language === 'pt' ? 'Baixar Relação com Foto (PDF)' : 'Download Roster with Photos (PDF)'}
            >
              <FileText size={13} strokeWidth={2.5} />
              {language === 'pt' ? 'Relação com Fotos (PDF)' : 'Roster with Photos (PDF)'}
            </button>
            <button
              onClick={() => handleOpenPrintAllFichas(viewingTurma, true)}
              className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider bg-slate-100 text-black border border-slate-300 px-3 py-1.5 rounded-lg hover:bg-slate-200 transition-all cursor-pointer shadow-sm shadow-slate-100"
              style={{ color: '#000000' }}
              title={language === 'pt' ? 'Imprimir fichas cadastrais em branco para preenchimento manual (ou preenchidas)' : 'Print registration forms for manual filling (or filled)'}
            >
              <Printer size={13} strokeWidth={2.5} className="text-black" style={{ color: '#000000' }} />
              <span style={{ color: '#000000' }}>
                {language === 'pt' ? 'Ficha de Cadastro do Aluno' : 'Student Registration Form'}
              </span>
            </button>
            {!viewingTurma?.internacional && (
              <button
                onClick={() => handleOpenPrintAttendance(viewingTurma)}
                className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-100 px-3 py-1.5 rounded-lg hover:bg-emerald-100 hover:text-emerald-800 transition-all cursor-pointer shadow-sm shadow-emerald-100"
                title={language === 'pt' ? 'Baixar Folha de Frequência (PDF)' : 'Download Attendance Sheet (PDF)'}
              >
                <FileText size={13} strokeWidth={2.5} />
                {language === 'pt' ? 'Folha de Frequência (PDF)' : 'Attendance Sheet (PDF)'}
              </button>
            )}
            {canEditViewingTurma && (
              <>
                <button
                  onClick={async () => {
                    if (!viewingTurma?.id) return;
                    
                    toast.promise(
                      (async () => {
                        const turmaNome = viewingTurma.nome || 'Turma';

                        const { data, error } = await supabase
                          .from('student_access_codes')
                          .select('access_code, student_id')
                          .in('student_id', alunosInTurma.map(s => s.id));
                          
                        if (error) throw error;
                        if (!data || data.length === 0) {
                          throw new Error('Nenhum código de acesso gerado para esta turma.');
                        }

                        const printWindow = window.open('', '_blank');
                        if (printWindow) {
                          const cardsHtml = data.map((codeObj: any) => {
                            const isPreInscrito = turmaNome.toLowerCase().includes('pré-inscrito') || (viewingTurma?.status?.toLowerCase() === 'pré-inscrito');
                            const nameColor = isPreInscrito ? '#dc2626' : '#1e3a8a';
                            const student = alunosInTurma.find((a: any) => a.id === codeObj.student_id);
                            const studentName = student ? student.nome : 'Estudante';
                            return `
                              <div class="card">
                                <img src="${window.location.origin}/assets/aistudio/WhatsApp_Image_2026-02-11_at_22.02.18_8edf921e.jpeg" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; object-position: center; padding: 8px; box-sizing: border-box; opacity: 0.18; pointer-events: none; z-index: 0;" />
                                <div style="position: relative; z-index: 1;">
                                  <h3 style="color: ${nameColor};">CARTEIRINHA DE ACESSO</h3>
                                  <p class="label">Aluno</p>
                                  <p class="value" style="color: ${nameColor};">${studentName}</p>
                                  <p class="label">Turma</p>
                                  <p class="value">${turmaNome}</p>
                                  <div style="margin: 12px 0; display: flex; justify-content: center;">
                                    <div style="position: relative; display: inline-flex; align-items: center; justify-content: center; width: 120px; height: 120px; border: 1px solid #cbd5e1; padding: 5px; border-radius: 6px; background: transparent; overflow: hidden; box-sizing: border-box;">
                                      <img src="https://api.qrserver.com/v1/create-qr-code/?size=120x120&ecc=H&data=${encodeURIComponent(`${window.location.origin}/login?code=${codeObj.access_code}`)}" alt="QR Code" style="width: 108px; height: 108px; mix-blend-mode: multiply;" />
                                    </div>
                                  </div>
                                  <code class="code">${codeObj.access_code}</code>
                                </div>
                              </div>
                            `;
                          }).join('');

                          const hStart = '<' + 'html' + '>';
                          const hEnd = '</' + 'html' + '>';
                          const hdStart = '<' + 'head' + '>';
                          const hdEnd = '</' + 'head' + '>';
                          const bdStart = '<' + 'body onload="window.print()"' + '>';
                          const bdEnd = '</' + 'body' + '>';

                          printWindow.document.write(`
                            ${hStart}
                              ${hdStart}
                                <title>Carteirinhas de Acesso QR - ${turmaNome}</title>
                                <style>
                                  body { font-family: sans-serif; padding: 20px; background: #f8fafc; color: #1e293b; }
                                  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 20px; }
                                  .card { position: relative; overflow: hidden; border: 1px solid #e2e8f0; padding: 20px; border-radius: 12px; background: white; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,0.05); page-break-inside: avoid; }
                                  h3 { margin: 0 0 8px 0; font-size: 13px; letter-spacing: 0.5px; border-bottom: 2px solid #ef4444; padding-bottom: 6px; text-transform: uppercase; }
                                  .label { font-size: 9px; text-transform: uppercase; color: #64748b; margin: 6px 0 2px 0; font-weight: bold; }
                                  .value { font-size: 12px; font-weight: bold; margin: 0; color: #334155; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                                  .code { font-family: monospace; font-size: 13px; font-weight: bold; background: rgba(241, 245, 249, 0.88); padding: 3px 8px; display: inline-block; border-radius: 4px; border: 1px solid #cbd5e1; margin-top: 5px; color: #1d4ed8; }
                                  @media print {
                                    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
                                    body { background: white; padding: 0; }
                                    .grid { gap: 15px; }
                                    .card { border: 1.5px dashed #475569; box-shadow: none; }
                                  }
                                </style>
                              ${hdEnd}
                              ${bdStart}
                                <div style="margin-bottom: 20px; border-bottom: 1px solid #cbd5e1; padding-bottom: 10px; display: flex; justify-content: space-between; align-items: center;">
                                  <div>
                                    <h2 style="margin: 0; font-size: 18px; color: #1e3a8a;">Impressão de Carteirinhas QR da Turma</h2>
                                    <p style="margin: 4px 0 0 0; font-size: 11px; color: #64748b;">Turma: ${turmaNome} (${data.length} carteirinhas)</p>
                                  </div>
                                </div>
                                <div class="grid">${cardsHtml}</div>
                              ${bdEnd}
                            ${hEnd}
                          `);
                          printWindow.document.close();
                        }
                        return true;
                      })(),
                      {
                        loading: 'Gerando carteirinhas QR para impressão...',
                        success: 'Carteirinhas geradas!',
                        error: (err: any) => `${err.message || 'Erro ao gerar carteirinhas.'}`
                      }
                    );
                  }}
                  className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition-all cursor-pointer shadow-sm shadow-blue-50"
                  title="Gerar carteirinhas com código QR em PDF / documento para todos os alunos desta turma"
                >
                  <FileText size={13} />
                  <span>Carteirinhas QR (Lote)</span>
                </button>
                <button
                  onClick={() => handleOpenStudentModal()}
                  className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-600 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition-all"
                >
                  <Plus size={14} />
                  {t.students.add}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-2 custom-scrollbar border-y border-slate-100 py-4">
          {loadingAlunos ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="animate-spin text-blue-600" />
            </div>
          ) : alunosInTurma.length > 0 ? (
            <div className="space-y-2">
              {alunosInTurma.map((aluno, index) => (
                <div 
                  key={aluno.id} 
                  onClick={() => handleOpenStudentModal(aluno)}
                  className="flex items-center justify-between p-3 bg-slate-50 hover:bg-indigo-50/50 rounded-lg border border-slate-100 hover:border-indigo-200 transition-colors group cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-black text-indigo-700 bg-indigo-50 border border-indigo-200/80 px-2 py-1 rounded-md min-w-[2.5rem] text-center shrink-0 shadow-2xs">
                      Nº {index + 1}
                    </span>
                    <div 
                      className={cn(
                        "w-12 h-16 bg-slate-200 rounded-lg overflow-hidden relative border border-slate-200 shrink-0 shadow-sm transition-transform group/img",
                        aluno.foto_url ? "hover:scale-110 cursor-pointer" : ""
                      )}
                      onClick={(e) => {
                        if (aluno.foto_url) {
                          e.stopPropagation();
                          setExpandedPhoto({ url: aluno.foto_url, name: aluno.nome });
                        }
                      }}
                    >
                      {aluno.foto_url ? (
                        <>
                          <Image src={aluno.foto_url} alt={aluno.nome} fill className="object-cover" sizes="48px" referrerPolicy="no-referrer" />
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                            <LayersIcon size={14} className="text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                        </>
                      ) : (
                        <Image 
                          src={
                            aluno.tipo_aluno === 'civil'
                              ? (aluno.genero === 'feminino' ? femaleAvatar : maleAvatar)
                              : (aluno.genero === 'feminino' ? militaryFemaleAvatar : militaryMaleAvatar)
                          } 
                          alt={aluno.nome} 
                          fill 
                          className="object-cover opacity-50" 
                          sizes="48px" 
                        />
                      )}
                    </div>
                    <div>
                      <div className="font-bold text-slate-800 text-sm">
                        {aluno.nome}
                      </div>
                      <div className="text-[10px] text-slate-500 font-medium">
                        {[aluno.posto_graduacao, aluno.nome_guerra].filter(Boolean).join(' ') || 'Aluno'}
                      </div>
                      
                      {(aluno.data_nascimento || aluno.funcao || aluno.passaporte) && (
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {aluno.passaporte && (
                            <span className="text-[9px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 whitespace-nowrap flex items-center gap-1">
                              🛂 Passaporte: <span className="font-mono">{aluno.passaporte}</span>
                            </span>
                          )}
                          {aluno.data_nascimento && (
                            <span className="text-[9px] text-slate-600 bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5 whitespace-nowrap">
                              🎂 {aluno.data_nascimento.split('-').reverse().join('/')}
                            </span>
                          )}
                          {aluno.funcao && (
                            <span className="text-[9px] text-slate-600 bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5 whitespace-nowrap italic">
                              💼 {aluno.funcao}
                            </span>
                          )}
                        </div>
                      )}


                    </div>
                  </div>
                    <div className="flex items-center gap-2">
                      {canEditViewingTurma && (
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenStudentModal(aluno);
                            }}
                            className="p-1.5 hover:bg-blue-100 text-blue-600 rounded"
                          >
                            <Pencil size={12} />
                          </button>
                          <button 
                            disabled={deletingStudent === aluno.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteStudent(aluno.id);
                            }}
                            className="p-1.5 hover:bg-red-100 text-red-600 rounded disabled:opacity-50"
                          >
                            {deletingStudent === aluno.id ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                          </button>
                        </div>
                      )}
                    </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
              <p className="text-sm text-slate-500">{t.classes.noStudents}</p>
            </div>
          )}
        </div>
        <div className="mt-6 flex gap-3">
          <button
            onClick={handleCloseStudentsModal}
            className="flex-1 px-4 py-2.5 bg-slate-100 text-slate-600 rounded-lg font-bold text-sm hover:bg-slate-200 transition-all flex items-center justify-center gap-2"
          >
            {t.common.close}
          </button>
          {canEditViewingTurma && alunosInTurma.length > 0 && (
            <button
              disabled={deletingAll}
              onClick={handleDeleteAllStudents}
              className="flex-1 px-4 py-2.5 bg-red-50 text-red-600 rounded-lg font-bold text-sm hover:bg-red-100 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {deletingAll ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
              {t.common.deleteAll}
            </button>
          )}
        </div>
      </Modal>



      {isStudentFormOpen && (
        <StudentDetailEditModal
          isOpen={isStudentFormOpen}
          onClose={handleCloseStudentDetailModal}
          aluno={currentAluno?.id ? currentAluno : null}
          turmaId={viewingTurma?.id}
          onSave={async () => {
            if (viewingTurma?.id) {
              const { data } = await supabase
                .from('alunos')
                .select('*')
                .eq('turma_id', viewingTurma.id)
                .is('deleted_at', null)
                .order('nome');
              if (data) setAlunosInTurma(data);
            }
            refreshData();
          }}
        />
      )}

      {isPrintAllFichasOpen && (
        <BatchTurmaFichasModal
          isOpen={isPrintAllFichasOpen}
          onClose={() => {
            setIsPrintAllFichasOpen(false);
            setPrintAllFichasTurma(null);
          }}
          turma={printAllFichasTurma}
          language={language}
          initialBlankMode={initialBlankFichasMode}
        />
      )}

      <Modal
        isOpen={confirmConfig.isOpen}
        onClose={() => setConfirmConfig(prev => ({ ...prev, isOpen: false }))}
        title={confirmConfig.title}
      >
        <div className="space-y-6">
          <p className="text-slate-600 text-sm">{confirmConfig.message}</p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setConfirmConfig(prev => ({ ...prev, isOpen: false }))}
              className="flex-1 px-4 py-2.5 border border-slate-200 text-slate-600 rounded-lg font-bold text-sm hover:bg-slate-50 transition-all cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={confirmConfig.onConfirm}
              className={cn(
                "flex-1 px-4 py-2.5 text-white rounded-lg font-bold text-sm transition-all shadow-md cursor-pointer flex items-center justify-center gap-2",
                confirmConfig.confirmVariant === 'archive'
                  ? "bg-amber-600 hover:bg-amber-700 shadow-amber-100"
                  : "bg-red-600 hover:bg-red-700 shadow-red-100"
              )}
            >
              {confirmConfig.confirmVariant === 'archive' && <Archive size={15} />}
              <span>{confirmConfig.confirmLabel || t.common.delete}</span>
            </button>
          </div>
        </div>
      </Modal>

      <AnimatePresence>
        {expandedPhoto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[rgba(15,23,42,0.9)]"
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
                className="absolute -top-12 right-0 p-2 text-white bg-white/10 hover:bg-white/20 rounded-full transition-colors"
                onClick={() => setExpandedPhoto(null)}
              >
                <X size={24} />
              </button>
              
              <div className="bg-white p-2 rounded-2xl shadow-2xl relative">
                <div className="relative w-[90vw] h-[80vh] sm:w-[500px] sm:h-[667px] rounded-xl overflow-hidden shadow-inner bg-slate-50">
                  {expandedPhoto.url ? (
                    <Image
                      src={expandedPhoto.url}
                      alt={expandedPhoto.name}
                      fill
                      className="object-contain"
                      referrerPolicy="no-referrer"
                      sizes="(max-width: 640px) 90vw, 500px"
                      priority
                    />
                  ) : (
                    <div className="flex items-center justify-center h-full text-slate-300">
                      <LayersIcon size={64} strokeWidth={1} />
                    </div>
                  )}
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

      {/* Folha de Frequência Mensal Print Preview & Controls */}
      <AnimatePresence>
        {isPrintAttendanceOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            data-attendance-modal-root="true"
            className="fixed inset-0 z-[80] bg-slate-900/90 overflow-y-auto custom-scrollbar flex flex-col"
          >
            {/* Top Workspace Bar */}
            <div className="flex flex-col lg:flex-row items-center justify-between gap-4 p-4 border-b border-white/10 bg-slate-950 sticky top-0 z-50 text-white shadow-xl no-print">
              <div className="flex items-center gap-3 w-full lg:w-auto">
                <button
                  onClick={() => setIsPrintAttendanceOpen(false)}
                  className="p-2 hover:bg-white/10 text-slate-400 hover:text-white rounded-xl transition-all cursor-pointer"
                  title="Fechar"
                >
                  <X size={20} />
                </button>
                <div>
                  <h2 className="text-base font-black uppercase tracking-wider text-white flex items-center gap-2">
                    <span>
                      {printSheetType === 'semanal' 
                        ? (language === 'pt' ? 'Folha de Frequência Semanal' : 'Weekly Attendance Sheet')
                        : (language === 'pt' ? 'Folha de Frequência Mensal' : 'Monthly Attendance Sheet')
                      }
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] bg-blue-600/30 text-blue-400 border border-blue-500/30 font-mono">
                      {language === 'pt' ? 'Paisagem A4' : 'A4 Landscape'}
                    </span>
                  </h2>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">
                    {loadingPrintAlunos 
                      ? (language === 'pt' ? 'Carregando alunos...' : 'Loading students...')
                      : `${printAlunos.length} ${language === 'pt' ? 'alunos listados nesta turma' : 'students in this class'}`
                    }
                  </p>
                </div>
              </div>

              {/* Editable Fields in Controls Bar */}
              <div className="flex flex-wrap items-center gap-3 bg-white/[0.03] p-2 rounded-2xl border border-white/5 w-full lg:w-auto">
                {/* Turma Selection */}
                <div className="flex flex-col">
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest pl-1 mb-1">
                    {language === 'pt' ? 'Turma Selecionada' : 'Selected Class'}
                  </span>
                  <select
                    value={printTurma?.id || ''}
                    onChange={(e) => {
                      const selectedId = e.target.value;
                      const found = turmas.find((t: any) => t.id === selectedId);
                      if (found) {
                        loadTurmaForAttendancePrint(found, printSheetType);
                      }
                    }}
                    className="px-2.5 py-1.5 bg-slate-900 border border-white/20 rounded-lg text-xs font-bold text-white focus:outline-none focus:border-blue-500 min-w-[200px] cursor-pointer h-[34px]"
                  >
                    {turmas.filter((t: any) => isTurmaEmVigorPermitida(t)).map((t: any) => (
                      <option key={t.id} value={t.id}>
                        {t.nome} {t.curso?.nome ? `(${t.curso.nome})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col">
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest pl-1 mb-1">Tipo</span>
                  <select
                    value={printSheetType}
                    onChange={(e) => {
                      setPrintSheetType(e.target.value as 'mensal' | 'semanal');
                      setSelectedWeekIndex(null);
                    }}
                    className="px-2.5 py-1.5 bg-slate-900 border border-white/10 rounded-lg text-xs font-bold text-white focus:outline-none focus:border-blue-500 cursor-pointer h-[34px]"
                  >
                    <option value="mensal">{language === 'pt' ? 'Mensal (Paisagem)' : 'Monthly (Landscape)'}</option>
                    <option value="semanal">{language === 'pt' ? 'Semanal (Paisagem)' : 'Weekly (Landscape)'}</option>
                  </select>
                </div>

                {printSheetType === 'semanal' && (
                  <div className="flex flex-col">
                    <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest pl-1 mb-1">Semana</span>
                    <select
                      value={activeWeekIndex}
                      onChange={(e) => setSelectedWeekIndex(parseInt(e.target.value, 10))}
                      className="px-2.5 py-1.5 bg-slate-900 border border-white/10 rounded-lg text-xs font-bold text-white focus:outline-none focus:border-blue-500 min-w-[180px] cursor-pointer h-[34px]"
                    >
                      {activeWeeksList.map((w) => (
                        <option key={w.index} value={w.index}>
                          {w.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex flex-col flex-1 sm:flex-initial">
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest pl-1 mb-1">Professor(a)</span>
                  <input
                    type="text"
                    value={printProfessorName}
                    onChange={(e) => setPrintProfessorName(e.target.value)}
                    className="px-3 py-1.5 bg-slate-900 border border-white/10 rounded-lg text-xs font-bold font-sans text-white focus:outline-none focus:border-blue-500 w-full sm:w-44 h-[34px]"
                    placeholder="Nome do Professor"
                  />
                </div>
                <div className="flex flex-col flex-1 sm:flex-initial">
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest pl-1 mb-1">Nome Turma</span>
                  <input
                    type="text"
                    value={printClassName}
                    onChange={(e) => setPrintClassName(e.target.value)}
                    className="px-3 py-1.5 bg-slate-900 border border-white/10 rounded-lg text-xs font-bold font-sans text-white focus:outline-none focus:border-blue-500 w-full sm:w-44 h-[34px]"
                    placeholder="Nome da Turma"
                  />
                </div>
                <div className="flex flex-col">
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest pl-1 mb-1">Mês/Ano</span>
                  <input
                    type="text"
                    value={printPeriod}
                    onChange={(e) => {
                      setPrintPeriod(e.target.value);
                      setSelectedWeekIndex(null);
                    }}
                    className="px-3 py-1.5 bg-slate-900 border border-white/10 rounded-lg text-xs font-bold font-mono text-white focus:outline-none focus:border-blue-500 w-24 text-center h-[34px]"
                    placeholder="MM/AAAA"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
                <button
                  onClick={() => setIsPrintAttendanceOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs uppercase tracking-widest transition cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  onClick={async () => {
                    setIsGeneratingPDF(true);
                    const cleanName = (printClassName || printTurma?.nome || 'turma').replace(/[^a-zA-Z0-9_-]/g, '_');
                    const cleanPeriod = (printPeriod || 'periodo').replace(/\//g, '-');
                    const filename = `folha_frequencia_${printSheetType}_${cleanName}_${cleanPeriod}.pdf`;
                    await downloadElementAsPDF('print-attendance-sheet', {
                      orientation: 'landscape',
                      filename,
                      scale: 2
                    });
                    setIsGeneratingPDF(false);
                  }}
                  disabled={isGeneratingPDF}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-blue-950 transition-all active:translate-y-px cursor-pointer"
                  title="Baixar folha em arquivo PDF"
                >
                  {isGeneratingPDF ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                  <span>{language === 'pt' ? 'Baixar em PDF' : 'Download PDF'}</span>
                </button>
              </div>
            </div>

            {/* Printable canvas container centerer with Zoom styling */}
            <div className="flex-1 flex justify-center items-start p-4 sm:p-6 bg-slate-900 overflow-auto custom-scrollbar">
              <div 
                id="print-attendance-sheet"
                data-print-landscape="true"
                data-document-sheet="true"
                className="official-document-sheet bg-white text-black p-[4mm] sm:p-[6mm] shadow-2xl relative rounded border border-slate-700 w-[297mm] max-w-[297mm] h-auto shrink-0 font-sans box-border"
              >
                {/* Print Styles */}
                <style dangerouslySetInnerHTML={{ __html: `
                  #print-attendance-sheet {
                    color-adjust: exact;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                  }
                  
                  @media print {
                    @page {
                      size: A4 landscape !important;
                      margin: 10mm 12mm 10mm 12mm !important;
                    }

                    /* Reset page context and force standard white/black print output */
                    html, body {
                      margin: 0 !important;
                      padding: 0 !important;
                      background: #ffffff !important;
                      background-color: #ffffff !important;
                      color: #000000 !important;
                      width: 100% !important;
                      height: auto !important;
                      min-height: 0 !important;
                      max-height: none !important;
                      overflow: visible !important;
                      -webkit-print-color-adjust: exact !important;
                      print-color-adjust: exact !important;
                    }

                    body.printing-attendance-sheet * {
                      visibility: hidden !important;
                    }

                    body.printing-attendance-sheet #print-attendance-sheet,
                    body.printing-attendance-sheet #print-attendance-sheet * {
                      visibility: visible !important;
                      color: #000000 !important;
                      -webkit-print-color-adjust: exact !important;
                      print-color-adjust: exact !important;
                    }

                    .no-print,
                    header, nav, aside, button, input, select {
                      display: none !important;
                      visibility: hidden !important;
                      height: 0 !important;
                      margin: 0 !important;
                      padding: 0 !important;
                      border: none !important;
                    }

                    #print-attendance-sheet {
                      display: block !important;
                      position: fixed !important;
                      left: 0 !important;
                      top: 0 !important;
                      width: 100% !important;
                      max-width: 100% !important;
                      height: auto !important;
                      min-height: 0 !important;
                      max-height: none !important;
                      margin: 0 !important;
                      padding: 0 !important;
                      background: #ffffff !important;
                      background-color: #ffffff !important;
                      color: #000000 !important;
                      box-shadow: none !important;
                      border: none !important;
                      page-break-inside: avoid !important;
                      break-inside: avoid !important;
                      page-break-after: avoid !important;
                      break-after: avoid !important;
                      z-index: 999999 !important;
                      box-sizing: border-box !important;
                    }

                    #print-attendance-sheet,
                    #print-attendance-sheet * {
                      color: #000000 !important;
                      visibility: visible !important;
                      box-sizing: border-box !important;
                      -webkit-print-color-adjust: exact !important;
                      print-color-adjust: exact !important;
                    }

                    #print-attendance-sheet h1,
                    #print-attendance-sheet h2,
                    #print-attendance-sheet h3,
                    #print-attendance-sheet p,
                    #print-attendance-sheet span,
                    #print-attendance-sheet div,
                    #print-attendance-sheet th,
                    #print-attendance-sheet td {
                      color: #000000 !important;
                      overflow: visible !important;
                    }

                    #print-attendance-sheet .print-attendance-table {
                      width: 100% !important;
                      table-layout: fixed !important;
                      border-collapse: collapse !important;
                      border: 1.5px solid #000000 !important;
                      page-break-inside: avoid !important;
                      break-inside: avoid !important;
                    }

                    #print-attendance-sheet .print-attendance-table tr {
                      page-break-inside: avoid !important;
                      break-inside: avoid !important;
                    }

                    #print-attendance-sheet .print-attendance-table thead {
                      display: table-header-group !important;
                      page-break-inside: avoid !important;
                      break-inside: avoid !important;
                    }

                    #print-attendance-sheet .print-attendance-table tbody {
                      display: table-row-group !important;
                    }

                    #print-attendance-sheet .print-attendance-table th,
                    #print-attendance-sheet .print-attendance-table td {
                      border: 1px solid #000000 !important;
                      color: #000000 !important;
                      overflow: visible !important;
                      white-space: normal !important;
                      text-overflow: unset !important;
                      padding: ${printSheetType === 'semanal' ? '4.5px 3px' : '2px 1.5px'} !important;
                      font-size: ${printSheetType === 'semanal' ? '11px' : '9px'} !important;
                      background-color: #ffffff !important;
                      -webkit-print-color-adjust: exact !important;
                      print-color-adjust: exact !important;
                    }

                    #print-attendance-sheet .print-attendance-table th {
                      background-color: #f1f5f9 !important;
                      font-weight: 900 !important;
                      font-size: ${printSheetType === 'semanal' ? '11.5px' : '9.5px'} !important;
                      color: #000000 !important;
                    }

                    #print-attendance-sheet .text-emerald-700,
                    #print-attendance-sheet .text-emerald-800 {
                      color: #047857 !important;
                    }
                    #print-attendance-sheet .text-rose-700,
                    #print-attendance-sheet .text-rose-800 {
                      color: #be123c !important;
                    }
                    #print-attendance-sheet .text-amber-700,
                    #print-attendance-sheet .text-amber-800 {
                      color: #b45309 !important;
                    }
                    #print-attendance-sheet .text-blue-900 {
                      color: #1e3a8a !important;
                    }
                    #print-attendance-sheet .text-red-600,
                    #print-attendance-sheet .text-red-700,
                    #print-attendance-sheet .text-red-800 {
                      color: #b91c1c !important;
                    }
                  }
                `}} />

                {/* Official Header with Logo */}
                <div className="flex items-center justify-between pb-2 mb-2 border-b-2 border-black">
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 shrink-0 flex items-center justify-center overflow-hidden bg-white">
                      <img
                        src={typeof navalMissionLogo === 'string' ? navalMissionLogo : (navalMissionLogo as any)?.src || navalMissionLogo}
                        alt="Logo Missão de Assessoria Naval"
                        className="w-14 h-14 object-contain"
                        style={{ width: '56px', height: '56px' }}
                        crossOrigin="anonymous"
                      />
                    </div>
                    <div className="text-left flex flex-col justify-center">
                      <h1 className="text-[13.5px] font-black tracking-wider text-black uppercase leading-tight">
                        MISSÃO DE ASSESSORIA NAVAL DO BRASIL EM SÃO TOMÉ E PRÍNCIPE
                      </h1>
                      <h2 className="text-[12px] font-black tracking-tight text-black uppercase mt-0.5">
                        {printSheetType === 'semanal' 
                          ? (language === 'pt' ? 'FOLHA DE FREQUÊNCIA SEMANAL' : 'WEEKLY ATTENDANCE SHEET') 
                          : (language === 'pt' ? 'FOLHA DE FREQUÊNCIA MENSAL' : 'MONTHLY ATTENDANCE SHEET')
                        }
                      </h2>
                      {(printTurma?.curso?.nome || viewingTurma?.curso?.nome || printTurma?.curso_nome) && (
                        <p className="text-[10px] font-bold text-neutral-800 uppercase mt-0.5">
                          {printTurma?.curso?.nome || viewingTurma?.curso?.nome || printTurma?.curso_nome}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="text-right flex flex-col justify-center">
                    <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-neutral-700">
                      {language === 'pt' ? 'REGISTRO DE FREQUÊNCIA' : 'ATTENDANCE RECORD'}
                    </span>
                    <span className="text-[11px] font-mono font-black text-black uppercase mt-0.5">
                      {printSheetType === 'semanal'
                        ? (activeWeeksList[activeWeekIndex]?.label || printPeriod) 
                        : printPeriod
                      }
                    </span>
                  </div>
                </div>

                {/* Print Header - Exactly Matching the Screenshot Layout */}
                <div className="mb-3 text-black">
                  <div className="grid grid-cols-4 gap-4 font-bold uppercase text-[10px] text-black">
                    <div className="flex flex-col">
                      <span className="text-black font-extrabold text-[11px] tracking-wider uppercase">
                        {language === 'pt' ? 'PROFESSOR(A):' : 'INSTRUCTOR:'}
                      </span>
                      <div className="border-b border-black min-h-[26px] flex items-end pb-0.5 text-[12.5px] font-black px-1 text-black uppercase truncate">
                        {printProfessorName && !isBlockedLegacySignature(printProfessorName) ? printProfessorName : '—'}
                      </div>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-black font-extrabold text-[11px] tracking-wider uppercase">
                        {language === 'pt' ? 'TURMA:' : 'CLASS:'}
                      </span>
                      <div className="border-b border-black min-h-[26px] flex items-end pb-0.5 text-[12.5px] font-black px-1 text-black uppercase truncate">
                        {printClassName || printTurma?.nome || '—'}
                      </div>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-black font-extrabold text-[11px] tracking-wider uppercase">
                        {language === 'pt' ? 'DOCUMENTO:' : 'DOCUMENT:'}
                      </span>
                      <div className="border-b border-black min-h-[26px] flex items-end pb-0.5 text-[12.5px] font-black px-1 text-black font-mono uppercase truncate">
                        {printTurma?.documento_criacao || printTurma?.curso?.documento_criacao || viewingTurma?.documento_criacao || viewingTurma?.curso?.documento_criacao || 'ORDEM INTERNA'}
                      </div>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-black font-extrabold text-[11px] tracking-wider uppercase">
                        {printSheetType === 'semanal' 
                          ? (language === 'pt' ? 'SEMANA / PERÍODO:' : 'WEEK / PERIOD:') 
                          : (language === 'pt' ? 'MÊS/ANO:' : 'MONTH/YEAR:')
                        }
                      </span>
                      <div className="border-b border-black min-h-[26px] flex items-end pb-0.5 text-[12.5px] font-mono font-black px-1 text-center justify-center text-black uppercase truncate">
                        {printSheetType === 'semanal'
                          ? (activeWeeksList[activeWeekIndex]?.label || printPeriod) 
                          : printPeriod
                        }
                      </div>
                    </div>
                  </div>
                </div>

                {/* Table container wrapping the exact styled attendance grid */}
                <div className="overflow-visible mt-2">
                  <table className="print-attendance-table w-full border-collapse border border-black table-fixed">
                    <thead>
                      <tr className="bg-neutral-100 text-[9px] font-bold uppercase text-center h-7">
                        <th className="w-[30px] border border-black p-0.5 text-center font-black text-black text-[10px]">#</th>
                        <th 
                          className={cn(
                            "border border-black p-1 text-left pl-2 font-black text-black",
                            printSheetType === 'semanal' ? "w-[270px] text-[12px]" : "w-[215px] text-[10px]"
                          )}
                        >
                          {language === 'pt' ? 'Nome do Aluno' : 'Student Name'}
                        </th>
                        {daysToRender.map((day) => {
                          const status = getDayStatus(day.dayNum, day.month, day.year);
                          const dateObj = new Date(day.year, day.month, day.dayNum);
                          const dayOfWeek = dateObj.getDay();
                          return (
                            <th 
                              key={`${day.year}-${day.month}-${day.dayNum}`} 
                              className={cn(
                                "border border-black p-0.5 text-center font-mono font-black text-black",
                                printSheetType === 'semanal' ? "w-[68px] text-[11px]" : "w-[21px] text-[9.5px]",
                                !status.isValid ? "bg-neutral-200 text-neutral-600" :
                                status.label === 'FE' ? "bg-red-100 text-red-800" :
                                (status.label === 'S' || status.label === 'D') ? "bg-neutral-100 text-neutral-800" : ""
                              )}
                            >
                              <div className="flex flex-col items-center justify-center leading-tight">
                                <span className={cn(printSheetType === 'semanal' ? "text-[12px]" : "text-[9.5px]", "font-black")}>{day.dayNum}</span>
                                {printSheetType === 'semanal' ? (
                                  <span className="text-[9px] uppercase text-neutral-600 font-black">{getWeekdayName(dayOfWeek)}</span>
                                ) : (
                                  status.isValid && (status.label === 'FE' || status.label === 'S' || status.label === 'D') && (
                                    <span className="text-[7px] font-black text-red-600">{status.label}</span>
                                  )
                                )}
                              </div>
                            </th>
                          );
                        })}

                        {/* Summary Column for Weekly and Monthly */}
                        {printSheetType === 'semanal' ? (
                          <>
                            <th 
                              className="border border-black p-0.5 text-center font-black text-blue-900 bg-blue-50/50 w-[38px] text-[9.5px]" 
                              title={language === 'pt' ? 'Percentual de Frequência no Período do Curso da Turma' : 'Course Attendance Percentage'}
                            >
                              %
                            </th>
                            <th className="border border-black p-0.5 text-center font-black text-black w-[130px] text-[11px]">
                              {language === 'pt' ? 'Rubrica / Visto' : 'Signature'}
                            </th>
                          </>
                        ) : (
                          <th 
                            className="border border-black p-0.5 text-center font-black text-blue-900 bg-blue-50/50 w-[36px] text-[9.5px]" 
                            title={language === 'pt' ? 'Percentual de Frequência no Período do Curso da Turma' : 'Course Attendance Percentage'}
                          >
                            %
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {printAlunos.length > 0 ? (
                        printAlunos.map((student, index) => {
                          // Compute stats for current student across the ENTIRE course period of the turma
                          const printCourseStats = calculateStudentCoursePercentage(
                            student.id,
                            printCourseFrequencia.length > 0 ? printCourseFrequencia : printFrequencia,
                            effectivePrintStartDate,
                            effectivePrintEndDate
                          );
                          const pctFreq = printCourseStats.pct;

                          return (
                            <tr key={student.id || index} className={cn("font-bold uppercase", printSheetType === 'semanal' ? "h-[7.5mm]" : "h-[5.2mm]")}>
                              <td className="border border-black text-center font-mono font-bold text-[9.5px] text-black px-0.5">
                                {index + 1}
                              </td>
                              <td 
                                className={cn(
                                  "border border-black px-1.5 font-sans font-bold text-black",
                                  printSheetType === 'semanal' ? "w-[270px] text-[12px]" : "w-[215px] text-[10px]"
                                )}
                              >
                                <div className="flex flex-col justify-center py-0.5 leading-tight text-black">
                                  <span className={cn("font-bold text-black truncate", printSheetType === 'semanal' ? "text-[12px]" : "text-[10px]")}>
                                    {student.posto_graduacao || student.nome_guerra ? `${student.posto_graduacao || ''} ${student.nome_guerra || student.nome}`.trim() : student.nome}
                                  </span>
                                </div>
                              </td>
                              {daysToRender.map((day) => {
                                const status = getDayStatus(day.dayNum, day.month, day.year, student.id);
                                return (
                                  <td 
                                    key={`${day.year}-${day.month}-${day.dayNum}`} 
                                    className={cn(
                                      "border border-black p-0 text-center font-black font-mono select-none text-black",
                                      printSheetType === 'semanal' ? "text-[12px]" : "text-[9.5px]",
                                      status.bgClass
                                    )}
                                  >
                                    {status.label}
                                  </td>
                                );
                              })}

                              {/* Summary Total / Signature */}
                              {printSheetType === 'semanal' ? (
                                <>
                                  <td 
                                    className="border border-black p-0 text-center font-bold font-mono text-blue-900 bg-blue-50/20 text-[9px]"
                                    title={`Frequência acumulada no curso: ${printCourseStats.presences}/${printCourseStats.totalDays} (${pctFreq}%)`}
                                  >
                                    {pctFreq !== null ? `${pctFreq}%` : '—'}
                                  </td>
                                  <td className="border border-black p-0 text-center text-[8px] text-neutral-300">
                                  </td>
                                </>
                              ) : (
                                <td 
                                  className="border border-black p-0 text-center font-bold font-mono text-blue-900 bg-blue-50/20 text-[9px]"
                                  title={`Frequência acumulada no curso: ${printCourseStats.presences}/${printCourseStats.totalDays} (${pctFreq}%)`}
                                >
                                  {pctFreq !== null ? `${pctFreq}%` : '—'}
                                </td>
                              )}
                            </tr>
                          );
                        })
                      ) : (
                        <tr className="h-[5mm] text-[9px] font-bold uppercase">
                          <td className="border border-black text-center font-mono font-semibold text-[9px] text-black">
                            1
                          </td>
                          <td className="border border-black px-2 text-[10px] italic text-neutral-500">
                            {language === 'pt' ? 'Nenhum aluno inscrito nesta turma' : 'No students registered in this class'}
                          </td>
                          {daysToRender.map((day) => (
                            <td key={`${day.year}-${day.month}-${day.dayNum}`} className="border border-black p-0 bg-neutral-100"></td>
                          ))}
                          <td className="border border-black"></td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Legenda & Signature Section flowing naturally directly below the sheet in the blank space */}
                <div className="print-avoid-break break-inside-avoid">
                  <div className="mt-4 print:mt-1.5 grid grid-cols-2 gap-6 print:gap-3 items-start">
                    <div>
                      <div className="text-[11px] font-black uppercase tracking-wider mb-1 print:mb-0.5 text-black">
                        {language === 'pt' ? 'LEGENDA:' : 'LEGEND:'}
                      </div>
                      <div className="flex select-none flex-wrap gap-x-3 gap-y-1 text-[9px] font-bold border border-black p-2 print:p-1.5 rounded-lg bg-neutral-50 shadow-sm">
                        <span className="text-emerald-700 font-black"><strong>P</strong> = {language === 'pt' ? 'Presente' : 'Present'}</span>
                        <span className="text-rose-700 font-black"><strong>F</strong> = {language === 'pt' ? 'Falta' : 'Absent'}</span>
                        <span className="text-amber-700 font-black"><strong>FJ</strong> = {language === 'pt' ? 'Justificada' : 'Excused'}</span>
                        <span className="text-neutral-900 font-black"><strong>A</strong> = {language === 'pt' ? 'Atraso' : 'Delay'}</span>
                        <span className="text-sky-700 font-black"><strong>D</strong> = {language === 'pt' ? 'Dispensado' : 'Exempt'}</span>
                        <span className="text-purple-700 font-black"><strong>LE</strong> = {language === 'pt' ? 'Licença Extraordinária' : 'Special Leave'}</span>
                        <span className="text-red-700 border-l border-black pl-2 font-black"><strong>FE</strong> = {language === 'pt' ? 'Feriado' : 'Holiday'}</span>
                        <span className="text-neutral-700 border-l border-black pl-2 font-black"><strong>S/D</strong> = Sáb/Dom</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-black uppercase tracking-wider mb-1 print:mb-0.5 flex justify-between items-center text-black">
                        <span className="font-extrabold">{language === 'pt' ? 'FERIADOS DESCRITOS (MOTIVO):' : 'HOLIDAYS DESCRIBED (REASON):'}</span>
                        <span className="text-[8.5px] text-neutral-600 font-bold tracking-widest uppercase">SÃO TOMÉ E PRÍNCIPE</span>
                      </div>
                      <div className="flex flex-col gap-1 text-[8.5px] font-bold border border-dashed border-red-500 p-2 print:p-1.5 rounded-lg bg-red-50/40 min-h-[42px] print:min-h-0 justify-center">
                        {(() => {
                          const activeHolidays = getHolidaysForDays(daysToRender);

                          return activeHolidays.length > 0 ? (
                            activeHolidays.map((holiday, hIdx) => (
                              <div key={hIdx} className="text-red-700 flex items-start gap-1 justify-start leading-tight">
                                <span className="bg-red-600 text-white font-mono text-[7.5px] px-1.5 py-0.5 rounded shrink-0 font-extrabold">
                                  FE {holiday.day}/{String(holiday.month + 1).padStart(2, '0')}
                                </span>
                                <span className="font-bold shrink-0">{holiday.name}:</span>
                                <span className="font-medium text-neutral-700 normal-case italic line-clamp-1">{holiday.meaning}</span>
                              </div>
                            ))
                          ) : (
                            <span className="text-neutral-500 italic font-mono uppercase tracking-widest text-[8px] text-center block w-full">
                              {printSheetType === 'semanal'
                                ? (language === 'pt' ? 'NENHUM FERIADO NACIONAL NESTA SEMANA.' : 'NO NATIONAL HOLIDAYS THIS WEEK.')
                                : (language === 'pt' ? 'NENHUM FERIADO NACIONAL NESTE MÊS.' : 'NO NATIONAL HOLIDAYS THIS MONTH.')
                              }
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* Observation Warning Block */}
                  <div className="mt-3 print:mt-1.5 border border-red-500 bg-red-50/50 p-2 print:p-1 rounded-lg text-center font-extrabold text-[9.5px] print:text-[9px] text-red-800 tracking-wide leading-relaxed">
                    {language === 'pt' 
                      ? 'OBS.: Esta folha de presença deverá ser entregue diariamente ao Coordenador de Cursos para lançamento no controle do aluno.' 
                      : 'OBS.: This attendance sheet must be submitted daily to the Course Coordinator for entry into the student record.'
                    }
                  </div>

                  {/* Signatures Row */}
                  <div className="mt-6 print:mt-3 grid grid-cols-2 gap-12 text-center text-[10.5px] uppercase font-bold text-black print-avoid-break">
                    <div className="flex flex-col items-center">
                      <div className="w-full max-w-[260px] border-b border-black mb-1.5 h-6"></div>
                      <span className="text-black font-extrabold text-[11px]">{(printProfessorName && !isBlockedLegacySignature(printProfessorName) ? printProfessorName : '') || (language === 'pt' ? 'Assinatura do Instrutor' : 'Instructor Signature')}</span>
                      <span className="text-[8.5px] text-slate-700 font-semibold tracking-wider">{language === 'pt' ? 'Instrutor / Professor Responsável' : 'Responsible Instructor'}</span>
                    </div>
                    <div className="flex flex-col items-center">
                      <div className="w-full max-w-[260px] border-b border-black mb-1.5 h-6"></div>
                      <span className="text-black font-extrabold text-[11px]">{language === 'pt' ? 'Coordenação de Cursos' : 'Course Coordination'}</span>
                      <span className="text-[8.5px] text-slate-700 font-semibold tracking-wider">{language === 'pt' ? 'Visto da Coordenação Pedagógica' : 'Pedagogical Coordination'}</span>
                    </div>
                  </div>

                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Printable Student Roster Modal */}
      <AnimatePresence>
        {isPrintRosterOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[9999] flex flex-col p-2 sm:p-6 overflow-hidden"
          >
            {/* Modal Control Toolbar */}
            <div className="bg-slate-950/90 border border-slate-800 p-4 rounded-2xl mb-4 flex flex-col md:flex-row items-center justify-between gap-4 shrink-0 shadow-2xl print:hidden">
              <div className="flex items-center gap-3 w-full md:w-auto">
                <button
                  onClick={() => setIsPrintRosterOpen(false)}
                  className="p-2 hover:bg-slate-800 text-slate-400 hover:text-white rounded-xl transition cursor-pointer"
                >
                  <X size={20} />
                </button>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <FileText size={16} className="text-indigo-400" />
                    {language === 'pt' ? 'Relação de Alunos em PDF (com Foto)' : 'Student Roster PDF (with Photos)'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {rosterTurma?.nome} • {rosterAlunos.length} {language === 'pt' ? 'alunos matriculados' : 'students registered'}
                  </p>
                </div>
              </div>

              {/* Editable Fields & Action Buttons */}
              <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-end">
                <div className="flex flex-col">
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest pl-1 mb-1">
                    {language === 'pt' ? 'Professor / Responsável' : 'Instructor'}
                  </span>
                  <input
                    type="text"
                    value={rosterProfessorName}
                    onChange={(e) => setRosterProfessorName(e.target.value)}
                    className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs font-bold text-white focus:outline-none focus:border-indigo-500 w-48 h-[34px]"
                    placeholder="Nome do Instrutor"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 mt-auto">
                  <button
                    onClick={() => setIsPrintRosterOpen(false)}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs uppercase tracking-widest transition cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    onClick={async () => {
                      setIsGeneratingRosterPDF(true);
                      const cleanTurma = (rosterTurma?.nome || 'turma').replace(/[^a-zA-Z0-9_-]/g, '_');
                      await downloadElementAsPDF('print-students-roster-sheet', {
                        orientation: 'portrait',
                        filename: `relacao_alunos_fotos_${cleanTurma}.pdf`,
                        scale: 2
                      });
                      setIsGeneratingRosterPDF(false);
                    }}
                    disabled={isGeneratingRosterPDF}
                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-blue-950 transition-all active:translate-y-px cursor-pointer"
                    title="Baixar folha em arquivo PDF"
                  >
                    {isGeneratingRosterPDF ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                    <span>{language === 'pt' ? 'Baixar em PDF' : 'Download PDF'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Printable canvas container */}
            <div className="flex-1 flex justify-center items-start p-6 bg-slate-900 overflow-auto custom-scrollbar">
              <div
                id="print-students-roster-sheet"
                data-document-sheet="true"
                className="official-document-sheet bg-white text-black p-[10mm] shadow-2xl relative rounded border border-slate-700 w-[210mm] min-h-[297mm] h-auto shrink-0 font-sans"
              >
                {/* Print Styles */}
                <style dangerouslySetInnerHTML={{ __html: `
                  #print-students-roster-sheet {
                    color-adjust: exact;
                    -webkit-print-color-adjust: exact;
                  }
                  .print-roster-table td, .print-roster-table th {
                    border: 1px solid #000000 !important;
                  }
                  @media print {
                    html, body {
                      margin: 0 !important;
                      padding: 0 !important;
                      background: #ffffff !important;
                      color: #000000 !important;
                      width: 100% !important;
                      height: auto !important;
                      min-height: auto !important;
                      overflow: visible !important;
                    }
                    header, nav, aside, footer, button, .print\\:hidden, [role="dialog"], [role="group"], .no-print {
                      display: none !important;
                      width: 0 !important;
                      height: 0 !important;
                      margin: 0 !important;
                      padding: 0 !important;
                      overflow: hidden !important;
                    }
                    html, body, main, .min-h-screen, #__next, .flex-1, [data-framer-portal-container] {
                      position: static !important;
                      width: 100% !important;
                      height: auto !important;
                      min-height: 0 !important;
                      max-height: none !important;
                      margin: 0 !important;
                      padding: 0 !important;
                      box-shadow: none !important;
                      border: none !important;
                      transform: none !important;
                      overflow: visible !important;
                      background: transparent !important;
                      animation: none !important;
                      transition: none !important;
                      opacity: 1 !important;
                    }
                    body:not(.printing-student-ficha) * {
                      visibility: hidden !important;
                    }
                    body:not(.printing-student-ficha) #print-students-roster-sheet,
                    body:not(.printing-student-ficha) #print-students-roster-sheet * {
                      visibility: visible !important;
                    }
                    body.printing-student-ficha #print-students-roster-sheet {
                      display: none !important;
                      visibility: hidden !important;
                      height: 0 !important;
                      overflow: hidden !important;
                    }
                    body:not(.printing-student-ficha) *:not(#print-students-roster-sheet):not(#print-students-roster-sheet *) {
                      height: 0 !important;
                      min-height: 0 !important;
                      max-height: 0 !important;
                      margin: 0 !important;
                      padding: 0 !important;
                      border: none !important;
                      box-shadow: none !important;
                      overflow: visible !important;
                    }
                    body:not(.printing-student-ficha) #print-students-roster-sheet {
                      visibility: visible !important;
                      position: relative !important;
                      width: 190mm !important;
                      max-width: 190mm !important;
                      height: auto !important;
                      min-height: auto !important;
                      margin: 0 auto !important;
                      padding: 0 0 5mm 0 !important;
                      background: white !important;
                      box-shadow: none !important;
                      border: none !important;
                      page-break-inside: auto !important;
                      box-sizing: border-box !important;
                    }
                    .print-roster-table {
                      page-break-inside: auto !important;
                      width: 100% !important;
                    }
                    .print-roster-table tr {
                      page-break-inside: avoid !important;
                      page-break-after: auto !important;
                    }
                    .print-roster-table thead {
                      display: table-header-group !important;
                    }
                    @page {
                      size: A4 portrait !important;
                      margin: 10mm 10mm 10mm 10mm !important;
                    }
                  }
                `}} />

                {/* Print Header */}
                <div className="mb-4">
                  <div className="flex items-center gap-6 border-b-2 border-black pb-4 mb-4">
                    <div className="w-28 h-28 shrink-0 flex items-center justify-center overflow-hidden bg-white">
                      <img
                        src={typeof navalMissionLogo === 'string' ? navalMissionLogo : (navalMissionLogo as any)?.src || navalMissionLogo}
                        alt="Logo Missão de Assessoria Naval"
                        className="w-28 h-28 object-contain"
                        style={{ width: '112px', height: '112px' }}
                        crossOrigin="anonymous"
                      />
                    </div>
                    <div className="flex-1 text-left">
                      <h1 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-slate-900 leading-tight">
                        MISSÃO DE ASSESSORIA NAVAL DO BRASIL EM SÃO TOMÉ E PRÍNCIPE
                      </h1>
                      <h2 className="text-xs sm:text-sm font-black uppercase text-slate-800 tracking-wide mt-1">
                        {language === 'pt' ? 'RELAÇÃO NOMINAL DE ALUNOS (FOTO IDENTIFICAÇÃO)' : 'NOMINAL STUDENT ROSTER (PHOTO ID)'}
                      </h2>
                    </div>
                  </div>

                  {/* Summary Details Grid */}
                  <div className="grid grid-cols-4 gap-3 font-semibold uppercase text-[10px] bg-slate-50 p-2.5 rounded border border-slate-300">
                    <div className="flex flex-col">
                      <span className="text-slate-500 font-bold">{language === 'pt' ? 'Curso:' : 'Course:'}</span>
                      <span className="font-extrabold text-slate-900 text-xs truncate">{rosterTurma?.curso?.nome || rosterTurma?.curso_nome || rosterTurma?.nome || '—'}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-slate-500 font-bold">{language === 'pt' ? 'Turma / Grupo:' : 'Class / Group:'}</span>
                      <span className="font-extrabold text-slate-900 text-xs">{getCleanTurmaName(rosterTurma, rosterTurma?.curso || rosterTurma?.curso_nome, language === 'pt' ? 'Turma Única' : 'Single Class')}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-slate-500 font-bold">{language === 'pt' ? 'Documento:' : 'Document:'}</span>
                      <span className="font-extrabold text-blue-900 text-xs font-mono">{rosterTurma?.documento_criacao || rosterTurma?.curso?.documento_criacao || '—'}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-slate-500 font-bold">{language === 'pt' ? 'Instrutor / Responsável:' : 'Instructor:'}</span>
                      <span className="font-extrabold text-slate-900 text-xs">{rosterProfessorName || rosterTurma?.instrutor || '—'}</span>
                    </div>
                    <div className="flex flex-col mt-1">
                      <span className="text-slate-500 font-bold">{language === 'pt' ? 'Monitor da Turma:' : 'Class Monitor:'}</span>
                      <span className="font-extrabold text-teal-900 text-xs">
                        {(rosterTurma?.id && monitorsByTurma[rosterTurma.id]?.full_name) || rosterTurma?.acompanhante_nome || '—'}
                      </span>
                    </div>
                    <div className="flex flex-col mt-1">
                      <span className="text-slate-500 font-bold">{language === 'pt' ? 'Ano / Período:' : 'Year / Shift:'}</span>
                      <span className="font-bold text-slate-800">{rosterTurma?.ano || '—'} • {rosterTurma?.periodo || '—'}</span>
                    </div>
                    <div className="flex flex-col mt-1">
                      <span className="text-slate-500 font-bold">{language === 'pt' ? 'Contagem Total:' : 'Total Count:'}</span>
                      <span className="font-extrabold text-indigo-900 text-xs bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded w-fit">
                        {rosterAlunos.length} {language === 'pt' ? 'ALUNOS' : 'STUDENTS'}
                      </span>
                    </div>
                    <div className="flex flex-col mt-1">
                      <span className="text-slate-500 font-bold">{language === 'pt' ? 'Data de Emissão:' : 'Issue Date:'}</span>
                      <span className="font-bold text-slate-800">{new Date().toLocaleDateString(language === 'pt' ? 'pt-BR' : 'en-US')}</span>
                    </div>
                  </div>
                </div>

                {/* Roster Table */}
                <div className="overflow-visible mt-3">
                  <table className="print-roster-table w-full border-collapse border border-black table-fixed">
                    <thead>
                      <tr className="bg-neutral-100 text-[9px] font-extrabold uppercase text-center h-6 text-black border-b border-black">
                        <th className="w-[42px] border border-black p-1 text-center font-black">Nº</th>
                        <th className="w-[64px] border border-black p-1 text-center">{language === 'pt' ? 'Foto' : 'Photo'}</th>
                        <th className="border border-black p-1 text-left pl-2">
                          {language === 'pt' ? 'Nome Completo do Aluno / Posto / Graduação' : 'Full Student Name / Rank'}
                        </th>
                        <th className="w-[120px] border border-black p-1 text-center">
                          {language === 'pt' ? 'NIP' : 'NIP / ID'}
                        </th>
                        <th className="w-[140px] border border-black p-1 text-center">
                          {language === 'pt' ? 'Assinatura / Visto' : 'Signature / Notes'}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {loadingRosterAlunos ? (
                        <tr>
                          <td colSpan={5} className="p-8 text-center text-xs font-bold uppercase text-slate-500">
                            {language === 'pt' ? 'Carregando relação de alunos...' : 'Loading student roster...'}
                          </td>
                        </tr>
                      ) : rosterAlunos.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-8 text-center text-xs font-bold uppercase italic text-slate-400">
                            {language === 'pt' ? 'Nenhum aluno matriculado nesta turma.' : 'No registered students in this class.'}
                          </td>
                        </tr>
                      ) : (
                        rosterAlunos.map((student: any, idx: number) => {
                          const photoSrc = getStudentPhoto(student);
                          const fallbackPhoto = student.tipo_aluno === 'civil'
                            ? (student.genero === 'feminino' ? femaleAvatar : maleAvatar)
                            : (student.genero === 'feminino' ? militaryFemaleAvatar : militaryMaleAvatar);

                          return (
                            <tr key={student.id || idx} className="border-b border-black text-black">
                              <td className="border border-black text-center font-mono font-black text-xs p-1 text-black bg-neutral-50/50">
                                Nº {idx + 1}
                              </td>
                              <td className="border border-black p-1.5 text-center align-middle">
                                <div className="w-[44px] h-[58px] mx-auto border border-black rounded-sm overflow-hidden bg-slate-100 flex items-center justify-center relative shadow-xs">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={typeof photoSrc === 'string' ? photoSrc : (photoSrc?.src || fallbackPhoto)}
                                    alt={student.nome}
                                    className="w-full h-full object-cover"
                                    crossOrigin="anonymous"
                                    onError={(e) => {
                                      e.currentTarget.src = typeof fallbackPhoto === 'string' ? fallbackPhoto : fallbackPhoto?.src;
                                    }}
                                  />
                                </div>
                              </td>
                              <td className="border border-black p-2 align-middle">
                                <div className="font-extrabold text-xs uppercase leading-snug text-black">
                                  {student.nome}
                                </div>
                                <div className="text-[10px] text-neutral-600 font-bold uppercase mt-0.5 flex flex-wrap items-center gap-1">
                                  {(student.posto_graduacao || student.nome_guerra) ? (
                                    <span className="bg-neutral-100 px-1 rounded border border-neutral-300 text-black">
                                      {[student.posto_graduacao, student.nome_guerra].filter(Boolean).join(' ')}
                                    </span>
                                  ) : (
                                    <span className="text-neutral-500 font-medium">
                                      {student.tipo_aluno === 'militar' ? 'Militar' : 'Civil'}
                                    </span>
                                  )}
                                  {student.funcao && (
                                    <span className="italic text-neutral-500">
                                      • {student.funcao}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="border border-black p-1 text-center align-middle font-mono text-xs font-bold">
                                <div>{student.nip || student.cpf || '—'}</div>
                                {student.passaporte && (
                                  <div className="text-[8px] font-mono font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded px-1 py-0.2 mt-0.5">
                                    PASS: {student.passaporte}
                                  </div>
                                )}
                                <div className="text-[8px] font-sans uppercase font-bold text-neutral-500 mt-0.5">
                                  {student.tipo_aluno ? student.tipo_aluno.toUpperCase() : 'CIVIL'}
                                </div>
                              </td>
                              <td className="border border-black p-1 text-center align-bottom">
                                <div className="h-9 border-b border-dashed border-neutral-400 mx-2 mb-1"></div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Signatures & Footer */}
                <div className="print-avoid-break break-inside-avoid">
                  <div className="mt-8 pt-6 border-t border-black flex justify-center text-center text-xs uppercase font-bold text-black print:mt-6">
                    <div className="w-80 max-w-full">
                      <div className="border-b border-black h-10 mb-1 w-full mx-auto"></div>
                      <p>{language === 'pt' ? 'Coordenador de Cursos' : 'Course Coordinator'}</p>
                    </div>
                  </div>

                  <div className="mt-6 text-center text-[8px] font-bold tracking-[0.25em] text-neutral-400 uppercase w-full">
                    EMISSÃO EM {new Date().toLocaleDateString(language === 'pt' ? 'pt-BR' : 'en-US')}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {Boolean(monitorModalTurma) && (
        <TurmaMonitorQrModal
          isOpen={Boolean(monitorModalTurma)}
          onClose={() => setMonitorModalTurma(null)}
          turma={monitorModalTurma}
          initialMonitor={monitorModalTurma?.id ? monitorsByTurma[monitorModalTurma.id] || null : null}
          canManage={Boolean(monitorModalTurma && (isAdmin || canEditTurma(monitorModalTurma)))}
          language={language}
          onMonitorChanged={handleMonitorChanged}
        />
      )}
    </div>
  );
}

export default function TurmasPage() {
  return (
    <Suspense fallback={
      <div className="py-24 flex flex-col items-center justify-center">
        <div className="relative">
          <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-blue-600"></div>
          <School className="absolute inset-0 m-auto text-blue-600" size={24} />
        </div>
        <p className="mt-4 text-slate-500 font-black text-[10px] uppercase tracking-[0.2em] animate-pulse">Carregando Turmas...</p>
      </div>
    }>
      <TurmasContent />
    </Suspense>
  );
}

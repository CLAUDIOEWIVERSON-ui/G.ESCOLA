'use client';

import { useEffect, useState, useRef, Suspense } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { supabase } from '@/lib/supabase/client';
import { useI18n } from '@/lib/i18n/LanguageContext';
import { Logo } from '@/components/Logo';
import { 
  LayoutDashboard, 
  BookOpen, 
  Users, 
  User,
  Library, 
  FileCheck, 
  FileText,
  CalendarDays,
  Settings,
  Layers as LayersIcon,
  LogOut,
  ChevronRight,
  Menu,
  X,
  Search,
  Calendar,
  Link2,
  BookMarked,
  ArrowLeft,
  ArrowRight,
  Home,
  MessageSquare,
  MousePointer2,
  AlertCircle,
  Sparkles,
  ShieldCheck,
  Quote,
  Award,
  Calculator,
  StickyNote,
  Anchor,
  Compass,
  Radar
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/lib/utils';

import { useUser } from '@/lib/auth/UserContext';
import { useCalculator } from '@/lib/calculator/CalculatorContext';
import { fetchWithAuth } from '@/lib/api';
import { EventMarquee } from '@/components/EventMarquee';
import { HeaderClock } from '@/components/HeaderClock';
import dynamic from 'next/dynamic';
import type { SimultaneousAccessData } from '@/components/SimultaneousAccessModal';

const SimultaneousAccessModal = dynamic(
  () => import('@/components/SimultaneousAccessModal'),
  { ssr: false }
);
const SuggestionsModal = dynamic(
  () => import('@/components/SuggestionsModal').then((m) => m.SuggestionsModal),
  { ssr: false }
);
const FormGuidanceAssistant = dynamic(
  () => import('@/components/FormGuidanceAssistant').then((m) => m.FormGuidanceAssistant),
  { ssr: false }
);
import { BackButton } from '@/components/BackButton';
import { EnergyLoadingBar } from '@/components/EnergyLoadingBar';
import { PageReloadPrompt } from '@/components/PageReloadPrompt';

// Isolated search bar component to avoid CSR bailout in layout.tsx
function HeaderSearchBar() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { t } = useI18n();

  const handleSearchChange = (val: string) => {
    const params = new URLSearchParams(searchParams ? searchParams.toString() : '');
    if (val) {
      params.set('q', val);
    } else {
      params.delete('q');
    }
    router.replace(`${pathname}?${params.toString()}`);
  };

  return (
    <div className="relative">
      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input 
        type="text" 
        placeholder={t.common.search}
        value={searchParams ? (searchParams.get('q') || '') : ''}
        onChange={(e) => handleSearchChange(e.target.value)}
        className="pl-9 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500/10 w-36 xl:w-44 2xl:w-48"
      />
    </div>
  );
}



const MOBILE_NAV_COLORS: Record<string, string> = {
  '/dashboard': 'neon-tone-blue',
  '/cursos': 'neon-tone-indigo',
  '/turmas': 'neon-tone-teal',
  '/boletim': 'neon-tone-emerald',
  '/avaliacao': 'neon-tone-purple',
  '/horario': 'neon-tone-cyan',
  '/bloco-de-notas': 'neon-tone-amber',
  '/frequencia': 'neon-tone-violet',
  '/calendario': 'neon-tone-pink',
  '/pensamento-do-dia': 'neon-tone-orange',
  '/configuracoes': 'neon-tone-orange',
  '/manual': 'neon-tone-sky',
};

const MENU_BUTTON_COLOR = 'neon-tone-indigo';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t, language, setLanguage } = useI18n();
  const { profile, isAdmin, isAluno, isInstrutor, isConvidado, isAcompanhante, loading: authLoading, logout } = useUser();
  const { isOpen: isCalculatorOpen, toggleCalculator } = useCalculator();
  const isReadOnly = !isAdmin;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [expandedMenus, setExpandedMenus] = useState<string[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [simultaneousData, setSimultaneousData] = useState<SimultaneousAccessData | null>(null);
  const [showSimultaneousModal, setShowSimultaneousModal] = useState(false);
  const [loadingSimultaneous, setLoadingSimultaneous] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);
  const [pageLoadFailed, setPageLoadFailed] = useState(false);
  const contentWrapperRef = useRef<HTMLDivElement | null>(null);

  const fetchOnlineUsers = async () => {
    if (!isAdmin) return;
    setLoadingSimultaneous(true);
    try {
      const res = await fetchWithAuth('/api/auth/heartbeat');
      const data = await res.json();
      if (data.success) {
        setOnlineCount(data.totalSessions ?? data.count ?? 0);
        setSimultaneousData(data);
      }
    } catch (err) {
      // Silently fail network errors for polling
    } finally {
      setLoadingSimultaneous(false);
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    const pollIfVisible = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchOnlineUsers();
    };
    pollIfVisible();
    const interval = setInterval(pollIfVisible, 30000); // refresh every 30s for admins while visible
    const handleVisibility = () => {
      if (!document.hidden) void fetchOnlineUsers();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const toggleSubmenu = (path: string, e: React.MouseEvent) => {
    if (!sidebarOpen) {
      setSidebarOpen(true);
      if (!expandedMenus.includes(path)) {
        setExpandedMenus([path]);
      }
      return;
    }
    
    e.preventDefault();
    e.stopPropagation();
    
    setExpandedMenus(prev => 
      prev.includes(path) 
        ? prev.filter(p => p !== path) 
        : [...prev, path]
    );
  };

  useEffect(() => {
    const handleResize = () => {
      const isDesktop = window.innerWidth >= 1024;
      setSidebarOpen(isDesktop);
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, [pathname]);

  // Modo mobile: arrastar para a esquerda abre a barra de módulos; arrastar para a direita recolhe
  useEffect(() => {
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let tracking = false;

    const isHorizontallyScrollableAncestor = (target: EventTarget | null): boolean => {
      let el = target instanceof HTMLElement ? target : null;
      while (el && el !== document.body) {
        const tag = el.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          el.getAttribute('role') === 'slider' ||
          el.isContentEditable
        ) {
          return true;
        }
        const style = window.getComputedStyle(el);
        const overflowX = style.overflowX;
        if (
          (overflowX === 'auto' || overflowX === 'scroll') &&
          el.scrollWidth > el.clientWidth + 4
        ) {
          return true;
        }
        el = el.parentElement;
      }
      return false;
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (window.innerWidth >= 1024 || e.touches.length !== 1) {
        tracking = false;
        return;
      }
      if (isHorizontallyScrollableAncestor(e.target)) {
        tracking = false;
        return;
      }
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = Date.now();
      tracking = true;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!tracking || window.innerWidth >= 1024 || e.changedTouches.length === 0) {
        tracking = false;
        return;
      }
      tracking = false;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const dt = Date.now() - startTime;

      if (dt > 800) return;
      if (Math.abs(dx) < 48) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.35) return;

      if (dx < 0) {
        setSidebarOpen(true);
      } else {
        setSidebarOpen(false);
      }
    };

    const handleTouchCancel = () => {
      tracking = false;
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchCancel, { passive: true });
    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, []);

  const profileId = profile?.id;

  useEffect(() => {
    setPageLoadFailed(false);

    if (authLoading || !profileId) return;

    const inspectContent = (): 'empty' | 'loading-only' | 'ready' => {
      const el = contentWrapperRef.current;
      if (!el) return 'empty';
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        parseFloat(style.opacity || '1') < 0.05 ||
        rect.height < 40
      ) {
        return 'empty';
      }

      const rawText = (el.innerText || '').trim();
      const nonLoadingText = rawText
        .replace(/Aguarde\.*/gi, '')
        .replace(/Carregando\.*/gi, '')
        .trim();
      const hasInteractiveOrMedia =
        el.querySelectorAll('button, a, input, select, textarea, table, img, canvas, form').length > 0;

      if (el.querySelector('[role="status"]') && nonLoadingText.length === 0 && !hasInteractiveOrMedia) {
        return 'loading-only';
      }

      if (rawText.length === 0 && el.querySelectorAll('svg, img, canvas, table, form, input, button').length === 0) {
        return 'empty';
      }

      return 'ready';
    };

    const blankTimer = window.setTimeout(() => {
      if (inspectContent() === 'empty') {
        setPageLoadFailed(true);
      }
    }, 2800);

    const stuckLoadingTimer = window.setTimeout(() => {
      if (inspectContent() !== 'ready') {
        setPageLoadFailed(true);
      }
    }, 12000);

    const tryRecoverChunkError = () => {
      try {
        const key = 'chunk_reload_at';
        const last = Number(window.sessionStorage.getItem(key) || '0');
        if (!last || Date.now() - last > 15000) {
          window.sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
          return;
        }
      } catch {
        // ignore storage errors
      }
      setPageLoadFailed(true);
    };

    const handleChunkError = (event: ErrorEvent) => {
      const msg = event?.message || '';
      if (
        /ChunkLoadError|Loading chunk|dynamically imported module|Failed to fetch/i.test(msg)
      ) {
        tryRecoverChunkError();
      }
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const msg = String(event?.reason?.message || event?.reason || '');
      if (
        /ChunkLoadError|Loading chunk|dynamically imported module/i.test(msg)
      ) {
        tryRecoverChunkError();
      }
    };

    window.addEventListener('error', handleChunkError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.clearTimeout(blankTimer);
      window.clearTimeout(stuckLoadingTimer);
      window.removeEventListener('error', handleChunkError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, [pathname, authLoading, profileId]);

  const isStudentUser = isAluno || profile?.role === 'aluno' || !!(profile as any)?.isNifStudent;
  const isAcompanhanteUser = isAcompanhante || profile?.role === 'acompanhante';

  useEffect(() => {
    if (!authLoading) {
      if (!profile) {
        if (pathname === '/avaliacao') {
          return;
        }
        router.push('/login');
      } else {
        if (profile.role === 'aluno' && profile.turma_id) {
          const checkClassStatus = async () => {
            try {
              const { data: turma } = await supabase
                .from('turmas')
                .select('id, status, data_fim, data_postergacao, liberar_formularios')
                .eq('id', profile.turma_id)
                .maybeSingle();

              if (turma) {
                if (turma.status === 'cancelada') {
                  // Auto sign-out active session instantly
                  await supabase.auth.signOut();
                  router.push('/login?blocked=true');
                } else if (turma.status === 'concluída') {
                  const isFormReleased = turma.liberar_formularios === true;
                  const effectiveEndDate = turma.data_postergacao || turma.data_fim;
                  const todayStr = new Date().toISOString().split('T')[0];
                  const isPostponedExpired = effectiveEndDate ? todayStr > effectiveEndDate : true;

                  // Se a turma estiver concluída, apenas restringe o acesso ao formulário de avaliação se não estiver liberado
                  if (pathname === '/avaliacao' && (!isFormReleased || isPostponedExpired)) {
                    router.push('/boletim');
                  }
                }
              }
            } catch (err) {
              console.error('Error dynamic verifying student class status:', err);
            }
          };
          checkClassStatus();
        }

        if (isStudentUser && !['/dashboard', '/boletim', '/horario', '/calendario', '/avaliacao', '/bloco-de-notas', '/pensamento-do-dia'].includes(pathname || '')) {
          // Force students logged in to only access allowed sections
          router.push('/dashboard');
        }

        if (isAcompanhanteUser && !['/dashboard', '/frequencia', '/horario', '/calendario', '/pensamento-do-dia', '/feriados'].includes(pathname || '')) {
          router.push('/dashboard');
        }

        if (!isAdmin && pathname === '/configuracoes') {
          router.replace('/dashboard');
        }
      }
    }
  }, [authLoading, profile, isAdmin, isStudentUser, isAcompanhanteUser, pathname, router]);

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  if (authLoading) {
    return <EnergyLoadingBar fullScreen />;
  }

  const rawNavItems = isStudentUser ? [
    { name: language === 'pt' ? 'Carteira Digital' : 'Digital Student ID', icon: LayoutDashboard, path: '/dashboard' },
    { name: language === 'pt' ? 'Boletim Individual' : 'Individual Report', icon: FileText, path: '/boletim' },
    { name: language === 'pt' ? 'Detalhe Semanal de Aulas' : 'Weekly Class Details', icon: Calendar, path: '/horario' },
    { name: language === 'pt' ? 'Calendário de Eventos' : 'Events Calendar', icon: CalendarDays, path: '/calendario' },
    { name: language === 'pt' ? 'Questionário de Final de Curso' : 'End-of-Course Survey', icon: FileCheck, path: '/avaliacao' },
    { name: language === 'pt' ? 'Bloco de Notas' : 'Notepad', icon: StickyNote, path: '/bloco-de-notas' },
    { name: (t.nav as any).pensamento || (language === 'pt' ? 'Pensamento do Dia' : 'Thought of the Day'), icon: Quote, path: '/pensamento-do-dia' },
  ] : isAcompanhanteUser ? [
    { name: language === 'pt' ? 'Painel da Turma' : 'Class Hub', icon: LayoutDashboard, path: '/dashboard' },
    { name: t.nav.attendance, icon: CalendarDays, path: '/frequencia' },
    { name: t.schedule.title, icon: Calendar, path: '/horario' },
    { name: t.calendar.title, icon: CalendarDays, path: '/calendario' },
    { name: (t.nav as any).pensamento || 'Pensamento do Dia', icon: Quote, path: '/pensamento-do-dia' },
  ] : [
    { name: t.nav.dashboard, icon: LayoutDashboard, path: '/dashboard' },
    { name: t.nav.courses, icon: BookOpen, path: '/cursos' },
    { name: t.nav.classes, icon: Library, path: '/turmas' },
    { name: t.nav.reportCard, icon: FileText, path: '/boletim' },
    { name: t.schedule.title, icon: Calendar, path: '/horario' },
    { name: t.nav.attendance, icon: CalendarDays, path: '/frequencia' },
    { name: t.calendar.title, icon: CalendarDays, path: '/calendario' },
    { name: (t.nav as any).pensamento || 'Pensamento do Dia', icon: Quote, path: '/pensamento-do-dia' },
    ...((isAdmin || isConvidado) ? [{ name: t.users.title, icon: Users, path: '/usuarios' }] : []),
    ...((isAdmin || isInstrutor || isConvidado) ? [{ name: "Análise de Avaliações", icon: FileCheck, path: '/relatorio-avaliacao' }] : []),
    ...((isAdmin || isInstrutor || isConvidado) ? [{ name: (t.nav as any).certificates || 'Certificados', icon: Award, path: '/certificados' }] : []),
    { name: t.nav.links, icon: Link2, path: '/links' },
    { name: t.nav.manual, icon: BookMarked, path: '/manual' },
    ...(isAdmin ? [{ name: t.nav.settings, icon: Settings, path: '/configuracoes' }] : []),
  ];

  // Ordenação personalizada:
  // 1. Início (/dashboard)
  // 2. Cursos (/cursos)
  // 3. Turmas (/turmas) imediatamente abaixo de Cursos
  // 4. Módulos intermediários em ordem alfabética
  // 5. Configurações (/configuracoes) no final, imediatamente acima do botão de Sair do Sistema
  let navItems: any[];
  if (!isStudentUser && !isAcompanhanteUser) {
    const dashboardItem = rawNavItems.find(item => item.path === '/dashboard');
    const coursesItem = rawNavItems.find(item => item.path === '/cursos');
    const classesItem = rawNavItems.find(item => item.path === '/turmas');
    const settingsItem = rawNavItems.find(item => item.path === '/configuracoes');

    const intermediateItems = rawNavItems
      .filter(item => !['/dashboard', '/cursos', '/turmas', '/configuracoes'].includes(item.path))
      .sort((a, b) =>
        a.name.localeCompare(b.name, language === 'pt' ? 'pt-BR' : 'en', { sensitivity: 'base' })
      );

    navItems = [
      ...(dashboardItem ? [dashboardItem] : []),
      ...(coursesItem ? [coursesItem] : []),
      ...(classesItem ? [classesItem] : []), // Turmas fica abaixo de Cursos
      ...intermediateItems,
      ...(settingsItem ? [settingsItem] : []), // Configurações fica imediatamente acima de Sair do Sistema
    ];
  } else {
    navItems = rawNavItems;
  }

  const userInitials = profile?.full_name ? profile.full_name.slice(0, 2).toUpperCase() : 'US';
  const roleName = profile?.role === 'admin' 
    ? t.users.admin 
    : profile?.role === 'instrutor' 
      ? t.users.instrutor 
      : profile?.role === 'acompanhante'
        ? (language === 'pt' ? 'Monitor de Turma' : 'Class Monitor')
        : profile?.role === 'aluno' 
          ? t.users.aluno 
          : profile?.role === 'convidado'
            ? (language === 'pt' ? 'Convidado' : 'Guest')
            : '';

  // Definir navegação dinâmica (Voltar/Próximo) baseada na ordem dos módulos
  const transitionItems = navItems;

  const currentPath = pathname || '';
  const currentNavIndex = transitionItems.findIndex(item => item.path === currentPath);

  const prevModule =
    transitionItems.length === 0
      ? { name: language === 'pt' ? 'Início' : 'Home', path: '/dashboard' }
      : currentNavIndex === -1
        ? transitionItems[0]
        : transitionItems[(currentNavIndex - 1 + transitionItems.length) % transitionItems.length];

  const nextModule =
    transitionItems.length === 0
      ? { name: language === 'pt' ? 'Início' : 'Home', path: '/dashboard' }
      : currentNavIndex === -1
        ? transitionItems[0]
        : transitionItems[(currentNavIndex + 1) % transitionItems.length];

  const prevPagePath = prevModule.path;
  const nextPagePath = nextModule.path;

  if (!profile && pathname === '/avaliacao') {
    return (
      <div className="min-h-screen bg-white text-black relative student-white-theme">
        <div className="sticky top-0 z-40 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 py-2.5 flex items-center justify-between print:hidden">
          <BackButton
            fallbackPath="/login"
            isStudentUser={true}
            showLabelAlways={true}
          />
          <button
            type="button"
            onClick={toggleCalculator}
            className={cn(
              "flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer shadow-xs",
              isCalculatorOpen
                ? "bg-blue-700 text-white border-blue-800"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900"
            )}
            title={language === 'pt' ? 'Abrir/Fechar Calculadora Flutuante' : 'Toggle Floating Calculator'}
          >
            <Calculator size={14} className="shrink-0" />
            <span>{language === 'pt' ? 'Calculadora' : 'Calculator'}</span>
          </button>
        </div>
        <Suspense fallback={null}>
          {children}
        </Suspense>
      </div>
    );
  }

  if (!authLoading && profile?.role === 'aluno' && !profile?.turma_id) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white relative p-6 font-sans text-black student-white-theme">
        <div className="flex flex-col items-center justify-center py-16 text-black gap-4 bg-white border border-slate-300 rounded-3xl p-8 shadow-sm text-center max-w-md w-full relative">
          <div className="self-start mb-1">
            <BackButton
              fallbackPath="/login"
              isStudentUser={true}
              showLabelAlways={true}
            />
          </div>
          <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mb-2 border border-slate-300">
             <AlertCircle className="text-black" size={32} />
          </div>
          <h2 className="text-xl font-black tracking-tight text-black">
            {language === 'pt' ? 'Nenhuma matrícula' : 'No enrollment'}
          </h2>
          <p className="text-sm text-black font-medium leading-relaxed">
            {language === 'pt' 
              ? 'Não foi encontrado nenhuma matricula em turma do aluno, favor procurar a coordenação de cursos.'
              : 'No enrollment was found for the student, please contact the course coordination.'}
          </p>
          <button 
            onClick={handleLogout}
            className="mt-6 flex items-center justify-center gap-2 w-full px-6 py-3 bg-white hover:bg-slate-100 text-black border-2 border-black font-bold uppercase tracking-wider rounded-xl transition-colors text-xs shadow-sm cursor-pointer"
          >
            <LogOut size={16} className="text-black" />
            {language === 'pt' ? 'Sair da Conta' : 'Sign Out'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={cn(
      "flex min-h-screen w-full max-w-full overflow-x-clip font-sans print:block print:bg-white print:text-black print:min-h-0",
      isStudentUser
        ? "student-white-theme bg-white text-black"
        : "nautical-theme bg-slate-50 text-slate-900"
    )}>
      {/* Sidebar Overlay (Mobile only) */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-[rgba(6,22,41,0.68)] z-40 lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside 
        className={cn(
          "fixed inset-y-0 left-0 z-50 transition-all duration-300 ease-in-out lg:static lg:translate-x-0 overflow-hidden print:hidden",
          isStudentUser
            ? "bg-white text-black border-r border-slate-300 shadow-sm"
            : "nautical-sidebar text-slate-200 border-r border-amber-400/20 shadow-2xl",
          sidebarOpen ? "w-64" : "w-20 -translate-x-full lg:translate-x-0"
        )}
      >
        <div className="flex flex-col h-full relative">
          {!isStudentUser && (
            <div
              aria-hidden="true"
              className="nautical-wave-overlay pointer-events-none absolute inset-x-0 bottom-0 h-10 opacity-20"
            />
          )}
          <div className={cn(
            "flex flex-col items-center justify-center border-b overflow-hidden transition-all duration-300 shrink-0",
            isStudentUser ? "border-slate-200 bg-white" : "nautical-brass-rule bg-white/[0.02]",
            isStudentUser
              ? sidebarOpen
                ? "px-3 py-2.5 h-auto"
                : "px-2 py-2 h-16"
              : cn("px-4 py-5", sidebarOpen ? "h-[268px]" : "h-20")
          )}>
            <Logo
              collapsed={!sidebarOpen}
              dark={isStudentUser}
              size={isStudentUser ? "sm" : "md"}
              compact={isStudentUser}
              orientation={isStudentUser ? "horizontal" : "vertical"}
              userRole={roleName}
              isInternal={true}
            />
          </div>

          <div className="flex-1 flex flex-col min-h-0 overflow-y-auto overflow-x-hidden custom-scrollbar">
            <nav id="sidebar-nav" className={cn(isStudentUser ? "px-3 py-2 space-y-2" : "px-4 py-6 space-y-6")}>
              <div>
                <div className={cn(
                  "text-[10px] font-black uppercase tracking-[0.2em] flex items-center gap-2",
                  isStudentUser ? "text-black mb-1.5 px-2" : "text-amber-300/80 mb-4 px-3",
                  !sidebarOpen && "opacity-0 invisible h-0 mb-0"
                )}>
                  {isStudentUser ? (
                    <div className="w-1 h-1 rounded-full bg-black" />
                  ) : (
                    <Anchor size={11} className="text-amber-400 shrink-0" />
                  )}
                  {language === 'pt' ? 'Módulos' : 'Modules'}
                </div>
                <div className={cn(isStudentUser ? "space-y-1" : "space-y-1.5")}>
                  {navItems.map((item: any, idx: number) => {
                    const subItemPaths = item.subItems?.map((s: any) => s.path) || [];
                    const isAnySubActive = subItemPaths.some((p: string) => (pathname + (typeof window !== 'undefined' ? window.location.search : '')) === p);
                    const isActive = pathname === item.path || isAnySubActive;
                    const isItemExpanded = sidebarOpen && (expandedMenus.includes(item.path) || isAnySubActive);
                    const hasSubItems = !!item.subItems;
                    const isCalendar = item.path === '/calendario';
                    const isSettings = item.path === '/configuracoes';
                    const needsPasswordChange = isSettings && profile && !profile.has_changed_password;
                    const Content = (
                      <div className={cn(
                        "flex items-center rounded-xl transition-all group relative overflow-hidden",
                        isStudentUser
                          ? "gap-2.5 px-2.5 py-1.5 min-h-[34px]"
                          : "gap-3 px-3 py-2.5 min-h-[44px]",
                        isStudentUser && !sidebarOpen && "justify-center px-2",
                        isStudentUser
                          ? isActive
                            ? "student-solid-btn mobile-only-neon-3d font-black border border-black " + (MOBILE_NAV_COLORS[item.path] || 'neon-tone-blue')
                            : "bg-white text-black border border-slate-300 hover:bg-slate-100 font-bold mobile-only-neon-3d " + (MOBILE_NAV_COLORS[item.path] || 'neon-tone-blue')
                          : isActive 
                            ? "bg-blue-500/20 text-white border border-amber-400/35 shadow-[0_0_16px_rgba(201,162,39,0.12)]" 
                            : isCalendar
                              ? "bg-amber-500/10 text-amber-300/90 hover:bg-amber-500/15 hover:text-amber-200 border border-transparent hover:border-amber-400/25"
                              : "text-slate-300 hover:text-white hover:bg-white/[0.06]",
                        !isStudentUser && isItemExpanded && hasSubItems && "bg-slate-900 rounded-b-none"
                      )}>
                        {isStudentUser && <span aria-hidden="true" className="glossy-3d-sheen" />}
                        {/* Indicator for active item */}
                        {isActive && (
                          <motion.div 
                            layoutId="active-indicator"
                            className={cn(
                              "absolute left-0 top-0 bottom-0 w-1 rounded-r-full z-10",
                              isStudentUser ? "bg-white/95" : "bg-amber-400"
                            )}
                          />
                        )}
                        
                        {item.name === t.nav.classes ? (
                          <div className="shrink-0 w-[18px] flex justify-center text-xs font-bold" style={{ letterSpacing: '-2px' }}>
                            <span className={cn(isStudentUser ? (isActive ? "text-white" : "text-black") : isActive ? "text-amber-300" : "text-slate-400 group-hover:text-amber-200")}>||\</span>
                          </div>
                        ) : (
                          <item.icon size={18} className={cn(
                            "shrink-0 transition-transform group-hover:scale-110", 
                            isStudentUser
                              ? (isActive ? "text-white" : "text-black")
                              : isActive 
                                ? "text-amber-300" 
                                : isCalendar 
                                  ? "text-amber-400" 
                                  : needsPasswordChange
                                    ? "text-amber-400 animate-pulse bg-amber-500/10 p-0.5 rounded-md"
                                    : "text-slate-400 group-hover:text-amber-200"
                          )} />
                        )}
                        
                        <span className={cn(
                          "transition-opacity flex-1 leading-tight min-w-0",
                          isStudentUser
                            ? cn("text-[12px] whitespace-nowrap truncate", isActive ? "font-black text-white" : "font-bold text-black")
                            : "text-sm font-medium whitespace-normal break-words",
                          !sidebarOpen && (isStudentUser ? "hidden" : "opacity-0 invisible w-0 whitespace-nowrap"),
                          !isStudentUser && needsPasswordChange && "text-amber-500 font-bold"
                        )}>
                          {item.name}
                        </span>

                        {isCalendar && sidebarOpen && !isStudentUser && (
                          <span className="ml-auto flex h-2 w-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
                        )}

                        {needsPasswordChange && sidebarOpen && (
                          <span className={cn(
                            "ml-auto text-[9px] font-black tracking-wider border px-1.5 py-0.5 rounded-full uppercase shrink-0 font-sans",
                            isStudentUser
                              ? (isActive ? "text-white bg-white/20 border-white/50" : "text-black bg-slate-100 border-black")
                              : "text-amber-500 bg-amber-500/10 border-amber-500/30 animate-pulse"
                          )}>
                            Atenção
                          </span>
                        )}

                        {needsPasswordChange && !sidebarOpen && (
                          <span className={cn("absolute right-2 top-2 flex h-2 w-2 rounded-full shrink-0", isStudentUser ? (isActive ? "bg-white" : "bg-black") : "bg-amber-500 animate-pulse")} />
                        )}
                        
                        {hasSubItems && sidebarOpen && (
                          <ChevronRight 
                            size={14} 
                            className={cn(
                              "transition-transform ml-auto shrink-0",
                              isStudentUser ? "text-white" : "text-slate-600 group-hover:text-slate-400",
                              isItemExpanded && (isStudentUser ? "rotate-90 text-white" : "rotate-90 text-blue-400")
                            )} 
                          />
                        )}
                      </div>
                    );

                    return (
                      <div key={`nav-item-${item.path}-${idx}`} className={cn("flex flex-col rounded-xl transition-colors", isStudentUser ? "overflow-visible" : "overflow-hidden", !isStudentUser && isItemExpanded && hasSubItems && "bg-slate-900/50")}>
                        {hasSubItems ? (
                          <button 
                            onClick={(e) => toggleSubmenu(item.path, e)}
                            className="w-full text-left rounded-xl group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                          >
                            {Content}
                          </button>
                        ) : (
                          <Link href={item.path} prefetch={false} className="block rounded-xl group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                            {Content}
                          </Link>
                        )}

                        <AnimatePresence>
                          {hasSubItems && isItemExpanded && (
                            <motion.div 
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
                              className="overflow-hidden"
                            >
                              <div className={cn("ml-8 my-1 space-y-1 border-l pl-4 py-1", isStudentUser ? "border-slate-300" : "border-white/10")}>
                                {item.subItems.map((sub: any) => {
                                  const isSubActive = (pathname + (typeof window !== 'undefined' ? window.location.search : '')) === sub.path;
                                  return (
                                    <Link 
                                      key={sub.path}
                                      href={sub.path}
                                      prefetch={false}
                                      className={cn(
                                        "block py-1.5 text-xs font-medium transition-all",
                                        isStudentUser
                                          ? isSubActive ? "text-black font-bold" : "text-black"
                                          : isSubActive
                                            ? "text-blue-400 font-bold" 
                                            : "text-slate-500 hover:text-slate-300"
                                      )}
                                    >
                                      {sub.name}
                                    </Link>
                                  );
                                })}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}

                  {/* Botão de Sair do Sistema na barra de módulos */}
                  <div className={cn(isStudentUser ? "pt-1.5 mt-1.5 border-t border-slate-200" : "pt-2.5 mt-2 border-t border-white/5")}>
                    <button
                      onClick={handleLogout}
                      title={language === 'pt' ? 'Sair do Sistema' : 'Sign Out'}
                      className={cn(
                        "w-full flex items-center rounded-xl transition-all group relative overflow-hidden text-left cursor-pointer border active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900",
                        isStudentUser
                          ? "gap-2.5 px-2.5 py-1.5 min-h-[34px]"
                          : "gap-3 px-3 py-2.5 min-h-[44px]",
                        isStudentUser && !sidebarOpen && "justify-center px-2",
                        isStudentUser
                          ? "bg-white hover:bg-slate-100 text-black border-black font-bold mobile-only-neon-3d neon-tone-rose"
                          : "text-rose-400/90 hover:text-rose-200 hover:bg-rose-500/10 border-transparent hover:border-rose-500/20"
                      )}
                    >
                      {isStudentUser && <span aria-hidden="true" className="glossy-3d-sheen" />}
                      <LogOut size={isStudentUser ? 16 : 18} className={cn("shrink-0 group-hover:scale-110 group-hover:-translate-x-0.5 transition-transform", isStudentUser ? "text-black" : "text-rose-400")} />
                      <span className={cn(
                        "font-semibold tracking-wide transition-opacity whitespace-nowrap",
                        isStudentUser ? "text-[12px] text-black font-bold" : "text-sm",
                        !sidebarOpen && (isStudentUser ? "hidden" : "opacity-0 invisible w-0")
                      )}>
                        {language === 'pt' ? 'Sair do Sistema' : 'Sign Out'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </nav>
          </div>

          <div className={cn("border-t shrink-0 relative z-10", isStudentUser ? "px-3 py-2.5 pb-[80px] lg:pb-2.5 border-slate-200 bg-white" : "p-4 nautical-brass-rule bg-white/[0.02]")}>
            <div className={cn(
              "flex items-center",
              isStudentUser
                ? cn("gap-2.5 px-1", sidebarOpen ? "flex-row justify-start text-left" : "justify-center")
                : "px-2 gap-3"
            )}>
              {profile?.foto_url && profile?.role !== 'admin' ? (
                <div className={cn(
                  "overflow-hidden border shrink-0 relative transition-transform hover:scale-105",
                  isStudentUser
                    ? sidebarOpen
                      ? "w-11 h-11 rounded-xl shadow-xs"
                      : "w-9 h-9 rounded-xl"
                    : "w-9 h-9 rounded-xl",
                  isStudentUser ? "border-slate-300 bg-white" : "border-amber-400/35 shadow-lg shadow-black/20 bg-slate-800"
                )}>
                  <Image 
                    src={profile.foto_url} 
                    alt={profile.full_name || 'Usuário'} 
                    fill 
                    unoptimized
                    className="object-cover object-top" 
                    sizes={isStudentUser && sidebarOpen ? "44px" : "36px"}
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : (
                <div className={cn(
                  "flex items-center justify-center border shrink-0 transition-transform hover:scale-105",
                  isStudentUser && sidebarOpen ? "w-11 h-11 rounded-xl text-sm shadow-xs" : "w-9 h-9 rounded-xl text-xs",
                  isStudentUser
                    ? "bg-white border-black text-black font-bold"
                    : profile?.role === 'admin' 
                      ? "bg-gradient-to-br from-blue-900 to-slate-900 border-amber-400/50 text-amber-300 font-bold shadow-lg shadow-black/25" 
                      : "bg-slate-800 border-amber-400/25 text-white font-bold shadow-lg shadow-black/20"
                )}>
                  {profile?.role === 'admin' ? <ShieldCheck size={16} /> : userInitials}
                </div>
              )}
              <div className={cn(
                "overflow-hidden transition-opacity min-w-0 flex-1",
                !sidebarOpen && "opacity-0 w-0 invisible flex-none"
              )}>
                <p className={cn("text-xs font-bold truncate uppercase tracking-tight", isStudentUser ? "text-black" : "text-white")}>
                  {profile?.posto_graduacao || profile?.nome_guerra ? `${profile.posto_graduacao || ''} ${profile.nome_guerra || profile.full_name}`.trim() : (profile?.full_name || profile?.id.slice(0, 8))}
                </p>
                <p className={cn("text-[10px] truncate font-semibold uppercase tracking-wider", isStudentUser ? "text-black" : "text-amber-300/80")}>{roleName}</p>
              </div>
            </div>
            {sidebarOpen && (
              <div id="sidebar-footer-credit" className={cn(
                "border-t text-center font-medium leading-snug tracking-wide normal-case",
                isStudentUser ? "mt-2 pt-2 border-slate-200 text-black text-[8.5px]" : "mt-4 pt-3 border-amber-400/15 text-slate-300/80 text-[9px] leading-normal"
              )}>
                {!isStudentUser && <Radar size={10} className="inline-block mr-1 -mt-0.5 text-amber-400/90" />}
                Made by &ldquo;an old sailor radar operator&rdquo;
                {!isStudentUser && <Anchor size={10} className="inline-block ml-1 -mt-0.5 text-amber-400/90" />}
                <br />advisory mission of 2025.
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className={cn("flex-1 flex flex-col min-w-0 w-full max-w-full print:block print:w-full print:min-h-0 print:bg-white", isStudentUser && "bg-white text-black")}>
        <div className="print:hidden w-full max-w-full overflow-hidden">
          <EventMarquee />
        </div>
        <header className={cn(
          "min-h-14 lg:min-h-16 bg-white flex flex-wrap items-center justify-between gap-y-2 gap-x-3 px-2.5 sm:px-4 lg:px-6 xl:px-8 py-2 sticky top-0 z-40 print:hidden border-b w-full max-w-full",
          isStudentUser ? "border-slate-300 text-black" : "border-slate-200 nautical-header-trim"
        )}>
          <div className="flex items-center gap-1.5 sm:gap-2.5 flex-1 min-w-[155px] sm:min-w-[220px] max-w-full">
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button 
                onClick={() => setSidebarOpen(!sidebarOpen)}
                aria-label={sidebarOpen ? (language === 'pt' ? 'Fechar menu' : 'Close menu') : (language === 'pt' ? 'Abrir menu' : 'Open menu')}
                className={cn(
                  "p-1.5 sm:p-2 lg:p-1 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0",
                  isStudentUser ? "text-black" : "text-slate-500"
                )}
              >
                {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
              </button>

              <BackButton
                fallbackPath={prevPagePath}
                isStudentUser={isStudentUser}
                excludeLogin={true}
                className="rounded-lg px-2 sm:px-2.5 py-1.5 min-h-[34px] lg:min-h-0 whitespace-nowrap"
              />

              <div className={cn(
                "inline-flex items-center rounded-lg border overflow-hidden shrink-0 print:hidden divide-x",
                isStudentUser
                  ? "bg-white border-slate-300 divide-slate-300"
                  : "bg-slate-50 border-slate-200 divide-slate-200"
              )}>
                <Link
                  href={prevPagePath}
                  prefetch={false}
                  title={`${language === 'pt' ? 'Módulo anterior' : 'Previous module'}: ${prevModule.name}`}
                  aria-label={`${language === 'pt' ? 'Módulo anterior' : 'Previous module'}: ${prevModule.name}`}
                  className={cn(
                    "px-2 py-1.5 inline-flex items-center justify-center transition-colors",
                    isStudentUser
                      ? "text-black hover:bg-slate-100"
                      : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                  )}
                >
                  <ArrowLeft size={15} />
                </Link>
                <Link
                  href={nextPagePath}
                  prefetch={false}
                  title={`${language === 'pt' ? 'Próximo módulo' : 'Next module'}: ${nextModule.name}`}
                  aria-label={`${language === 'pt' ? 'Próximo módulo' : 'Next module'}: ${nextModule.name}`}
                  className={cn(
                    "px-2 py-1.5 inline-flex items-center justify-center transition-colors",
                    isStudentUser
                      ? "text-black hover:bg-slate-100"
                      : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                  )}
                >
                  <ArrowRight size={15} />
                </Link>
              </div>
            </div>
            
            <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
              {!isStudentUser && (
                <Compass size={16} className="hidden sm:inline-block text-amber-500 shrink-0" aria-hidden="true" />
              )}
              <h1 className={cn("text-sm sm:text-base xl:text-lg font-bold leading-tight truncate", isStudentUser ? "text-black" : "text-slate-900")}>
                {navItems.find(item => item.path === pathname)?.name || (isStudentUser && pathname === '/dashboard' ? (language === 'pt' ? 'Carteira Digital do Aluno' : 'Digital Student ID Card') : t.dashboard.title)}
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 max-w-full justify-end ml-auto">
            {isAdmin && (
              <button 
                type="button"
                onClick={() => setShowSimultaneousModal(true)}
                className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-xl border border-emerald-200/90 shadow-2xs transition-all cursor-pointer group active:scale-95 shrink-0"
                title={language === 'pt' ? 'Acessos Simultâneos Ativos (Clique para abrir o monitor em tempo real)' : 'Simultaneous Active Accesses (Click to open real-time monitor)'}
              >
                <div className="relative flex items-center justify-center">
                  <span className="animate-ping absolute inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600"></span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[11px] font-bold text-emerald-700 hidden 2xl:inline uppercase tracking-wider">
                    {language === 'pt' ? 'Simultâneos:' : 'Concurrent:'}
                  </span>
                  <span className="text-xs font-black font-mono bg-white px-1.5 py-0.2 rounded-md text-emerald-800 border border-emerald-200 shadow-2xs">
                    {onlineCount}
                  </span>
                </div>
              </button>
            )}
            <div className="hidden 2xl:flex items-center gap-2">
               <Suspense fallback={<div className="w-36 h-8 bg-slate-50 border border-slate-200 rounded-lg animate-pulse" />}>
                 <HeaderSearchBar />
               </Suspense>
            </div>
            <HeaderClock />
            {/* Calculadora flutuante global */}
            <button
              type="button"
              onClick={toggleCalculator}
              className={cn(
                "flex items-center gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer shadow-xs shrink-0",
                isStudentUser
                  ? isCalculatorOpen
                    ? "bg-white text-black border-2 border-black"
                    : "bg-white text-black border-slate-300 hover:bg-slate-100"
                  : isCalculatorOpen
                    ? "bg-blue-700 text-white border-blue-800 shadow-blue-500/20"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900"
              )}
              title={language === 'pt' ? 'Abrir Calculadora Flutuante (permanece aberta ao trocar de página ou janela)' : 'Open Floating Calculator'}
            >
              <Calculator size={14} className={cn("shrink-0", !isStudentUser && !isCalculatorOpen && "text-blue-600")} />
              <span className="hidden 2xl:inline">{language === 'pt' ? 'Calculadora' : 'Calculator'}</span>
            </button>
            {/* Assistente IA toggle on régua / header */}
            {!isStudentUser && (
              <button
                onClick={() => setShowAssistant(!showAssistant)}
                className={cn(
                  "flex items-center gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer shadow-xs shrink-0",
                  showAssistant 
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-indigo-500/20" 
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900"
                )}
                title={language === 'pt' ? 'Solicitar Assistente IA' : 'Request AI Assistant'}
              >
                <Sparkles size={14} className={cn("shrink-0", showAssistant ? "text-amber-300 animate-spin" : "text-indigo-500")} />
                <span className="hidden 2xl:inline">{language === 'pt' ? 'Assistente' : 'Assistant'}</span>
              </button>
            )}
            {/* Language toggle */}
            <div className={cn(
              "flex items-center gap-0.5 sm:gap-1 border p-0.5 rounded-lg shrink-0",
              isStudentUser ? "bg-white border-slate-300" : "bg-slate-50 border-slate-200 shadow-inner"
            )}>
              <button
                onClick={() => setLanguage('pt')}
                className={cn(
                  "px-1.5 sm:px-2 py-1 text-[9px] font-black rounded-md transition-all cursor-pointer",
                  isStudentUser
                    ? language === 'pt' ? "bg-white text-black border border-black" : "bg-white text-black"
                    : language === 'pt' ? "bg-white text-blue-600 shadow-xs" : "text-slate-400 hover:text-slate-600"
                )}
              >
                PT
              </button>
              <button
                onClick={() => setLanguage('en')}
                className={cn(
                  "px-1.5 sm:px-2 py-1 text-[9px] font-black rounded-md transition-all cursor-pointer",
                  isStudentUser
                    ? language === 'en' ? "bg-white text-black border border-black" : "bg-white text-black"
                    : language === 'en' ? "bg-white text-blue-600 shadow-xs" : "text-slate-400 hover:text-slate-600"
                )}
              >
                EN
              </button>
            </div>

            {/* Indicação exclusiva do tipo de usuário na barra superior */}
            {roleName && (
              <div className={cn(
                "inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg border shrink-0 shadow-2xs",
                isStudentUser
                  ? "bg-white border-black text-black"
                  : profile?.role === 'admin'
                    ? "bg-blue-50 border-blue-200 text-blue-700"
                    : profile?.role === 'instrutor'
                      ? "bg-purple-50 border-purple-200 text-purple-700"
                      : profile?.role === 'acompanhante'
                        ? "bg-teal-50 border-teal-200 text-teal-800"
                        : "bg-indigo-50 border-indigo-200 text-indigo-700"
              )}>
                {profile?.role === 'admin' ? (
                  <ShieldCheck size={14} className="shrink-0" />
                ) : (
                  <User size={14} className="shrink-0" />
                )}
                <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider whitespace-nowrap">
                  {roleName}
                </span>
              </div>
            )}
          </div>
        </header>

        <main className={cn(
          "flex-1 w-full max-w-full min-w-0 p-3 sm:p-4 lg:p-6 xl:p-8 overflow-y-auto overflow-x-clip pb-24 lg:pb-8 print:p-0 print:m-0 print:overflow-visible print:block print:h-auto print:min-h-0",
          isStudentUser && "bg-white text-black"
        )}>
          {pageLoadFailed ? (
            <PageReloadPrompt
              isStudentUser={isStudentUser}
              onRetry={() => {
                setPageLoadFailed(false);
                router.refresh();
              }}
            />
          ) : (
            <div
              key={pathname}
              ref={contentWrapperRef}
              className="w-full max-w-full min-w-0"
            >
              {children}
            </div>
          )}

          {/* Barra de Transição entre Módulos no rodapé de todas as páginas */}
          <div className={cn(
            "mt-8 pt-4 border-t flex flex-wrap items-center justify-between gap-3 print:hidden",
            isStudentUser ? "border-slate-300" : "border-slate-200"
          )}>
            <div className="flex flex-wrap items-center gap-2.5">
              <BackButton
                fallbackPath={prevPagePath}
                isStudentUser={isStudentUser}
                excludeLogin={true}
                showLabelAlways={true}
                label={language === 'pt' ? 'Última página' : 'Last page'}
                className="rounded-lg px-3 py-1.5"
              />
              <Link
                href={prevPagePath}
                prefetch={false}
                title={`${language === 'pt' ? 'Módulo anterior' : 'Previous module'}: ${prevModule.name}`}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-all active:scale-95",
                  isStudentUser
                    ? "bg-white text-black border-slate-300 hover:border-black hover:bg-slate-100"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900 shadow-2xs"
                )}
              >
                <ArrowLeft size={15} className="shrink-0" />
                <span className="truncate max-w-[160px] sm:max-w-[220px]">
                  {prevModule.name}
                </span>
              </Link>
            </div>

            {!isStudentUser && (
              <Anchor size={14} className="hidden sm:inline-block text-amber-500/75 mx-auto shrink-0" aria-hidden="true" />
            )}

            <Link
              href={nextPagePath}
              prefetch={false}
              title={`${language === 'pt' ? 'Próximo módulo' : 'Next module'}: ${nextModule.name}`}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-all active:scale-95",
                isStudentUser
                  ? "bg-white text-black border-slate-300 hover:border-black hover:bg-slate-100 ml-auto"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900 shadow-2xs ml-auto sm:ml-0"
              )}
            >
              <span className="truncate max-w-[160px] sm:max-w-[220px]">
                {nextModule.name}
              </span>
              <ArrowRight size={15} className="shrink-0" />
            </Link>
          </div>
        </main>
        {showAssistant && (
          <FormGuidanceAssistant isOpen={showAssistant} onClose={() => setShowAssistant(false)} />
        )}
        {suggestionsOpen && (
          <SuggestionsModal isOpen={suggestionsOpen} onClose={() => setSuggestionsOpen(false)} />
        )}
      </div>

      {/* Bottom Nav: Barra Inferior limpa para dispositivos móveis */}
      <nav 
        className={cn(
          "mobile-bottom-nav-bar fixed bottom-0 z-50 h-[72px] print:hidden border-t px-1 py-1.5 flex items-center justify-between gap-0.5 transition-all duration-300 bg-white text-slate-900 border-slate-300 shadow-[0_-4px_20px_rgba(0,0,0,0.08)]",
          isStudentUser 
            ? cn("overflow-x-auto overflow-y-hidden text-black", sidebarOpen ? "left-0 lg:left-64 right-0" : "left-0 lg:left-20 right-0") 
            : "overflow-x-hidden lg:hidden left-0 right-0"
        )}
      >
        {navItems.filter(item => {
          if (isStudentUser) {
            return ['/dashboard', '/boletim', '/horario', '/calendario', '/avaliacao', '/bloco-de-notas', '/pensamento-do-dia'].includes(item.path);
          }
          if (isAcompanhanteUser) {
            return ['/dashboard', '/frequencia', '/horario', '/calendario'].includes(item.path);
          }
          return ['/dashboard', '/cursos', '/turmas', '/frequencia', '/horario', '/calendario', ...(isAdmin ? ['/configuracoes'] : [])].includes(item.path);
        }).map((item, idx) => {
          const isActive = pathname === item.path;
          const isSettings = item.path === '/configuracoes';
          const needsPasswordChange = isSettings && profile && !profile.has_changed_password;

          const label = item.path === '/dashboard'
            ? (language === 'pt' ? 'INÍCIO' : 'HOME')
            : item.path === '/calendario' 
            ? (language === 'pt' ? 'AGENDA' : 'CALENDAR') 
            : item.path === '/frequencia'
              ? (language === 'pt' ? 'FREQ.' : 'ATTEND.')
              : item.path === '/avaliacao'
                ? (language === 'pt' ? 'QUESTIONÁRIO' : 'SURVEY')
                : item.path === '/boletim'
                  ? (language === 'pt' ? 'BOLETIM' : 'GRADES')
                  : item.path === '/horario'
                    ? (language === 'pt' ? 'AULAS' : 'SCHEDULE')
                    : item.path === '/bloco-de-notas'
                      ? (language === 'pt' ? 'NOTAS' : 'NOTES')
                      : item.path === '/pensamento-do-dia'
                        ? (language === 'pt' ? 'REFLEXÃO' : 'THOUGHT')
                        : item.path === '/configuracoes'
                          ? (language === 'pt' ? 'CONTA' : 'ACCOUNT')
                          : item.path === '/manual'
                            ? (language === 'pt' ? 'MANUAL' : 'MANUAL')
                            : item.name.split(' ')[0];
          
          return (
            <Link 
              key={`mobile-nav-${item.path}-${idx}`} 
              href={item.path}
              prefetch={false}
              title={item.name}
              className={cn(
                "flex flex-col items-center justify-center gap-1 p-0.5 rounded-xl transition-all min-h-[48px] flex-1 relative group focus-visible:outline-none",
                isStudentUser ? "min-w-[44px] sm:min-w-0" : "min-w-0"
              )}
            >
              <div className={cn(
                "mobile-bottom-nav-icon w-8 h-8 sm:w-10 sm:h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors mobile-only-neon-3d",
                MOBILE_NAV_COLORS[item.path] || 'neon-tone-blue',
                isActive && "neon-3d-btn-active",
                isStudentUser
                  ? isActive
                    ? "student-solid-btn border-2 border-black"
                    : "bg-white text-black border border-slate-300"
                  : isActive
                    ? "bg-blue-600 text-white border border-blue-700 shadow-xs"
                    : "bg-slate-100 text-slate-700 border border-slate-200",
                !isStudentUser && needsPasswordChange && "ring-2 ring-amber-400"
              )}>
                <span aria-hidden="true" className="glossy-3d-sheen" />
                <item.icon size={16} className={cn(
                  isStudentUser
                    ? isActive ? "text-white" : "text-black"
                    : isActive ? "text-white" : "text-slate-700"
                )} />
              </div>
              <span className={cn(
                "uppercase text-center w-full transition-colors leading-none",
                item.path === '/avaliacao'
                  ? "text-[6px] sm:text-[7.5px] tracking-[-0.04em] sm:tracking-normal whitespace-nowrap"
                  : "text-[7px] sm:text-[8px] tracking-tight sm:tracking-wider truncate",
                isStudentUser
                  ? isActive ? "text-black font-black" : "text-black font-bold"
                  : isActive ? "text-blue-700 font-black" : "text-slate-600 font-bold",
                !isStudentUser && needsPasswordChange && "text-amber-600 font-bold"
              )}>
                {label}
              </span>
              {isActive && (
                <motion.div 
                  layoutId="bottom-nav-indicator"
                  className={cn("absolute -bottom-1 w-6 sm:w-7 h-1 rounded-t-full", isStudentUser ? "bg-black" : "bg-blue-600")}
                />
              )}
              {needsPasswordChange && (
                <span className={cn("absolute top-0.5 right-1 sm:right-2 flex h-2 w-2 rounded-full", isStudentUser ? "bg-black" : "bg-amber-500 animate-ping")} />
              )}
            </Link>
          );
        })}

        {/* Botão de Sair do Sistema para o Aluno na barra inferior */}
        {isStudentUser && (
          <button
            onClick={handleLogout}
            title={language === 'pt' ? 'Sair do Sistema' : 'Sign Out'}
            className="flex flex-col items-center justify-center gap-1 p-0.5 rounded-xl transition-all min-w-[44px] sm:min-w-0 min-h-[48px] flex-1 relative group cursor-pointer text-black focus-visible:outline-none"
          >
            <div className="mobile-bottom-nav-icon w-8 h-8 sm:w-10 sm:h-9 rounded-xl flex items-center justify-center shrink-0 bg-white text-black border border-slate-300 mobile-only-neon-3d neon-tone-rose">
              <span aria-hidden="true" className="glossy-3d-sheen" />
              <LogOut size={16} className="text-black" />
            </div>
            <span className="text-[7px] sm:text-[8px] uppercase tracking-tight sm:tracking-wider truncate w-full text-center font-bold text-black leading-none">
              {language === 'pt' ? 'SAIR' : 'EXIT'}
            </span>
          </button>
        )}

        <button
          onClick={() => setSidebarOpen(prev => !prev)}
          aria-label={t.common.menu || 'Menu'}
          aria-expanded={sidebarOpen}
          className={cn(
            "flex flex-col items-center justify-center gap-1 p-0.5 rounded-xl transition-all min-h-[48px] flex-1 relative group cursor-pointer focus-visible:outline-none",
            isStudentUser ? "min-w-[44px] sm:min-w-0" : "min-w-0"
          )}
        >
          <div className={cn(
            "mobile-bottom-nav-icon w-8 h-8 sm:w-10 sm:h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors mobile-only-neon-3d",
            MENU_BUTTON_COLOR,
            sidebarOpen && "neon-3d-btn-active",
            isStudentUser
              ? sidebarOpen
                ? "student-solid-btn border-2 border-black"
                : "bg-white text-black border border-slate-300"
              : sidebarOpen
                ? "bg-blue-600 text-white border border-blue-700 shadow-xs"
                : "bg-slate-100 text-slate-700 border border-slate-200"
          )}>
            <span aria-hidden="true" className="glossy-3d-sheen" />
            {sidebarOpen ? (
              <X size={16} className={cn(isStudentUser ? (sidebarOpen ? "text-white" : "text-black") : (sidebarOpen ? "text-white" : "text-slate-700"))} />
            ) : (
              <Menu size={16} className={cn(isStudentUser ? "text-black" : "text-slate-700")} />
            )}
          </div>
          <span className={cn(
            "text-[7px] sm:text-[8px] uppercase tracking-tight sm:tracking-wider truncate w-full text-center transition-colors leading-none",
            isStudentUser
              ? sidebarOpen ? "text-black font-black" : "text-black font-bold"
              : sidebarOpen ? "text-blue-700 font-black" : "text-slate-600 font-bold"
          )}>
            {t.common.menu || 'Menu'}
          </span>
          {sidebarOpen && (
            <motion.div 
              layoutId="bottom-nav-indicator"
              className={cn("absolute -bottom-1 w-6 sm:w-7 h-1 rounded-t-full", isStudentUser ? "bg-black" : "bg-blue-600")}
            />
          )}
        </button>
      </nav>

      {isAdmin && showSimultaneousModal && (
        <SimultaneousAccessModal
          isOpen={showSimultaneousModal}
          onClose={() => setShowSimultaneousModal(false)}
          data={simultaneousData}
          isLoading={loadingSimultaneous}
          onRefresh={fetchOnlineUsers}
        />
      )}
    </div>
  );
}

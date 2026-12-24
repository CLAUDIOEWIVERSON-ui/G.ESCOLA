'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Anchor,
  Award,
  BookMarked,
  BookOpen,
  Calculator,
  Calendar,
  CalendarDays,
  ChevronDown,
  Clock,
  Compass,
  ExternalLink,
  FileCheck,
  FileText,
  Globe2,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  Library,
  Link2,
  Printer,
  Quote,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  StickyNote,
  UserCheck,
  Users,
  Eye,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n/LanguageContext';

type RoleFilter = 'all' | 'admin' | 'instrutor' | 'acompanhante' | 'aluno' | 'convidado';

interface ManualModule {
  id: string;
  path: string;
  name: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  roles: Exclude<RoleFilter, 'all'>[];
  summary: string;
  bullets: string[];
}

export default function ManualGuiaPage() {
  const { language } = useI18n();
  const isPt = language === 'pt';

  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const roles = useMemo(
    () => [
      {
        id: 'admin' as const,
        label: isPt ? 'Administrador' : 'Administrator',
        desc: isPt
          ? 'Acesso total, usuários, configurações e monitor simultâneo.'
          : 'Full access, users, settings, and live session monitor.',
        icon: ShieldCheck,
      },
      {
        id: 'instrutor' as const,
        label: isPt ? 'Instrutor' : 'Instructor',
        desc: isPt
          ? 'Turmas, boletim, frequência, horários, avaliações e certificados.'
          : 'Classes, grades, attendance, schedules, surveys, and certificates.',
        icon: UserCheck,
      },
      {
        id: 'acompanhante' as const,
        label: isPt ? 'Monitor de Turma' : 'Class Monitor',
        desc: isPt
          ? 'Painel da turma, frequência, horários e agenda.'
          : 'Class hub, attendance, schedules, and calendar.',
        icon: Users,
      },
      {
        id: 'aluno' as const,
        label: isPt ? 'Aluno' : 'Student',
        desc: isPt
          ? 'Carteira digital, boletim, aulas, agenda, questionário e notas.'
          : 'Digital ID, grades, classes, calendar, survey, and notes.',
        icon: GraduationCap,
      },
      {
        id: 'convidado' as const,
        label: isPt ? 'Convidado' : 'Guest',
        desc: isPt
          ? 'Consulta em leitura aos módulos liberados.'
          : 'Read-only view of permitted modules.',
        icon: Eye,
      },
    ],
    [isPt]
  );

  const roleLabels = useMemo<Record<Exclude<RoleFilter, 'all'>, string>>(
    () => ({
      admin: isPt ? 'Admin' : 'Admin',
      instrutor: isPt ? 'Instrutor' : 'Instructor',
      acompanhante: isPt ? 'Monitor' : 'Monitor',
      aluno: isPt ? 'Aluno' : 'Student',
      convidado: isPt ? 'Convidado' : 'Guest',
    }),
    [isPt]
  );

  const modules = useMemo<ManualModule[]>(
    () => [
      {
        id: 'dashboard',
        path: '/dashboard',
        name: isPt ? 'Início' : 'Dashboard',
        icon: LayoutDashboard,
        roles: ['admin', 'instrutor', 'acompanhante', 'aluno', 'convidado'],
        summary: isPt
          ? 'Resumo diário com indicadores, atalhos e widgets ao vivo.'
          : 'Daily overview with key counts, shortcuts, and live widgets.',
        bullets: isPt
          ? [
              'Contagem de turmas por categoria e lista de alunos no exterior.',
              'Cotação do dólar (Wise) com variação 24h, comentário curto e conversor.',
              'Feriados (STP e Brasil), Pensamento do Dia e últimos 10 acessos.',
            ]
          : [
              'Class counts by category and students abroad list.',
              'Live Wise USD rates with 24h change, brief note, and converter.',
              'STP & Brazil holidays, Thought of the Day, and last 10 accesses.',
            ],
      },
      {
        id: 'cursos',
        path: '/cursos',
        name: isPt ? 'Cursos' : 'Courses',
        icon: BookOpen,
        roles: ['admin', 'instrutor', 'convidado'],
        summary: isPt
          ? 'Cadastro base de cursos, modalidades e disciplinas.'
          : 'Base catalog of courses, modalities, and subjects.',
        bullets: isPt
          ? [
              'Criar e editar cursos com sigla, carga horária e disciplinas.',
              'Organizar as matérias que serão usadas pelas turmas.',
            ]
          : [
              'Create and edit courses with acronym, duration, and subjects.',
              'Keep subject lists ready for class cohorts.',
            ],
      },
      {
        id: 'turmas',
        path: '/turmas',
        name: isPt ? 'Turmas' : 'Classes',
        icon: Library,
        roles: ['admin', 'instrutor', 'convidado'],
        summary: isPt
          ? 'Gestão de turmas, matrículas, QR Codes e fichas cadastrais.'
          : 'Class management, enrollments, QR codes, and student forms.',
        bullets: isPt
          ? [
              'Filtrar por grupo (MAN/GAT), status e pesquisar alunos.',
              'Matricular individualmente ou em lote, gerenciar fotos e liberar questionários.',
              'Imprimir ou salvar fichas A4 preenchidas ou em branco.',
            ]
          : [
              'Filter by group (MAN/GAT), status, and search students.',
              'Enroll singly or in bulk, manage photos, and unlock surveys.',
              'Print or save pre-filled or blank A4 registration forms.',
            ],
      },
      {
        id: 'boletim',
        path: '/boletim',
        name: isPt ? 'Boletim' : 'Report Card',
        icon: FileText,
        roles: ['admin', 'instrutor', 'aluno', 'convidado'],
        summary: isPt
          ? 'Notas, médias automáticas e impressão de boletim e ata.'
          : 'Grades, automatic averages, and printable report cards.',
        bullets: isPt
          ? [
              'Lançar notas e recuperação com cálculo imediato da média e situação.',
              'Gerar boletim individual e ata final da turma em A4/PDF.',
            ]
          : [
              'Enter grades and recovery scores with instant averages and status.',
              'Export individual report cards and final minutes in A4/PDF.',
            ],
      },
      {
        id: 'horario',
        path: '/horario',
        name: isPt ? 'Detalhe Semanal de Aulas' : 'Weekly Class Details',
        icon: Calendar,
        roles: ['admin', 'instrutor', 'acompanhante', 'aluno', 'convidado'],
        summary: isPt
          ? 'Grade semanal de aulas por turno, turma e instrutor.'
          : 'Weekly class timetable by shift, class, and instructor.',
        bullets: isPt
          ? [
              'Montar aulas evitando choque de horário de instrutor.',
              'Consultar e imprimir a grade semanal limpa.',
            ]
          : [
              'Schedule classes with instructor conflict alerts.',
              'View and print a clean weekly timetable.',
            ],
      },
      {
        id: 'frequencia',
        path: '/frequencia',
        name: isPt ? 'Frequência' : 'Attendance',
        icon: CalendarDays,
        roles: ['admin', 'instrutor', 'acompanhante', 'convidado'],
        summary: isPt
          ? 'Registro diário de presenças, faltas e percentual por aluno.'
          : 'Daily presence tracking, absences, and attendance percentages.',
        bullets: isPt
          ? [
              'Marcar presença ou falta rapidamente por turma e data.',
              'Acompanhar o mapa de presença e imprimir relatório.',
            ]
          : [
              'Mark present or absent quickly by class and date.',
              'Review attendance maps and print reports.',
            ],
      },
      {
        id: 'calendario',
        path: '/calendario',
        name: isPt ? 'Agenda Administrativa' : 'Administrative Calendar',
        icon: CalendarDays,
        roles: ['admin', 'instrutor', 'acompanhante', 'aluno', 'convidado'],
        summary: isPt
          ? 'Eventos, rotinas e avisos exibidos no letreiro superior.'
          : 'Events, routines, and notices shown in the top ticker.',
        bullets: isPt
          ? [
              'Definir periodicidade, órgão emissor e quem visualiza cada evento.',
              'Versão impressa/PDF simplificada: Nº, Periodicidade, Evento e Órgão.',
            ]
          : [
              'Set recurrence, issuing office, and audience visibility.',
              'Simplified print/PDF table: No., Frequency, Event, and Office.',
            ],
      },
      {
        id: 'certificados',
        path: '/certificados',
        name: isPt ? 'Certificados' : 'Certificates',
        icon: Award,
        roles: ['admin', 'instrutor', 'convidado'],
        summary: isPt
          ? 'Criação, biblioteca de modelos e exportação de certificados.'
          : 'Certificate builder, template library, and PDF export.',
        bullets: isPt
          ? [
              'Carregar ou salvar modelos em retrato ou paisagem.',
              'Ajustar textos e gerar PDF pronto para impressão.',
            ]
          : [
              'Load or save portrait or landscape templates.',
              'Edit fields and export print-ready PDFs.',
            ],
      },
      {
        id: 'relatorio-avaliacao',
        path: '/relatorio-avaliacao',
        name: isPt ? 'Análise de Avaliações' : 'Survey Analysis',
        icon: FileCheck,
        roles: ['admin', 'instrutor', 'convidado'],
        summary: isPt
          ? 'Consolidação das respostas dos questionários de final de curso.'
          : 'Aggregated results of end-of-course evaluation surveys.',
        bullets: isPt
          ? [
              'Visualizar médias, gráficos e comentários por turma.',
              'Imprimir ou salvar relatório consolidado em PDF.',
            ]
          : [
              'Inspect scores, charts, and comments per class.',
              'Print or save consolidated PDF reports.',
            ],
      },
      {
        id: 'avaliacao',
        path: '/avaliacao',
        name: isPt ? 'Questionário de Final de Curso' : 'End-of-Course Survey',
        icon: FileCheck,
        roles: ['aluno', 'admin'],
        summary: isPt
          ? 'Avaliação preenchida pelo aluno quando liberada pela coordenação.'
          : 'Feedback survey completed by students once unlocked.',
        bullets: isPt
          ? [
              'Envio rápido pelo celular ou computador.',
              'Permite imprimir modelo em branco distribuído em folha A4.',
            ]
          : [
              'Quick submission on mobile or desktop.',
              'Supports printing a blank A4 form for manual completion.',
            ],
      },
      {
        id: 'bloco-de-notas',
        path: '/bloco-de-notas',
        name: isPt ? 'Bloco de Notas' : 'Notepad',
        icon: StickyNote,
        roles: ['aluno'],
        summary: isPt
          ? 'Espaço pessoal do aluno para anotações rápidas de estudo.'
          : 'Personal student space for quick study notes.',
        bullets: isPt
          ? ['Criar, editar e organizar lembretes das aulas.']
          : ['Create, edit, and organize class reminders.'],
      },
      {
        id: 'pensamento-do-dia',
        path: '/pensamento-do-dia',
        name: isPt ? 'Pensamento do Dia' : 'Thought of the Day',
        icon: Quote,
        roles: ['admin', 'instrutor', 'acompanhante', 'aluno', 'convidado'],
        summary: isPt
          ? 'Mensagem diária de reflexão exibida no início e no letreiro.'
          : 'Daily reflection displayed on the dashboard and ticker.',
        bullets: isPt
          ? ['Copiar texto completo ou ouvir a leitura em áudio.']
          : ['Copy full quote or listen with audio playback.'],
      },
      {
        id: 'feriados',
        path: '/feriados',
        name: isPt ? 'Feriados (STP e Brasil)' : 'Holidays (STP & Brazil)',
        icon: Globe2,
        roles: ['admin', 'instrutor', 'acompanhante', 'convidado'],
        summary: isPt
          ? 'Lista completa de feriados oficiais dos dois países.'
          : 'Full list of official holidays for both countries.',
        bullets: isPt
          ? ['Filtrar por país (Todos, STP ou Brasil) e consultar datas do ano.']
          : ['Filter by country (All, STP, or Brazil) and browse annual dates.'],
      },
      {
        id: 'usuarios',
        path: '/usuarios',
        name: isPt ? 'Usuários' : 'Users',
        icon: Users,
        roles: ['admin', 'convidado'],
        summary: isPt
          ? 'Controle de contas e permissões de acesso.'
          : 'Account management and role permissions.',
        bullets: isPt
          ? [
              'Criar e editar perfis: Admin, Instrutor, Monitor, Aluno ou Convidado.',
              'Ativar, bloquear ou redefinir credenciais de acesso.',
            ]
          : [
              'Create and edit roles: Admin, Instructor, Monitor, Student, or Guest.',
              'Enable, block, or reset access credentials.',
            ],
      },
      {
        id: 'links',
        path: '/links',
        name: isPt ? 'Links Úteis' : 'Useful Links',
        icon: Link2,
        roles: ['admin', 'instrutor', 'convidado'],
        summary: isPt
          ? 'Atalhos organizados para portais e documentos externos.'
          : 'Organized shortcuts to external portals and documents.',
        bullets: isPt
          ? ['Abrir rapidamente sites e referências usados no curso.']
          : ['Open frequently used portals and course references.'],
      },
      {
        id: 'configuracoes',
        path: '/configuracoes',
        name: isPt ? 'Configurações' : 'Settings',
        icon: Settings,
        roles: ['admin'],
        summary: isPt
          ? 'Parâmetros gerais do sistema e segurança da conta.'
          : 'System parameters and account security.',
        bullets: isPt
          ? [
              'Ajustar médias de aprovação e dados institucionais.',
              'Atualizar senha quando houver o aviso "Atenção".',
            ]
          : [
              'Set passing grade thresholds and institutional details.',
              'Change your password when the "Attention" alert appears.',
            ],
      },
    ],
    [isPt]
  );

  const quickTools = useMemo(
    () => [
      {
        icon: Clock,
        title: isPt ? 'Relógio e Letreiro' : 'Clock & Ticker',
        text: isPt
          ? 'Data, hora ao vivo e avisos próximos no topo da tela.'
          : 'Live date, clock, and upcoming notices at the top bar.',
      },
      {
        icon: Calculator,
        title: isPt ? 'Calculadora Flutuante' : 'Floating Calculator',
        text: isPt
          ? 'Abre pelo botão do topo e continua aberta ao mudar de módulo.'
          : 'Toggle from the header; stays open as you switch pages.',
      },
      {
        icon: Sparkles,
        title: isPt ? 'Assistente' : 'Assistant',
        text: isPt
          ? 'Ajuda rápida na barra superior para tirar dúvidas de preenchimento.'
          : 'Quick header guide for form completion questions.',
      },
      {
        icon: Compass,
        title: isPt ? 'Navegação e Idioma' : 'Navigation & Language',
        text: isPt
          ? 'Alterne PT/EN no topo e use as setas para avançar entre módulos.'
          : 'Switch PT/EN at the top and use arrows to move between modules.',
      },
    ],
    [isPt]
  );

  const faqs = useMemo(
    () => [
      {
        q: isPt
          ? 'Como aluno ou monitor faz login?'
          : 'How do students or monitors sign in?',
        a: isPt
          ? 'Na tela de login, selecione a aba de código e use o QR Code fornecido pela administração ou digite o código individual (STU-... ou MON-...).'
          : 'On the login screen, open the code tab and scan the QR code provided by administration or type the individual code (STU-... or MON-...).',
      },
      {
        q: isPt
          ? 'Como imprimir ou salvar documentos em PDF?'
          : 'How do I print or save PDF documents?',
        a: isPt
          ? 'Use o botão Imprimir ou Salvar PDF dentro de cada módulo (Fichas, Boletim, Agenda, Questionário ou Certificados). Os formulários já são distribuídos automaticamente em folha A4.'
          : 'Use the Print or Save PDF button inside each module (Forms, Report Cards, Calendar, Survey, or Certificates). Layouts automatically fit A4 paper.',
      },
      {
        q: isPt
          ? 'Como liberar o questionário de final de curso para uma turma?'
          : 'How do I unlock the end-of-course survey for a class?',
        a: isPt
          ? 'No módulo Turmas, abra a turma desejada e ative a opção de liberação de formulários. O aviso aparecerá automaticamente no letreiro superior.'
          : 'In Classes, open the cohort and enable the survey release toggle. A notice appears automatically in the top ticker.',
      },
      {
        q: isPt
          ? 'De onde vêm as informações da Cotação do Dólar?'
          : 'Where does the US Dollar exchange rate data come from?',
        a: isPt
          ? 'Os valores de Real, Euro e Dobra são consultados ao vivo pela Wise, junto com a variação das últimas 24h e um comentário curto explicando a alta, queda ou estabilidade.'
          : 'Real, Euro, and Dobra rates load live from Wise with 24h change and a short note explaining any rise, drop, or stability.',
      },
      {
        q: isPt
          ? 'Por que alguns módulos não aparecem no meu menu?'
          : 'Why are some modules missing from my menu?',
        a: isPt
          ? 'O menu mostra apenas os módulos liberados para o seu perfil (Admin, Instrutor, Monitor, Aluno ou Convidado). Caso precise de acesso, procure o administrador.'
          : 'The menu only shows modules permitted for your role (Admin, Instructor, Monitor, Student, or Guest). Contact an administrator for extra access.',
      },
      {
        q: isPt
          ? 'Quando aparece o alerta "Atenção" em Configurações?'
          : 'Why does the "Attention" badge appear on Settings?',
        a: isPt
          ? 'Ele indica que a senha inicial ainda não foi alterada. Abra Configurações e defina uma nova senha para remover o alerta.'
          : 'It means the default password has not been changed yet. Open Settings and update your password to clear it.',
      },
    ],
    [isPt]
  );

  const normalizedQuery = searchTerm.trim().toLowerCase();

  const filteredModules = useMemo(() => {
    return modules.filter((mod) => {
      if (roleFilter !== 'all' && !mod.roles.includes(roleFilter)) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        mod.name.toLowerCase().includes(normalizedQuery) ||
        mod.summary.toLowerCase().includes(normalizedQuery) ||
        mod.bullets.some((b) => b.toLowerCase().includes(normalizedQuery))
      );
    });
  }, [modules, roleFilter, normalizedQuery]);

  const filteredFaqs = useMemo(() => {
    if (!normalizedQuery) return faqs;
    return faqs.filter(
      (item) =>
        item.q.toLowerCase().includes(normalizedQuery) ||
        item.a.toLowerCase().includes(normalizedQuery)
    );
  }, [faqs, normalizedQuery]);

  return (
    <div className="w-full max-w-6xl mx-auto space-y-6 pb-8 print:space-y-4 print:pb-0">
      {/* Cabeçalho simples */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs print:shadow-none print:border-slate-300">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-blue-700 text-white flex items-center justify-center shrink-0 border border-amber-400/40">
              <BookMarked size={22} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-600">
                <Anchor size={11} className="shrink-0" aria-hidden="true" />
                <span>{isPt ? 'Guia Rápido Oficial' : 'Quick Official Guide'}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight leading-tight">
                {isPt ? 'Manual do Sistema' : 'System Manual'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                {isPt
                  ? 'Resumo direto de todas as funcionalidades atuais, separado por perfil e módulo.'
                  : 'Direct summary of every current feature, organized by role and module.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold transition-colors shrink-0 cursor-pointer print:hidden"
          >
            <Printer size={15} />
            <span>{isPt ? 'Imprimir / PDF' : 'Print / PDF'}</span>
          </button>
        </div>

        {/* Busca rápida */}
        <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 print:hidden">
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                isPt
                  ? 'Buscar módulo, recurso ou dúvida (ex.: QR Code, PDF, dólar, notas)...'
                  : 'Search module, feature, or question (e.g., QR code, PDF, USD, grades)...'
              }
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {(searchTerm || roleFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setRoleFilter('all');
              }}
              className="px-3 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl cursor-pointer whitespace-nowrap"
            >
              {isPt ? 'Limpar filtro' : 'Clear filter'}
            </button>
          )}
        </div>
      </section>

      {/* Perfis de acesso (também filtram os módulos) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="text-xs font-black uppercase tracking-widest text-slate-700 flex items-center gap-1.5">
            <Compass size={14} className="text-amber-500 shrink-0" aria-hidden="true" />
            <span>{isPt ? '1. Perfis de Acesso' : '1. Access Roles'}</span>
          </h2>
          <span className="text-[11px] text-slate-500 print:hidden">
            {isPt ? 'Clique para filtrar os módulos' : 'Click to filter modules'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {roles.map((role) => {
            const Icon = role.icon;
            const active = roleFilter === role.id;
            return (
              <button
                key={role.id}
                type="button"
                onClick={() =>
                  setRoleFilter((prev) => (prev === role.id ? 'all' : role.id))
                }
                aria-pressed={active}
                className={cn(
                  'text-left p-3.5 rounded-xl border transition-all cursor-pointer print:border-slate-300 print:bg-white',
                  active
                    ? 'bg-blue-700 text-white border-blue-800 shadow-sm'
                    : 'bg-white text-slate-900 border-slate-200 hover:border-blue-400 hover:bg-slate-50'
                )}
              >
                <div className="flex items-center gap-2 mb-1">
                  <Icon
                    size={15}
                    className={cn(
                      'shrink-0',
                      active ? 'text-amber-300' : 'text-blue-700'
                    )}
                  />
                  <span
                    className={cn(
                      'text-xs font-black tracking-tight',
                      active ? 'text-white' : 'text-slate-900'
                    )}
                  >
                    {role.label}
                  </span>
                </div>
                <p
                  className={cn(
                    'text-[11px] leading-snug',
                    active ? 'text-blue-100' : 'text-slate-600'
                  )}
                >
                  {role.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Módulos atuais */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="text-xs font-black uppercase tracking-widest text-slate-700 flex items-center gap-1.5">
            <Anchor size={14} className="text-amber-500 shrink-0" aria-hidden="true" />
            <span>
              {isPt ? '2. Módulos do Sistema' : '2. System Modules'} ({filteredModules.length})
            </span>
          </h2>
          {roleFilter !== 'all' && (
            <span className="text-[11px] font-semibold text-blue-700 print:hidden">
              {isPt ? 'Mostrando:' : 'Showing:'} {roleLabels[roleFilter]}
            </span>
          )}
        </div>

        {filteredModules.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
            {isPt
              ? 'Nenhum módulo encontrado para essa busca.'
              : 'No modules match this search.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 print:grid-cols-2 print:gap-2.5">
            {filteredModules.map((mod) => {
              const Icon = mod.icon;
              return (
                <article
                  key={mod.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-2.5 hover:border-blue-300 transition-colors break-inside-avoid print:p-3 print:border-slate-300"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-blue-700 flex items-center justify-center shrink-0">
                        <Icon size={16} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 leading-tight truncate">
                          {mod.name}
                        </h3>
                        <p className="text-[10px] font-semibold text-slate-500 truncate">
                          {mod.roles.map((r) => roleLabels[r]).join(' · ')}
                        </p>
                      </div>
                    </div>

                    <Link
                      href={mod.path}
                      prefetch={false}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg shrink-0 transition-colors print:hidden"
                    >
                      <span>{isPt ? 'Abrir' : 'Open'}</span>
                      <ExternalLink size={11} />
                    </Link>
                  </div>

                  <p className="text-xs text-slate-700 leading-snug">
                    {mod.summary}
                  </p>

                  <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4 leading-snug">
                    {mod.bullets.map((line, idx) => (
                      <li key={idx}>{line}</li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Recursos rápidos da barra superior */}
      <section className="space-y-2.5 break-inside-avoid">
        <h2 className="text-xs font-black uppercase tracking-widest text-slate-700 flex items-center gap-1.5 px-1">
          <Sparkles size={14} className="text-amber-500 shrink-0" aria-hidden="true" />
          <span>{isPt ? '3. Barra Superior e Atalhos' : '3. Top Bar & Shortcuts'}</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {quickTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <div
                key={tool.title}
                className="bg-white border border-slate-200 rounded-xl p-3.5 print:border-slate-300"
              >
                <div className="flex items-center gap-2 mb-1">
                  <Icon size={14} className="text-blue-700 shrink-0" />
                  <h3 className="text-xs font-bold text-slate-900">{tool.title}</h3>
                </div>
                <p className="text-[11px] text-slate-600 leading-snug">{tool.text}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Dúvidas rápidas */}
      <section className="space-y-2.5 break-inside-avoid">
        <h2 className="text-xs font-black uppercase tracking-widest text-slate-700 flex items-center gap-1.5 px-1">
          <HelpCircle size={14} className="text-amber-500 shrink-0" aria-hidden="true" />
          <span>{isPt ? '4. Dúvidas Rápidas' : '4. Quick FAQ'}</span>
        </h2>

        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden print:border-slate-300">
          {filteredFaqs.length === 0 ? (
            <p className="p-4 text-xs text-slate-500 text-center">
              {isPt ? 'Nenhuma dúvida encontrada.' : 'No matching questions found.'}
            </p>
          ) : (
            filteredFaqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx} className="break-inside-avoid">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span className="text-xs sm:text-sm font-bold text-slate-900">
                      {item.q}
                    </span>
                    <ChevronDown
                      size={16}
                      className={cn(
                        'text-slate-400 shrink-0 transition-transform print:hidden',
                        isOpen && 'rotate-180 text-blue-700'
                      )}
                    />
                  </button>
                  <div
                    className={cn(
                      'px-4 pb-3 text-xs text-slate-600 leading-relaxed',
                      !isOpen && 'hidden print:block'
                    )}
                  >
                    {item.a}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

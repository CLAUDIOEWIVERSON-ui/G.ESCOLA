'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';
import { useI18n } from '@/lib/i18n/LanguageContext';
import { useUser } from '@/lib/auth/UserContext';
import { 
  Plus, 
  Search, 
  Calendar as CalendarIcon, 
  CalendarDays,
  CalendarRange,
  Clock, 
  MoreVertical, 
  Trash2, 
  Edit2,
  Bell,
  CheckCircle2,
  AlertTriangle,
  Pin,
  Flame,
  Check,
  Repeat,
  CalendarClock,
  Sun,
  Layers,
  Building2,
  Tv,
  Users,
  Printer,
  FileDown,
  Loader2
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { downloadElementAsPDF, printElementIsolated } from '@/lib/printDocumentUtils';
import navalMissionLogo from '@/src/assets/images/regenerated_image_1782409801823.png';

type PeriodicidadeEvento = 'nenhuma' | 'diario' | 'bimestral' | 'trimestral' | 'semestral' | 'anual';

const PERIODICIDADE_CONFIG: Record<
  Exclude<PeriodicidadeEvento, 'nenhuma'>,
  {
    label: string;
    subtitle: string;
    repeatNote: string;
    badgeClass: string;
    activeFilterClass: string;
    activeModalClass: string;
  }
> = {
  diario: {
    label: 'Diário',
    subtitle: 'Todos os dias',
    repeatNote: 'Repete diariamente',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    activeFilterClass: 'bg-sky-600 text-white border-sky-600 shadow-xs',
    activeModalClass: 'bg-white text-sky-700 shadow-sm font-black',
  },
  bimestral: {
    label: 'Bimestral',
    subtitle: 'A cada 2 meses',
    repeatNote: 'Repete a cada 2 meses',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
    activeFilterClass: 'bg-teal-600 text-white border-teal-600 shadow-xs',
    activeModalClass: 'bg-white text-teal-700 shadow-sm font-black',
  },
  trimestral: {
    label: 'Trimestral',
    subtitle: 'A cada trimestre',
    repeatNote: 'Repete a cada trimestre',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    activeFilterClass: 'bg-violet-600 text-white border-violet-600 shadow-xs',
    activeModalClass: 'bg-white text-violet-700 shadow-sm font-black',
  },
  semestral: {
    label: 'Semestral',
    subtitle: 'A cada 6 meses',
    repeatNote: 'Repete a cada 6 meses',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    activeFilterClass: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    activeModalClass: 'bg-white text-emerald-700 shadow-sm font-black',
  },
  anual: {
    label: 'Anual',
    subtitle: 'Todo ano',
    repeatNote: 'Repete todo ano',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    activeFilterClass: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
    activeModalClass: 'bg-white text-indigo-700 shadow-sm font-black',
  },
};

const VALID_PERIODICIDADES: PeriodicidadeEvento[] = [
  'nenhuma',
  'diario',
  'bimestral',
  'trimestral',
  'semestral',
  'anual',
];

function getCurrentCycleKey(
  periodicidade: PeriodicidadeEvento | undefined,
  tipoTarefa: 'permanente' | 'transitoria' | undefined,
  refDate = new Date()
): string | null {
  const year = refDate.getFullYear();
  const month = refDate.getMonth();
  const eff =
    periodicidade && periodicidade !== 'nenhuma'
      ? periodicidade
      : tipoTarefa === 'permanente'
        ? 'anual'
        : 'nenhuma';

  switch (eff) {
    case 'diario': {
      const m = String(month + 1).padStart(2, '0');
      const d = String(refDate.getDate()).padStart(2, '0');
      return `${year}-${m}-${d}`;
    }
    case 'bimestral':
      return `${year}-B${Math.floor(month / 2) + 1}`;
    case 'trimestral':
      return `${year}-T${Math.floor(month / 3) + 1}`;
    case 'semestral':
      return `${year}-S${month < 6 ? 1 : 2}`;
    case 'anual':
      return `${year}`;
    default:
      return null;
  }
}

interface Evento {
  id: string;
  titulo: string;
  descricao: string;
  data: string;
  data_fim?: string | null;
  tipo_data?: 'fixa' | 'periodo';
  cor: string;
  exibir_aluno?: boolean;
  exibir_instrutor?: boolean;
  exibir_monitor?: boolean;
  exibir_barra_admin?: boolean;
  uniforme_dia?: string;
  orgao_emissor?: string;
  created_at: string;
  creator_id?: string;
  is_exclusive?: boolean;
  target_grupo?: string;
  target_turma_id?: string;
  target_turma_nome?: string;
  concluida?: boolean;
  concluida_ano?: number | null;
  concluida_ciclo?: string | null;
  tipo_tarefa?: 'permanente' | 'transitoria';
  periodicidade?: PeriodicidadeEvento;
}

interface TurmaOption {
  id: string;
  nome: string;
  grupo_responsavel?: string | null;
  curso?: { nome?: string; codigo?: string } | { nome?: string; codigo?: string }[] | null;
}

export default function CalendarPage() {
  const { t } = useI18n();
  const { profile, isAdmin, isAluno, isConvidado, isAcompanhante } = useUser();
  const isReadOnly = isConvidado || isAcompanhante || !isAdmin;
  
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewingEvent, setViewingEvent] = useState<Evento | null>(null);
  const [editingEvent, setEditingEvent] = useState<Evento | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [classificationFilter, setClassificationFilter] = useState<'all' | 'permanente' | 'transitoria'>('all');
  const [periodicityFilter, setPeriodicityFilter] = useState<'all' | Exclude<PeriodicidadeEvento, 'nenhuma'>>('all');
  const [orgaoFilter, setOrgaoFilter] = useState<string>('all');
  const [localCheckedMap, setLocalCheckedMap] = useState<Record<string, boolean>>({});
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [isMarqueeModalOpen, setIsMarqueeModalOpen] = useState(false);
  const [marqueeSearch, setMarqueeSearch] = useState('');
  const [marqueeSelectionMap, setMarqueeSelectionMap] = useState<Record<string, boolean>>({});
  const [savingMarqueeBatch, setSavingMarqueeBatch] = useState(false);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  
  const [studentClassGroup, setStudentClassGroup] = useState<string | null>(null);
  const [turmasList, setTurmasList] = useState<TurmaOption[]>([]);

  useEffect(() => {
    if ((profile?.role === 'aluno' || profile?.role === 'acompanhante') && profile?.turma_id) {
      const fetchStudentGroup = async () => {
        try {
          const { data } = await supabase
            .from('turmas')
            .select('grupo_responsavel')
            .eq('id', profile.turma_id)
            .maybeSingle();
          if (data?.grupo_responsavel) {
            setStudentClassGroup(data.grupo_responsavel);
          }
        } catch (e) {
          console.error('Error fetching student group:', e);
        }
      };
      fetchStudentGroup();
    }
  }, [profile?.role, profile?.turma_id]);

  useEffect(() => {
    const fetchTurmas = async () => {
      try {
        const { data } = await supabase
          .from('turmas')
          .select('id, nome, grupo_responsavel, curso:cursos(nome, codigo)')
          .is('deleted_at', null)
          .order('nome', { ascending: true });
        if (data) {
          setTurmasList(data as TurmaOption[]);
        }
      } catch (e) {
        console.error('Error fetching turmas for events:', e);
      }
    };
    fetchTurmas();
  }, []);

  const userGroup = studentClassGroup || profile?.turma_grupo || profile?.grupo_responsavel || 'AMBOS';

  const formatTurmaLabel = useCallback((turma: TurmaOption) => {
    const cursoObj = Array.isArray(turma.curso) ? turma.curso[0] : turma.curso;
    const cursoTag = cursoObj?.codigo || cursoObj?.nome || '';
    const grpTag = turma.grupo_responsavel ? ` (${turma.grupo_responsavel})` : '';
    return `${turma.nome}${cursoTag ? ` — ${cursoTag}` : ''}${grpTag}`;
  }, []);

  const [formData, setFormData] = useState({
    titulo: '',
    descricao: '',
    tipo_tarefa: 'transitoria' as 'permanente' | 'transitoria',
    periodicidade: 'nenhuma' as PeriodicidadeEvento,
    tipo_data: 'fixa' as 'fixa' | 'periodo',
    data: new Date().toISOString().split('T')[0],
    data_fim: '',
    cor: 'bg-blue-600',
    exibir_aluno: true,
    exibir_instrutor: true,
    exibir_monitor: false,
    exibir_barra_admin: true,
    uniforme_dia: '',
    orgao_emissor: '',
    target_grupo: 'AMBOS',
    target_turma_id: '',
    target_turma_nome: ''
  });

  const parseAndFilterEventos = useCallback((rawList: any[]) => {
    const currentUserId = profile?.id;
    
    const parsed = rawList.map(evt => {
      let desc = evt.descricao || '';
      let parsedCreatorId = evt.creator_id || null;
      let parsedIsExclusive = evt.is_exclusive === true;
      let parsedExibirInstrutor = evt.exibir_instrutor !== false;
      let parsedExibirAluno = evt.exibir_aluno !== false;
      let parsedExibirMonitor = typeof evt.exibir_monitor === 'boolean' ? evt.exibir_monitor : false;
      let parsedExibirBarraAdmin = evt.exibir_barra_admin !== false;
      let parsedTargetGrupo = evt.target_grupo || 'AMBOS';
      let parsedTargetTurmaId = evt.target_turma_id ? String(evt.target_turma_id).trim() : '';
      let parsedTargetTurmaNome = evt.target_turma_nome ? String(evt.target_turma_nome).trim() : '';
      let parsedDataFim = evt.data_fim ? evt.data_fim.split('T')[0] : null;
      let parsedTipoData = (evt.tipo_data as 'fixa' | 'periodo') || (parsedDataFim ? 'periodo' : 'fixa');
      let parsedConcluida = evt.concluida === true;
      let parsedConcluidaAno: number | null = null;
      let parsedConcluidaCiclo: string | null = null;
      let parsedTipoTarefa: 'permanente' | 'transitoria' =
        evt.tipo_tarefa === 'permanente' ? 'permanente' : 'transitoria';
      let parsedPeriodicidade: PeriodicidadeEvento | null = VALID_PERIODICIDADES.includes(evt.periodicidade)
        ? evt.periodicidade
        : null;
      let parsedOrgaoEmissor = evt.orgao_emissor ? String(evt.orgao_emissor).trim() : '';

      // Extract details from tag suffix if present
      const creatorMatch = desc.match(/\[creator:([^\]]+)\]/);
      if (creatorMatch) {
        parsedCreatorId = creatorMatch[1];
        desc = desc.replace(/\[creator:[^\]]+\]/, '');
      }

      const exclusiveMatch = desc.match(/\[exclusive:([^\]]+)\]/);
      if (exclusiveMatch) {
        parsedIsExclusive = exclusiveMatch[1] === 'true';
        desc = desc.replace(/\[exclusive:[^\]]+\]/, '');
      } else if (creatorMatch) {
        if (parsedCreatorId === 'admin') {
          parsedIsExclusive = false;
        } else {
          parsedIsExclusive = true;
        }
      }

      const instrutorMatch = desc.match(/\[exibir_instrutor:([^\]]+)\]/);
      if (instrutorMatch) {
        parsedExibirInstrutor = instrutorMatch[1] === 'true';
        desc = desc.replace(/\[exibir_instrutor:[^\]]+\]/, '');
      }

      const alunoMatch = desc.match(/\[exibir_aluno:([^\]]+)\]/);
      if (alunoMatch) {
        parsedExibirAluno = alunoMatch[1] === 'true';
        desc = desc.replace(/\[exibir_aluno:[^\]]+\]/, '');
      }

      const monitorMatch = desc.match(/\[exibir_monitor:([^\]]+)\]/);
      if (monitorMatch) {
        parsedExibirMonitor = monitorMatch[1] === 'true';
        desc = desc.replace(/\[exibir_monitor:[^\]]+\]/, '');
      }

      const barraAdminMatch = desc.match(/\[exibir_barra_admin:([^\]]+)\]/);
      if (barraAdminMatch) {
        parsedExibirBarraAdmin = barraAdminMatch[1] === 'true';
        desc = desc.replace(/\[exibir_barra_admin:[^\]]+\]/g, '');
      }

      const targetGrupoMatch = desc.match(/\[target_grupo:([^\]]+)\]/);
      if (targetGrupoMatch) {
        parsedTargetGrupo = targetGrupoMatch[1];
        desc = desc.replace(/\[target_grupo:[^\]]+\]/, '');
      }

      const targetTurmaMatch = desc.match(/\[target_turma:([^\]]+)\]/);
      if (targetTurmaMatch) {
        parsedTargetTurmaId = targetTurmaMatch[1].trim();
        desc = desc.replace(/\[target_turma:[^\]]+\]/g, '');
      }

      const targetTurmaNomeMatch = desc.match(/\[target_turma_nome:([^\]]+)\]/);
      if (targetTurmaNomeMatch) {
        parsedTargetTurmaNome = targetTurmaNomeMatch[1].trim();
        desc = desc.replace(/\[target_turma_nome:[^\]]+\]/g, '');
      }

      const dataFimMatch = desc.match(/\[data_fim:([^\]]+)\]/);
      if (dataFimMatch) {
        parsedDataFim = dataFimMatch[1];
        parsedTipoData = 'periodo';
        desc = desc.replace(/\[data_fim:[^\]]+\]/, '');
      }

      const tipoDataMatch = desc.match(/\[tipo_data:([^\]]+)\]/);
      if (tipoDataMatch) {
        parsedTipoData = tipoDataMatch[1] as 'fixa' | 'periodo';
        desc = desc.replace(/\[tipo_data:[^\]]+\]/, '');
      }

      const tipoTarefaMatch = desc.match(/\[tipo_tarefa:([^\]]+)\]/);
      if (tipoTarefaMatch) {
        parsedTipoTarefa = tipoTarefaMatch[1] === 'permanente' ? 'permanente' : 'transitoria';
        desc = desc.replace(/\[tipo_tarefa:[^\]]+\]/g, '');
      }

      const periodicidadeMatch = desc.match(/\[periodicidade:([^\]]+)\]/);
      if (periodicidadeMatch) {
        const rawPer = periodicidadeMatch[1] as PeriodicidadeEvento;
        if (VALID_PERIODICIDADES.includes(rawPer)) {
          parsedPeriodicidade = rawPer;
        }
        desc = desc.replace(/\[periodicidade:[^\]]+\]/g, '');
      }

      const orgaoEmissorMatch = desc.match(/\[orgao_emissor:([^\]]+)\]/);
      if (orgaoEmissorMatch) {
        parsedOrgaoEmissor = orgaoEmissorMatch[1].trim();
        desc = desc.replace(/\[orgao_emissor:[^\]]+\]/g, '');
      }

      const concluidaCicloMatch = desc.match(/\[concluida_ciclo:([^\]]+)\]/);
      if (concluidaCicloMatch) {
        parsedConcluidaCiclo = concluidaCicloMatch[1];
        desc = desc.replace(/\[concluida_ciclo:[^\]]+\]/g, '');
      }

      const concluidaAnoMatch = desc.match(/\[concluida_ano:([^\]]+)\]/);
      if (concluidaAnoMatch) {
        const yr = parseInt(concluidaAnoMatch[1], 10);
        if (!Number.isNaN(yr)) parsedConcluidaAno = yr;
        desc = desc.replace(/\[concluida_ano:[^\]]+\]/g, '');
      }

      const concluidaMatch = desc.match(/\[concluida:([^\]]+)\]/);
      if (concluidaMatch) {
        parsedConcluida = concluidaMatch[1] === 'true';
        desc = desc.replace(/\[concluida:[^\]]+\]/g, '');
      }

      const finalPeriodicidade: PeriodicidadeEvento =
        parsedPeriodicidade ?? (parsedTipoTarefa === 'permanente' ? 'anual' : 'nenhuma');

      const activeCycle = getCurrentCycleKey(finalPeriodicidade, parsedTipoTarefa);
      if (activeCycle && parsedConcluida) {
        if (parsedConcluidaCiclo) {
          if (parsedConcluidaCiclo !== activeCycle) {
            parsedConcluida = false;
          }
        } else if (parsedConcluidaAno !== null && parsedConcluidaAno !== new Date().getFullYear()) {
          parsedConcluida = false;
        }
      }

      desc = desc.trim();

      return {
        ...evt,
        descricao: desc,
        data_fim: parsedDataFim,
        tipo_data: parsedTipoData,
        creator_id: parsedCreatorId || undefined,
        is_exclusive: parsedIsExclusive,
        exibir_instrutor: parsedExibirInstrutor,
        exibir_aluno: parsedExibirAluno,
        exibir_monitor: parsedExibirMonitor,
        exibir_barra_admin: parsedExibirBarraAdmin,
        target_grupo: parsedTargetGrupo,
        target_turma_id: parsedTargetTurmaId || undefined,
        target_turma_nome: parsedTargetTurmaNome || undefined,
        concluida: parsedConcluida,
        concluida_ano: parsedConcluidaAno,
        concluida_ciclo: parsedConcluidaCiclo,
        tipo_tarefa: parsedTipoTarefa,
        periodicidade: finalPeriodicidade,
        orgao_emissor: parsedOrgaoEmissor
      };
    });

    // Custom filtering rules with admin targeting support:
    // 1. Exclusive ones are always only shown to their owner (independent of role).
    // 2. Admin always sees all general events.
    // 3. Monitors (acompanhante) only see events linked to their turma OR explicitly released for monitors by admin.
    // 4. Students & Instructors see events released for their role/group (and turma when specified).
    return parsed.filter(evt => {
      const isOwner = Boolean(currentUserId && evt.creator_id === currentUserId);
      const isInstrutor = profile?.role === 'instrutor';
      const userTurmaId = profile?.turma_id ? String(profile.turma_id).trim() : '';
      
      if (evt.is_exclusive) {
        return isOwner;
      }
      
      if (isAdmin) {
        return true;
      } else {
        if (isOwner) return true;

        // Role & Turma Visibilidade Check
        if (isAluno) {
          if (evt.exibir_aluno === false) return false;
          if (evt.target_turma_id && (!userTurmaId || evt.target_turma_id !== userTurmaId)) {
            return false;
          }
        }
        if (isInstrutor && evt.exibir_instrutor === false) return false;
        if (isAcompanhante) {
          if (evt.target_turma_id) {
            if (!userTurmaId || evt.target_turma_id !== userTurmaId) return false;
          } else if (!evt.exibir_monitor) {
            return false;
          }
        }
        if (
          (isConvidado || (!isAluno && !isInstrutor && !isAcompanhante)) &&
          evt.exibir_aluno === false &&
          evt.exibir_instrutor === false &&
          evt.exibir_monitor === false
        ) {
          return false;
        }

        // Group Visibilidade Check (GAT, MAN, AMBOS)
        const eventGroup = (evt.target_grupo || 'AMBOS').toUpperCase();
        const userGrp = (userGroup || profile?.grupo_responsavel || 'AMBOS').toUpperCase();

        if (eventGroup !== 'AMBOS' && userGrp !== 'AMBOS') {
          if (userGrp !== eventGroup) {
            return false;
          }
        }

        return true;
      }
    });
  }, [profile, isAdmin, isAluno, isAcompanhante, isConvidado, userGroup]);

  const fetchEventos = async () => {
    try {
      const { data, error } = await supabase
        .from('eventos')
        .select('*')
        .order('data', { ascending: true });
      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205') {
          console.warn('Aviso: Tabela "eventos" não encontrada. Execute a migração SQL para habilitar este recurso.');
          return;
        }
        throw error;
      }
      setEventos(parseAndFilterEventos(data || []));
    } catch (error: any) {
      console.error('Error fetching events:', error);
    }
  };

  useEffect(() => {
    let isMounted = true;
    
    const loadData = async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from('eventos')
          .select('*')
          .order('data', { ascending: true });
        
        if (error) {
          if (error.code === '42P01' || error.code === 'PGRST205') {
            console.warn('Aviso: Tabela "eventos" não encontrada. Execute a migração SQL para habilitar este recurso.');
            return;
          }
          throw error;
        }
        if (isMounted) setEventos(parseAndFilterEventos(data || []));
      } catch (error: any) {
        console.error('Error fetching events:', error);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadData();
    return () => { isMounted = false; };
  }, [profile, isAdmin, parseAndFilterEventos]);

  const localChecklistKey = `agenda_checklist_v1_${profile?.id || 'guest'}`;

  useEffect(() => {
    if (typeof window === 'undefined' || !isAdmin) {
      setLocalCheckedMap({});
      return;
    }
    try {
      const saved = localStorage.getItem(localChecklistKey);
      if (saved) {
        setLocalCheckedMap(JSON.parse(saved));
      } else {
        setLocalCheckedMap({});
      }
    } catch {
      setLocalCheckedMap({});
    }
  }, [localChecklistKey, isAdmin]);

  const buildTagSuffix = (
    creatorId: string,
    isExclusiveRoutine: boolean,
    opts: {
      exibir_instrutor: boolean;
      exibir_aluno: boolean;
      exibir_monitor: boolean;
      exibir_barra_admin?: boolean;
      target_grupo: string;
      target_turma_id?: string;
      target_turma_nome?: string;
      tipo_data: 'fixa' | 'periodo';
      data_fim?: string | null;
      concluida: boolean;
      concluida_ano?: number | null;
      concluida_ciclo?: string | null;
      tipo_tarefa?: 'permanente' | 'transitoria';
      periodicidade?: PeriodicidadeEvento;
      orgao_emissor?: string;
    }
  ) => {
    let suffix = `\n\n[creator:${creatorId}][exclusive:${isExclusiveRoutine}][exibir_instrutor:${opts.exibir_instrutor}][exibir_aluno:${opts.exibir_aluno}][exibir_monitor:${opts.exibir_monitor}][exibir_barra_admin:${opts.exibir_barra_admin !== false}][target_grupo:${opts.target_grupo}]`;
    const safeTurmaId = (opts.target_turma_id || '').replace(/[\[\]]/g, '').trim();
    const safeTurmaNome = (opts.target_turma_nome || '').replace(/[\[\]]/g, '').trim();
    if (safeTurmaId) {
      suffix += `[target_turma:${safeTurmaId}]`;
      if (safeTurmaNome) {
        suffix += `[target_turma_nome:${safeTurmaNome}]`;
      }
    }
    if (opts.tipo_data === 'periodo' && opts.data_fim) {
      suffix += `[tipo_data:periodo][data_fim:${opts.data_fim}]`;
    } else {
      suffix += `[tipo_data:fixa]`;
    }
    suffix += `[tipo_tarefa:${opts.tipo_tarefa === 'permanente' ? 'permanente' : 'transitoria'}]`;
    suffix += `[periodicidade:${opts.periodicidade || 'nenhuma'}]`;
    const safeOrgao = (opts.orgao_emissor || '').replace(/[\[\]]/g, '').trim();
    if (safeOrgao) {
      suffix += `[orgao_emissor:${safeOrgao}]`;
    }
    suffix += `[concluida:${opts.concluida}]`;
    if (opts.concluida && opts.concluida_ano) {
      suffix += `[concluida_ano:${opts.concluida_ano}]`;
    }
    if (opts.concluida && opts.concluida_ciclo) {
      suffix += `[concluida_ciclo:${opts.concluida_ciclo}]`;
    }
    return suffix;
  };

  const getEffectiveEventDates = (evento: Evento) => {
    const startRaw = new Date(evento.data);
    const endRaw = evento.data_fim ? new Date(evento.data_fim) : null;
    const effPeriodicidade: PeriodicidadeEvento =
      evento.periodicidade && evento.periodicidade !== 'nenhuma'
        ? evento.periodicidade
        : evento.tipo_tarefa === 'permanente'
          ? 'anual'
          : 'nenhuma';

    if (effPeriodicidade === 'nenhuma') {
      return { startDate: startRaw, endDate: endRaw };
    }

    const todayZero = new Date();
    todayZero.setHours(0, 0, 0, 0);

    if (effPeriodicidade === 'diario') {
      if (startRaw >= todayZero) {
        return { startDate: startRaw, endDate: endRaw };
      }
      const nextStart = new Date(todayZero);
      nextStart.setHours(startRaw.getHours(), startRaw.getMinutes(), startRaw.getSeconds(), startRaw.getMilliseconds());
      let nextEnd: Date | null = null;
      if (endRaw) {
        const spanMs = Math.max(0, endRaw.getTime() - startRaw.getTime());
        nextEnd = new Date(nextStart.getTime() + spanMs);
      }
      return { startDate: nextStart, endDate: nextEnd };
    }

    if (effPeriodicidade === 'bimestral' || effPeriodicidade === 'trimestral' || effPeriodicidade === 'semestral') {
      const stepMonths = effPeriodicidade === 'bimestral' ? 2 : effPeriodicidade === 'trimestral' ? 3 : 6;
      const addMonthsSafe = (base: Date, monthsToAdd: number) => {
        const totalMonths = base.getMonth() + monthsToAdd;
        const targetYear = base.getFullYear() + Math.floor(totalMonths / 12);
        const targetMonth = ((totalMonths % 12) + 12) % 12;
        const d = new Date(base);
        d.setFullYear(targetYear, targetMonth, 1);
        const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
        d.setDate(Math.min(base.getDate(), maxDay));
        return d;
      };

      let step = 0;
      let currStart = new Date(startRaw);
      let currEnd = endRaw ? new Date(endRaw) : null;

      while (step < 500) {
        const compareEnd = new Date(currEnd || currStart);
        compareEnd.setHours(23, 59, 59, 999);
        if (compareEnd >= todayZero) break;
        step += 1;
        currStart = addMonthsSafe(startRaw, step * stepMonths);
        if (endRaw) {
          currEnd = addMonthsSafe(endRaw, step * stepMonths);
        }
      }

      return { startDate: currStart, endDate: currEnd };
    }

    // Anual
    const currentYear = new Date().getFullYear();
    const projectToYear = (src: Date, targetYear: number) => {
      const d = new Date(src);
      const month = d.getMonth();
      const day = d.getDate();
      d.setFullYear(targetYear, month, 1);
      const maxDay = new Date(targetYear, month + 1, 0).getDate();
      d.setDate(Math.min(day, maxDay));
      return d;
    };

    const startDate = projectToYear(startRaw, currentYear);
    let endDate: Date | null = null;
    if (endRaw) {
      const yearSpan = Math.max(0, endRaw.getFullYear() - startRaw.getFullYear());
      endDate = projectToYear(endRaw, currentYear + yearSpan);
    }

    return { startDate, endDate };
  };

  const handleToggleChecklist = async (evento: Evento, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    if (!isAdmin) return;
    const currentChecked =
      typeof localCheckedMap[evento.id] === 'boolean'
        ? localCheckedMap[evento.id]
        : Boolean(evento.concluida);
    const nextChecked = !currentChecked;
    const currentYear = new Date().getFullYear();
    const activeCycle = getCurrentCycleKey(evento.periodicidade, evento.tipo_tarefa);

    const canPersistDb = Boolean(profile && (isAdmin || evento.creator_id === profile.id));

    setEventos((prev) =>
      prev.map((item) =>
        item.id === evento.id
          ? {
              ...item,
              concluida: nextChecked,
              concluida_ano: nextChecked ? currentYear : null,
              concluida_ciclo: nextChecked ? activeCycle : null,
            }
          : item
      )
    );
    setViewingEvent((prev) =>
      prev && prev.id === evento.id
        ? {
            ...prev,
            concluida: nextChecked,
            concluida_ano: nextChecked ? currentYear : null,
            concluida_ciclo: nextChecked ? activeCycle : null,
          }
        : prev
    );

    if (canPersistDb) {
      setTogglingId(evento.id);
      try {
        const ownerId = evento.creator_id || profile!.id;
        const isExclusiveRoutine = Boolean(evento.is_exclusive);
        const dateFimStr = evento.data_fim ? String(evento.data_fim).split('T')[0] : '';
        const tipoData = evento.tipo_data || (dateFimStr ? 'periodo' : 'fixa');
        const updatedDesc =
          (evento.descricao || '') +
          buildTagSuffix(ownerId, isExclusiveRoutine, {
            exibir_instrutor: evento.exibir_instrutor !== false,
            exibir_aluno: evento.exibir_aluno !== false,
            exibir_monitor: evento.exibir_monitor === true,
            exibir_barra_admin: evento.exibir_barra_admin !== false,
            target_grupo: evento.target_grupo || 'AMBOS',
            target_turma_id: evento.target_turma_id || '',
            target_turma_nome: evento.target_turma_nome || '',
            tipo_data: tipoData,
            data_fim: dateFimStr || null,
            concluida: nextChecked,
            concluida_ano: nextChecked ? currentYear : null,
            concluida_ciclo: nextChecked ? activeCycle : null,
            tipo_tarefa: evento.tipo_tarefa || 'transitoria',
            periodicidade: evento.periodicidade || 'nenhuma',
            orgao_emissor: evento.orgao_emissor || '',
          });

        const { error } = await supabase
          .from('eventos')
          .update({ descricao: updatedDesc })
          .eq('id', evento.id);

        if (error) throw error;

        setLocalCheckedMap((prev) => {
          const next = { ...prev };
          delete next[evento.id];
          if (typeof window !== 'undefined') {
            localStorage.setItem(localChecklistKey, JSON.stringify(next));
          }
          return next;
        });

        toast.success(nextChecked ? 'Tarefa marcada como concluída!' : 'Tarefa marcada como pendente!');
      } catch (err) {
        console.warn('Fallback local para status da tarefa:', err);
        setLocalCheckedMap((prev) => {
          const next = { ...prev, [evento.id]: nextChecked };
          if (typeof window !== 'undefined') {
            localStorage.setItem(localChecklistKey, JSON.stringify(next));
          }
          return next;
        });
      } finally {
        setTogglingId(null);
      }
    } else {
      setLocalCheckedMap((prev) => {
        const next = { ...prev, [evento.id]: nextChecked };
        if (typeof window !== 'undefined') {
          localStorage.setItem(localChecklistKey, JSON.stringify(next));
        }
        return next;
      });
      toast.success(nextChecked ? 'Tarefa marcada como concluída!' : 'Tarefa marcada como pendente!');
    }
  };

  const notifyMarqueeUpdate = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('agenda-marquee-updated'));
    }
  };

  const openMarqueeSelectorModal = () => {
    const initialMap: Record<string, boolean> = {};
    eventos.forEach((evt) => {
      if (!evt.is_exclusive || (profile?.id && evt.creator_id === profile.id)) {
        initialMap[evt.id] = evt.exibir_barra_admin !== false;
      }
    });
    setMarqueeSelectionMap(initialMap);
    setMarqueeSearch('');
    setIsMarqueeModalOpen(true);
  };

  const handleSaveMarqueeSelection = async () => {
    if (!profile || !isAdmin) return;
    const changedEvents = eventos.filter((evt) => {
      if (evt.is_exclusive && evt.creator_id !== profile.id) return false;
      const currentVal = evt.exibir_barra_admin !== false;
      const nextVal = Boolean(marqueeSelectionMap[evt.id]);
      return currentVal !== nextVal;
    });

    if (changedEvents.length === 0) {
      setIsMarqueeModalOpen(false);
      return;
    }

    setSavingMarqueeBatch(true);
    try {
      const currentYear = new Date().getFullYear();
      await Promise.all(
        changedEvents.map(async (evt) => {
          const nextVal = Boolean(marqueeSelectionMap[evt.id]);
          const ownerId = evt.creator_id || profile.id;
          const isExclusiveRoutine = Boolean(evt.is_exclusive);
          const dateFimStr = evt.data_fim ? String(evt.data_fim).split('T')[0] : '';
          const tipoData = evt.tipo_data || (dateFimStr ? 'periodo' : 'fixa');
          const updatedDesc =
            (evt.descricao || '') +
            buildTagSuffix(ownerId, isExclusiveRoutine, {
              exibir_instrutor: evt.exibir_instrutor !== false,
              exibir_aluno: evt.exibir_aluno !== false,
              exibir_monitor: evt.exibir_monitor === true,
              exibir_barra_admin: nextVal,
              target_grupo: evt.target_grupo || 'AMBOS',
              target_turma_id: evt.target_turma_id || '',
              target_turma_nome: evt.target_turma_nome || '',
              tipo_data: tipoData,
              data_fim: dateFimStr || null,
              concluida: Boolean(evt.concluida),
              concluida_ano: evt.concluida ? (evt.concluida_ano || currentYear) : null,
              concluida_ciclo: evt.concluida ? (evt.concluida_ciclo || null) : null,
              tipo_tarefa: evt.tipo_tarefa || 'transitoria',
              periodicidade: evt.periodicidade || 'nenhuma',
              orgao_emissor: evt.orgao_emissor || '',
            });

          const { error } = await supabase
            .from('eventos')
            .update({ descricao: updatedDesc })
            .eq('id', evt.id);

          if (error) throw error;
        })
      );

      setEventos((prev) =>
        prev.map((evt) =>
          Object.prototype.hasOwnProperty.call(marqueeSelectionMap, evt.id)
            ? { ...evt, exibir_barra_admin: Boolean(marqueeSelectionMap[evt.id]) }
            : evt
        )
      );
      notifyMarqueeUpdate();
      toast.success('Eventos da barra animada do administrador atualizados!');
      setIsMarqueeModalOpen(false);
    } catch (err) {
      console.error('Erro ao salvar seleção da barra animada:', err);
      toast.error('Erro ao atualizar eventos da barra animada.');
    } finally {
      setSavingMarqueeBatch(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      toast.error('Você precisa estar logado para salvar uma rotina.');
      return;
    }

    if (editingEvent) {
      const canEdit = isAdmin || (editingEvent.creator_id === profile.id);
      if (!canEdit) {
        toast.error('Você não tem permissão para editar esta rotina.');
        return;
      }
    }

    const isPeriod = formData.tipo_data === 'periodo';
    if (isPeriod && formData.data_fim && formData.data_fim < formData.data) {
      toast.error('A data final do período não pode ser anterior à data inicial.');
      return;
    }

    // Ensure we send a valid timestamp to Postgres
    const timestamp = new Date(`${formData.data}T12:00:00`).toISOString();
    const endTimestamp = isPeriod && formData.data_fim ? new Date(`${formData.data_fim}T23:59:59`).toISOString() : null;

    const currentUserId = profile.id;
    const isExclusiveRoutine = !isAdmin; // Admin's routines are general, ordinary users' are exclusive
    
    // Add hidden markers at the end of the description to ensure perfect compatibility
    // with any state of the remote database schema.
    const cleanDesc = formData.descricao;
    const tagSuffix = buildTagSuffix(currentUserId, isExclusiveRoutine, {
      exibir_instrutor: formData.exibir_instrutor,
      exibir_aluno: formData.exibir_aluno,
      exibir_monitor: formData.exibir_monitor,
      exibir_barra_admin: formData.exibir_barra_admin,
      target_grupo: formData.target_grupo,
      target_turma_id: isAdmin ? formData.target_turma_id : '',
      target_turma_nome: isAdmin ? formData.target_turma_nome : '',
      tipo_data: formData.tipo_data,
      data_fim: formData.data_fim,
      concluida: Boolean(editingEvent?.concluida),
      concluida_ano: editingEvent?.concluida ? (editingEvent?.concluida_ano || new Date().getFullYear()) : null,
      concluida_ciclo: editingEvent?.concluida
        ? (editingEvent?.concluida_ciclo || getCurrentCycleKey(formData.periodicidade, formData.tipo_tarefa))
        : null,
      tipo_tarefa: formData.tipo_tarefa,
      periodicidade: formData.periodicidade,
      orgao_emissor: formData.orgao_emissor,
    });
    const fullDescWithTags = cleanDesc + tagSuffix;

    const eventPayload: any = {
      titulo: formData.titulo,
      descricao: fullDescWithTags,
      data: timestamp,
      data_fim: endTimestamp,
      tipo_data: formData.tipo_data,
      cor: formData.cor,
      exibir_aluno: isAdmin ? formData.exibir_aluno : false,
      exibir_instrutor: isAdmin ? formData.exibir_instrutor : true,
      exibir_monitor: isAdmin ? formData.exibir_monitor : false,
      uniforme_dia: isAdmin ? (formData.uniforme_dia || null) : null,
      creator_id: currentUserId,
      is_exclusive: isExclusiveRoutine,
      target_grupo: formData.target_grupo
    };

    try {
      if (editingEvent) {
        // Try full payload update
        const { error } = await supabase
          .from('eventos')
          .update(eventPayload)
          .eq('id', editingEvent.id);
        
        if (error) {
          // If custom columns (data_fim, tipo_data, etc.) fail, run safe graceful fallback
          const fallbackPayload = {
            titulo: eventPayload.titulo,
            descricao: eventPayload.descricao,
            data: eventPayload.data,
            cor: eventPayload.cor
          } as any;

          // Try including standard columns if we are admin
          if (isAdmin) {
            fallbackPayload.exibir_aluno = eventPayload.exibir_aluno;
            fallbackPayload.exibir_instrutor = eventPayload.exibir_instrutor;
            fallbackPayload.uniforme_dia = eventPayload.uniforme_dia;
            fallbackPayload.target_grupo = eventPayload.target_grupo;
          }

          const { error: fallbackErr } = await supabase
            .from('eventos')
            .update(fallbackPayload)
            .eq('id', editingEvent.id);
          
          if (fallbackErr) {
            // Absolute minimal payload
            const minPayload = {
              titulo: eventPayload.titulo,
              descricao: eventPayload.descricao,
              data: eventPayload.data,
              cor: eventPayload.cor
            };
            const { error: minErr } = await supabase
              .from('eventos')
              .update(minPayload)
              .eq('id', editingEvent.id);
            if (minErr) throw minErr;
          }
        }
        toast.success(t.calendar.eventUpdated);
      } else {
        // Try full payload insert
        const { error } = await supabase
          .from('eventos')
          .insert([eventPayload]);

        if (error) {
          // Fallback if custom database columns do not exist yet
          const fallbackPayload = {
            titulo: eventPayload.titulo,
            descricao: eventPayload.descricao,
            data: eventPayload.data,
            cor: eventPayload.cor
          } as any;

          if (isAdmin) {
            fallbackPayload.exibir_aluno = eventPayload.exibir_aluno;
            fallbackPayload.exibir_instrutor = eventPayload.exibir_instrutor;
            fallbackPayload.uniforme_dia = eventPayload.uniforme_dia;
            fallbackPayload.target_grupo = eventPayload.target_grupo;
          }

          const { error: fallbackErr } = await supabase
            .from('eventos')
            .insert([fallbackPayload]);
          
          if (fallbackErr) {
            // Absolute minimal insertion
            const minPayload = {
              titulo: eventPayload.titulo,
              descricao: eventPayload.descricao,
              data: eventPayload.data,
              cor: eventPayload.cor
            };
            const { error: minErr } = await supabase
              .from('eventos')
              .insert([minPayload]);
            if (minErr) throw minErr;
          }
        }
        toast.success(t.calendar.eventAdded);
      }

      setIsModalOpen(false);
      setEditingEvent(null);
      setFormData({
        titulo: '',
        descricao: '',
        tipo_tarefa: 'transitoria',
        periodicidade: 'nenhuma',
        tipo_data: 'fixa',
        data: new Date().toISOString().split('T')[0],
        data_fim: '',
        cor: 'bg-blue-600',
        exibir_aluno: true,
        exibir_instrutor: true,
        exibir_monitor: false,
        exibir_barra_admin: true,
        uniforme_dia: '',
        orgao_emissor: '',
        target_grupo: 'AMBOS',
        target_turma_id: '',
        target_turma_nome: ''
      });
      fetchEventos();
      notifyMarqueeUpdate();
    } catch (error: any) {
      console.error('Error saving event:', error);
      toast.error(error.message || 'Erro ao salvar evento');
    }
  };

  const [eventToDelete, setEventToDelete] = useState<string | null>(null);

  const handleDelete = async (id: string) => {
    if (!profile) return;
    
    const targetEvent = eventos.find(e => e.id === id);
    const canDelete = isAdmin || (targetEvent?.creator_id === profile.id);
    if (!canDelete) {
      toast.error('Você não tem permissão para excluir esta rotina.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from('eventos')
        .delete()
        .eq('id', id);
      if (error) throw error;
      toast.success(t.calendar.eventDeleted);
      setEventToDelete(null);
      await fetchEventos();
      notifyMarqueeUpdate();
    } catch (error: any) {
      console.error('Error deleting event:', error);
      toast.error(error.message || 'Erro ao excluir evento');
    } finally {
      setLoading(false);
    }
  };

  const openEditModal = (evento: Evento) => {
    setEditingEvent(evento);
    const dateStr = evento.data ? evento.data.split('T')[0] : '';
    const dateFimStr = evento.data_fim ? evento.data_fim.split('T')[0] : '';
    const tipo = evento.tipo_data || (dateFimStr ? 'periodo' : 'fixa');

    setFormData({
      titulo: evento.titulo,
      descricao: evento.descricao,
      tipo_tarefa: evento.tipo_tarefa === 'permanente' ? 'permanente' : 'transitoria',
      periodicidade: evento.periodicidade || (evento.tipo_tarefa === 'permanente' ? 'anual' : 'nenhuma'),
      tipo_data: tipo,
      data: dateStr,
      data_fim: dateFimStr,
      cor: evento.cor,
      exibir_aluno: evento.exibir_aluno !== false,
      exibir_instrutor: evento.exibir_instrutor !== false,
      exibir_monitor: evento.exibir_monitor === true,
      exibir_barra_admin: evento.exibir_barra_admin !== false,
      uniforme_dia: evento.uniforme_dia || '',
      orgao_emissor: evento.orgao_emissor || '',
      target_grupo: evento.target_grupo || 'AMBOS',
      target_turma_id: evento.target_turma_id || '',
      target_turma_nome: evento.target_turma_nome || ''
    });
    setIsModalOpen(true);
  };

  const openViewModal = (evento: Evento) => {
    setViewingEvent(evento);
  };

  const isEventChecked = (evento: Evento) =>
    isAdmin
      ? typeof localCheckedMap[evento.id] === 'boolean'
        ? localCheckedMap[evento.id]
        : Boolean(evento.concluida)
      : false;

  const visibleEventos = eventos.filter(e => {
    const isOwner = Boolean(profile?.id && e.creator_id === profile.id);
    const userTurmaId = profile?.turma_id ? String(profile.turma_id).trim() : '';
    if (!isAdmin && !isOwner) {
      if (isAluno) {
        if (e.exibir_aluno === false) return false;
        if (e.target_turma_id && (!userTurmaId || e.target_turma_id !== userTurmaId)) {
          return false;
        }
      }
      if (profile?.role === 'instrutor' && e.exibir_instrutor === false) {
        return false;
      }
      if (isAcompanhante) {
        if (e.target_turma_id) {
          if (!userTurmaId || e.target_turma_id !== userTurmaId) return false;
        } else if (!e.exibir_monitor) {
          return false;
        }
      }
      if (
        isConvidado &&
        e.exibir_aluno === false &&
        e.exibir_instrutor === false &&
        e.exibir_monitor === false
      ) {
        return false;
      }
    }
    const term = searchTerm.toLowerCase();
    return e.titulo.toLowerCase().includes(term) ||
          (e.descricao || '').toLowerCase().includes(term) ||
          (e.orgao_emissor || '').toLowerCase().includes(term) ||
          (e.target_turma_nome || '').toLowerCase().includes(term);
  });

  const orgaoOptions = Array.from(
    new Set(
      visibleEventos
        .map((e) => (e.orgao_emissor || '').trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const permanentCount = visibleEventos.filter((e) => e.tipo_tarefa === 'permanente').length;
  const transitoryCount = visibleEventos.filter((e) => e.tipo_tarefa !== 'permanente').length;

  const classifiedEventos = isAdmin
    ? visibleEventos.filter((e) => {
        const tipo = e.tipo_tarefa === 'permanente' ? 'permanente' : 'transitoria';
        if (classificationFilter === 'permanente') return tipo === 'permanente';
        if (classificationFilter === 'transitoria') return tipo === 'transitoria';
        return true;
      })
    : visibleEventos;

  const orgaoFilteredEventos = classifiedEventos.filter((e) => {
    if (orgaoFilter === 'all') return true;
    return (e.orgao_emissor || '').trim() === orgaoFilter;
  });

  const periodicityCounts = {
    diario: orgaoFilteredEventos.filter((e) => e.periodicidade === 'diario').length,
    bimestral: orgaoFilteredEventos.filter((e) => e.periodicidade === 'bimestral').length,
    trimestral: orgaoFilteredEventos.filter((e) => e.periodicidade === 'trimestral').length,
    semestral: orgaoFilteredEventos.filter((e) => e.periodicidade === 'semestral').length,
    anual: orgaoFilteredEventos.filter((e) => e.periodicidade === 'anual').length,
  };

  const periodicityFilteredEventos = isAdmin
    ? orgaoFilteredEventos.filter((e) => {
        if (periodicityFilter === 'all') return true;
        return e.periodicidade === periodicityFilter;
      })
    : orgaoFilteredEventos;

  const completedCount = periodicityFilteredEventos.filter(isEventChecked).length;

  const filteredEventos = periodicityFilteredEventos
    .filter((e) => {
      if (!isAdmin) return true;
      const checked = isEventChecked(e);
      if (statusFilter === 'pending') return !checked;
      if (statusFilter === 'completed') return checked;
      return true;
    })
    .sort((a, b) => {
      const da = getEffectiveEventDates(a).startDate.getTime();
      const db = getEffectiveEventDates(b).startDate.getTime();
      return da - db;
    });

  const colors = [
    { name: 'Azul', value: 'bg-blue-600' },
    { name: 'Roxo', value: 'bg-purple-600' },
    { name: 'Verde', value: 'bg-emerald-600' },
    { name: 'Amarelo', value: 'bg-amber-500' },
    { name: 'Vermelho', value: 'bg-rose-600' },
    { name: 'Indigo', value: 'bg-indigo-600' },
    { name: 'Laranja', value: 'bg-orange-500' },
    { name: 'Rosa', value: 'bg-pink-500' },
    { name: 'Verde-Azulado (Teal)', value: 'bg-teal-600' },
    { name: 'Ciano', value: 'bg-cyan-500' },
    { name: 'Verde-Limão', value: 'bg-lime-500' },
    { name: 'Fúcsia', value: 'bg-fuchsia-600' },
    { name: 'Azul Céu (Sky)', value: 'bg-sky-500' },
    { name: 'Cinza Mineral (Slate)', value: 'bg-slate-600' },
  ];

  const logoSrc =
    typeof navalMissionLogo === 'string'
      ? navalMissionLogo
      : (navalMissionLogo as { src?: string })?.src || String(navalMissionLogo);

  const handlePrintAgenda = () => {
    if (filteredEventos.length === 0) {
      toast.warning('Não há eventos na relação atual para imprimir.');
      return;
    }
    printElementIsolated('agenda-administrativa-printable', {
      title: 'relacao_agenda_administrativa',
      orientation: 'landscape',
    });
  };

  const handleDownloadAgendaPDF = async () => {
    if (filteredEventos.length === 0) {
      toast.warning('Não há eventos na relação atual para gerar PDF.');
      return;
    }
    setIsExportingPDF(true);
    try {
      const dateSlug = new Date().toISOString().split('T')[0];
      await downloadElementAsPDF('agenda-administrativa-printable', {
        orientation: 'landscape',
        filename: `relacao_agenda_administrativa_${dateSlug}.pdf`,
        scale: 2,
      });
    } catch {
      toast.error('Não foi possível gerar o PDF da agenda administrativa.');
    } finally {
      setIsExportingPDF(false);
    }
  };

  const activeFiltersSummary = (() => {
    const parts: string[] = [];
    if (isAdmin && statusFilter !== 'all') {
      parts.push(statusFilter === 'pending' ? 'Situação: Pendentes' : 'Situação: Concluídas');
    }
    if (isAdmin && classificationFilter !== 'all') {
      parts.push(
        classificationFilter === 'permanente'
          ? 'Classificação: Permanentes'
          : 'Classificação: Transitórias'
      );
    }
    if (isAdmin && periodicityFilter !== 'all') {
      parts.push(`Periodicidade: ${PERIODICIDADE_CONFIG[periodicityFilter].label}`);
    }
    if (orgaoFilter !== 'all') {
      parts.push(`Órgão: ${orgaoFilter}`);
    }
    if (searchTerm.trim()) {
      parts.push(`Busca: "${searchTerm.trim()}"`);
    }
    return parts.length > 0 ? parts.join(' · ') : 'Todos os registros visíveis';
  })();

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-blue-600 drop-shadow-[0_0_10px_rgba(37,99,235,0.5)] uppercase tracking-tight">{t.calendar.title}</h2>
          <p className="text-sm text-slate-500">{t.calendar.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={openMarqueeSelectorModal}
              className="flex items-center justify-center gap-2 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-sm font-semibold transition-colors shadow-sm cursor-pointer"
            >
              <Tv size={16} className="text-blue-400" />
              <span>Barra Animada</span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePrintAgenda}
            disabled={loading || filteredEventos.length === 0}
            className="flex items-center justify-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-sm font-semibold transition-colors border border-slate-200 shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            title="Imprimir relação numerada da Agenda Administrativa"
          >
            <Printer size={16} className="text-slate-600" />
            <span>Imprimir</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadAgendaPDF}
            disabled={loading || isExportingPDF || filteredEventos.length === 0}
            className="flex items-center justify-center gap-2 px-3.5 py-2 bg-[#002776] hover:bg-[#001d59] text-white rounded-lg text-sm font-semibold transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            title="Baixar relação numerada da Agenda Administrativa em PDF"
          >
            {isExportingPDF ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <FileDown size={16} />
            )}
            <span>{isExportingPDF ? 'Gerando PDF...' : 'Baixar PDF'}</span>
          </button>
          <Link
            href="/feriados"
            className="flex items-center justify-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-sm font-semibold transition-colors border border-slate-200 shadow-sm"
          >
            <CalendarRange size={16} className="text-amber-600" />
            <span>Feriados Oficiais</span>
          </Link>
          {profile && !isAcompanhante && profile.role !== 'convidado' && (
            <button 
              onClick={() => {
                setEditingEvent(null);
                setFormData({
                  titulo: '',
                  descricao: '',
                  tipo_tarefa: 'transitoria',
                  periodicidade: 'nenhuma',
                  tipo_data: 'fixa',
                  data: new Date().toISOString().split('T')[0],
                  data_fim: '',
                  cor: 'bg-blue-600',
                  exibir_aluno: true,
                  exibir_instrutor: true,
                  exibir_monitor: false,
                  exibir_barra_admin: true,
                  uniforme_dia: '',
                  orgao_emissor: '',
                  target_grupo: 'AMBOS',
                  target_turma_id: '',
                  target_turma_nome: ''
                });
                setIsModalOpen(true);
              }}
              className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 transition-colors shadow-sm"
            >
              <Plus size={18} />
              {t.calendar.newEvent}
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-4">
        <div className="relative mb-6">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input 
            type="text" 
            placeholder="Buscar por título, descrição ou órgão emissor..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/10"
          />
        </div>

        <div className="flex flex-col gap-3 mb-4 pb-3 border-b border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                {isAdmin ? 'Checklist de Tarefas' : 'Eventos e Rotinas'}
              </span>
              <span className="text-xs font-bold text-slate-500">
                {isAdmin
                  ? `${completedCount} de ${periodicityFilteredEventos.length} concluídas`
                  : `${periodicityFilteredEventos.length} ${periodicityFilteredEventos.length === 1 ? 'evento' : 'eventos'}`}
              </span>
            </div>

            {isAdmin && (
              <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg w-fit">
                {[
                  { id: 'all', label: 'Todas' },
                  { id: 'pending', label: 'Pendentes' },
                  { id: 'completed', label: 'Concluídas' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id as 'all' | 'pending' | 'completed')}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer',
                      statusFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {isAdmin && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                  Classificar por:
                </span>
                {[
                  { id: 'all', label: `Todas (${visibleEventos.length})`, icon: null },
                  { id: 'permanente', label: `Permanentes • Todo ano (${permanentCount})`, icon: Repeat },
                  { id: 'transitoria', label: `Transitórias • Aleatórias (${transitoryCount})`, icon: CalendarClock },
                ].map((item) => {
                  const Icon = item.icon;
                  const isSelected = classificationFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setClassificationFilter(item.id as 'all' | 'permanente' | 'transitoria')}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer',
                        isSelected
                          ? item.id === 'permanente'
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                            : item.id === 'transitoria'
                              ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                              : 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      )}
                    >
                      {Icon && <Icon size={13} />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                  Periodicidade:
                </span>
                <button
                  type="button"
                  onClick={() => setPeriodicityFilter('all')}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer',
                    periodicityFilter === 'all'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  )}
                >
                  <span>Todas ({orgaoFilteredEventos.length})</span>
                </button>
                {(['diario', 'bimestral', 'trimestral', 'semestral', 'anual'] as const).map((perKey) => {
                  const meta = PERIODICIDADE_CONFIG[perKey];
                  const isSelected = periodicityFilter === perKey;
                  const count = periodicityCounts[perKey];
                  const Icon =
                    perKey === 'diario'
                      ? Sun
                      : perKey === 'anual'
                        ? Repeat
                        : perKey === 'bimestral' || perKey === 'trimestral'
                          ? Layers
                          : CalendarRange;
                  return (
                    <button
                      key={perKey}
                      type="button"
                      onClick={() => setPeriodicityFilter(perKey)}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer',
                        isSelected
                          ? meta.activeFilterClass
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      )}
                    >
                      <Icon size={13} />
                      <span>
                        {perKey === 'trimestral' ? 'Trimestral' : meta.label} ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {orgaoOptions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                Órgão Emissor:
              </span>
              <button
                type="button"
                onClick={() => setOrgaoFilter('all')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer',
                  orgaoFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                )}
              >
                <span>Todos ({classifiedEventos.length})</span>
              </button>
              {orgaoOptions.map((orgao) => {
                const isSelected = orgaoFilter === orgao;
                const count = classifiedEventos.filter((e) => (e.orgao_emissor || '').trim() === orgao).length;
                return (
                  <button
                    key={orgao}
                    type="button"
                    onClick={() => setOrgaoFilter(orgao)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer',
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    )}
                  >
                    <Building2 size={13} />
                    <span>{orgao} ({count})</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-16 bg-slate-50 animate-pulse" />
            ))
          ) : filteredEventos.length === 0 ? (
            <div className="py-16 text-center text-slate-400 italic text-sm">
              {t.calendar.noEvents}
            </div>
          ) : (
            filteredEventos.map((evento) => {
              const { startDate: eventDate, endDate: eventEndDate } = getEffectiveEventDates(evento);
              const isPeriod = evento.tipo_data === 'periodo' && !!evento.data_fim;
              const isPermanente = evento.tipo_tarefa === 'permanente';
              const periodicidadeMeta =
                evento.periodicidade && evento.periodicidade !== 'nenhuma'
                  ? PERIODICIDADE_CONFIG[evento.periodicidade]
                  : null;
              const checked = isEventChecked(evento);

              const today = new Date();
              today.setHours(0, 0, 0, 0);

              const startDateZero = new Date(eventDate);
              startDateZero.setHours(0, 0, 0, 0);

              const endDateZero = eventEndDate ? new Date(eventEndDate) : null;
              if (endDateZero) endDateZero.setHours(23, 59, 59, 999);

              const isCurrentlyActive = isPeriod && endDateZero && today >= startDateZero && today <= endDateZero;
              const diffTime = startDateZero.getTime() - today.getTime();
              const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
              const isUpcoming = diffDays >= 0 && diffDays <= 7;
              const isToday = diffDays === 0;

              const dateLabel = isPeriod && eventEndDate
                ? `${eventDate.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })} até ${eventEndDate.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}`
                : eventDate.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });

              return (
                <div
                  key={evento.id}
                  onClick={() => openViewModal(evento)}
                  className={cn(
                    'group flex items-center justify-between gap-3 sm:gap-4 px-3.5 sm:px-5 py-3.5 transition-colors cursor-pointer',
                    checked ? 'bg-slate-50/80 hover:bg-slate-100/80' : 'bg-white hover:bg-blue-50/40'
                  )}
                >
                  {/* Lado esquerdo: faixa de cor + título e data */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className={cn('w-1.5 h-10 rounded-full shrink-0', checked ? 'bg-emerald-500' : evento.cor)} />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4
                          className={cn(
                            'text-sm sm:text-base font-bold truncate transition-colors',
                            checked ? 'line-through text-slate-400' : 'text-slate-800 group-hover:text-blue-700'
                          )}
                        >
                          {evento.titulo}
                        </h4>
                        {evento.orgao_emissor && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide shrink-0 border',
                              checked
                                ? 'bg-slate-50 text-slate-400 border-slate-200'
                                : 'bg-slate-100 text-slate-800 border-slate-300'
                            )}
                          >
                            <Building2 size={11} className="shrink-0 text-slate-500" />
                            <span className={checked ? 'text-slate-400' : 'text-slate-500'}>Órg.:</span>
                            <span>{evento.orgao_emissor}</span>
                          </span>
                        )}
                        {evento.target_turma_id && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide shrink-0 border',
                              checked
                                ? 'bg-slate-50 text-slate-400 border-slate-200'
                                : 'bg-teal-50 text-teal-800 border-teal-200'
                            )}
                          >
                            <Users size={11} className="shrink-0 text-teal-600" />
                            <span>
                              {evento.target_turma_nome ||
                                turmasList.find((tm) => tm.id === evento.target_turma_id)?.nome ||
                                'Turma Vinculada'}
                            </span>
                          </span>
                        )}
                        {isAdmin && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 border',
                              isPermanente
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            )}
                          >
                            {isPermanente ? <Repeat size={10} /> : <CalendarClock size={10} />}
                            {isPermanente ? 'Permanente' : 'Transitória'}
                          </span>
                        )}
                        {isAdmin && periodicidadeMeta && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 border',
                              periodicidadeMeta.badgeClass
                            )}
                          >
                            <Clock size={10} />
                            {periodicidadeMeta.label}
                          </span>
                        )}
                        {!checked && isPeriod && isCurrentlyActive && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 shrink-0">
                            <Flame size={10} />
                            Ativo
                          </span>
                        )}
                        {!checked && !isPeriod && isUpcoming && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0',
                              isToday ? 'bg-amber-100 text-amber-700' : 'bg-blue-50 text-blue-700'
                            )}
                          >
                            <Bell size={10} />
                            {isToday ? 'Hoje' : `${diffDays}d`}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                        {isPeriod ? (
                          <CalendarRange size={13} className="shrink-0 text-indigo-500" />
                        ) : (
                          <CalendarIcon size={13} className="shrink-0 text-slate-400" />
                        )}
                        <span className={cn('font-medium truncate', checked && 'text-slate-400')}>
                          {dateLabel}
                          {isAdmin &&
                            (periodicidadeMeta
                              ? ` (${periodicidadeMeta.repeatNote})`
                              : isPermanente
                                ? ' (Repete todo ano)'
                                : '')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Lado direito: ações (se permitidas) + caixinha de checklist */}
                  <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                    {(isAdmin || (profile && evento.creator_id === profile.id)) && (
                      <div className="flex items-center gap-1">
                        {eventToDelete === evento.id ? (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-1 bg-rose-50 p-1 rounded-lg border border-rose-100"
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDelete(evento.id);
                              }}
                              className="p-1 px-2 text-[10px] font-bold text-rose-600 hover:bg-rose-100 rounded cursor-pointer"
                            >
                              {t.common.confirm || 'Sim'}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEventToDelete(null);
                              }}
                              className="p-1 px-2 text-[10px] font-bold text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                            >
                              {t.common.cancel || 'Não'}
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditModal(evento);
                              }}
                              className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                              title={t.common.edit}
                            >
                              <Edit2 size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEventToDelete(evento.id);
                              }}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                              title={t.common.delete}
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {/* Caixinha do checklist no lado direito (exclusiva do administrador) */}
                    {isAdmin && (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        aria-label={checked ? `Desmarcar ${evento.titulo}` : `Marcar ${evento.titulo} como concluída`}
                        title={checked ? 'Desmarcar tarefa' : 'Marcar como concluída'}
                        disabled={togglingId === evento.id}
                        onClick={(e) => handleToggleChecklist(evento, e)}
                        className={cn(
                          'w-7 h-7 sm:w-8 sm:h-8 rounded-lg border-2 flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0',
                          checked
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                            : 'bg-white border-slate-300 hover:border-blue-600 text-transparent'
                        )}
                      >
                        <Check size={16} strokeWidth={3} className={checked ? 'opacity-100' : 'opacity-0'} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Modal Visualização */}
      <AnimatePresence>
        {viewingEvent && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setViewingEvent(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className={cn("h-3 w-full shrink-0", viewingEvent.cor)} />
              
              <div className="p-8 overflow-y-auto custom-scrollbar">
                <div className="flex items-center gap-4 mb-6">
                  <div className={cn("p-4 rounded-2xl text-white shadow-lg", viewingEvent.cor)}>
                    {viewingEvent.tipo_data === 'periodo' ? <CalendarRange size={24} /> : <CalendarIcon size={24} />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      {isAdmin && (
                        <span className={cn(
                          "px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1",
                          viewingEvent.tipo_tarefa === 'permanente'
                            ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        )}>
                          {viewingEvent.tipo_tarefa === 'permanente' ? <Repeat size={10} /> : <CalendarClock size={10} />}
                          {viewingEvent.tipo_tarefa === 'permanente' ? 'Permanente' : 'Transitória'}
                        </span>
                      )}
                      {isAdmin && viewingEvent.periodicidade && viewingEvent.periodicidade !== 'nenhuma' && (
                        <span className={cn(
                          "px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 border",
                          PERIODICIDADE_CONFIG[viewingEvent.periodicidade].badgeClass
                        )}>
                          <Clock size={10} />
                          {PERIODICIDADE_CONFIG[viewingEvent.periodicidade].label}
                        </span>
                      )}
                      <span className={cn(
                        "px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider",
                        viewingEvent.tipo_data === 'periodo' ? "bg-indigo-50 text-indigo-700 border border-indigo-100" : "bg-slate-100 text-slate-600"
                      )}>
                        {viewingEvent.tipo_data === 'periodo' ? '🗓️ Período do Aviso' : '📌 Data Fixa'}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-widest block mb-1">
                      {(() => {
                        const { startDate: effStart, endDate: effEnd } = getEffectiveEventDates(viewingEvent);
                        return viewingEvent.tipo_data === 'periodo' && effEnd ? (
                          `${effStart.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })} até ${effEnd.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}`
                        ) : (
                          effStart.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })
                        );
                      })()}
                    </span>
                    <h3 className="text-2xl font-bold text-slate-800 leading-tight">
                      {viewingEvent.titulo}
                    </h3>
                  </div>
                </div>

                <div className="space-y-6">
                  {/* Period Cards Box */}
                  {viewingEvent.tipo_data === 'periodo' && viewingEvent.data_fim && (
                    <div className="p-4 bg-indigo-50/70 border border-indigo-100 rounded-2xl space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
                          <CalendarRange size={14} /> Intervalo do Período do Aviso
                        </span>
                        {(() => {
                          const today = new Date(); today.setHours(0,0,0,0);
                          const s = new Date(viewingEvent.data); s.setHours(0,0,0,0);
                          const e = new Date(viewingEvent.data_fim); e.setHours(23,59,59,999);
                          if (today >= s && today <= e) {
                            return <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black uppercase tracking-wider">Ativo Agora</span>;
                          } else if (today < s) {
                            return <span className="px-2 py-0.5 rounded-full bg-indigo-500 text-white text-[10px] font-black uppercase tracking-wider">Agendado</span>;
                          } else {
                            return <span className="px-2 py-0.5 rounded-full bg-slate-400 text-white text-[10px] font-black uppercase tracking-wider">Finalizado</span>;
                          }
                        })()}
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-white p-3 rounded-xl border border-indigo-100/60 shadow-xs">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Início</span>
                          <span className="text-xs font-bold text-slate-800">
                            {new Date(viewingEvent.data).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                          </span>
                        </div>
                        <div className="bg-white p-3 rounded-xl border border-indigo-100/60 shadow-xs">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Término</span>
                          <span className="text-xs font-bold text-slate-800">
                            {new Date(viewingEvent.data_fim).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {viewingEvent.orgao_emissor && (
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] block mb-2">
                        Órgão Emissor do Documento
                      </label>
                      <div className="flex items-center gap-3 py-3 px-4 bg-slate-50 border border-slate-200 rounded-xl">
                        <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                          <Building2 size={16} />
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                            Órg.:
                          </span>
                          <span className="text-sm font-black text-slate-900 uppercase">
                            {viewingEvent.orgao_emissor}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {viewingEvent.uniforme_dia && (
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] block mb-2">
                        Uniforme do Dia
                      </label>
                      <div className="flex items-center gap-3 py-3 px-4 bg-teal-50 border border-teal-100/50 rounded-xl">
                        <span className="text-xl">🥋</span>
                        <div className="flex flex-col">
                          <span className="text-[10px] font-black text-teal-800 uppercase tracking-widest leading-none mb-1">Uniforme Orientado</span>
                          <span className="text-xs font-bold text-teal-700 uppercase leading-none">{viewingEvent.uniforme_dia}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {isAdmin && (
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] block mb-2">
                        Público-Alvo
                      </label>
                      <div className="flex flex-wrap gap-2 py-3 px-4 bg-slate-50 border border-slate-100 rounded-xl">
                        {viewingEvent.is_exclusive ? (
                          <div className="flex items-center gap-1.5 text-slate-500 text-xs font-bold uppercase tracking-wider">
                            <span>👤 Rotina Exclusiva (Pessoal)</span>
                          </div>
                        ) : !viewingEvent.exibir_aluno && !viewingEvent.exibir_instrutor && !viewingEvent.exibir_monitor && !viewingEvent.target_turma_id ? (
                          <div className="flex items-center gap-1.5 text-amber-600 text-xs font-bold uppercase tracking-wider">
                            <span>🔒 Somente Administradores (Privado)</span>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="text-xs text-slate-400 font-medium">Exibida para:</span>
                            <div className="flex flex-wrap gap-2">
                              {viewingEvent.exibir_instrutor !== false && (
                                <span className="px-2 py-0.5 rounded-md bg-purple-50 border border-purple-100 text-purple-700 text-[10px] font-bold uppercase tracking-wide">
                                  Instrutores
                                </span>
                              )}
                              {viewingEvent.exibir_aluno !== false && (
                                <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-100 text-blue-700 text-[10px] font-bold uppercase tracking-wide">
                                  Alunos
                                </span>
                              )}
                              {(viewingEvent.exibir_monitor === true || Boolean(viewingEvent.target_turma_id)) && (
                                <span className="px-2 py-0.5 rounded-md bg-teal-50 border border-teal-100 text-teal-700 text-[10px] font-bold uppercase tracking-wide">
                                  {viewingEvent.target_turma_id && viewingEvent.exibir_monitor !== true
                                    ? 'Monitor da Turma'
                                    : 'Monitores'}
                                </span>
                              )}
                              <span
                                className={cn(
                                  "px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide border",
                                  viewingEvent.exibir_barra_admin !== false
                                    ? "bg-slate-900 border-slate-800 text-blue-300"
                                    : "bg-slate-100 border-slate-200 text-slate-400"
                                )}
                              >
                                {viewingEvent.exibir_barra_admin !== false ? 'Barra do Admin: Ativa' : 'Barra do Admin: Oculta'}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {viewingEvent.target_turma_id && (
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] block mb-2">
                        Turma Vinculada
                      </label>
                      <div className="flex items-center gap-2.5 py-2.5 px-4 bg-teal-50/70 border border-teal-100 rounded-xl w-fit">
                        <Users size={15} className="text-teal-700 shrink-0" />
                        <span className="text-xs font-bold text-teal-900 uppercase tracking-wide">
                          {viewingEvent.target_turma_nome ||
                            turmasList.find((tm) => tm.id === viewingEvent.target_turma_id)?.nome ||
                            'Turma Vinculada'}
                        </span>
                      </div>
                    </div>
                  )}

                  {viewingEvent.target_grupo && (
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] block mb-2">
                        Grupo de Visualização
                      </label>
                      <div className="flex items-center gap-2.5 py-2.5 px-4 bg-slate-50 border border-slate-100 rounded-xl w-fit">
                        <span className="text-base">🏢</span>
                        <span className={cn(
                          "px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide border",
                          viewingEvent.target_grupo === 'GAT' ? "bg-teal-50 border-teal-100 text-teal-700" :
                          viewingEvent.target_grupo === 'MAN' ? "bg-indigo-50 border-indigo-100 text-indigo-700" :
                          "bg-slate-100 border-slate-200 text-slate-600"
                        )}>
                          {viewingEvent.target_grupo === 'AMBOS' ? 'Ambos (GAT / MAN)' : viewingEvent.target_grupo}
                        </span>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] block mb-3">
                      {t.calendar.eventDescription || 'Descrição'}
                    </label>
                    <div className="bg-slate-50 rounded-xl p-5 border border-slate-100 min-h-[120px]">
                      <p className="text-slate-600 leading-relaxed whitespace-pre-wrap">
                        {viewingEvent.descricao || t.common.noneFound}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 py-4 px-2 bg-blue-50/50 rounded-xl border border-blue-100/50 hover:bg-blue-50 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-blue-600 shadow-sm border border-blue-100">
                        <Clock size={18} />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Horário</span>
                        <span className="text-sm font-bold text-slate-800">
                          {new Date(viewingEvent.data).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-8 flex flex-wrap gap-3">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleToggleChecklist(viewingEvent)}
                      className={cn(
                        "px-4 py-3 rounded-xl text-sm font-bold transition-colors flex items-center gap-2 border cursor-pointer",
                        isEventChecked(viewingEvent)
                          ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                          : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                      )}
                    >
                      <CheckCircle2 size={16} />
                      {isEventChecked(viewingEvent) ? 'Concluída' : 'Marcar como Concluída'}
                    </button>
                  )}
                  <button 
                    type="button"
                    onClick={() => setViewingEvent(null)}
                    className="flex-1 py-3 bg-slate-100 text-slate-700 rounded-xl text-sm font-bold hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    {t.common.close || 'Fechar'}
                  </button>
                  {(isAdmin || (profile && viewingEvent.creator_id === profile.id)) && (
                    <button 
                      type="button"
                      onClick={() => {
                        const evt = viewingEvent;
                        setViewingEvent(null);
                        openEditModal(evt);
                      }}
                      className="px-6 py-3 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-700 transition-colors shadow-lg shadow-blue-500/20 flex items-center gap-2 cursor-pointer"
                    >
                      <Edit2 size={16} />
                      {t.common.edit}
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Cadastro/Edição */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden"
            >
              <form onSubmit={handleSubmit} className="flex flex-col max-h-[90vh]">
                <div className="p-6 border-b border-slate-100 shrink-0">
                  <h3 className="text-lg font-bold text-slate-800">
                    {editingEvent ? t.calendar.editEvent : t.calendar.newEvent}
                  </h3>
                </div>
                
                <div className="p-6 space-y-4 overflow-y-auto custom-scrollbar">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">{t.calendar.eventName}</label>
                    <input 
                      required
                      value={formData.titulo}
                      onChange={(e) => setFormData(prev => ({ ...prev, titulo: e.target.value }))}
                      className="w-full px-4 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/10 outline-none"
                    />
                  </div>
                  
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">{t.calendar.eventDescription}</label>
                    <textarea 
                      value={formData.descricao}
                      onChange={(e) => setFormData(prev => ({ ...prev, descricao: e.target.value }))}
                      rows={3}
                      className="w-full px-4 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/10 outline-none resize-none"
                    />
                  </div>

                  {/* Órgão Emissor do Documento */}
                  <div className="space-y-2.5 p-4 bg-slate-50 border border-slate-200/80 rounded-2xl">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                          <Building2 size={14} className="text-slate-600" />
                          Órgão Emissor do Documento
                        </label>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Indique qual órgão emite o documento referente a esta tarefa.
                        </p>
                      </div>
                      {formData.orgao_emissor && (
                        <button
                          type="button"
                          onClick={() => setFormData(prev => ({ ...prev, orgao_emissor: '' }))}
                          className="text-[10px] font-bold text-slate-600 hover:text-slate-900 underline cursor-pointer shrink-0"
                        >
                          Limpar
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      placeholder="Informe o órgão que emite o documento (Ex: MAN, GAT, Comando, Secretaria...)"
                      value={formData.orgao_emissor}
                      onChange={(e) => setFormData(prev => ({ ...prev, orgao_emissor: e.target.value }))}
                      className="w-full px-4 py-2 border border-slate-200 bg-white rounded-lg text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500/20 outline-none placeholder:text-slate-400"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase mr-1">Sugestões:</span>
                      {['MAN', 'GAT', 'Comando', 'Secretaria', 'DPC', 'CIAGA'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setFormData(prev => ({ ...prev, orgao_emissor: preset }))}
                          className={cn(
                            'px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer',
                            formData.orgao_emissor.trim().toUpperCase() === preset.toUpperCase()
                              ? 'bg-slate-900 text-white border-slate-900 font-black'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          )}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Classificação da Tarefa e Periodicidade (somente administradores) */}
                  {isAdmin && (
                    <>
                      <div className="space-y-2 p-4 bg-slate-50 border border-slate-200/80 rounded-2xl">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-wider block">
                          Classificação da Tarefa
                        </label>
                        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-200/60 rounded-xl">
                          <button
                            type="button"
                            onClick={() =>
                              setFormData((prev) => ({
                                ...prev,
                                tipo_tarefa: 'permanente',
                                periodicidade: prev.periodicidade === 'nenhuma' ? 'anual' : prev.periodicidade,
                              }))
                            }
                            className={cn(
                              "flex flex-col items-center justify-center gap-0.5 py-2.5 px-2 text-xs font-bold rounded-lg transition-all cursor-pointer",
                              formData.tipo_tarefa === 'permanente'
                                ? "bg-white text-indigo-700 shadow-sm font-black"
                                : "text-slate-500 hover:text-slate-800"
                            )}
                          >
                            <span className="flex items-center gap-1.5">
                              <Repeat size={14} />
                              Permanente
                            </span>
                            <span className="text-[10px] font-medium opacity-80">Repete por ciclo</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, tipo_tarefa: 'transitoria' }))}
                            className={cn(
                              "flex flex-col items-center justify-center gap-0.5 py-2.5 px-2 text-xs font-bold rounded-lg transition-all cursor-pointer",
                              formData.tipo_tarefa === 'transitoria'
                                ? "bg-white text-amber-700 shadow-sm font-black"
                                : "text-slate-500 hover:text-slate-800"
                            )}
                          >
                            <span className="flex items-center gap-1.5">
                              <CalendarClock size={14} />
                              Transitória
                            </span>
                            <span className="text-[10px] font-medium opacity-80">Ocorrência aleatória</span>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2 p-4 bg-slate-50 border border-slate-200/80 rounded-2xl">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-wider block">
                          Periodicidade do Evento
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-1.5 bg-slate-200/60 rounded-xl">
                          <button
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, periodicidade: 'nenhuma' }))}
                            className={cn(
                              "flex flex-col items-center justify-center gap-0.5 py-2 px-2 text-xs font-bold rounded-lg transition-all cursor-pointer",
                              formData.periodicidade === 'nenhuma'
                                ? "bg-white text-slate-900 shadow-sm font-black"
                                : "text-slate-500 hover:text-slate-800"
                            )}
                          >
                            <span>Única / Eventual</span>
                            <span className="text-[10px] font-medium opacity-75">Sem repetição</span>
                          </button>
                          {(['diario', 'bimestral', 'trimestral', 'semestral', 'anual'] as const).map((perKey) => {
                            const meta = PERIODICIDADE_CONFIG[perKey];
                            const isActive = formData.periodicidade === perKey;
                            return (
                              <button
                                key={perKey}
                                type="button"
                                onClick={() => setFormData(prev => ({ ...prev, periodicidade: perKey }))}
                                className={cn(
                                  "flex flex-col items-center justify-center gap-0.5 py-2 px-2 text-xs font-bold rounded-lg transition-all cursor-pointer",
                                  isActive ? meta.activeModalClass : "text-slate-500 hover:text-slate-800"
                                )}
                              >
                                <span>{meta.label}</span>
                                <span className="text-[10px] font-medium opacity-75">{meta.subtitle}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Seleção do Tipo de Data: Data Fixa ou Período do Aviso */}
                  <div className="space-y-2 p-4 bg-slate-50 border border-slate-200/80 rounded-2xl">
                    <label className="text-xs font-bold text-slate-600 uppercase tracking-wider block">
                      {t.calendar.dateType || 'Tipo de Data da Rotina'}
                    </label>
                    <div className="grid grid-cols-2 gap-2 p-1 bg-slate-200/60 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, tipo_data: 'fixa' }))}
                        className={cn(
                          "flex items-center justify-center gap-2 py-2 text-xs font-bold rounded-lg transition-all",
                          formData.tipo_data === 'fixa'
                            ? "bg-white text-blue-700 shadow-sm font-black"
                            : "text-slate-500 hover:text-slate-800"
                        )}
                      >
                        <CalendarIcon size={14} />
                        {t.calendar.fixedDate || 'Data Fixa'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ 
                          ...prev, 
                          tipo_data: 'periodo',
                          data_fim: prev.data_fim || prev.data 
                        }))}
                        className={cn(
                          "flex items-center justify-center gap-2 py-2 text-xs font-bold rounded-lg transition-all",
                          formData.tipo_data === 'periodo'
                            ? "bg-white text-indigo-700 shadow-sm font-black"
                            : "text-slate-500 hover:text-slate-800"
                        )}
                      >
                        <CalendarRange size={14} />
                        {t.calendar.periodNotice || 'Período do Aviso'}
                      </button>
                    </div>

                    {formData.tipo_data === 'fixa' ? (
                      <div className="pt-2">
                        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                          {t.calendar.eventDate || 'Data da Rotina'}
                        </label>
                        <input 
                          required
                          type="date"
                          value={formData.data}
                          onChange={(e) => setFormData(prev => ({ ...prev, data: e.target.value }))}
                          className="w-full px-4 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/10 outline-none bg-white"
                        />
                      </div>
                    ) : (
                      <div className="pt-2 space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                              {t.calendar.startDate || 'Data Inicial'}
                            </label>
                            <input 
                              required
                              type="date"
                              value={formData.data}
                              onChange={(e) => {
                                const newStart = e.target.value;
                                setFormData(prev => ({
                                  ...prev,
                                  data: newStart,
                                  data_fim: prev.data_fim && prev.data_fim < newStart ? newStart : prev.data_fim
                                }));
                              }}
                              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500/10 outline-none bg-white"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                              {t.calendar.endDate || 'Data Final (Término)'}
                            </label>
                            <input 
                              required
                              type="date"
                              min={formData.data}
                              value={formData.data_fim}
                              onChange={(e) => setFormData(prev => ({ ...prev, data_fim: e.target.value }))}
                              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500/10 outline-none bg-white"
                            />
                          </div>
                        </div>
                        <div className="p-2.5 bg-indigo-50/70 border border-indigo-100 rounded-xl text-[11px] text-indigo-800 leading-tight flex items-start gap-2">
                          <span>🗓️</span>
                          <span>O aviso permanecerá ativo em destaque na agenda durante todo o intervalo compreendido entre a data inicial e a data final.</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">{t.calendar.eventColor}</label>
                    <select 
                      required
                      value={formData.cor}
                      onChange={(e) => setFormData(prev => ({ ...prev, cor: e.target.value }))}
                      className="w-full px-4 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/10 outline-none appearance-none bg-white"
                    >
                      {colors.map(c => (
                        <option key={c.value} value={c.value}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  {isAdmin && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-500 uppercase tracking-wider font-sans">Uniforme do Dia</label>
                      <input 
                        type="text"
                        placeholder="Ex: TAF, 7º B, Educação Física"
                        value={formData.uniforme_dia || ''}
                        onChange={(e) => setFormData(prev => ({ ...prev, uniforme_dia: e.target.value }))}
                        className="w-full px-4 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/10 outline-none placeholder:text-slate-300"
                      />
                    </div>
                  )}

                  {isAdmin && (
                    <div className="p-4 bg-slate-50 border border-slate-200/60 rounded-2xl space-y-3.5 mt-2">
                      <div className="flex items-center gap-2 pb-2 border-b border-slate-100/80">
                        <span className="text-lg">👁️</span>
                        <div className="flex flex-col">
                          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Público-Alvo & Visibilidade</h4>
                          <span className="text-[10px] text-slate-400 leading-none">Defina quem poderá visualizar esta rotina na agenda.</span>
                        </div>
                      </div>

                      <div className="space-y-3">
                        {/* Option: Instrutores */}
                        <label className="flex items-start gap-2.5 cursor-pointer group">
                          <input 
                            type="checkbox"
                            checked={formData.exibir_instrutor}
                            onChange={(e) => setFormData(prev => ({ ...prev, exibir_instrutor: e.target.checked }))}
                            className="mt-0.5 w-4 h-4 text-purple-600 border-slate-300 rounded focus:ring-purple-500/20 cursor-pointer transition-all"
                          />
                          <div className="flex flex-col select-none">
                            <span className="text-xs font-bold text-slate-700 group-hover:text-purple-600 transition-colors">Exibir para Instrutores</span>
                            <span className="text-[10px] text-slate-400 leading-tight">Instrutores visualizam a rotina na agenda administrativa e na barra de avisos.</span>
                          </div>
                        </label>

                        {/* Option: Alunos */}
                        <label className="flex items-start gap-2.5 cursor-pointer group">
                          <input 
                            type="checkbox"
                            checked={formData.exibir_aluno}
                            onChange={(e) => setFormData(prev => ({ ...prev, exibir_aluno: e.target.checked }))}
                            className="mt-0.5 w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500/20 cursor-pointer transition-all"
                          />
                          <div className="flex flex-col select-none">
                            <span className="text-xs font-bold text-slate-700 group-hover:text-blue-600 transition-colors">Exibir para Alunos</span>
                            <span className="text-[10px] text-slate-400 leading-tight">Alunos visualizam a rotina no calendário, no painel e na barra de avisos.</span>
                          </div>
                        </label>

                        {/* Option: Monitores */}
                        <label className="flex items-start gap-2.5 cursor-pointer group">
                          <input 
                            type="checkbox"
                            checked={formData.exibir_monitor}
                            onChange={(e) => setFormData(prev => ({ ...prev, exibir_monitor: e.target.checked }))}
                            className="mt-0.5 w-4 h-4 text-teal-600 border-slate-300 rounded focus:ring-teal-500/20 cursor-pointer transition-all"
                          />
                          <div className="flex flex-col select-none">
                            <span className="text-xs font-bold text-slate-700 group-hover:text-teal-600 transition-colors">Exibir para Monitores</span>
                            <span className="text-[10px] text-slate-400 leading-tight">Libera este evento para monitores de turma visualizarem mesmo quando for um evento geral.</span>
                          </div>
                        </label>

                        {/* Option: Barra Animada do Administrador */}
                        <label className="flex items-start gap-2.5 cursor-pointer group pt-2 border-t border-slate-200/70">
                          <input
                            type="checkbox"
                            checked={formData.exibir_barra_admin}
                            onChange={(e) => setFormData(prev => ({ ...prev, exibir_barra_admin: e.target.checked }))}
                            className="mt-0.5 w-4 h-4 text-slate-900 border-slate-300 rounded focus:ring-slate-500/20 cursor-pointer transition-all"
                          />
                          <div className="flex flex-col select-none">
                            <span className="text-xs font-bold text-slate-800 group-hover:text-blue-700 transition-colors flex items-center gap-1.5">
                              <Tv size={12} className="text-blue-600" />
                              Passar na Barra Animada do Administrador
                            </span>
                            <span className="text-[10px] text-slate-400 leading-tight">
                              Define se este evento aparece na barra animada superior exclusiva do administrador.
                            </span>
                          </div>
                        </label>

                        {/* Informative Note if private */}
                        {!formData.exibir_aluno && !formData.exibir_instrutor && !formData.exibir_monitor && !formData.target_turma_id && (
                          <div className="flex items-center gap-2 p-2.5 bg-amber-50 border border-amber-100 text-amber-800 rounded-xl animate-fade-in">
                            <span className="text-xs">🔒</span>
                            <span className="text-[10px] font-bold leading-tight">
                              Esta rotina será **Privada** (exibida somente para você).
                            </span>
                          </div>
                        )}

                        {/* Turma Específica (Opcional) */}
                        <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                            <Users size={12} className="text-teal-600" />
                            Turma Relacionada (Opcional)
                          </label>
                          <select
                            value={formData.target_turma_id}
                            onChange={(e) => {
                              const selectedId = e.target.value;
                              const selectedTurma = turmasList.find((tm) => tm.id === selectedId);
                              setFormData((prev) => ({
                                ...prev,
                                target_turma_id: selectedId,
                                target_turma_nome: selectedTurma ? formatTurmaLabel(selectedTurma) : '',
                                target_grupo:
                                  selectedTurma?.grupo_responsavel &&
                                  (selectedTurma.grupo_responsavel === 'GAT' || selectedTurma.grupo_responsavel === 'MAN')
                                    ? selectedTurma.grupo_responsavel
                                    : prev.target_grupo,
                              }));
                            }}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 bg-white focus:ring-2 focus:ring-teal-500/20 outline-none"
                          >
                            <option value="">Todas as Turmas (Evento Geral)</option>
                            {turmasList.map((tm) => (
                              <option key={tm.id} value={tm.id}>
                                {formatTurmaLabel(tm)}
                              </option>
                            ))}
                          </select>
                          <p className="text-[10px] text-slate-400 leading-tight">
                            Eventos vinculados a uma turma ficam visíveis automaticamente para o monitor (e alunos) daquela turma.
                          </p>
                        </div>

                        {/* Segmented Picker: Grupo Alvo */}
                        <div className="pt-2.5 border-t border-slate-100">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                            Grupo Visualizador (GAT / MAN / AMBOS)
                          </label>
                          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-200/40 rounded-xl">
                            {['AMBOS', 'GAT', 'MAN'].map((grupo) => (
                              <button
                                key={grupo}
                                type="button"
                                onClick={() => setFormData(prev => ({ ...prev, target_grupo: grupo }))}
                                className={cn(
                                  "py-1.5 text-[10px] font-bold rounded-lg transition-all uppercase tracking-wider",
                                  formData.target_grupo === grupo 
                                    ? "bg-white text-slate-800 shadow-sm font-black" 
                                    : "text-slate-500 hover:text-slate-700 font-medium"
                                )}
                              >
                                {grupo === 'AMBOS' ? 'Ambos' : grupo}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-6 bg-slate-50 flex items-center justify-end gap-3 border-t border-slate-100 shrink-0">
                  <button 
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800 transition-colors"
                  >
                    {t.common.cancel}
                  </button>
                  <button 
                    type="submit"
                    className="px-6 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 transition-colors shadow-sm"
                  >
                    {t.common.save}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Selecionar Eventos da Barra Animada do Administrador */}
      <AnimatePresence>
        {isMarqueeModalOpen && isAdmin && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !savingMarqueeBatch && setIsMarqueeModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 16 }}
              className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            >
              <div className="p-5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                    <Tv size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold leading-tight">
                      Barra Animada do Administrador
                    </h3>
                    <p className="text-xs text-slate-300">
                      Escolha quais eventos devem passar na sua barra animada superior.
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-bold text-blue-300 shrink-0">
                  {Object.values(marqueeSelectionMap).filter(Boolean).length} selecionados
                </span>
              </div>

              <div className="p-4 border-b border-slate-100 space-y-3 shrink-0 bg-slate-50">
                <div className="relative">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={marqueeSearch}
                    onChange={(e) => setMarqueeSearch(e.target.value)}
                    placeholder="Filtrar eventos por título ou órgão emissor..."
                    className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    Eventos com data atual ou futura aparecem na barra quando marcados.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next: Record<string, boolean> = { ...marqueeSelectionMap };
                        Object.keys(next).forEach((k) => { next[k] = true; });
                        setMarqueeSelectionMap(next);
                      }}
                      className="px-2.5 py-1 rounded-md text-xs font-bold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Marcar Todos
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next: Record<string, boolean> = { ...marqueeSelectionMap };
                        Object.keys(next).forEach((k) => { next[k] = false; });
                        setMarqueeSelectionMap(next);
                      }}
                      className="px-2.5 py-1 rounded-md text-xs font-bold bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Desmarcar Todos
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 custom-scrollbar">
                {(() => {
                  const eligible = eventos
                    .filter((evt) => !evt.is_exclusive || (profile?.id && evt.creator_id === profile.id))
                    .filter((evt) => {
                      const q = marqueeSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        evt.titulo.toLowerCase().includes(q) ||
                        (evt.orgao_emissor || '').toLowerCase().includes(q)
                      );
                    });

                  if (eligible.length === 0) {
                    return (
                      <div className="py-12 text-center text-sm text-slate-400 italic">
                        Nenhum evento encontrado.
                      </div>
                    );
                  }

                  const todayZero = new Date();
                  todayZero.setHours(0, 0, 0, 0);

                  return eligible.map((evt) => {
                    const isChecked = Boolean(marqueeSelectionMap[evt.id]);
                    const endRef = new Date(evt.tipo_data === 'periodo' && evt.data_fim ? evt.data_fim : evt.data);
                    endRef.setHours(23, 59, 59, 999);
                    const isExpired = todayZero > endRef;
                    const dateStr =
                      evt.tipo_data === 'periodo' && evt.data_fim
                        ? `${new Date(evt.data).toLocaleDateString('pt-BR')} até ${new Date(evt.data_fim).toLocaleDateString('pt-BR')}`
                        : new Date(evt.data).toLocaleDateString('pt-BR');

                    return (
                      <label
                        key={evt.id}
                        className={cn(
                          'flex items-center justify-between gap-3 px-5 py-3.5 cursor-pointer transition-colors',
                          isChecked ? 'bg-blue-50/50 hover:bg-blue-50' : 'bg-white hover:bg-slate-50'
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) =>
                              setMarqueeSelectionMap((prev) => ({
                                ...prev,
                                [evt.id]: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500/20 cursor-pointer shrink-0"
                          />
                          <div className={cn('w-1.5 h-8 rounded-full shrink-0', evt.cor)} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-slate-800 truncate">
                                {evt.titulo}
                              </span>
                              {evt.orgao_emissor && (
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold uppercase shrink-0">
                                  Órg.: {evt.orgao_emissor}
                                </span>
                              )}
                              {isExpired && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold shrink-0">
                                  Data passada
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-slate-500 block mt-0.5">
                              {dateStr}
                            </span>
                          </div>
                        </div>
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 border',
                            isChecked
                              ? 'bg-slate-900 text-blue-300 border-slate-800'
                              : 'bg-slate-100 text-slate-400 border-slate-200'
                          )}
                        >
                          {isChecked ? 'Na Barra' : 'Oculto'}
                        </span>
                      </label>
                    );
                  });
                })()}
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  disabled={savingMarqueeBatch}
                  onClick={() => setIsMarqueeModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={savingMarqueeBatch}
                  onClick={handleSaveMarqueeSelection}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-sm font-bold transition-colors shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {savingMarqueeBatch ? 'Salvando...' : 'Salvar Seleção da Barra'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================================= */}
      {/* RELAÇÃO OFICIAL IMPRIMÍVEL / PDF — AGENDA ADMINISTRATIVA NUMERADA         */}
      {/* ========================================================================= */}
      <div
        id="agenda-administrativa-printable"
        data-document-sheet="true"
        className="hidden print:block official-document-sheet bg-white text-slate-950 px-8 py-6 w-full box-border"
        style={{ fontFamily: "'Liberation Sans', Arial, Helvetica, sans-serif" }}
      >
        <div className="flex flex-col justify-between min-h-[188mm] w-full">
        <div>
        {/* Cabeçalho Institucional da Missão com Logo em Destaque */}
        <header className="mb-4">
          <div
            className="h-[4px] w-full bg-[#002776] mb-3"
            style={{
              backgroundColor: '#002776',
              WebkitPrintColorAdjust: 'exact',
              printColorAdjust: 'exact',
            }}
          />

          <div className="flex flex-col items-center text-center">
            <div className="flex items-center justify-center w-full gap-6 mb-2">
              <div className="flex-1 border-t border-slate-300" />
              <div className="shrink-0 flex items-center justify-center px-2">
                <img
                  src={logoSrc}
                  alt="Brasão Oficial da Missão"
                  className="object-contain shrink-0 block"
                  style={{ width: '108px', height: '96px' }}
                />
              </div>
              <div className="flex-1 border-t border-slate-300" />
            </div>

            <h1 className="text-[11px] font-black uppercase tracking-[0.14em] text-slate-900 leading-tight">
              MISSÃO DE ASSESSORIA NAVAL DO BRASIL EM SÃO TOMÉ E PRÍNCIPE
            </h1>
            <h2 className="text-[13px] font-black uppercase tracking-[0.08em] text-[#002776] leading-tight mt-0.5">
              ESCOLA DE FORMAÇÃO E APERFEIÇOAMENTO MILITAR
            </h2>
          </div>

          <div
            className="mt-2.5 px-3.5 py-2 border-t border-slate-300 border-b-2 border-[#002776] bg-slate-50 flex items-center justify-between gap-4"
            style={{
              backgroundColor: '#f8fafc',
              borderBottomColor: '#002776',
              WebkitPrintColorAdjust: 'exact',
              printColorAdjust: 'exact',
            }}
          >
            <div className="min-w-0">
              <p className="text-[12.5px] font-black uppercase tracking-[0.06em] text-slate-950 leading-tight">
                RELAÇÃO DA AGENDA ADMINISTRATIVA
              </p>
              <p className="text-[9px] font-semibold text-slate-600 mt-0.5 leading-snug">
                {activeFiltersSummary}
              </p>
            </div>

            <div className="text-right shrink-0 space-y-0.5 font-mono tabular-nums text-[9px] text-slate-700">
              <div>
                Emissão: {new Date().toLocaleDateString('pt-BR')}{' '}
                {new Date().toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>
              <div className="font-bold text-slate-900">
                Total: {filteredEventos.length}{' '}
                {filteredEventos.length === 1 ? 'registro' : 'registros'}
              </div>
            </div>
          </div>
        </header>

        {/* Tabela Numerada da Agenda Administrativa */}
        <table className="w-full border-collapse border border-slate-400 text-[10px]">
          <thead>
            <tr
              className="bg-[#002776] text-white"
              style={{
                backgroundColor: '#002776',
                color: '#ffffff',
                WebkitPrintColorAdjust: 'exact',
                printColorAdjust: 'exact',
              }}
            >
              <th
                className="py-2 px-2 border border-slate-400 text-center font-black uppercase tracking-wider w-[44px] text-white"
                style={{ color: '#ffffff' }}
              >
                Nº
              </th>
              <th
                className="py-2 px-2.5 border border-slate-400 text-left font-black uppercase tracking-wider w-[132px] text-white"
                style={{ color: '#ffffff' }}
              >
                Periodicidade
              </th>
              <th
                className="py-2 px-2.5 border border-slate-400 text-left font-black uppercase tracking-wider text-white"
                style={{ color: '#ffffff' }}
              >
                Evento / Descrição
              </th>
              <th
                className="py-2 px-2.5 border border-slate-400 text-left font-black uppercase tracking-wider w-[156px] text-white"
                style={{ color: '#ffffff' }}
              >
                Órgão Emissor
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredEventos.map((evento, idx) => {
              const periodicidadeMeta =
                evento.periodicidade && evento.periodicidade !== 'nenhuma'
                  ? PERIODICIDADE_CONFIG[evento.periodicidade]
                  : null;
              const isPermanente = evento.tipo_tarefa === 'permanente';
              const periodicidadeText = periodicidadeMeta
                ? periodicidadeMeta.label
                : isPermanente
                  ? 'Anual'
                  : '—';

              return (
                <tr
                  key={`print-${evento.id}`}
                  className={idx % 2 === 1 ? 'bg-slate-50/80' : 'bg-white'}
                  style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
                >
                  <td className="py-2 px-2 border border-slate-300 text-center font-mono tabular-nums font-bold text-slate-900 align-top">
                    {String(idx + 1).padStart(2, '0')}
                  </td>
                  <td className="py-2 px-2.5 border border-slate-300 font-semibold text-slate-800 align-top leading-snug">
                    {periodicidadeText}
                  </td>
                  <td className="py-2 px-2.5 border border-slate-300 align-top">
                    <div className="font-bold text-slate-950 leading-snug">
                      {evento.titulo}
                    </div>
                    {evento.descricao && (
                      <div className="text-[9.5px] text-slate-700 mt-0.5 leading-snug whitespace-pre-wrap">
                        {evento.descricao}
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-2.5 border border-slate-300 text-slate-800 align-top leading-snug">
                    {evento.orgao_emissor || '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>

        {/* Rodapé Oficial */}
        <footer className="mt-auto pt-4">
          <div className="pt-2 border-t border-slate-400 flex items-center justify-between text-[8.5px] font-bold uppercase text-slate-600 tracking-wide">
            <span>MISSÃO DE ASSESSORIA NAVAL DO BRASIL EM SÃO TOMÉ E PRÍNCIPE</span>
            <span>RELAÇÃO DA AGENDA ADMINISTRATIVA &middot; USO INTERNO</span>
          </div>
        </footer>
        </div>
      </div>
    </div>
  );
}

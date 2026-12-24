'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useUser } from '@/lib/auth/UserContext';
import { motion } from 'motion/react';
import Link from 'next/link';
import { Bell, Anchor } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Evento {
  id: string;
  titulo: string;
  descricao?: string;
  data: string;
  cor: string;
  exibir_aluno?: boolean;
  exibir_instrutor?: boolean;
  exibir_monitor?: boolean;
  exibir_barra_admin?: boolean;
  target_grupo?: string;
  target_turma_id?: string;
  uniforme_dia?: string;
  creator_id?: string;
  is_exclusive?: boolean;
}

interface EvaluationFormBanner {
  id: string;
  nome: string;
  status?: string;
  data_fim?: string | null;
  data_postergacao?: string | null;
  liberar_formularios?: boolean;
}

interface EventMarqueeProps {
  thought?: { texto: string; autor: string } | null;
}

export function EventMarquee({ thought }: EventMarqueeProps = {}) {
  const { isAluno, profile, isAdmin } = useUser();
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [pensamento, setPensamento] = useState<{ texto: string; autor: string } | null>(null);
  const [evaluationBanners, setEvaluationBanners] = useState<EvaluationFormBanner[]>([]);
  const [loading, setLoading] = useState(true);

  const formatBannerDate = (dateStr?: string | null) => {
    if (!dateStr) return null;
    try {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        return `${parts[2].slice(0, 2)}/${parts[1]}/${parts[0]}`;
      }
      return new Date(dateStr).toLocaleDateString('pt-BR');
    } catch (e) {
      return null;
    }
  };

  useEffect(() => {
    const fetchEvaluationBanners = async () => {
      try {
        const { data, error } = await supabase
          .from('turmas')
          .select('id, nome, status, data_fim, data_postergacao, liberar_formularios')
          .eq('liberar_formularios', true)
          .is('deleted_at', null);

        if (error) {
          console.warn('Could not load evaluation banners:', error.message);
          return;
        }

        if (data) {
          // Filtrar apenas turmas que não estão canceladas
          const filtered = data.filter((t: any) => t.status !== 'cancelada');
          setEvaluationBanners(filtered);
        }
      } catch (err) {
        console.warn('Catch fetching evaluation banners:', err);
      }
    };

    fetchEvaluationBanners();
    const bannerInterval = setInterval(fetchEvaluationBanners, 3 * 60 * 1000);
    return () => clearInterval(bannerInterval);
  }, []);

  useEffect(() => {
    if (thought) return;
    const fetchPensamento = async () => {
      try {
        const res = await fetch('/api/v1/pensamento-dia');
        if (res.ok) {
          const contentType = res.headers.get('content-type');
          if (contentType && contentType.includes('application/json')) {
            const json = await res.json();
            if (json.success && json.data && json.data.texto) {
              setPensamento(json.data);
            }
          }
        }
      } catch (err) {
        // Quietly failover during transitionary server reload phases
      }
    };
    fetchPensamento();
  }, [thought]);

  const activeThought = thought || pensamento;

  useEffect(() => {
    const fetchEventos = async () => {
      try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        let data: any[] | null = null;
        const { data: primaryData, error } = await supabase
          .from('eventos')
          .select('id, titulo, descricao, data, data_fim, tipo_data, cor, exibir_aluno, exibir_instrutor, exibir_monitor, uniforme_dia, creator_id, is_exclusive')
          .order('data', { ascending: true })
          .limit(100);
        
        data = primaryData;

        // Dynamic fallback with multi-column grace handling if columns don't exist yet
        if (error) {
          const { data: secondaryData, error: secondaryError } = await supabase
            .from('eventos')
            .select('id, titulo, descricao, data, data_fim, tipo_data, cor, exibir_aluno, exibir_instrutor, uniforme_dia, creator_id, is_exclusive')
            .order('data', { ascending: true })
            .limit(25);

          if (!secondaryError) {
            data = secondaryData;
          } else {
            const { data: fallbackData, error: fallbackError } = await supabase
              .from('eventos')
              .select('id, titulo, descricao, data, cor, exibir_aluno, exibir_instrutor, uniforme_dia, creator_id, is_exclusive')
              .order('data', { ascending: true })
              .limit(25);
            
            if (fallbackError) {
              const { data: minData, error: minError } = await supabase
                .from('eventos')
                .select('id, titulo, descricao, data, cor')
                .order('data', { ascending: true })
                .limit(25);
              if (minError) {
                if (minError.code === '42P01') {
                  setEventos([]);
                  return;
                }
                console.warn('Marquee fetch failed:', minError.message || minError);
                setEventos([]);
                return;
              }
              data = minData;
            } else {
              data = fallbackData;
            }
          }
        }

        if (data) setEventos(data);
      } catch (error) {
        console.warn('Error fetching marquee events:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchEventos();
    const interval = setInterval(fetchEventos, 10 * 60 * 1000);
    const handleMarqueeUpdate = () => {
      fetchEventos();
    };
    window.addEventListener('agenda-marquee-updated', handleMarqueeUpdate);
    return () => {
      clearInterval(interval);
      window.removeEventListener('agenda-marquee-updated', handleMarqueeUpdate);
    };
  }, []);

  const filteredEventos = eventos.map(evt => {
    let desc = evt.descricao || '';
    let parsedCreatorId = evt.creator_id || null;
    let parsedIsExclusive = evt.is_exclusive === true;
    let parsedExibirInstrutor = evt.exibir_instrutor !== false;
    let parsedExibirAluno = evt.exibir_aluno !== false;
    let parsedExibirMonitor = typeof evt.exibir_monitor === 'boolean' ? evt.exibir_monitor : false;
    let parsedExibirBarraAdmin = evt.exibir_barra_admin !== false;
    let parsedTargetGrupo = evt.target_grupo || 'AMBOS';
    let parsedTargetTurmaId = evt.target_turma_id ? String(evt.target_turma_id).trim() : '';
    let parsedDataFim = (evt as any).data_fim ? (evt as any).data_fim.split('T')[0] : null;
    let parsedTipoData = ((evt as any).tipo_data as 'fixa' | 'periodo') || (parsedDataFim ? 'periodo' : 'fixa');

    // Try parsing tags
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
      desc = desc.replace(/\[target_grupo:[^\]]+\]/g, '');
    }

    const targetTurmaMatch = desc.match(/\[target_turma:([^\]]+)\]/);
    if (targetTurmaMatch) {
      parsedTargetTurmaId = targetTurmaMatch[1].trim();
      desc = desc.replace(/\[target_turma:[^\]]+\]/g, '');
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

    desc = desc
      .replace(/\[concluida:[^\]]+\]/g, '')
      .replace(/\[concluida_ano:[^\]]+\]/g, '')
      .replace(/\[concluida_ciclo:[^\]]+\]/g, '')
      .replace(/\[tipo_tarefa:[^\]]+\]/g, '')
      .replace(/\[periodicidade:[^\]]+\]/g, '')
      .replace(/\[orgao_emissor:[^\]]+\]/g, '')
      .replace(/\[target_turma_nome:[^\]]+\]/g, '')
      .trim();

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
      target_turma_id: parsedTargetTurmaId || undefined
    };
  }).filter(evt => {
    const currentUserId = profile?.id;
    const isOwner = currentUserId && evt.creator_id === currentUserId;
    const isInstrutor = profile?.role === 'instrutor';
    const isMonitor = profile?.role === 'acompanhante';

    // Date expiry check
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const eventStart = new Date(evt.data);
    eventStart.setHours(0, 0, 0, 0);

    if (evt.tipo_data === 'periodo' && evt.data_fim) {
      const eventEnd = new Date(evt.data_fim);
      eventEnd.setHours(23, 59, 59, 999);
      if (today > eventEnd) return false;
    } else {
      // For fixed date, show until end of that day
      const eventEnd = new Date(evt.data);
      eventEnd.setHours(23, 59, 59, 999);
      if (today > eventEnd) return false;
    }
    
    if (isAdmin) {
      if (evt.exibir_barra_admin === false) return false;
      if (isOwner) return true;
      if (evt.is_exclusive) return false;
      return true; // Show general ones
    } else {
      const isConvidado = profile?.role === 'convidado';
      const userTurmaId = profile?.turma_id ? String(profile.turma_id).trim() : '';
      if (isOwner) return true;
      if (evt.is_exclusive) return false;
      if (isAluno) {
        if (evt.exibir_aluno === false) return false;
        if (evt.target_turma_id && (!userTurmaId || evt.target_turma_id !== userTurmaId)) {
          return false;
        }
      }
      if (isInstrutor && evt.exibir_instrutor === false) return false;
      if (isMonitor) {
        if (evt.target_turma_id) {
          if (!userTurmaId || evt.target_turma_id !== userTurmaId) return false;
        } else if (!evt.exibir_monitor) {
          return false;
        }
      }
      if (
        (isConvidado || (!isAluno && !isInstrutor && !isMonitor)) &&
        evt.exibir_aluno === false &&
        evt.exibir_instrutor === false &&
        evt.exibir_monitor === false
      ) {
        return false;
      }

      const eventGroup = (evt.target_grupo || 'AMBOS').toUpperCase();
      const userGrp = (profile?.turma_grupo || profile?.grupo_responsavel || 'AMBOS').toUpperCase();
      if (eventGroup !== 'AMBOS' && userGrp !== 'AMBOS' && userGrp !== eventGroup) {
        return false;
      }

      return true;
    }
  });

    const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const isStudentView = isAluno || profile?.role === 'aluno';

  if (loading || isMobile) return null;
  if (filteredEventos.length === 0 && !activeThought && evaluationBanners.length === 0) return null;

  return (
    <div className={cn(
      "w-full hidden md:flex overflow-hidden h-9 items-center border-b relative z-50 shrink-0",
      isStudentView
        ? "bg-white text-black border-slate-300"
        : "bg-slate-950 text-white border-amber-400/30"
    )}>
      <div className={cn(
        "absolute left-0 top-0 bottom-0 px-4 flex items-center gap-2 z-20",
        isStudentView
          ? "bg-white text-black border-r border-slate-300"
          : "bg-blue-700 text-white border-r border-amber-400/40 shadow-[4px_0_15px_rgba(0,0,0,0.35)]"
      )}>
        {!isStudentView && <Anchor size={12} className="text-amber-300 shrink-0" />}
        <Bell size={13} className={cn("animate-pulse shrink-0", isStudentView ? "text-black" : "text-amber-200")} />
        <span className="text-[10px] font-black uppercase tracking-tighter whitespace-nowrap">Eventos Próximos</span>
      </div>
      
      <div className="flex-1 overflow-hidden">
        <motion.div
          animate={{ x: [0, -2500] }}
          transition={{ 
            duration: 55, 
            repeat: Infinity, 
            ease: "linear" 
          }}
          className="inline-flex items-center gap-16 pl-40"
        >
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={`set-${i}`} className="inline-flex items-center gap-16">
              {evaluationBanners.map((banner) => {
                const dateLimit = banner.data_postergacao || banner.data_fim;
                const formattedDate = formatBannerDate(dateLimit);
                return (
                  <div
                    key={`eval-banner-${banner.id}-${i}`}
                    className={cn(
                      "flex items-center gap-2 py-0.5 px-3 rounded-xl border mr-2",
                      isStudentView
                        ? "bg-white border-black text-black"
                        : "bg-rose-500/10 border-rose-500/30 animate-pulse shadow-[0_0_8px_rgba(244,63,94,0.2)]"
                    )}
                  >
                    <span className={cn("text-[9px] font-black uppercase tracking-widest whitespace-nowrap", isStudentView ? "text-black" : "text-rose-400")}>
                      📋 AVALIAÇÃO PÓS-ESCOLAR:
                    </span>
                    <span className={cn("text-xs font-bold whitespace-nowrap", isStudentView ? "text-black" : "text-slate-100")}>
                      Turma &ldquo;{banner.nome}&rdquo;
                    </span>
                    <span className={cn("text-[10px] font-medium whitespace-nowrap", isStudentView ? "text-black" : "text-slate-300")}>
                      disponível para preenchimento {formattedDate ? `até ${formattedDate}` : 'liberado'}!
                    </span>
                  </div>
                );
              })}
              {activeThought && (
                <Link 
                  href="/pensamento-do-dia" 
                  key={`pensamento-${i}`} 
                  title="Abrir Módulo do Pensamento do Dia"
                  className={cn(
                    "flex items-center gap-2 transition-colors py-0.5 px-3 rounded-full border mr-2 cursor-pointer group",
                    isStudentView
                      ? "bg-white border-slate-300 text-black hover:bg-slate-50"
                      : "bg-blue-500/10 hover:bg-blue-500/20 border-blue-500/20"
                  )}
                >
                  <span className={cn("text-[9px] font-black uppercase tracking-widest whitespace-nowrap", isStudentView ? "text-black" : "text-blue-400 group-hover:text-blue-300")}>
                    💡 Pensamento do Dia:
                  </span>
                  <span className={cn("text-xs font-medium italic whitespace-nowrap select-all", isStudentView ? "text-black" : "text-slate-200 group-hover:text-white")}>
                    &ldquo;{activeThought.texto}&rdquo;
                  </span>
                  <span className={cn("text-[10px] font-bold not-italic whitespace-nowrap", isStudentView ? "text-black" : "text-slate-400 group-hover:text-slate-300")}>
                    — {activeThought.autor}
                  </span>
                </Link>
              )}
              {filteredEventos.map((evento) => (
                <div key={`${evento.id}-${i}`} className="flex items-center gap-3">
                  <div className={cn("w-1.5 h-1.5 rounded-full shrink-0", isStudentView ? "bg-black" : evento.cor)} />
                  <span className={cn("text-xs font-bold whitespace-nowrap", isStudentView ? "text-black" : "text-slate-100")}>
                    {evento.titulo}
                  </span>
                  {evento.uniforme_dia && (
                    <span className={cn(
                      "text-[10px] font-black border px-2 py-0.5 rounded uppercase tracking-widest whitespace-nowrap",
                      isStudentView
                        ? "bg-white text-black border-slate-300"
                        : "bg-blue-500/20 text-blue-300 border-blue-500/30"
                    )}>
                      🥋 Uniforme: {evento.uniforme_dia}
                    </span>
                  )}
                  <span className={cn("text-[10px] font-bold uppercase tracking-widest whitespace-nowrap", isStudentView ? "text-black" : "text-blue-400")}>
                    {evento.tipo_data === 'periodo' && evento.data_fim ? (
                      `${new Date(evento.data).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} a ${new Date(evento.data_fim).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`
                    ) : (
                      new Date(evento.data).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
                    )}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </motion.div>
      </div>
      
      {!isStudentView && (
        <div className="absolute right-0 top-0 bottom-0 w-20 bg-gradient-to-l from-slate-900 to-transparent z-10 pointer-events-none" />
      )}
    </div>
  );
}

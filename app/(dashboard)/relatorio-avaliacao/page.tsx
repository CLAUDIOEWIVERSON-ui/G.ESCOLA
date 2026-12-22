'use client';

import Image from 'next/image';
import navalMissionLogo from '@/src/assets/images/regenerated_image_1782409801823.png';
import { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { useUser } from '@/lib/auth/UserContext';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  BarChart3, 
  Users, 
  BookOpen, 
  Award, 
  MapPin, 
  Calendar, 
  FileText, 
  Loader2, 
  Target, 
  Search, 
  SlidersHorizontal, 
  Download, 
  FilterX, 
  GraduationCap, 
  Building, 
  TrendingUp, 
  AlertTriangle, 
  CheckCircle, 
  Star,
  Info,
  Edit3,
  Signature,
  Copy,
  Printer,
  Eye,
  EyeOff
} from 'lucide-react';
import { toast } from 'sonner';
import { downloadElementAsPDF, printElementIsolated } from '@/lib/printDocumentUtils';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { getCleanTurmaName } from '@/lib/utils';

// Scaling text helper matches CP: 5, CPa: 3, D/NA: 1
const getScaleLabel = (val: number) => {
  if (val >= 4.2) return "Concordo Plenamente";
  if (val >= 2.6) return "Concordo Parcialmente";
  return "Discordo / Não se Aplica";
};

// Colors based on score
const getScoreBgColor = (val: number) => {
  if (val >= 4.0) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (val >= 2.6) return "bg-sky-50 text-sky-700 border-sky-200";
  return "bg-rose-50 text-rose-700 border-rose-200";
};

const CURSO_QUESTIONS = [
  { key: "curso_q1", label: "O conteúdo do curso atendeu às expectativas?" },
  { key: "curso_q2", label: "O material didático foi adequado?" },
  { key: "curso_q3", label: "A carga horária foi suficiente?" },
  { key: "curso_q4", label: "Os exercícios práticos contribuíram para o aprendizado?" },
  { key: "curso_q5", label: "A organização do curso foi satisfatória?" },
  { key: "curso_q6", label: "O curso possui aplicabilidade prática na atividade profissional?" }
];

const INSTRUTOR_QUESTIONS = [
  { key: "instrutor_q1", label: "Domínio do conteúdo" },
  { key: "instrutor_q2", label: "Clareza na explicação" },
  { key: "instrutor_q3", label: "Pontualidade" },
  { key: "instrutor_q4", label: "Didática" },
  { key: "instrutor_q5", label: "Relacionamento com a turma" },
  { key: "instrutor_q6", label: "Capacidade de solucionar dúvidas" },
  { key: "instrutor_q7", label: "Condução das atividades práticas" }
];

const AUTO_QUESTIONS = [
  { key: "auto_q1", label: "Participação nas aulas" },
  { key: "auto_q2", label: "Interesse demonstrado" },
  { key: "auto_q3", label: "Frequência" },
  { key: "auto_q4", label: "Aproveitamento do conteúdo" },
  { key: "auto_q5", label: "Dedicação aos exercícios e avaliações" }
];

const INFRA_QUESTIONS = [
  { key: "infra_q1", label: "Sala de aula" },
  { key: "infra_q2", label: "Equipamentos" },
  { key: "infra_q3", label: "Recursos audiovisuais" },
  { key: "infra_q4", label: "Organização administrativa" },
  { key: "infra_q5", label: "Ambiente de ensino" }
];

function RelatorioAvaliacaoAdminContent() {
  const { profile, isAdmin, loading: userLoading } = useUser();
  const [loading, setLoading] = useState(true);

  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const qStr = searchParams ? (searchParams.get('q') || '') : '';

  // Raw DB data
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [printMode, setPrintMode] = useState<'color' | 'bw'>('color');
  const [hideStudentNamesInPrint, setHideStudentNamesInPrint] = useState(false);
  const [turmaSelectionWarning, setTurmaSelectionWarning] = useState(false);
  const turmaSelectRef = useRef<HTMLSelectElement | null>(null);
  
  // Filter lists
  const [cursos, setCursos] = useState<any[]>([]);
  const [turmas, setTurmas] = useState<any[]>([]);
  const [instructorsList, setInstructorsList] = useState<string[]>([]);
  const [allStudents, setAllStudents] = useState<any[]>([]);
  
  // Active Filter states
  const [selectedCurso, setSelectedCurso] = useState('ALL');
  const [selectedTurma, setSelectedTurma] = useState('ALL');
  const [selectedInstructor, setSelectedInstructor] = useState('ALL');
  const [selectedPeriod, setSelectedPeriod] = useState('ALL');
  const [selectedStudent, setSelectedStudent] = useState('ALL');

  // Interactive View states
  const [activeTab, setActiveTab] = useState<'geral' | 'curso' | 'instrutor' | 'aluno'>('geral');
  const [focusedInstructor, setFocusedInstructor] = useState<string>('');
  const [focusedStudent, setFocusedStudent] = useState<string>('');
  const [migratingMessage, setMigratingMessage] = useState(false);

  // Admin questionnaire prefill states
  const [isAdminFilling, setIsAdminFilling] = useState(false);
  const [adminAnswers, setAdminAnswers] = useState<Record<string, number>>({});
  const [adminComments, setAdminComments] = useState({
    sugestoes_melhoria: '',
    criticas_construtivas: '',
    elogios: '',
    necessidades_novos_cursos: '',
    comentarios_adicionais: ''
  });
  const [adminSignature, setAdminSignature] = useState('');
  const [adminSubmitting, setAdminSubmitting] = useState(false);

  // Exit form if tab changes
  const changeTab = (tab: 'aluno' | 'curso' | 'instrutor' | 'geral') => {
    setActiveTab(tab);
    if (tab !== 'aluno') {
      setIsAdminFilling(false);
    }
  };

  // Synchronize and auto-load existing questionnaire answers/comments when editing
  useEffect(() => {
    const timer = setTimeout(() => {
      if (isAdminFilling && focusedStudent) {
        const existingSub = submissions.find(sub => sub.aluno_id === focusedStudent);
        if (existingSub) {
          const answers: Record<string, number> = {};
          const allQuestions = [
            ...CURSO_QUESTIONS,
            ...INSTRUTOR_QUESTIONS,
            ...AUTO_QUESTIONS,
            ...INFRA_QUESTIONS
          ];
          allQuestions.forEach(q => {
            if (existingSub[q.key] !== undefined && existingSub[q.key] !== null) {
              answers[q.key] = Number(existingSub[q.key]);
            }
          });

          setAdminAnswers(answers);
          setAdminComments({
            sugestoes_melhoria: existingSub.sugestoes_melhoria || '',
            criticas_construtivas: existingSub.criticas_construtivas || '',
            elogios: existingSub.elogios || '',
            necessidades_novos_cursos: existingSub.necessidades_novos_cursos || '',
            comentarios_adicionais: existingSub.comentarios_adicionais || ''
          });

          let namePart = '';
          if (existingSub.assinatura_digital && existingSub.assinatura_digital.includes('Administrador')) {
            const match = existingSub.assinatura_digital.match(/Administrador\s+(.*?)\s+em/);
            if (match && match[1]) {
              namePart = match[1].trim();
            }
          }
          setAdminSignature(namePart || 'Administrador');
        } else {
          setAdminAnswers({});
          setAdminComments({
            sugestoes_melhoria: '',
            criticas_construtivas: '',
            elogios: '',
            necessidades_novos_cursos: '',
            comentarios_adicionais: ''
          });
          setAdminSignature('');
        }
      } else if (!isAdminFilling) {
        setAdminAnswers({});
        setAdminComments({
          sugestoes_melhoria: '',
          criticas_construtivas: '',
          elogios: '',
          necessidades_novos_cursos: '',
          comentarios_adicionais: ''
        });
        setAdminSignature('');
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [isAdminFilling, focusedStudent, submissions]);

  const handleQuickPrefill = (score: number) => {
    const prefill: Record<string, number> = {};
    const allQuestions = [
      ...CURSO_QUESTIONS,
      ...INSTRUTOR_QUESTIONS,
      ...AUTO_QUESTIONS,
      ...INFRA_QUESTIONS
    ];
    allQuestions.forEach(q => {
      prefill[q.key] = score;
    });
    setAdminAnswers(prefill);
    toast.success(`Todas as questões foram preenchidas com a nota ${score}!`);
  };

  const handleAdminSubmit = async (e: React.FormEvent, studentDetails: any) => {
    e.preventDefault();

    if (profile?.role !== 'admin' && profile?.role !== 'instrutor') {
      toast.error('Apenas administradores ou instrutores podem preencher ou editar questionários.');
      return;
    }

    const allQuestions = [
      ...CURSO_QUESTIONS,
      ...INSTRUTOR_QUESTIONS,
      ...AUTO_QUESTIONS,
      ...INFRA_QUESTIONS
    ];

    const missing = allQuestions.filter(q => !adminAnswers[q.key]);
    if (missing.length > 0) {
      toast.error(`Ainda restam ${missing.length} questões sem resposta.`);
      return;
    }

    setAdminSubmitting(true);

    try {
      const turma = turmas.find(t => t.id === studentDetails.turma_id);
      const signatureName = profile?.nome || profile?.email || 'Administrador Autenticado';
      const adminSignatureText = `Preenchido Administrativamente por ${signatureName} em ${new Date().toLocaleString('pt-BR')}`;
      
      const payload = {
        aluno_id: studentDetails.id,
        turma_id: studentDetails.turma_id,
        curso_id: turma?.curso_id || null,
        instrutor_nome: turma?.instrutor || 'Não especificado',
        
        // Answers
        ...adminAnswers,
        
        // Comments
        sugestoes_melhoria: adminComments.sugestoes_melhoria,
        criticas_construtivas: adminComments.criticas_construtivas,
        elogios: adminComments.elogios,
        necessidades_novos_cursos: adminComments.necessidades_novos_cursos,
        comentarios_adicionais: adminComments.comentarios_adicionais,

        assinatura_digital: adminSignatureText
      };

      const existingSub = submissions.find(sub => sub.aluno_id === studentDetails.id);
      
      let query;
      if (existingSub) {
        query = supabase
          .from('questionarios_conclusao')
          .update(payload)
          .eq('id', existingSub.id);
      } else {
        query = supabase
          .from('questionarios_conclusao')
          .insert(payload);
      }

      const { data, error } = await query
        .select()
        .single();

      if (error) {
        throw error;
      }

      if (existingSub) {
        toast.success('Avaliação atualizada e retificada pelo Administrador com sucesso!');
      } else {
        toast.success('Avaliação preenchida e enviada com sucesso pelo Administrador!');
      }
      setIsAdminFilling(false);
      await loadAllData();
    } catch (err: any) {
      console.error('Error submitting administrative evaluation:', err);
      toast.error('Ocorreu um erro ao salvar a avaliação: ' + (err.message || 'Erro desconhecido.'));
    } finally {
      setAdminSubmitting(false);
    }
  };

  const handleDeleteSubmission = async (submissionId: string) => {
    if (profile?.role !== 'admin' && profile?.role !== 'instrutor') {
      toast.error('Apenas administradores ou instrutores podem excluir respostas.');
      return;
    }

    if (!window.confirm('Tem certeza de que deseja deletar esta resposta? O questionário poderá ser preenchido novamente pelo aluno ou pelo administrador.')) {
      return;
    }

    try {
      setLoading(true);
      const { error } = await supabase
        .from('questionarios_conclusao')
        .delete()
        .eq('id', submissionId);

      if (error) {
        throw error;
      }

      toast.success('Resposta deletada com sucesso! O questionário está liberado para ser preenchido novamente.');
      setFocusedStudent('');
      await loadAllData();
    } catch (err: any) {
      console.error('Error deleting submission:', err);
      toast.error('Ocorreu um erro ao deletar a resposta: ' + (err.message || 'Erro desconhecido.'));
    } finally {
      setLoading(false);
    }
  };

  const loadAllData = async () => {
    try {
      setLoading(true);
      
      // Fetch Cursos (excluindo cursos do exterior)
      const { data: cursosData } = await supabase
        .from('cursos')
        .select('id, nome, grupo_responsavel, internacional')
        .is('deleted_at', null);
      if (cursosData) {
        const nonInternationalCursos = cursosData.filter((c: any) => !c.internacional);
        setCursos(nonInternationalCursos);
      }

      // Fetch Turmas with registered instructor and group fields
      const { data: turmasData, error: turmasError } = await supabase
        .from('turmas')
        .select('id, nome, curso_id, periodo, instrutor, internacional, grupo_responsavel, data_inicio, data_fim, localizacao, documento_criacao, status, arquivada')
        .is('deleted_at', null)
        .order('nome');
      
      if (turmasError) {
        console.error('Erro ao carregar turmas no relatório de avaliação:', turmasError);
      }

      // Manter apenas turmas nacionais em vigor (ativas) e não arquivadas no filtro de análise e relatórios
      let availableTurmas = (turmasData || []).filter((t: any) => {
        if (t.internacional === true || t.internacional === 'true' || t.internacional === 1) return false;
        const linkedCurso = (cursosData || []).find((c: any) => c.id === t.curso_id);
        if (linkedCurso && (linkedCurso.internacional === true || linkedCurso.internacional === 'true' || linkedCurso.internacional === 1)) return false;

        const statusLower = String(t.status || 'ativa').toLowerCase().trim();
        const isArquivada =
          Boolean(t.arquivada) === true ||
          statusLower === 'arquivada' ||
          statusLower === 'arquivado';
        const isConcluidaOuCancelada =
          statusLower === 'concluida' ||
          statusLower === 'concluída' ||
          statusLower === 'concluido' ||
          statusLower === 'concluído' ||
          statusLower === 'cancelada' ||
          statusLower === 'cancelado' ||
          statusLower === 'finalizada';
        const isPreInscrito =
          statusLower.includes('pré-inscrit') || statusLower.includes('pre-inscrit');

        return !isArquivada && !isConcluidaOuCancelada && !isPreInscrito;
      });

      // Filter classes by instructor's group responsibility if logged in as an instructor
      if (profile?.role === 'instrutor' && profile?.grupo_responsavel) {
        const userGroup = profile.grupo_responsavel;
        availableTurmas = availableTurmas.filter((t: any) => {
          const linkedCurso = (cursosData || []).find((c: any) => c.id === t.curso_id);
          const turmaGroup = t.grupo_responsavel || linkedCurso?.grupo_responsavel;

          if (userGroup === 'MAN') {
            return turmaGroup === 'MAN';
          } else if (userGroup === 'GAT') {
            return turmaGroup === 'GAT';
          } else if (userGroup === 'AMBOS') {
            return turmaGroup === 'MAN' || turmaGroup === 'GAT' || turmaGroup === 'AMBOS' || !turmaGroup;
          }
          return true;
        });
      }
      setTurmas(availableTurmas);
      if (selectedTurma !== 'ALL' && !availableTurmas.some((t: any) => t.id === selectedTurma)) {
        setSelectedTurma('ALL');
      }

      // Fetch Alunos
      const { data: alunosData } = await supabase
        .from('alunos')
        .select('id, nome, turma_id, posto_graduacao, nome_guerra, om, matricula, email')
        .is('deleted_at', null);

      // Filter students belonging to available classes
      const availableAlunos = (alunosData || []).filter((al: any) => {
        const matchingTurma = availableTurmas.find((t: any) => t.id === al.turma_id);
        return !!matchingTurma;
      });
      setAllStudents(availableAlunos);

      // Fetch Questionarios joined with relation metrics and group classifications
      const { data: qData, error: qErr } = await supabase
        .from('questionarios_conclusao')
        .select(`
          *,
          aluno:alunos(
            id,
            nome,
            posto_graduacao,
            om,
            matricula,
            email
          ),
          turma:turmas(
            id,
            nome,
            instrutor,
            periodo,
            internacional,
            grupo_responsavel,
            curso:cursos(
              id,
              nome,
              grupo_responsavel
            )
          )
        `);

      if (qErr) {
        if ((qErr.message || '').includes('relation') && (qErr.message || '').includes('does not exist')) {
          setMigratingMessage(true);
          toast.warning('A tabela questionarios_conclusao não está criada no banco de dados ainda.');
        } else {
          throw qErr;
        }
      }

      // Filter submissions belonging to available classes or within instructor's group
      const activeSubmissions = (qData || []).filter((sub: any) => {
        if (!sub.turma) return false;

        // Excluir questionários de turmas do exterior
        if (sub.turma.internacional === true || sub.turma.curso?.internacional === true) return false;
        const matchingTurma = availableTurmas.find((t: any) => t.id === sub.turma_id || t.id === sub.turma?.id);
        if (!matchingTurma) return false;

        // Apply instructor group scope if applicable
        if (profile?.role === 'instrutor' && profile?.grupo_responsavel) {
          const userGroup = profile.grupo_responsavel;
          const subGroup = sub.turma.grupo_responsavel || sub.turma.curso?.grupo_responsavel;

          if (userGroup === 'MAN') {
            return subGroup === 'MAN';
          } else if (userGroup === 'GAT') {
            return subGroup === 'GAT';
          } else if (userGroup === 'AMBOS') {
            return subGroup === 'MAN' || subGroup === 'GAT' || subGroup === 'AMBOS' || !subGroup;
          }
        }
        return true;
      });
      setSubmissions(activeSubmissions);

      // Extract unique instructors registered in classes (turmas) and mentioned in submissions within instructor's responsibility
      const uniqueInstructorsSet = new Set<string>();
      
      // 1. From classes (turmas)
      availableTurmas.forEach((t: any) => {
        if (t.instrutor && t.instrutor.trim()) {
          uniqueInstructorsSet.add(t.instrutor.trim());
        }
      });

      // 2. From submissions
      activeSubmissions.forEach((sub: any) => {
        if (sub.instrutor_nome && sub.instrutor_nome.trim()) {
          uniqueInstructorsSet.add(sub.instrutor_nome.trim());
        } else if (sub.turma?.instrutor && sub.turma.instrutor.trim()) {
          uniqueInstructorsSet.add(sub.turma.instrutor.trim());
        }
      });
      const instructors = Array.from(uniqueInstructorsSet).filter(Boolean);
      setInstructorsList(instructors);

      // Focus default elements
      if (instructors.length > 0) {
        setFocusedInstructor(instructors[0]);
      }
      if (activeSubmissions.length > 0 && activeSubmissions[0].aluno_id) {
        setFocusedStudent(activeSubmissions[0].aluno_id);
      }

    } catch (err: any) {
      console.error('Error loading admin reports data:', err);
      toast.error('Erro de sincronização: Não foi possível ler as respostas do banco.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!userLoading) {
      const isInstrutor = profile?.role === 'instrutor';
      const isConvidado = profile?.role === 'convidado';
      if (isAdmin || isInstrutor || isConvidado) {
        setTimeout(() => {
          loadAllData();
        }, 0);
      } else {
        setTimeout(() => {
          setLoading(false);
        }, 0);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userLoading, isAdmin, profile]);

  // Re-apply filters using a pure memo (no effect side-effects)
  const filteredSubmissions = useMemo(() => {
    let result = [...submissions];

    if (selectedCurso !== 'ALL') {
      result = result.filter(sub => (sub.curso_id === selectedCurso || sub.turma?.curso?.id === selectedCurso));
    }
    if (selectedTurma !== 'ALL') {
      result = result.filter(sub => sub.turma_id === selectedTurma);
    }
    if (selectedInstructor !== 'ALL') {
      result = result.filter(sub => (sub.instrutor_nome === selectedInstructor || sub.turma?.instrutor === selectedInstructor));
    }
    if (selectedPeriod !== 'ALL') {
      result = result.filter(sub => sub.turma?.periodo === selectedPeriod);
    }
    if (selectedStudent !== 'ALL') {
      result = result.filter(sub => sub.aluno_id === selectedStudent);
    }

    // Keyword search filters linked with query or path state
    if (qStr && qStr.trim() !== '') {
      const searchLower = qStr.toLowerCase().trim();
      result = result.filter(sub => {
        const studentName = (sub.aluno?.nome || '').toLowerCase();
        const studentPosto = (sub.aluno?.posto_graduacao || '').toLowerCase();
        const studentOM = (sub.aluno?.om || '').toLowerCase();
        const studentMatricula = (sub.aluno?.matricula || '').toLowerCase();
        const instructorNameStr = (sub.instrutor_nome || sub.turma?.instrutor || '').toLowerCase();
        const courseName = (sub.turma?.curso?.nome || '').toLowerCase();
        const turmaName = (sub.turma?.nome || '').toLowerCase();
        const remarks_sugestoes = (sub.sugestoes_melhoria || '').toLowerCase();
        const remarks_criticas = (sub.criticas_construtivas || '').toLowerCase();
        const remarks_elogios = (sub.elogios || '').toLowerCase();

        return studentName.includes(searchLower) ||
               studentPosto.includes(searchLower) ||
               studentOM.includes(searchLower) ||
               studentMatricula.includes(searchLower) ||
               instructorNameStr.includes(searchLower) ||
               courseName.includes(searchLower) ||
               turmaName.includes(searchLower) ||
               remarks_sugestoes.includes(searchLower) ||
               remarks_criticas.includes(searchLower) ||
               remarks_elogios.includes(searchLower);
      });
    }

    return result;
  }, [selectedCurso, selectedTurma, selectedInstructor, selectedPeriod, selectedStudent, submissions, qStr]);

  // Filter specific students based on selected turma
  const studentsFilteredByTurma = useMemo(() => {
    if (selectedTurma === 'ALL') {
      return [];
    }
    
    const studentsMap = new Map<string, any>();
    
    // 1. Add all students belonging to this class
    allStudents.forEach(stud => {
      if (stud.turma_id === selectedTurma) {
        studentsMap.set(stud.id, {
          id: stud.id,
          nome: stud.nome,
          posto_graduacao: stud.posto_graduacao,
          nome_guerra: stud.nome_guerra,
          om: stud.om,
          matricula: stud.matricula,
          turma_id: stud.turma_id,
          email: stud.email,
          responded: false
        });
      }
    });
    
    // 2. Mark who has responded based on conclusion feedback submissions
    submissions.forEach(sub => {
      if (sub.aluno && sub.turma_id === selectedTurma) {
        const existing = studentsMap.get(sub.aluno_id);
        if (existing) {
          existing.responded = true;
          existing.email = sub.aluno.email || existing.email;
        } else {
          studentsMap.set(sub.aluno_id, {
            id: sub.aluno_id,
            nome: sub.aluno.nome,
            posto_graduacao: sub.aluno.posto_graduacao,
            nome_guerra: sub.aluno.nome_guerra,
            om: sub.aluno.om,
            matricula: sub.aluno.matricula,
            turma_id: sub.turma_id,
            email: sub.aluno.email,
            responded: true
          });
        }
      }
    });
    
    return Array.from(studentsMap.values()).sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  }, [allStudents, submissions, selectedTurma]);

  // Compute pending students based on raw DB data, current class selection, and keyword search
  const filteredPendingStudents = useMemo(() => {
    const respondedIds = new Set(submissions.map(sub => sub.aluno_id));
    
    let result = allStudents.filter(stud => !respondedIds.has(stud.id));
    
    if (selectedTurma !== 'ALL') {
      result = result.filter(stud => stud.turma_id === selectedTurma);
    }
    
    if (qStr && qStr.trim() !== '') {
      const searchLower = qStr.toLowerCase().trim();
      result = result.filter(stud => {
        const studentName = (stud.nome || '').toLowerCase();
        const studentPosto = (stud.posto_graduacao || '').toLowerCase();
        const studentOM = (stud.om || '').toLowerCase();
        const studentMatricula = (stud.matricula || '').toLowerCase();
        return studentName.includes(searchLower) ||
               studentPosto.includes(searchLower) ||
               studentOM.includes(searchLower) ||
               studentMatricula.includes(searchLower);
      });
    }
    
    return result.map(stud => {
      const parentTurma = turmas.find(t => t.id === stud.turma_id);
      return {
        ...stud,
        turma_nome: parentTurma ? parentTurma.nome : 'Sem Turma'
      };
    }).sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  }, [allStudents, submissions, selectedTurma, qStr, turmas]);

  // Compute responded students based on raw DB data, current class selection, and keyword search
  const filteredRespondedStudents = useMemo(() => {
    const respondedIds = new Set(submissions.map(sub => sub.aluno_id));
    
    let result = allStudents.filter(stud => respondedIds.has(stud.id));
    
    if (selectedTurma !== 'ALL') {
      result = result.filter(stud => stud.turma_id === selectedTurma);
    }
    
    if (qStr && qStr.trim() !== '') {
      const searchLower = qStr.toLowerCase().trim();
      result = result.filter(stud => {
        const studentName = (stud.nome || '').toLowerCase();
        const studentPosto = (stud.posto_graduacao || '').toLowerCase();
        const studentOM = (stud.om || '').toLowerCase();
        const studentMatricula = (stud.matricula || '').toLowerCase();
        return studentName.includes(searchLower) ||
               studentPosto.includes(searchLower) ||
               studentOM.includes(searchLower) ||
               studentMatricula.includes(searchLower);
      });
    }
    
    return result.map(stud => {
      const parentTurma = turmas.find(t => t.id === stud.turma_id);
      return {
        ...stud,
        turma_nome: parentTurma ? parentTurma.nome : 'Sem Turma'
      };
    }).sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  }, [allStudents, submissions, selectedTurma, qStr, turmas]);

  // Compute all students with their responded and turma metadata
  const filteredAllStudentsForOperation = useMemo(() => {
    const respondedIds = new Set(submissions.map(sub => sub.aluno_id));
    
    let result = allStudents;
    
    if (selectedTurma !== 'ALL') {
      result = result.filter(stud => stud.turma_id === selectedTurma);
    }
    
    if (qStr && qStr.trim() !== '') {
      const searchLower = qStr.toLowerCase().trim();
      result = result.filter(stud => {
        const studentName = (stud.nome || '').toLowerCase();
        const studentPosto = (stud.posto_graduacao || '').toLowerCase();
        const studentOM = (stud.om || '').toLowerCase();
        const studentMatricula = (stud.matricula || '').toLowerCase();
        return studentName.includes(searchLower) ||
               studentPosto.includes(searchLower) ||
               studentOM.includes(searchLower) ||
               studentMatricula.includes(searchLower);
      });
    }
    
    return result.map(stud => {
      const parentTurma = turmas.find(t => t.id === stud.turma_id);
      return {
        ...stud,
        turma_nome: parentTurma ? parentTurma.nome : 'Sem Turma',
        responded: respondedIds.has(stud.id)
      };
    }).sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  }, [allStudents, submissions, selectedTurma, qStr, turmas]);

  // Derived active Turma, active Curso, and report stats for the official header
  const activeTurma = useMemo(() => {
    if (selectedTurma === 'ALL') return null;
    return turmas.find(t => t.id === selectedTurma) || null;
  }, [selectedTurma, turmas]);

  const activeCurso = useMemo(() => {
    if (activeTurma && activeTurma.curso_id) {
      return cursos.find(c => c.id === activeTurma.curso_id) || null;
    }
    if (selectedCurso !== 'ALL') {
      return cursos.find(c => c.id === selectedCurso) || null;
    }
    return null;
  }, [activeTurma, selectedCurso, cursos]);

  const reportTurmaStats = useMemo(() => {
    const enrolled = selectedTurma === 'ALL'
      ? allStudents
      : allStudents.filter(s => s.turma_id === selectedTurma);
    const numInscritos = enrolled.length;
    const numPreenchidos = selectedTurma === 'ALL'
      ? filteredSubmissions.length
      : filteredSubmissions.filter(sub => enrolled.some(s => s.id === sub.aluno_id)).length;
    const percent = numInscritos > 0 ? (numPreenchidos / numInscritos) * 100 : 0;
    return {
      numInscritos,
      numPreenchidos,
      percent: percent.toFixed(1)
    };
  }, [selectedTurma, allStudents, filteredSubmissions]);

  // Handle direct selection and edit action for any students (whether pending or responded)
  const handleSelectAndEditAction = (studentId: string, turmaId: string) => {
    setSelectedTurma(turmaId);
    setFocusedStudent(studentId);
    setActiveTab('aluno');
    setIsAdminFilling(true);
    
    const existing = submissions.some(sub => sub.aluno_id === studentId);
    if (existing) {
      toast.info('Carregando questionário respondido para edição e retificação...', { duration: 2500 });
    } else {
      toast.info('Carregando formulário para preenchimento administrativo...', { duration: 2500 });
    }
  };

  // Handle direct selection and pre-fill of a pending questionnaire under Admin privileges
  const handleSelectAndFillPending = (studentId: string, turmaId: string) => {
    handleSelectAndEditAction(studentId, turmaId);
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
                <div style="display: flex; justify-content: center; margin-bottom: 12px;">
                  <img src="${window.location.origin}${(navalMissionLogo as any)?.src || navalMissionLogo}" alt="Logo Missão Naval" style="width: 100px; height: 100px; object-fit: contain; mix-blend-mode: multiply;" />
                </div>
                <h2 style="margin: 0 0 5px 0; color: #1e3a8a; font-size: 18px; text-transform: uppercase;">MISSÃO DE ASSESSORIA NAVAL</h2>
                <p style="font-size: 10px; font-weight: bold; color: #64748b; margin-top: 0; margin-bottom: 12px; text-transform: uppercase; letter-spacing: 0.5px;">São Tomé e Príncipe • Carteirinha do Aluno</p>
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

  const hasSelectedTurma = selectedTurma !== 'ALL' && !!activeTurma;

  // Auto set defaults for focused elements when data loads
  useEffect(() => {
    if (studentsFilteredByTurma.length > 0) {
      const ids = studentsFilteredByTurma.map(x => x.id);
      if (!ids.includes(focusedStudent)) {
        setTimeout(() => {
          setFocusedStudent(ids[0]);
        }, 0);
      }
    } else {
      if (focusedStudent !== '') {
        setTimeout(() => {
          setFocusedStudent('');
        }, 0);
      }
    }
  }, [studentsFilteredByTurma, focusedStudent]);

  const clearAllFilters = () => {
    setSelectedCurso('ALL');
    setSelectedTurma('ALL');
    setSelectedInstructor('ALL');
    setSelectedPeriod('ALL');
    setSelectedStudent('ALL');
    setFocusedInstructor('');
    setFocusedStudent('');
    setTurmaSelectionWarning(false);
    
    // Reset/Clear search query parameter
    const params = new URLSearchParams(searchParams ? searchParams.toString() : '');
    params.delete('q');
    router.push(`${pathname}?${params.toString()}`);

    toast.success('Filtros e pesquisa limpos');
  };

  // Metric Computations based on filtered datasets
  const calculateAverage = (list: any[], keys: string[]) => {
    if (list.length === 0 || keys.length === 0) return 0;
    let sum = 0;
    let count = 0;
    list.forEach(sub => {
      keys.forEach(k => {
        if (sub[k] !== undefined && sub[k] !== null) {
          sum += Number(sub[k]);
          count++;
        }
      });
    });
    return count > 0 ? sum / count : 0;
  };

  const calculateQuestionAverage = (list: any[], key: string) => {
    if (list.length === 0) return 0;
    let sum = 0;
    let count = 0;
    list.forEach(sub => {
      if (sub[key] !== undefined && sub[key] !== null) {
        sum += Number(sub[key]);
        count++;
      }
    });
    return count > 0 ? sum / count : 0;
  };

  const getQuestionScoreByPercentage = (list: any[], key: string, score: number) => {
    if (list.length === 0) return 0;
    const matches = list.filter(sub => Number(sub[key]) === score);
    return (matches.length / list.length) * 100;
  };

  const courseAvgKeys = ["curso_q1", "curso_q2", "curso_q3", "curso_q4", "curso_q5", "curso_q6"];
  const instAvgKeys = ["instrutor_q1", "instrutor_q2", "instrutor_q3", "instrutor_q4", "instrutor_q5", "instrutor_q6", "instrutor_q7"];
  const autoAvgKeys = ["auto_q1", "auto_q2", "auto_q3", "auto_q4", "auto_q5"];
  const infraAvgKeys = ["infra_q1", "infra_q2", "infra_q3", "infra_q4", "infra_q5"];
  const allKeys = [...courseAvgKeys, ...instAvgKeys, ...autoAvgKeys, ...infraAvgKeys];

  const overallAverage = calculateAverage(filteredSubmissions, allKeys);
  const courseSatisfactionIndex = calculateAverage(filteredSubmissions, courseAvgKeys);
  const instructorIndex = calculateAverage(filteredSubmissions, instAvgKeys);
  const infraIndex = calculateAverage(filteredSubmissions, infraAvgKeys);
  const studentSelfIndex = calculateAverage(filteredSubmissions, autoAvgKeys);
  
  // Percentage of "Concordo Plenamente" (score 5) on the new scale
  const getAggregatedSatisfactionPct = () => {
    if (filteredSubmissions.length === 0) return 0;
    let satisfiedAnswers = 0;
    let totalAnswers = 0;
    filteredSubmissions.forEach(sub => {
      allKeys.forEach(k => {
        if (sub[k] !== undefined && sub[k] !== null) {
          totalAnswers++;
          if (Number(sub[k]) === 5) {
            satisfiedAnswers++;
          }
        }
      });
    });
    return totalAnswers > 0 ? (satisfiedAnswers / totalAnswers) * 100 : 0;
  };

  const satisfactionPercentage = getAggregatedSatisfactionPct();

  const [isDownloadingReport, setIsDownloadingReport] = useState(false);

  const warnSelectTurma = () => {
    setTurmaSelectionWarning(true);
    toast.warning('Nenhuma turma selecionada. É obrigatório selecionar uma turma para gerar o relatório de questionário.');
    turmaSelectRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    turmaSelectRef.current?.focus();
  };

  const handlePrintReport = () => {
    if (!hasSelectedTurma) {
      warnSelectTurma();
      return;
    }
    if (filteredSubmissions.length === 0) {
      toast.warning('Não há avaliações respondidas para a turma selecionada.');
      return;
    }
    const turmaSlug = activeTurma ? `_${activeTurma.nome.toLowerCase().replace(/[^a-z0-9]/g, '_')}` : '';
    printElementIsolated('relatorio-avaliacao-printable-container', {
      title: `relatorio_questionario_avaliacao${turmaSlug}`,
      orientation: 'portrait'
    });
  };

  const handleDownloadPDF = async () => {
    if (!hasSelectedTurma) {
      warnSelectTurma();
      return;
    }
    if (filteredSubmissions.length === 0) {
      toast.warning('Não há avaliações respondidas para a turma selecionada.');
      return;
    }
    try {
      setIsDownloadingReport(true);
      const turmaSlug = activeTurma ? `_${activeTurma.nome.toLowerCase().replace(/[^a-z0-9]/g, '_')}` : '';
      await downloadElementAsPDF('relatorio-avaliacao-printable-container', {
        orientation: 'portrait',
        filename: `relatorio_questionario_avaliacao${turmaSlug}.pdf`,
        scale: 2,
      });
    } catch (err: any) {
      console.error('Erro ao gerar PDF do relatório:', err);
      toast.error('Erro ao gerar PDF do relatório.');
    } finally {
      setIsDownloadingReport(false);
    }
  };

  // Mock initial setup database query if table is missing
  const executeBootstrapMigration = async () => {
    // Standard informational warning on how to run migration
    toast.info('Para criar a tabela questionarios_conclusao, copie o script da migração 25 no painel SQL do seu Supabase.');
  };

  if (userLoading || loading) {
    return (
      <div className="flex h-[75vh] items-center justify-center bg-slate-50 print:bg-white p-4">
        <div className="flex flex-col items-center gap-4 text-center max-w-md p-6 bg-white border border-slate-200 rounded-xl shadow-sm">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900 mx-auto"></div>
          <span className="text-sm text-slate-600 font-bold font-mono">Processando estatísticas gerenciais...</span>
          
          <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
            <p className="text-xs text-slate-500 leading-relaxed">
              ⚠️ Se a página demorar para responder ou <strong>aparecer em branco</strong>, clique em <strong>F5</strong>, atualize o seu navegador ou use o botão de atualização abaixo para carregar todos os dados.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2.5 rounded-lg cursor-pointer transition uppercase font-mono tracking-wider shadow-sm"
            >
              🔄 Atualizar Página (F5)
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile || (profile.role !== 'admin' && profile.role !== 'instrutor')) {
    return (
      <div className="max-w-xl mx-auto my-12 p-8 bg-white border border-slate-200 rounded-xl shadow-sm text-center">
        <AlertTriangle className="h-12 w-12 text-rose-500 mx-auto mb-4" />
        <h2 className="text-xl font-bold text-slate-900 mb-2 font-mono">Acesso Restrito</h2>
        <p className="text-slate-600 text-sm mb-4">
          Esta tela de análise de indicadores acadêmicos é restrita à equipe de gerência, coordenação de ensino e instrutores.
        </p>
      </div>
    );
  }

  if (migratingMessage) {
    return (
      <div className="max-w-2xl mx-auto my-12 p-8 bg-white border border-rose-100 rounded-xl shadow-sm">
        <div className="flex items-center gap-3 text-rose-600 mb-4 border-b pb-3">
          <AlertTriangle className="h-6 w-6" />
          <h2 className="text-lg font-bold font-mono">Tabela &quot;questionarios_conclusao&quot; ausente</h2>
        </div>
        <p className="text-slate-600 text-xs leading-relaxed mb-6">
          A base de dados do projeto ainda não possui a tabela de questionários pós-conclusão. 
          Criamos o arquivo de migração <code className="bg-slate-105 px-1 py-0.5 rounded font-mono text-rose-600">migrations/25_create_questionario_conclusao.sql</code> para você.
        </p>
        <div className="bg-slate-50 print:bg-white p-4 border rounded-lg mb-6">
          <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2 font-mono">Como proceder:</p>
          <ol className="list-decimal list-inside text-xs text-slate-650 space-y-1.5">
            <li>Abra o seu painel do Supabase</li>
            <li>Vá até a aba <strong className="text-slate-900">SQL Editor</strong></li>
            <li>Abra o arquivo <code className="font-mono">migrations/25_create_questionario_conclusao.sql</code> e copie todo o seu conteúdo</li>
            <li>Cole no editor do Supabase e clique em <strong className="text-slate-900">Run</strong></li>
            <li>Após executar, retorne a esta página e recarregue.</li>
          </ol>
        </div>
        <div className="flex gap-3">
          <button
            onClick={loadAllData}
            className="flex-1 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold py-2.5 rounded-lg font-semibold transition"
          >
            Tentar Sincronizar Novamente
          </button>
        </div>
      </div>
    );
  }

  return (
    <div 
      data-document-sheet="true"
      className={`official-document-sheet max-w-7xl mx-auto px-4 py-8 space-y-8 print:space-y-2 print:py-0 print:px-0 print:max-w-none print:bg-white print:text-black `}
    >
      <style>{`
  .print-only-inline,
  .print-only-inline-block,
  .print-only-block,
  .print-only-flex {
    display: none;
  }

  @media print {
    /* Absolute force to white */
    html, body, main, #__next, .min-h-screen, .flex-1 {
      background-color: #FFFFFF !important;
      background: #FFFFFF !important;
    }
    
    /* Make backgrounds transparent except specific progress bars */
    * {
      background-color: transparent !important;
      color: #000000 !important;
    }
    
    .bg-emerald-500 { background-color: #10b981 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-purple-500 { background-color: #a855f7 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-cyan-500 { background-color: #06b6d4 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-rose-500 { background-color: #f43f5e !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-rose-400 { background-color: #fb7185 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-amber-500 { background-color: #f59e0b !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-blue-500 { background-color: #3b82f6 !important; color: #ffffff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-blue-600 { background-color: #2563eb !important; color: #ffffff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-blue-700 { background-color: #1d4ed8 !important; color: #ffffff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-blue-800 { background-color: #1e40af !important; color: #ffffff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-blue-900 { background-color: #1e3a8a !important; color: #ffffff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-indigo-600 { background-color: #4f46e5 !important; color: #ffffff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-indigo-900 { background-color: #312e81 !important; color: #ffffff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-\[\#002776\] { background-color: #002776 !important; color: #ffffff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .bg-blue-500 *, .bg-blue-600 *, .bg-blue-700 *, .bg-blue-800 *, .bg-blue-900 *, .bg-indigo-600 *, .bg-indigo-900 *, .bg-\[\#002776\] * { color: #ffffff !important; }
    .bg-slate-800 { background-color: #334155 !important; color: #ffffff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    
    .text-emerald-500 { color: #10b981 !important; }
    .text-purple-500 { color: #a855f7 !important; }
    .text-cyan-500 { color: #06b6d4 !important; }
    .text-rose-500 { color: #f43f5e !important; }
    .text-amber-500 { color: #f59e0b !important; }
    .text-blue-500 { color: #3b82f6 !important; }
    .text-slate-400 { color: #64748b !important; }
    
    
    div.bg-slate-900.h-full.rounded-full,
    div.h-full.bg-slate-900.rounded-full {
      background-color: #0f172a !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    
    /* Allow printing backgrounds globally */
    :root {
      color-scheme: light !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    .screen-only-inline,
    [data-print-hidden="true"] {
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

    /* Layout do cabeçalho oficial no impresso: Logo na esquerda, Texto na direita (igual à tela) */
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

    /* Tabelas e cabeçalhos nunca quebram com cabeçalho em uma página e conteúdo na outra */
    thead {
      display: table-header-group !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
      break-after: avoid !important;
      page-break-after: avoid !important;
    }
    tbody tr:first-child {
      break-before: avoid !important;
      page-break-before: avoid !important;
    }
    tr {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .print-section-header,
    .print-avoid-break-after {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      page-break-after: avoid !important;
      break-after: avoid !important;
    }

    /* Regras de Quebra de Página e Não Fragmentação de Conteúdo */
    .print-avoid-break,
    .break-inside-avoid,
    .avoid-break,
    .print-avoid-page-break,
    [data-avoid-break="true"],
    .relatorio-card,
    .relatorio-questao-item,
    .relatorio-comentario-item {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
    }

    .print-group-block {
      page-break-inside: auto !important;
      break-inside: auto !important;
    }

    .print-page-break,
    .page-break-before,
    .break-before-page,
    [data-page-break="true"] {
      page-break-before: always !important;
      break-before: page !important;
      clear: both !important;
      display: block !important;
      height: 0 !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
    }
  }
`}</style>

      {/* Page Title & Utility buttons */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-slate-200 pb-4 mt-2 print:hidden">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 md:w-20 md:h-20 shrink-0 flex items-center justify-center overflow-hidden bg-white border border-slate-200 rounded-2xl p-1.5 shadow-sm">
            <img
              src={typeof navalMissionLogo === "string" ? navalMissionLogo : (navalMissionLogo as any)?.src || navalMissionLogo}
              alt="Logo Missão de Assessoria Naval"
              className="w-14 h-14 md:w-16 md:h-16 object-contain shrink-0"
              style={{ width: "64px", height: "64px" }}
            />
          </div>
          <div>
            <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider font-mono">COORDENAÇÃO E GESTÃO ACADÊMICA</span>
            <h1 className="text-xl md:text-2xl font-black tracking-tight flex items-center gap-2 text-slate-900">
              <BarChart3 className="h-6 w-6 text-slate-800" />
              Análise e Relatórios de Questionários
            </h1>
            <p className="text-xs text-slate-600 mt-1">Estatísticas, índices de qualidade acadêmica, rankings de instrutores e autoavaliação.</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 print:hidden items-center">
          <button
            type="button"
            onClick={() => setHideStudentNamesInPrint((prev) => !prev)}
            aria-pressed={hideStudentNamesInPrint}
            className={`flex items-center gap-1.5 text-xs font-bold px-3.5 py-2.5 rounded-lg border transition shadow-2xs cursor-pointer active:scale-95 ${
              hideStudentNamesInPrint
                ? 'bg-amber-50 text-amber-900 border-amber-400 hover:bg-amber-100'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
            title="Quando ativado, substitui os nomes dos alunos por identificação anônima ao imprimir ou baixar PDF"
          >
            {hideStudentNamesInPrint ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            <span>{hideStudentNamesInPrint ? 'Nomes Ocultos no Impresso' : 'Ocultar Nomes ao Imprimir'}</span>
          </button>
          <button
            onClick={handlePrintReport}
            className={`flex items-center gap-1.5 border text-xs font-bold px-3.5 py-2.5 rounded-lg transition shadow-2xs cursor-pointer active:scale-95 ${
              hasSelectedTurma
                ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-amber-50 hover:text-amber-900 hover:border-amber-300'
            }`}
            title={hasSelectedTurma ? 'Imprimir relatório no navegador' : 'Selecione uma turma para imprimir o relatório'}
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Imprimir</span>
          </button>
          <button
            onClick={handleDownloadPDF}
            disabled={isDownloadingReport}
            className={`flex items-center gap-1.5 border text-xs font-bold px-4 py-2.5 rounded-lg transition shadow-sm cursor-pointer disabled:opacity-50 active:scale-95 ${
              hasSelectedTurma
                ? 'bg-indigo-600 text-white hover:bg-indigo-700 border-indigo-700'
                : 'bg-slate-200 text-slate-700 border-slate-300 hover:bg-amber-100 hover:text-amber-950 hover:border-amber-400'
            }`}
            title={hasSelectedTurma ? 'Baixar relatório gerencial em arquivo PDF' : 'Selecione uma turma para baixar o relatório em PDF'}
          >
            {isDownloadingReport ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {isDownloadingReport ? 'Gerando PDF...' : 'Baixar Relatório em PDF'}
          </button>
        </div>
      </div>

      {/* FILTER BOX */}
      <div className="bg-white print:bg-white text-slate-900 print:text-slate-900 border border-slate-200 rounded-xl shadow-sm p-6 print:hidden">
        <div className="flex items-center gap-2 mb-4 border-b border-slate-200 pb-2.5">
          <SlidersHorizontal className="h-4 w-4 text-slate-700" />
          <h2 className="text-xs font-black uppercase tracking-wider font-mono text-slate-900">Filtros de Pesquisa e Segmentação</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Turma Selection */}
          <div>
            <label className="block text-xs text-slate-700 font-bold uppercase tracking-wider mb-1.5 font-mono">
              Turma <span className="text-rose-600">*</span>
            </label>
            <select
              ref={turmaSelectRef}
              value={selectedTurma}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedTurma(val);
                // Preencher automaticamente conforme a turma escolhida
                if (val === 'ALL') {
                  setSelectedInstructor('ALL');
                } else {
                  setTurmaSelectionWarning(false);
                  const foundTurma = turmas.find(t => t.id === val);
                  if (foundTurma && foundTurma.instrutor) {
                    setSelectedInstructor(foundTurma.instrutor.trim());
                  } else {
                    setSelectedInstructor('ALL');
                  }
                }
                // Reset student filter on class change
                setSelectedStudent('ALL');
              }}
              className={`w-full bg-white print:bg-white border text-xs rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 text-slate-900 font-medium cursor-pointer shadow-sm transition ${
                turmaSelectionWarning && !hasSelectedTurma
                  ? 'border-amber-500 ring-2 ring-amber-300 focus:ring-amber-500 bg-amber-50/40'
                  : 'border-slate-300 focus:ring-slate-900'
              }`}
            >
              <option value="ALL" className="bg-white text-slate-900">— Selecione uma Turma —</option>
              {turmas.map(t => (
                <option key={t.id} value={t.id} className="bg-white text-slate-900">{t.nome}</option>
              ))}
            </select>
            {turmaSelectionWarning && !hasSelectedTurma && (
              <p className="text-[11px] font-bold text-amber-800 mt-1.5 flex items-center gap-1">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                Selecione uma turma para gerar o relatório de questionário.
              </p>
            )}
          </div>

          {/* Instrutor Selection */}
          <div>
            <label className="block text-xs text-slate-700 font-bold uppercase tracking-wider mb-1.5 font-mono">Instrutor</label>
            <select
              value={selectedInstructor}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedInstructor(val);
                if (val !== 'ALL' && selectedTurma === 'ALL') {
                  setTurmaSelectionWarning(true);
                  toast.warning('Selecione uma turma para gerar o relatório de questionário.');
                }
              }}
              className="w-full bg-white print:bg-white border border-slate-300 text-xs rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900 font-medium cursor-pointer shadow-sm"
            >
              <option value="ALL" className="bg-white text-slate-900">Todos os Instrutores</option>
              {instructorsList.map(inst => (
                <option key={inst} value={inst} className="bg-white text-slate-900">{inst}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Filters Clear Row */}
        <div className="flex flex-wrap justify-between items-center gap-3 mt-4 border-t border-slate-200 pt-3 text-xs">
          <span className="text-slate-600 font-mono">
            {hasSelectedTurma ? (
              <>
                Registros encontrados para a turma selecionada: <strong className="text-slate-900 font-bold">{filteredSubmissions.length} avaliações</strong>
              </>
            ) : (
              <span className="text-amber-800 font-semibold">Nenhuma turma selecionada — selecione uma turma para gerar o relatório.</span>
            )}
          </span>
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hideStudentNamesInPrint}
                onChange={(e) => setHideStudentNamesInPrint(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
              <span>Ocultar nome dos alunos nos relatórios impressos</span>
            </label>
            <button
              onClick={clearAllFilters}
              className="flex items-center gap-1.5 text-rose-600 hover:text-rose-700 transition font-bold cursor-pointer"
            >
              <FilterX className="h-4 w-4" />
              Limpar Filtros
            </button>
          </div>
        </div>
      </div>

      {/* SEÇÃO QR CODE ÚNICO DA TURMA (SE SELECIONADO TURMA) */}
      {selectedTurma !== 'ALL' && (
        (() => {
          const selectedTurmaObj = turmas.find(t => t.id === selectedTurma);
          if (!selectedTurmaObj) return null;
          const selectedTurmaStudents = allStudents.filter(s => s.turma_id === selectedTurma);
          const selectedTurmaSubmissions = submissions.filter(sub => sub.turma_id === selectedTurma);
          
          return (
            <motion.div 
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-6 bg-slate-50 print:bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col md:flex-row items-center gap-6 print:hidden"
            >
              <div className="flex-shrink-0 flex flex-col items-center bg-white p-3 border border-slate-200 rounded-xl shadow-xs">
                {selectedTurma && typeof window !== 'undefined' && (
                  <div className="relative w-36 h-36 flex items-center justify-center bg-white overflow-hidden rounded-lg">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/assets/aistudio/WhatsApp_Image_2026-02-11_at_22.02.18_8edf921e.jpeg"
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 w-full h-full object-contain opacity-20 pointer-events-none select-none"
                    />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&ecc=H&data=${encodeURIComponent(
                        `${window.location.protocol}//${window.location.host}/avaliacao?turmaId=${selectedTurma}`
                      )}`}
                      alt="QR Code de Avaliação"
                      className="relative z-10 w-36 h-36 mix-blend-multiply"
                    />
                  </div>
                )}
                <span className="text-[10px] font-mono text-slate-500 font-bold uppercase tracking-wider mt-2">QR Code Único</span>
              </div>

              <div className="flex-1 space-y-4 text-center md:text-left w-full">
                <div>
                  <span className="text-[10px] bg-slate-900 print:bg-white text-white print:text-slate-900 font-mono font-bold px-2 py-0.5 rounded uppercase tracking-wider">Acesso Livre - Sem Login</span>
                  <h3 className="text-base font-bold text-slate-900 mt-2 font-mono">
                    Avaliação da Turma: {selectedTurmaObj.nome}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-xl">
                    Os alunos podem acessar e preencher a avaliação digital de forma direta escaneando este QR CODE único, sem necessidade de usuário, matrícula ou senha.
                  </p>
                </div>

                {/* PROGRESSO DE VAGAS */}
                <div className="bg-white border rounded-lg p-3 max-w-xl text-slate-900">
                  <div className="flex justify-between items-center text-xs mb-1.5 font-mono">
                    <span className="text-slate-500">Respostas da Turma:</span>
                    <span className="font-bold">
                      {selectedTurmaSubmissions.length} de {selectedTurmaStudents.length} matriculados
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 print:bg-white h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-slate-900 h-full rounded-full transition-all duration-500"
                      style={{ 
                        width: `${selectedTurmaStudents.length > 0 
                          ? Math.min(100, (selectedTurmaSubmissions.length / selectedTurmaStudents.length) * 100) 
                          : 0}%` 
                      }}
                    />
                  </div>
                  <p className="text-[10px] text-slate-450 font-mono mt-1.5 leading-tight">
                    * Qualquer pessoa com o link pode responder de forma livre. O sistema limita as respostas automaticamente à quantidade de alunos matriculados na turma ({selectedTurmaStudents.length}).
                  </p>
                </div>

                {/* BOTÕES DE OPERAÇÃO */}
                <div className="flex flex-wrap gap-2 justify-center md:justify-start">
                  <button
                    onClick={() => {
                      if (typeof navigator !== 'undefined') {
                        navigator.clipboard.writeText(`${window.location.protocol}//${window.location.host}/avaliacao?turmaId=${selectedTurma}`);
                        toast.success("Link exclusivo da turma copiado para a área de transferência!");
                      }
                    }}
                    className="flex items-center gap-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-black text-xs font-bold px-4 py-2 rounded-lg shadow-xs transition active:scale-95"
                  >
                    <Copy size={14} className="text-black" />
                    Copiar Link da Turma
                  </button>
                  <a
                    href={`/avaliacao?turmaId=${selectedTurma}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 bg-white hover:bg-slate-50 print:bg-white border border-slate-200 text-slate-700 text-xs font-bold px-4 py-2 rounded-lg transition"
                  >
                    Abrir Questionário da Turma
                  </a>
                </div>
              </div>
            </motion.div>
          );
        })()
      )}

      {!hasSelectedTurma ? (
        <div
          className={`rounded-2xl p-10 text-center shadow-sm max-w-xl mx-auto my-8 space-y-4 border-2 transition-colors ${
            turmaSelectionWarning || selectedInstructor !== 'ALL' || (!!qStr && qStr.trim() !== '')
              ? 'bg-amber-50 border-amber-300'
              : 'bg-white border-amber-200'
          }`}
        >
          <div className="w-16 h-16 bg-amber-100 border border-amber-300 rounded-2xl flex items-center justify-center mx-auto shadow-sm">
            <AlertTriangle className="h-7 w-7 text-amber-700" />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider font-mono">
              Nenhuma turma selecionada
            </h3>
            <p className="text-slate-700 text-xs mt-2 max-w-md mx-auto leading-relaxed">
              Não é possível gerar o relatório de questionário sem uma turma selecionada. Selecione uma{' '}
              <strong className="text-slate-900">Turma</strong> no filtro acima para exibir as estatísticas, imprimir ou baixar em PDF.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={() => {
                turmaSelectRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                turmaSelectRef.current?.focus();
              }}
              className="inline-flex items-center gap-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold px-4 py-2.5 rounded-lg transition shadow-xs cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Selecionar Turma
            </button>
          </div>
        </div>
      ) : (
        <>
          {filteredSubmissions.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 md:p-12 text-center shadow-sm space-y-4 max-w-3xl mx-auto my-4">
              <FilterX className="h-12 w-12 text-slate-400 mx-auto" />
              <h3 className="text-base font-extrabold text-slate-800 uppercase tracking-wider font-mono">Nenhum registro localizado</h3>
              <p className="text-slate-500 text-xs max-w-md mx-auto leading-relaxed">
                Não há avaliações acadêmicas gravadas no banco para o filtro de turma/instrutor selecionado. Divulgue o QR Code da turma acima para coletar respostas de forma anônima.
              </p>
            </div>
          ) : (
            <div id="relatorio-avaliacao-printable-container" className="space-y-8">
              
              {/* CABEÇALHO OFICIAL DO RELATÓRIO REFERENTE À TURMA (LOGO NO LADO ESQUERDO NA TELA E NO IMPRESSO) */}
              <div 
                id="relatorio-avaliacao-turma-header"
                className="bg-white border-2 border-slate-900 rounded-xl p-5 md:p-6 shadow-xs print:border-slate-950 print:p-4 print:shadow-none print:rounded-none break-inside-avoid print-avoid-break"
              >
                <div 
                  id="relatorio-avaliacao-turma-header-container"
                  className="flex flex-col md:flex-row items-center md:items-start justify-between gap-5 print:!flex-row print:!items-start"
                >
                  {/* LOGO DO RELATÓRIO: NA TELA E NO IMPRESSO (LADO ESQUERDO / order-1) */}
                  <div 
                    id="relatorio-avaliacao-turma-header-logo"
                    className="shrink-0 flex items-center justify-center p-2 bg-white rounded-xl border border-slate-200 shadow-2xs self-center md:self-start print:!border-none print:!shadow-none print:!p-0 order-1 md:order-1 print:!order-1"
                  >
                    <img
                      src={typeof navalMissionLogo === 'string' ? navalMissionLogo : (navalMissionLogo as any)?.src || navalMissionLogo}
                      alt="Logo Missão de Assessoria Naval"
                      className="w-24 h-24 md:w-28 md:h-28 object-contain shrink-0"
                      style={{ width: '112px', height: '112px', maxWidth: '112px', maxHeight: '112px' }}
                      crossOrigin="anonymous"
                    />
                  </div>

                  {/* TEXTO E INFORMAÇÕES REFERENTES À TURMA: NA TELA E NO IMPRESSO (LADO DIREITO / order-2) */}
                  <div 
                    id="relatorio-avaliacao-turma-header-text"
                    className="flex-1 w-full text-left space-y-3 order-2 md:order-2 print:!order-2"
                  >
                    <div className="border-b-2 border-slate-900 pb-2.5">
                      <span className="text-[10px] md:text-[11px] font-black tracking-widest text-slate-900 uppercase font-mono block">
                        MARINHA DO BRASIL • MISSÃO DE ASSESSORIA NAVAL EM SÃO TOMÉ E PRÍNCIPE
                      </span>
                      <h1 className="text-base md:text-xl font-black tracking-tight text-slate-900 uppercase mt-0.5 leading-snug">
                        Relatório do Questionário de Avaliações
                      </h1>
                      <p className="text-[11px] md:text-xs font-bold text-slate-600 uppercase tracking-wide">
                        Avaliação de Conclusão de Curso e Indicadores de Qualidade Pedagógica
                      </p>
                    </div>

                    {/* GRADE DE METADADOS DA TURMA */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 print:bg-white print:border-slate-300">
                      <div>
                        <span className="text-[9px] md:text-[10px] font-bold text-slate-500 uppercase tracking-wider block font-mono">
                          Turma
                        </span>
                        <span className="font-extrabold text-slate-900 block text-xs md:text-sm truncate" title={activeTurma ? activeTurma.nome : 'Todas as Turmas (Geral)'}>
                          {activeTurma ? activeTurma.nome : (selectedTurma === 'ALL' ? 'Todas as Turmas (Geral)' : 'Turma Selecionada')}
                        </span>
                      </div>

                      <div>
                        <span className="text-[9px] md:text-[10px] font-bold text-slate-500 uppercase tracking-wider block font-mono">
                          Curso
                        </span>
                        <span className="font-bold text-slate-800 block text-xs truncate" title={activeCurso?.nome || (activeTurma as any)?.curso?.nome || 'Geral'}>
                          {activeCurso?.nome || (activeTurma as any)?.curso?.nome || 'Geral / Não especificado'}
                        </span>
                      </div>

                      <div>
                        <span className="text-[9px] md:text-[10px] font-bold text-slate-500 uppercase tracking-wider block font-mono">
                          Instrutor(a)
                        </span>
                        <span className="font-bold text-slate-800 block text-xs truncate">
                          {activeTurma?.instrutor || (selectedInstructor !== 'ALL' ? selectedInstructor : 'Todos os Instrutores')}
                        </span>
                      </div>

                      <div>
                        <span className="text-[9px] md:text-[10px] font-bold text-slate-500 uppercase tracking-wider block font-mono">
                          Período
                        </span>
                        <span className="font-bold text-slate-800 block text-xs">
                          {activeTurma?.periodo || (activeTurma?.data_inicio && activeTurma?.data_fim ? `${new Date(activeTurma.data_inicio).toLocaleDateString('pt-BR')} a ${new Date(activeTurma.data_fim).toLocaleDateString('pt-BR')}` : (selectedPeriod !== 'ALL' ? selectedPeriod : 'Geral'))}
                        </span>
                      </div>

                      {activeTurma?.documento_criacao && (
                        <div>
                          <span className="text-[9px] md:text-[10px] font-bold text-slate-500 uppercase tracking-wider block font-mono">
                            Portaria / Doc. Criação
                          </span>
                          <span className="font-mono font-bold text-slate-900 block text-xs truncate">
                            {activeTurma.documento_criacao}
                          </span>
                        </div>
                      )}

                      {activeTurma?.localizacao && (
                        <div>
                          <span className="text-[9px] md:text-[10px] font-bold text-slate-500 uppercase tracking-wider block font-mono">
                            Localização
                          </span>
                          <span className="font-bold text-slate-800 block text-xs truncate">
                            {activeTurma.localizacao}
                          </span>
                        </div>
                      )}

                      {activeTurma?.carga_horaria && (
                        <div>
                          <span className="text-[9px] md:text-[10px] font-bold text-slate-500 uppercase tracking-wider block font-mono">
                            Carga Horária
                          </span>
                          <span className="font-bold text-slate-800 block text-xs">
                            {activeTurma.carga_horaria} horas
                          </span>
                        </div>
                      )}

                      <div>
                        <span className="text-[9px] md:text-[10px] font-bold text-slate-500 uppercase tracking-wider block font-mono">
                          Alunos / Respostas
                        </span>
                        <span className="font-bold text-emerald-800 block text-xs">
                          {reportTurmaStats.numPreenchidos} / {reportTurmaStats.numInscritos} ({reportTurmaStats.percent}%)
                        </span>
                      </div>

                      <div>
                        <span className="text-[9px] md:text-[10px] font-bold text-slate-500 uppercase tracking-wider block font-mono">
                          Data de Emissão
                        </span>
                        <span className="font-mono font-bold text-slate-700 block text-xs">
                          {new Date().toLocaleDateString('pt-BR')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* TAB 1: GERAL & ESTATÍSTICAS */}
              {activeTab === 'geral' && (
                <div className="space-y-8">
              {/* Bento Grid High Level Metrics */}
              {(() => {
                const enrolledStudents = selectedTurma === 'ALL' ? allStudents : allStudents.filter(s => s.turma_id === selectedTurma);
                const numInscritos = enrolledStudents.length;
                const numPreenchidos = selectedTurma === 'ALL' ? submissions.length : submissions.filter(sub => enrolledStudents.some(s => s.id === sub.aluno_id)).length;
                const numFalta = Math.max(0, numInscritos - numPreenchidos);
                const fillingPercent = numInscritos > 0 ? (numPreenchidos / numInscritos) * 100 : 0;

                return (
                  <div className="space-y-6 animate-fade-in">
                    <div className="grid grid-cols-1 md:grid-cols-3 print:grid-cols-3 gap-4">
                      {/* Metric 1: Enrolled */}
                      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex items-center justify-between break-inside-avoid print-avoid-break">
                        <div className="space-y-1">
                          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider font-mono">Inscritos na Turma</span>
                          <p className="text-3xl font-black text-slate-900 tracking-tight">{numInscritos}</p>
                          <span className="text-[10px] text-slate-500 block font-medium font-mono">Total de Alunos Matriculados</span>
                        </div>
                        <div className="w-12 h-12 bg-slate-50 print:bg-white rounded-lg flex items-center justify-center border">
                          <Users className="h-6 w-6 text-slate-700" />
                        </div>
                      </div>

                      {/* Metric 2: Filled */}
                      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex items-center justify-between break-inside-avoid print-avoid-break">
                        <div className="space-y-1">
                          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider font-mono text-emerald-800">Questionários Preenchidos</span>
                          <p className="text-3xl font-black text-emerald-700 tracking-tight">{numPreenchidos}</p>
                          <span className="text-[10px] text-emerald-600 block font-medium font-mono">Respostas Recebidas ({fillingPercent.toFixed(1)}%)</span>
                        </div>
                        <div className="w-12 h-12 bg-emerald-50 rounded-lg flex items-center justify-center border border-emerald-100">
                          <CheckCircle className="h-6 w-6 text-emerald-600" />
                        </div>
                      </div>

                      {/* Metric 3: Lack of filling */}
                      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex items-center justify-between break-inside-avoid print-avoid-break">
                        <div className="space-y-1">
                          <span className="text-[10px] text-slate-450 font-bold uppercase tracking-wider font-mono text-rose-800">Falta Preencher</span>
                          <p className="text-3xl font-black text-rose-700 tracking-tight">{numFalta}</p>
                          <span className="text-[10px] text-rose-500 block font-medium font-mono">Questionários Pendentes</span>
                        </div>
                        <div className="w-12 h-12 bg-rose-50 rounded-lg flex items-center justify-center border border-rose-150">
                          <AlertTriangle className="h-6 w-6 text-rose-600" />
                        </div>
                      </div>
                    </div>

                    {/* Simple completion bar indicator */}
                    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm break-inside-avoid print-avoid-break">
                      <div className="flex justify-between items-center text-xs mb-2 font-mono">
                        <span className="font-bold text-slate-700">Progresso de Preenchimento da Turma</span>
                        <span className="font-black text-slate-900">{numPreenchidos} / {numInscritos} ({fillingPercent.toFixed(1)}%)</span>
                      </div>
                      <div className="h-3 bg-slate-100 print:bg-white rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-emerald-500 transition-all duration-500 rounded-full"
                          style={{ width: `${fillingPercent}%` }}
                        />
                      </div>
                    </div>

                    {/* DYNAMIC STATISTICAL CHARTS BLOCK */}
                    {filteredSubmissions.length > 0 && (() => {
                      // 1. Calculate Score Distribution (Scale 1 to 5) across all answered questions
                      const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
                      let totalResponses = 0;
                      
                      filteredSubmissions.forEach(sub => {
                        allKeys.forEach(key => {
                          const val = Number(sub[key]);
                          if (val >= 1 && val <= 5) {
                            distribution[val as 1|2|3|4|5]++;
                            totalResponses++;
                          }
                        });
                      });

                      // 2. Compute highlights (top 3 and bottom 3 questions)
                      const questionAvgsList = [
                        ...CURSO_QUESTIONS.map(q => ({ label: q.label, key: q.key, cat: 'Curso', avg: calculateQuestionAverage(filteredSubmissions, q.key) })),
                        ...INSTRUTOR_QUESTIONS.map(q => ({ label: q.label, key: q.key, cat: 'Instrutor', avg: calculateQuestionAverage(filteredSubmissions, q.key) })),
                        ...AUTO_QUESTIONS.map(q => ({ label: q.label, key: q.key, cat: 'Autoavaliação', avg: calculateQuestionAverage(filteredSubmissions, q.key) })),
                        ...INFRA_QUESTIONS.map(q => ({ label: q.label, key: q.key, cat: 'Infraestrutura', avg: calculateQuestionAverage(filteredSubmissions, q.key) }))
                      ].filter(q => q.avg > 0);

                      const sortedQuestions = [...questionAvgsList].sort((a, b) => b.avg - a.avg);
                      const highPerforming = sortedQuestions.slice(0, 3);
                      // Sort ascending for low performing
                      const lowPerforming = sortedQuestions.length > 3 
                        ? [...sortedQuestions].sort((a, b) => a.avg - b.avg).filter(q => q.avg < 4.9).slice(0, 3) 
                        : [];

                      return (
                        <div className="space-y-6 mt-6 pt-6 border-t border-slate-200/60">
                          {/* Heading */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print-section-header print-avoid-break-after">
                            <div>
                              <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider font-mono flex items-center gap-2">
                                <BarChart3 className="h-4 w-4 text-slate-800" />
                                Estatísticas e Gráficos da Turma Selecionada
                              </h3>
                              <p className="text-[10px] text-slate-500 font-mono">
                                Métricas de satisfação agregadas em tempo real com base em {filteredSubmissions.length} avaliações preenchidas.
                              </p>
                            </div>
                            
                            <div className="flex flex-wrap items-center gap-3">
                              <div className="text-[10px] bg-slate-50 print:bg-white border border-slate-200 text-slate-800 font-bold px-3 py-2 rounded-lg font-mono shadow-sm">
                                Média Geral da Turma: {overallAverage.toFixed(2)} / 5.0
                              </div>
                            </div>
                          </div>

                           {/* Grid with Grid 1 (Metrics by category), Grid 2 (Distribution) & Grid 3 (Satisfaction Pie Chart) */}
                           <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 print:grid-cols-1 print:gap-6">
                            
                             {/* Chart 1: Média Detalhada por Categoria */}
                             <div className="border rounded-xl p-5 relative overflow-hidden transition-all duration-300 border-b-[4px] border-r-[2px] break-inside-avoid print-avoid-break relatorio-card bg-white border-slate-200 shadow-[0_4px_20px_rgba(0,0,0,0.03)] border-cyan-500/30 text-slate-800" id="chart-neon-metrics-card" style={{ pageBreakInside: 'avoid' }}>
                               <div className="flex items-center justify-between border-b pb-2.5 border-slate-100">
                                 <h4 className="text-xs font-black uppercase tracking-widest font-mono flex items-center gap-1.5 shadow-sm text-cyan-600">
                                   <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]"></span>
                                   1. Média por Categoria
                                 </h4>
                                 <span className="text-[9px] font-black uppercase font-mono tracking-wider text-cyan-600">
                                   MÉTRICAS CLARAS
                                 </span>
                               </div>
                              
                               <div className="space-y-4.5 pt-3">
                                 {/* Category 1: Curso */}
                                 <div className="space-y-1.5">
                                   <div className="flex justify-between items-center text-xs">
                                     <span className="font-extrabold flex items-center gap-1.5 text-slate-600">
                                       <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#10b981]"></span>
                                       Expectativas sobre o Curso
                                     </span>
                                     <span className="font-black font-mono text-[10.5px] text-emerald-600">{courseSatisfactionIndex.toFixed(2)} / 5.00</span>
                                   </div>
                                   <div className="h-4 rounded-lg relative overflow-visible border bg-slate-100 print:bg-white border-slate-200 shadow-[inset_0_1px_3px_rgba(0,0,0,0.1)]">
                                     <div 
                                       className="h-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-emerald-300 rounded-l-lg transition-all duration-500 border-t border-white/30 border-b border-b-emerald-800 shadow-[0_0_12px_rgba(16,185,129,0.7)]" 
                                       style={{ width: `${(courseSatisfactionIndex / 5) * 100}%` }}
                                     />
                                     {/* Overall Class Average Reference Line */}
                                     <div 
                                       className="absolute top-0 bottom-0 w-1 border-x z-10 bg-amber-500 border-amber-300 shadow-sm"
                                       style={{ left: `${(overallAverage / 5) * 100}%` }}
                                       title={`Média Geral da Turma: ${overallAverage.toFixed(2)}`}
                                     />
                                   </div>
                                 </div>
 
                                 {/* Category 2: Instrutor */}
                                 <div className="space-y-1.5">
                                   <div className="flex justify-between items-center text-xs">
                                     <span className="font-extrabold flex items-center gap-1.5 text-slate-600">
                                       <span className="w-2.5 h-2.5 rounded-full bg-violet-400 shadow-[0_0_6px_#8b5cf6]"></span>
                                       Desempenho do Instrutor
                                     </span>
                                     <span className="font-black font-mono text-[10.5px] text-violet-600">{instructorIndex.toFixed(2)} / 5.00</span>
                                   </div>
                                   <div className="h-4 rounded-lg relative overflow-visible border bg-slate-100 print:bg-white border-slate-200 shadow-[inset_0_1px_3px_rgba(0,0,0,0.1)]">
                                     <div 
                                       className="h-full bg-gradient-to-r from-violet-600 via-fuchsia-400 to-purple-300 rounded-l-lg transition-all duration-500 border-t border-white/30 border-b border-b-violet-800 shadow-[0_0_12px_rgba(168,85,247,0.7)]" 
                                       style={{ width: `${(instructorIndex / 5) * 100}%` }}
                                     />
                                     <div 
                                       className="absolute top-0 bottom-0 w-1 border-x z-10 bg-amber-500 border-amber-300 shadow-sm"
                                       style={{ left: `${(overallAverage / 5) * 100}%` }}
                                     />
                                   </div>
                                 </div>
 
                                 {/* Category 3: Autoavaliação */}
                                 <div className="space-y-1.5">
                                   <div className="flex justify-between items-center text-xs">
                                     <span className="font-extrabold flex items-center gap-1.5 text-slate-600">
                                       <span className="w-2.5 h-2.5 rounded-full bg-sky-400 shadow-[0_0_6px_#0ea5e9]"></span>
                                       Autoavaliação dos Alunos
                                     </span>
                                     <span className="font-black font-mono text-[10.5px] text-sky-600">{studentSelfIndex.toFixed(2)} / 5.00</span>
                                   </div>
                                   <div className="h-4 rounded-lg relative overflow-visible border bg-slate-100 print:bg-white border-slate-200 shadow-[inset_0_1px_3px_rgba(0,0,0,0.1)]">
                                     <div 
                                       className="h-full bg-gradient-to-r from-sky-600 via-cyan-400 to-cyan-300 rounded-l-lg transition-all duration-500 border-t border-white/30 border-b border-b-sky-800 shadow-[0_0_12px_rgba(6,182,212,0.7)]" 
                                       style={{ width: `${(studentSelfIndex / 5) * 100}%` }}
                                     />
                                     <div 
                                       className="absolute top-0 bottom-0 w-1 border-x z-10 bg-amber-500 border-amber-300 shadow-sm"
                                       style={{ left: `${(overallAverage / 5) * 100}%` }}
                                     />
                                   </div>
                                 </div>
 
                                 {/* Category 4: Infraestrutura */}
                                 <div className="space-y-1.5">
                                   <div className="flex justify-between items-center text-xs">
                                     <span className="font-extrabold flex items-center gap-1.5 text-slate-600">
                                       <span className="w-2.5 h-2.5 rounded-full bg-pink-400 shadow-[0_0_6px_#ec4899]"></span>
                                       Infraestrutura e Recursos
                                     </span>
                                     <span className="font-black font-mono text-[10.5px] text-pink-600">{infraIndex.toFixed(2)} / 5.00</span>
                                   </div>
                                   <div className="h-4 rounded-lg relative overflow-visible border bg-slate-100 print:bg-white border-slate-200 shadow-[inset_0_1px_3px_rgba(0,0,0,0.1)]">
                                     <div 
                                       className="h-full bg-gradient-to-r from-rose-600 via-pink-400 to-rose-300 rounded-l-lg transition-all duration-500 border-t border-white/30 border-b border-b-rose-800 shadow-[0_0_12px_rgba(244,63,94,0.7)]" 
                                       style={{ width: `${(infraIndex / 5) * 100}%` }}
                                     />
                                     <div 
                                       className="absolute top-0 bottom-0 w-1 border-x z-10 bg-amber-500 border-amber-300 shadow-sm"
                                       style={{ left: `${(overallAverage / 5) * 100}%` }}
                                     />
                                   </div>
                                 </div>
                               </div>
 
                               <div className="flex items-center gap-4 text-[9px] justify-end pt-3 border-t font-mono mt-4 border-slate-100 text-slate-500">
                                 <div className="flex items-center gap-1.5">
                                   <span className="w-3.5 h-1.5 rounded-sm inline-block bg-amber-500"></span>
                                   <span className="font-black text-amber-600">Média Geral ({overallAverage.toFixed(2)})</span>
                                 </div>
                               </div>
                             </div>
 
                             {/* Chart 2: Perfil de Distribuição de Notas */}
                             <div className="border rounded-xl p-5 relative overflow-hidden transition-all duration-300 border-b-[4px] border-r-[2px] break-inside-avoid print-avoid-break relatorio-card bg-white border-slate-200 shadow-[0_4px_20px_rgba(0,0,0,0.03)] border-purple-500/30 text-slate-800" id="chart-neon-distribution-card" style={{ pageBreakInside: 'avoid' }}>
                               <div className="flex items-center justify-between border-b pb-2.5 border-slate-100">
                                 <h4 className="text-xs font-black uppercase tracking-widest font-mono flex items-center gap-1.5 text-purple-600">
                                   <span className="w-2.5 h-2.5 rounded-full bg-purple-400 shadow-[0_0_8px_#a855f7]"></span>
                                   2. Distribuição Geral
                                 </h4>
                                 <span className="text-[9px] font-black uppercase font-mono tracking-wider text-purple-600">
                                   {totalResponses} respostas
                                 </span>
                               </div>
 
                               {/* Vertical bars chart for frequencies */}
                               <div className="flex items-end justify-between h-40 px-2 pt-5">
                                 {([5, 4, 3, 2, 1] as const).map(score => {
                                   const count = distribution[score];
                                   const pct = totalResponses > 0 ? (count / totalResponses) * 100 : 0;
                                   
                                   const barStyles = score === 5 
                                     ? "bg-gradient-to-t from-emerald-600 via-emerald-400 to-emerald-300 border-l border-white/20 border-r border-emerald-800 shadow-[0_0_8px_rgba(16,185,129,0.5)]" 
                                     : score === 4 
                                       ? "bg-gradient-to-t from-cyan-600 via-cyan-400 to-cyan-300 border-l border-white/20 border-r border-cyan-800 shadow-[0_0_8px_rgba(6,182,212,0.5)]" 
                                       : score === 3 
                                         ? "bg-gradient-to-t from-amber-600 via-amber-400 to-amber-300 border-l border-white/20 border-r border-amber-800 shadow-[0_0_8px_rgba(245,158,11,0.5)]" 
                                         : score === 2 
                                           ? "bg-gradient-to-t from-orange-600 via-orange-400 to-orange-300 border-l border-white/20 border-r border-orange-800 shadow-[0_0_8px_rgba(249,115,22,0.5)]" 
                                             : "bg-gradient-to-t from-rose-600 via-rose-400 to-rose-300 border-l border-white/20 border-r border-rose-800 shadow-[0_0_8px_rgba(244,63,94,0.5)]";
 
                                   return (
                                     <div key={score} className="flex flex-col items-center flex-1 group">
                                       <span className="text-[9.5px] font-black opacity-0 group-hover:opacity-100 transition-opacity duration-200 mb-1.5 font-mono border px-1.5 py-0.5 rounded shadow-lg text-slate-800 bg-white border-slate-200">
                                         {count} ({pct.toFixed(0)}%)
                                       </span>
                                       <div className="w-full max-w-[28px] border rounded-t-lg h-24 flex flex-col justify-end overflow-visible relative bg-slate-50 print:bg-white border-slate-200 shadow-[inset_0_1px_3px_rgba(0,0,0,0.15)]">
                                         <div 
                                           className={`w-full ${barStyles} transition-all duration-500 rounded-t-md border-t border-white/30`} 
                                           style={{ height: `${Math.max(4, pct)}%` }}
                                         />
                                       </div>
                                       <span className="text-[10px] font-black mt-2 font-mono flex items-center justify-center gap-0.5 text-center text-slate-600">
                                         ★{score}
                                       </span>
                                     </div>
                                   );
                                 })}
                               </div>
 
                               <div className="grid grid-cols-5 gap-1 text-center pt-4 border-t mt-4 leading-tight border-slate-100">
                                 <div className="flex flex-col items-center text-emerald-600">
                                   <span className="text-[7.5px] font-black uppercase tracking-widest opacity-60 font-mono mb-1">Nota 5</span>
                                   <span className="text-[8.5px] sm:text-[9.5px] font-bold font-sans uppercase">Concordo<br/>Plenamente</span>
                                 </div>
                                 <div className="flex flex-col items-center text-cyan-600">
                                   <span className="text-[7.5px] font-black uppercase tracking-widest opacity-60 font-mono mb-1">Nota 4</span>
                                   <span className="text-[8.5px] sm:text-[9.5px] font-bold font-sans uppercase">Concordo<br/>Parcialmente</span>
                                 </div>
                                 <div className="flex flex-col items-center text-amber-600">
                                   <span className="text-[7.5px] font-black uppercase tracking-widest opacity-60 font-mono mb-1">Nota 3</span>
                                   <span className="text-[8.5px] sm:text-[9.5px] font-bold font-sans uppercase">Neutro<br/>(Regular)</span>
                                 </div>
                                 <div className="flex flex-col items-center text-orange-600">
                                   <span className="text-[7.5px] font-black uppercase tracking-widest opacity-60 font-mono mb-1">Nota 2</span>
                                   <span className="text-[8.5px] sm:text-[9.5px] font-bold font-sans uppercase">Discordo<br/>Parcialmente</span>
                                 </div>
                                 <div className="flex flex-col items-center text-rose-600">
                                   <span className="text-[7.5px] font-black uppercase tracking-widest opacity-60 font-mono mb-1">Nota 1</span>
                                   <span className="text-[8.5px] sm:text-[9.5px] font-bold font-sans uppercase">Discordo<br/>Plenamente</span>
                                 </div>
                               </div>
                             </div>
 
                             {/* Chart 3: Proporção de Níveis de Satisfação (Pie Chart) */}
                             {(() => {
                               const pieData = [
  { name: 'Conc. Plenamente (★5)', value: distribution[5], color: '#10b981' },
  { name: 'Conc. Parcialmente (★4)', value: distribution[4], color: '#06b6d4' },
  { name: 'Neutro/Regular (★3)', value: distribution[3], color: '#f59e0b' },
  { name: 'Discordo (★1-2)', value: (distribution[1] || 0) + (distribution[2] || 0), color: '#ef4444' }
].filter(item => item.value > 0);
 
                               return (
                                 <div className="border rounded-xl p-5 relative overflow-hidden transition-all duration-300 border-b-[4px] border-r-[2px] flex flex-col justify-between break-inside-avoid print-avoid-break relatorio-card bg-white border-slate-200 shadow-[0_4px_20px_rgba(0,0,0,0.03)] border-emerald-500/30 text-slate-800" id="chart-pie-satisfaction-card" style={{ pageBreakInside: 'avoid' }}>
                                   <div className="flex items-center justify-between border-b pb-2.5 border-slate-100">
                                     <h4 className="text-xs font-black uppercase tracking-widest font-mono flex items-center gap-1.5 text-emerald-600">
                                       <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981]"></span>
                                       3. Níveis de Satisfação
                                     </h4>
                                     <span className="text-[9px] font-black uppercase font-mono tracking-wider text-emerald-600">
                                       RESUMO
                                     </span>
                                   </div>
 
                                   <div className="h-40 w-full flex items-center justify-center relative my-1">
                                     {pieData.length > 0 ? (
                                       <>
                                         <ResponsiveContainer width="100%" height="100%">
                                           <PieChart>
                                             <Pie
                                               data={pieData}
                                               cx="50%"
                                               cy="50%"
                                               innerRadius={36}
                                               outerRadius={56}
                                               paddingAngle={5}
                                               dataKey="value"
                                             >
                                               {pieData.map((entry, index) => (
                                                 <Cell 
                                                   key={`cell-${index}`} 
                                                   fill={entry.color} 
                                                 />
                                               ))}
                                             </Pie>
                                             <Tooltip
                                               contentStyle={{ backgroundColor: '#ffffff', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '10px', fontWeight: 'bold', color: '#0f172a' }}
                                               itemStyle={{ color: '#0f172a' }}
                                               formatter={(value: any) => [`${value} respostas`, 'Quantidade']}
                                             />
                                           </PieChart>
                                         </ResponsiveContainer>
                                         <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                                           <span className="text-[8px] font-black uppercase tracking-widest text-slate-500">Total</span>
                                           <span className="text-sm font-black font-mono text-slate-900">{totalResponses}</span>
                                         </div>
                                       </>
                                     ) : (
                                       <span className="text-xs text-slate-500 font-mono italic">Sem dados suficientes</span>
                                     )}
                                   </div>
 
                                   <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[9px] font-mono pt-3 border-t mt-2 border-slate-100">
                                     {pieData.map((item) => {
                                       const pct = totalResponses > 0 ? (item.value / totalResponses) * 100 : 0;
                                       return (
                                         <div key={item.name} className="flex items-center gap-1.5">
                                           <span className="w-2 h-2 rounded-full shrink-0 shadow-[0_0_5px_currentColor]" style={{ backgroundColor: item.color, color: item.color }} />
                                           <span className="truncate font-bold text-slate-600">{item.name}:</span>
                                           <span className="font-black ml-auto text-slate-900">{item.value} ({pct.toFixed(0)}%)</span>
                                         </div>
                                       );
                                     })}
                                   </div>
                                 </div>
                               );
                             })()}

                          </div>

                          {/* Highlights cards */}
                          <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-4">
                            {/* Pontos Fortes */}
                            <div className="bg-emerald-50/40 border border-emerald-100/70 rounded-xl p-4 space-y-3 break-inside-avoid print-avoid-break relatorio-card">
                              <h5 className="text-[10px] font-black text-emerald-800 uppercase tracking-wider font-mono flex items-center gap-1.5">
                                <TrendingUp className="h-4 w-4 text-emerald-600" />
                                Principais Pontos Fortes da Turma
                              </h5>
                              <div className="space-y-2">
                                {highPerforming.map((q) => (
                                  <div key={q.key} className="flex justify-between items-start text-xs bg-white border border-emerald-100/30 rounded-lg p-2.5 shadow-sm">
                                    <div className="space-y-0.5 pr-2">
                                      <span className="text-[8px] font-black text-emerald-700 bg-emerald-50 border border-emerald-100/50 px-1.5 py-0.5 rounded font-mono uppercase">
                                        {q.cat}
                                      </span>
                                      <p className="text-slate-800 font-semibold leading-tight font-sans text-[11px] mt-1.5">{q.label}</p>
                                    </div>
                                    <span className="font-black text-emerald-700 font-mono text-[11px] shrink-0 bg-emerald-50 px-2 py-1 rounded border border-emerald-150">
                                      {q.avg.toFixed(2)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Pontos a Melhorar */}
                            <div className="bg-amber-50/40 border border-amber-100/70 rounded-xl p-4 space-y-3 break-inside-avoid print-avoid-break relatorio-card">
                              <h5 className="text-[10px] font-black text-amber-800 uppercase tracking-wider font-mono flex items-center gap-1.5">
                                <AlertTriangle className="h-4 w-4 text-amber-605" />
                                Oportunidades de Melhoria Acadêmica
                              </h5>
                              <div className="space-y-2">
                                {lowPerforming.length > 0 ? (
                                  lowPerforming.map((q) => (
                                    <div key={q.key} className="flex justify-between items-start text-xs bg-white border border-amber-100/30 rounded-lg p-2.5 shadow-sm">
                                      <div className="space-y-0.5 pr-2">
                                        <span className="text-[8px] font-black text-amber-700 bg-amber-50 border border-amber-100/50 px-1.5 py-0.5 rounded font-mono uppercase">
                                          {q.cat}
                                        </span>
                                        <p className="text-slate-800 font-semibold leading-tight font-sans text-[11px] mt-1.5">{q.label}</p>
                                      </div>
                                      <span className="font-black text-amber-700 font-mono text-[11px] shrink-0 bg-amber-50 px-2 py-1 rounded border border-amber-150">
                                        {q.avg.toFixed(2)}
                                      </span>
                                    </div>
                                  ))
                                ) : (
                                  <div className="text-center py-6 text-slate-400 italic text-xs font-mono">
                                    Nenhuma questão obteve média abaixo do ideal. Parabéns!
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* PARECER DE APOIO AO COORDENADOR & SUGESTÕES DO SISTEMA */}
                          <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-4 pt-2">
                            {/* Card 1: Parecer Técnico de Apoio ao Coordenador */}
                            <div className="bg-slate-50 print:bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3 break-inside-avoid print-avoid-break relatorio-card">
                              <h5 className="text-[10px] font-black text-slate-800 uppercase tracking-wider font-mono flex items-center gap-1.5">
                                <Signature className="h-4 w-4 text-slate-600" />
                                Parecer de Apoio ao Coordenador
                              </h5>
                              <div className="space-y-3">
                                <div className="text-xs text-slate-700 space-y-2">
                                  <p className="leading-relaxed">
                                    Com base na apuração geral dos dados da turma, o desempenho médio geral é expressivo em{" "}
                                    <strong className="text-slate-900 font-bold">{overallAverage.toFixed(2)}/5.00</strong>, o que posiciona a turma na classificação de{" "}
                                    <span className={`px-1.5 py-0.5 rounded font-black text-[9px] uppercase font-mono ${
                                      overallAverage >= 4.5 ? 'bg-emerald-100 text-emerald-800' :
                                      overallAverage >= 4.0 ? 'bg-sky-100 text-sky-800' :
                                      overallAverage >= 3.0 ? 'bg-amber-100 text-amber-805' :
                                                              'bg-rose-100 text-rose-800'
                                    }`}>
                                      {overallAverage >= 4.5 ? 'Excelente' :
                                       overallAverage >= 4.0 ? 'Muito Satisfatório' :
                                       overallAverage >= 3.0 ? 'Regular / Limítrofe' :
                                                               'Crítico / Atenção'}
                                    </span>.
                                  </p>
                                  <p className="leading-relaxed">
                                    {instructorIndex >= 4.2 
                                      ? "O corpo docente demonstrou excelente capilaridade e domínio pedagógico, mantendo o nível técnico e a atenção aos alunos elevados."
                                      : "O desempenho docente aponta que há espaço para ajustes no ritmo de ensino, garantindo melhor assimilação dos conteúdos de maior complexidade."}
                                  </p>
                                  <p className="leading-relaxed">
                                    {infraIndex >= 4.0 
                                      ? "A infraestrutura acadêmica de suporte e os recursos didáticos disponibilizados foram robustos e atenderam plenamente aos padrões pedagógicos."
                                      : "Foram identificadas inconsistências pontuais sobre a infraestrutura escolar física ou de equipamentos de suporte que merecem intervenções de adequação."}
                                  </p>
                                </div>
                              </div>
                            </div>

                            {/* Card 2: Sugestões Dinâmicas do Sistema */}
                            <div className="bg-indigo-50/35 border border-indigo-100/70 rounded-xl p-5 shadow-sm space-y-3 break-inside-avoid print-avoid-break relatorio-card">
                              <h5 className="text-[10px] font-black text-indigo-900 uppercase tracking-wider font-mono flex items-center gap-1.5">
                                <Target className="h-4 w-4 text-indigo-600" />
                                Sugestões Estratégicas do Sistema
                              </h5>
                              <div className="space-y-2.5">
                                <ul className="space-y-2 text-xs text-slate-705">
                                  {/* Suggestion 1: pedagogical loop */}
                                  <li className="flex gap-2 items-start animate-fade-in">
                                    <CheckCircle className="h-3.5 w-3.5 text-indigo-500 shrink-0 mt-0.5" />
                                    <span className="leading-normal">
                                      {overallAverage >= 4.3 
                                        ? "Manter o padrão metodológico atual e planejar trilhas acadêmicas avançadas ou de capacitação continuada para os discentes concluintes."
                                        : "Promover reuniões rápidas de feedback entre a coordenação pedagógica e a docência antes de iniciar o próximo ciclo escolar para ajustar pontualmente o cronograma."}
                                    </span>
                                  </li>

                                  {/* Suggestion 2: Specific category recommendation */}
                                  <li className="flex gap-2 items-start">
                                    <CheckCircle className="h-3.5 w-3.5 text-indigo-500 shrink-0 mt-0.5" />
                                    <span className="leading-normal">
                                      {courseSatisfactionIndex < 4.0 
                                        ? "Realizar revisão na ementa ou na bibliografia complementar para aproximar o escopo prático do curso às expectativas dos alunos discentes."
                                        : "Garantir a consolidação e arquivamento correto do plano de curso, exercícios práticos e materiais pedagógicos ministrados como modelo padrão institucional."}
                                    </span>
                                  </li>

                                  {/* Suggestion 3: Student performance self evaluation */}
                                  <li className="flex gap-2 items-start">
                                    <CheckCircle className="h-3.5 w-3.5 text-indigo-500 shrink-0 mt-0.5" />
                                    <span className="leading-normal">
                                      {studentSelfIndex >= 4.0 
                                        ? "Homologar e valorizar formalmente o excelente auto-engajamento individual demostrado pelos discentes desta turma em ata pedagógica."
                                        : "Reforçar as sessões de atividades de mentoria, laboratório supervisionado e plantões extraclasse para encorajar a autonomia e segurança dos alunos discentes."}
                                    </span>
                                  </li>

                                  {/* Suggestion 4: Infra suggestion */}
                                  {infraIndex < 4.2 && (
                                    <li className="flex gap-2 items-start">
                                      <CheckCircle className="h-3.5 w-3.5 text-indigo-500 shrink-0 mt-0.5" />
                                      <span className="leading-normal">
                                        Acionar o suporte local acadêmico para auditar o espaço das salas, mídias visuais projetivas e conforto térmico de climatização dos ambientes.
                                      </span>
                                    </li>
                                  )}
                                </ul>
                              </div>
                            </div>
                          </div>

                        </div>
                      );
                    })()}
                  </div>
                );
              })()}

              {/* Card List of Pending Questionnaires on the General Tab */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4 print:hidden">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b pb-3 gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider font-mono flex items-center gap-2">
                      <Signature className="h-4 w-4 text-indigo-600" />
                      Formulários Pendentes nesta Seleção ({filteredPendingStudents.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Estes estudantes ainda não responderam à avaliação acadêmica de conclusão. Clique em preencher para atuar como Administrador.
                    </p>
                  </div>
                  <span className="text-[10px] bg-indigo-50 text-indigo-750 font-bold px-2.5 py-1 rounded-lg font-mono uppercase tracking-wider">
                    Pendentes de Envio
                  </span>
                </div>

                {filteredPendingStudents.length === 0 ? (
                  <div className="text-center py-6 text-slate-400 italic text-xs font-mono">
                    🎉 Excelente! Todos os alunos deste escopo responderam à avaliação pedagógica.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredPendingStudents.map((stud, index) => (
                      <div key={`pending-${stud.id || index}`} className="border border-slate-150 rounded-xl p-4 bg-slate-50 print:bg-white hover:bg-slate-100 print:bg-white transition flex flex-col justify-between space-y-3">
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5 font-mono">
                            {stud.posto_graduacao ? (
                              <span className="bg-slate-200/85 text-slate-700 text-xs font-bold px-1.5 py-0.5 rounded uppercase font-mono">
                                {stud.posto_graduacao}
                              </span>
                            ) : null}
                            <span className="text-xs font-bold">{stud.nome}</span>
                          </div>
                          <p className="text-[10px] text-slate-500 font-mono">
                            OM: <strong className="text-slate-700">{stud.om || 'Não especificada'}</strong>
                          </p>
                          <p className="text-[10px] text-slate-500 font-mono">
                            Turma: <strong className="text-indigo-600">{stud.turma_nome}</strong>
                          </p>
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              if (!stud.id) return;
                              toast.promise(
                                (async () => {
                                  const { data, error } = await supabase
                                    .from('student_access_codes')
                                    .select('access_code')
                                    .eq('student_id', stud.id)
                                    .single();
                                  if (error) throw error;
                                  if (!data?.access_code) throw new Error('Código de acesso não encontrado.');
                                  handlePrintQRCode(stud.nome, data.access_code, stud.turma_nome);
                                  return data;
                                })(),
                                {
                                  loading: 'Gerando QR Code da carteirinha...',
                                  success: 'Carteirinha gerada!',
                                  error: (err: any) => `${err.message || 'Erro ao gerar.'}`
                                }
                              );
                            }}
                            className="w-1/2 bg-cyan-400 hover:bg-cyan-300 text-cyan-950 font-black text-[9.5px] py-2 rounded-lg border-b-[4px] border-r-[2px] border-cyan-600 shadow-[0_0_15px_rgba(34,211,238,0.95)] hover:shadow-[0_0_20px_rgba(34,211,238,1.0)] select-none transition-all duration-150 active:translate-y-[2px] active:border-b-[2px] flex items-center justify-center gap-1 cursor-pointer font-mono tracking-widest uppercase"
                            title="Visualizar e Baixar Carteirinha com código de acesso QR do Aluno"
                          >
                            <FileText className="h-3 w-3" />
                            <span>CARTEIRINHA QR</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSelectAndFillPending(stud.id, stud.turma_id)}
                            className="w-1/2 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-[9px] py-2 rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer font-mono tracking-wider shadow-sm border border-indigo-500"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            PREENCHER
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Card List of Responded/Submitted Questionnaires on the General Tab */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4 print:hidden">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b pb-3 gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider font-mono flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-emerald-600" />
                      Formulários Respondidos nesta Seleção ({filteredRespondedStudents.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Estes estudantes já enviaram suas avaliações. Como Administrador, você pode retificar ou editar as notas e observações deles.
                    </p>
                  </div>
                  <span className="text-[10px] bg-emerald-50 text-emerald-750 font-bold px-2.5 py-1 rounded-lg font-mono uppercase tracking-wider">
                    Concluídos / Respondidos
                  </span>
                </div>

                {filteredRespondedStudents.length === 0 ? (
                  <div className="text-center py-6 text-slate-400 italic text-xs font-mono">
                    📭 Nenhuma avaliação enviada para o escopo selecionado ainda.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredRespondedStudents.map((stud, index) => (
                      <div key={`responded-${stud.id || index}`} className="border border-slate-150 rounded-xl p-4 bg-slate-50 print:bg-white hover:bg-slate-100 print:bg-white transition flex flex-col justify-between space-y-3">
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5 font-mono">
                            {stud.posto_graduacao ? (
                              <span className="bg-slate-200/85 text-slate-700 text-xs font-bold px-1.5 py-0.5 rounded uppercase font-mono">
                                {stud.posto_graduacao}
                              </span>
                            ) : null}
                            <span className="text-xs font-bold">{stud.nome}</span>
                          </div>
                          <p className="text-[10px] text-slate-500 font-mono">
                            OM: <strong className="text-slate-700">{stud.om || 'Não especificada'}</strong>
                          </p>
                          <p className="text-[10px] text-slate-500 font-mono">
                            Turma: <strong className="text-indigo-600">{stud.turma_nome}</strong>
                          </p>
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTurma(stud.turma_id);
                              setFocusedStudent(stud.id);
                              setIsAdminFilling(false);
                              setActiveTab('aluno');
                            }}
                            className="flex-1 bg-sky-50 hover:bg-sky-100 text-sky-700 font-extrabold text-[10px] py-2 rounded-lg border border-sky-200 transition flex items-center justify-center gap-1.5 cursor-pointer font-mono tracking-wider shadow-sm"
                          >
                            👁️ VER
                          </button>
                          
                          {(profile?.role === 'admin' || profile?.role === 'instrutor') && (
                            <button
                              type="button"
                              onClick={() => {
                                const matchingSub = submissions.find(sub => sub.aluno_id === stud.id);
                                if (matchingSub) {
                                  handleDeleteSubmission(matchingSub.id);
                                } else {
                                  toast.error('Resposta não localizada.');
                                }
                              }}
                              className="bg-rose-50 hover:bg-rose-100 text-rose-700 font-extrabold text-[10px] px-3 py-2 rounded-lg border border-rose-200 transition flex items-center justify-center gap-1 cursor-pointer font-mono shadow-sm"
                              title="Excluir Resposta"
                            >
                              🗑️ EXCLUIR
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Card List of Comments on the General Tab */}
              <div 
                id="relatorio-avaliacao-comentarios-alunos"
                className="bg-white border-2 border-slate-900 rounded-xl p-6 shadow-xs space-y-6 print:border-slate-950 print:p-5 print:rounded-none print:shadow-none print-group-block break-inside-auto"
              >
                <div className="border-b-2 border-slate-900 pb-3 print-section-header print-avoid-break-after">
                  <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider font-mono flex items-center gap-2">
                    <Edit3 className="h-4 w-4 text-slate-800" />
                    Sugestões e Comentários Escritos pelos Alunos
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 font-medium">
                    Sugestões de melhoria, críticas construtivas, elogios, necessidades de novos cursos e observações registradas nas avaliações respondidas.
                  </p>
                </div>
                {filteredSubmissions.filter(s => 
                  (s.sugestoes_melhoria && s.sugestoes_melhoria.trim()) || 
                  (s.criticas_construtivas && s.criticas_construtivas.trim()) || 
                  (s.elogios && s.elogios.trim()) || 
                  (s.necessidades_novos_cursos && s.necessidades_novos_cursos.trim()) || 
                  (s.comentarios_adicionais && s.comentarios_adicionais.trim())
                ).length === 0 ? (
                  <div className="text-center py-6 text-slate-500 italic text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg print:bg-white print:border-slate-300">
                    Nenhum comentário ou sugestão por escrito registrado nesta seleção.
                  </div>
                ) : (
                  <div className="space-y-6">
                    {filteredSubmissions.filter(s => 
                      (s.sugestoes_melhoria && s.sugestoes_melhoria.trim()) || 
                      (s.criticas_construtivas && s.criticas_construtivas.trim()) || 
                      (s.elogios && s.elogios.trim()) || 
                      (s.necessidades_novos_cursos && s.necessidades_novos_cursos.trim()) || 
                      (s.comentarios_adicionais && s.comentarios_adicionais.trim())
                    ).map((sub, index) => {
                      const stud = allStudents.find(a => a.id === sub.aluno_id);
                      const studentName = stud ? stud.nome : (sub.aluno_nome || 'Aluno Desconhecido');
                      const posto = stud?.posto_graduacao || '';
                      const om = stud?.om || '';
                      
                      return (
                        <div key={`comment-${sub.id || index}`} className="border-2 border-slate-300 print:border-slate-800 rounded-xl p-5 bg-slate-50 print:bg-white shadow-xs break-inside-avoid print-avoid-break relatorio-comentario-item">
                          <div className="flex items-center justify-between gap-2 mb-3 border-b border-slate-200 print:border-slate-300 pb-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="w-2.5 h-2.5 rounded-full bg-slate-700"></span>
                              <span
                                data-print-hidden={hideStudentNamesInPrint ? 'true' : undefined}
                                className={`text-sm font-black text-slate-900 font-mono uppercase tracking-wide flex items-center gap-1.5 flex-wrap ${
                                  hideStudentNamesInPrint ? 'screen-only-inline print:hidden' : ''
                                }`}
                              >
                                {posto ? <span className="text-slate-700 font-bold">{posto}</span> : null}
                                <span>{studentName}</span>
                              </span>
                              {om && (
                                <span
                                  data-print-hidden={hideStudentNamesInPrint ? 'true' : undefined}
                                  className={`text-[10px] font-mono text-slate-600 font-bold uppercase bg-white print:bg-white px-2 py-0.5 rounded border border-slate-200 print:border-slate-300 ${
                                    hideStudentNamesInPrint ? 'screen-only-inline print:hidden' : ''
                                  }`}
                                >
                                  OM: {om}
                                </span>
                              )}
                              {hideStudentNamesInPrint && (
                                <>
                                  <span className="print:hidden text-[10px] font-mono font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                                    Oculto no impresso
                                  </span>
                                  <span className="print-only-inline text-sm font-black text-slate-900 font-mono uppercase tracking-wide">
                                    Participante #{index + 1} (Nome Oculto)
                                  </span>
                                </>
                              )}
                            </div>
                            {sub.assinatura_digital && (
                              <span className="text-[9px] font-mono text-slate-500 font-semibold print:text-black">
                                Assinado Digitalmente
                              </span>
                            )}
                          </div>
                          
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                            {sub.sugestoes_melhoria && sub.sugestoes_melhoria.trim() && (
                              <div className="bg-white print:bg-white p-3.5 rounded-lg border border-slate-200 print:border-slate-400 md:col-span-2">
                                <h4 className="text-[11px] font-black text-indigo-900 print:text-black uppercase tracking-wider mb-1 flex items-center gap-1 font-mono">
                                  💡 Sugestões de Melhoria
                                </h4>
                                <p className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-wrap">{sub.sugestoes_melhoria.trim()}</p>
                              </div>
                            )}
                            {sub.criticas_construtivas && sub.criticas_construtivas.trim() && (
                              <div className="bg-white print:bg-white p-3.5 rounded-lg border border-slate-200 print:border-slate-400">
                                <h4 className="text-[11px] font-black text-amber-900 print:text-black uppercase tracking-wider mb-1 flex items-center gap-1 font-mono">
                                  ⚠️ Críticas Construtivas
                                </h4>
                                <p className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-wrap">{sub.criticas_construtivas.trim()}</p>
                              </div>
                            )}
                            {sub.elogios && sub.elogios.trim() && (
                              <div className="bg-white print:bg-white p-3.5 rounded-lg border border-slate-200 print:border-slate-400">
                                <h4 className="text-[11px] font-black text-emerald-900 print:text-black uppercase tracking-wider mb-1 flex items-center gap-1 font-mono">
                                  ⭐ Elogios
                                </h4>
                                <p className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-wrap">{sub.elogios.trim()}</p>
                              </div>
                            )}
                            {sub.necessidades_novos_cursos && sub.necessidades_novos_cursos.trim() && (
                              <div className="bg-white print:bg-white p-3.5 rounded-lg border border-slate-200 print:border-slate-400">
                                <h4 className="text-[11px] font-black text-sky-900 print:text-black uppercase tracking-wider mb-1 flex items-center gap-1 font-mono">
                                  📚 Necessidade de Novos Cursos
                                </h4>
                                <p className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-wrap">{sub.necessidades_novos_cursos.trim()}</p>
                              </div>
                            )}
                            {sub.comentarios_adicionais && sub.comentarios_adicionais.trim() && (
                              <div className="bg-white print:bg-white p-3.5 rounded-lg border border-slate-200 print:border-slate-400">
                                <h4 className="text-[11px] font-black text-slate-800 print:text-black uppercase tracking-wider mb-1 flex items-center gap-1 font-mono">
                                  📝 Comentários Adicionais
                                </h4>
                                <p className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-wrap">{sub.comentarios_adicionais.trim()}</p>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: RELATÓRIO DO CURSO */}
          {activeTab === 'curso' && (
            <div className="space-y-8">
              <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider border-b pb-2 mb-4 font-mono print-section-header print-avoid-break-after">
                    Estatísticas Detalhadas do Conteúdo e Organização do Curso
                  </h3>
                  
                  {/* Courses Detailed Question Map */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {CURSO_QUESTIONS.map((q, idx) => {
                      const avg = calculateQuestionAverage(filteredSubmissions, q.key);
                      return (
                        <div key={q.key} className="border border-slate-100 rounded-lg p-5 hover:bg-slate-50 print:bg-white transition break-inside-avoid print-avoid-break relatorio-card">
                          <p className="text-xs font-extrabold text-slate-500 uppercase tracking-wider font-mono">Questão {idx + 1}</p>
                          <p className="text-sm font-extrabold text-slate-950 mt-1 mb-3">{q.label}</p>
                          
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="text-slate-500 font-mono">Média desta Questão</span>
                            <span className={`px-2 py-0.5 rounded border text-[11px] font-bold ${getScoreBgColor(avg)}`}>
                              {avg.toFixed(2)} - {getScaleLabel(avg)}
                            </span>
                          </div>
                          <div className="h-2 bg-slate-100 print:bg-white rounded-full overflow-hidden">
                            <div 
                              className="h-full bg-slate-900 rounded-full"
                              style={{ width: `${(avg / 5) * 100}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Suggestions and Comments sections consolidated */}
              <div className="space-y-4">
                <div className="border-b-2 border-slate-900 pb-2 print-section-header print-avoid-break-after">
                  <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider font-mono flex items-center gap-2">
                    <Edit3 className="h-4 w-4 text-slate-800" />
                    Observações Qualitativas e Sugestões dos Alunos sobre o Curso
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5 font-medium">
                    Compilado de sugestões de melhoria, críticas construtivas, elogios e demandas de novos cursos.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-1 gap-5">
                  {/* Card 1: Sugestões de Melhoria */}
                  <div className="bg-white border-2 border-indigo-200 print:border-slate-800 rounded-xl p-5 shadow-xs print-group-block break-inside-auto">
                    <h3 className="text-xs font-black text-indigo-900 print:text-black uppercase tracking-wider border-b pb-2 mb-3 font-mono flex items-center gap-1.5 print-section-header print-avoid-break-after">
                      💡 Sugestões de Melhoria e Recomendações
                    </h3>
                    <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1 custom-scrollbar print:max-h-none print:overflow-visible">
                      {filteredSubmissions.filter(sub => sub.sugestoes_melhoria && sub.sugestoes_melhoria.trim()).length === 0 ? (
                        <p className="text-xs text-slate-400 italic">Nenhuma sugestão registrada para este curso no filtro atual.</p>
                      ) : (
                        filteredSubmissions
                          .filter(sub => sub.sugestoes_melhoria && sub.sugestoes_melhoria.trim())
                          .map((sub, idx) => {
                            const stud = allStudents.find(a => a.id === sub.aluno_id);
                            const nome = stud?.nome || sub.aluno?.nome || 'Aluno';
                            const posto = stud?.posto_graduacao || sub.aluno?.posto_graduacao || '';
                            const om = stud?.om || sub.aluno?.om || '';

                            return (
                              <div key={`sugestao-${sub.id || idx}`} className="bg-indigo-50/40 print:bg-white p-3 rounded-lg border border-indigo-100 print:border-slate-300 text-xs break-inside-avoid print-avoid-break relatorio-comentario-item">
                                <p className="text-slate-800 font-medium leading-relaxed whitespace-pre-wrap">{sub.sugestoes_melhoria}</p>
                                <span className="text-[11px] font-bold text-indigo-950 print:text-black uppercase block mt-1.5 font-mono">
                                  <span data-print-hidden={hideStudentNamesInPrint ? 'true' : undefined} className={hideStudentNamesInPrint ? 'screen-only-inline print:hidden' : ''}>
                                    — {posto ? `${posto} ` : ''}{nome}{om ? ` (${om})` : ''}
                                  </span>
                                  {hideStudentNamesInPrint && (
                                    <span className="print-only-inline">
                                      — Participante #{idx + 1} (Nome Oculto)
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          })
                      )}
                    </div>
                  </div>

                  {/* Card 2: Críticas Construtivas */}
                  <div className="bg-white border-2 border-amber-200 print:border-slate-800 rounded-xl p-5 shadow-xs print-group-block break-inside-auto">
                    <h3 className="text-xs font-black text-amber-900 print:text-black uppercase tracking-wider border-b pb-2 mb-3 font-mono flex items-center gap-1.5 print-section-header print-avoid-break-after">
                      ⚠️ Críticas Construtivas e Pontos a Aperfeiçoar
                    </h3>
                    <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1 custom-scrollbar print:max-h-none print:overflow-visible">
                      {filteredSubmissions.filter(sub => sub.criticas_construtivas && sub.criticas_construtivas.trim()).length === 0 ? (
                        <p className="text-xs text-slate-400 italic">Nenhuma crítica registrada no filtro de busca selecionado.</p>
                      ) : (
                        filteredSubmissions
                          .filter(sub => sub.criticas_construtivas && sub.criticas_construtivas.trim())
                          .map((sub, idx) => {
                            const stud = allStudents.find(a => a.id === sub.aluno_id);
                            const nome = stud?.nome || sub.aluno?.nome || 'Aluno';
                            const posto = stud?.posto_graduacao || sub.aluno?.posto_graduacao || '';
                            const om = stud?.om || sub.aluno?.om || '';

                            return (
                              <div key={`critica-${sub.id || idx}`} className="bg-amber-50/40 print:bg-white p-3 rounded-lg border border-amber-100 print:border-slate-300 text-xs break-inside-avoid print-avoid-break relatorio-comentario-item">
                                <p className="text-slate-800 font-medium leading-relaxed whitespace-pre-wrap">{sub.criticas_construtivas}</p>
                                <span className="text-[11px] font-bold text-amber-950 print:text-black uppercase block mt-1.5 font-mono">
                                  <span data-print-hidden={hideStudentNamesInPrint ? 'true' : undefined} className={hideStudentNamesInPrint ? 'screen-only-inline print:hidden' : ''}>
                                    — {posto ? `${posto} ` : ''}{nome}{om ? ` (${om})` : ''}
                                  </span>
                                  {hideStudentNamesInPrint && (
                                    <span className="print-only-inline">
                                      — Participante #{idx + 1} (Nome Oculto)
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          })
                      )}
                    </div>
                  </div>

                  {/* Card 3: Resumo de Elogios */}
                  <div className="bg-white border-2 border-emerald-200 print:border-slate-800 rounded-xl p-5 shadow-xs print-group-block break-inside-auto">
                    <h3 className="text-xs font-black text-emerald-900 print:text-black uppercase tracking-wider border-b pb-2 mb-3 font-mono flex items-center gap-1.5 print-section-header print-avoid-break-after">
                      ⭐ Elogios e Pontos Fortes do Curso
                    </h3>
                    <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1 custom-scrollbar print:max-h-none print:overflow-visible">
                      {filteredSubmissions.filter(sub => sub.elogios && sub.elogios.trim()).length === 0 ? (
                        <p className="text-xs text-slate-400 italic">Nenhum elogio registrado no filtro de busca selecionado.</p>
                      ) : (
                        filteredSubmissions
                          .filter(sub => sub.elogios && sub.elogios.trim())
                          .map((sub, idx) => {
                            const stud = allStudents.find(a => a.id === sub.aluno_id);
                            const nome = stud?.nome || sub.aluno?.nome || 'Aluno';
                            const posto = stud?.posto_graduacao || sub.aluno?.posto_graduacao || '';
                            const om = stud?.om || sub.aluno?.om || '';

                            return (
                              <div key={`elogio-${sub.id || idx}`} className="bg-emerald-50/40 print:bg-white p-3 rounded-lg border border-emerald-100 print:border-slate-300 text-xs break-inside-avoid print-avoid-break relatorio-comentario-item">
                                <p className="text-slate-800 font-medium leading-relaxed whitespace-pre-wrap">{sub.elogios}</p>
                                <span className="text-[11px] font-bold text-emerald-950 print:text-black uppercase block mt-1.5 font-mono">
                                  <span data-print-hidden={hideStudentNamesInPrint ? 'true' : undefined} className={hideStudentNamesInPrint ? 'screen-only-inline print:hidden' : ''}>
                                    — {posto ? `${posto} ` : ''}{nome}{om ? ` (${om})` : ''}
                                  </span>
                                  {hideStudentNamesInPrint && (
                                    <span className="print-only-inline">
                                      — Participante #{idx + 1} (Nome Oculto)
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          })
                      )}
                    </div>
                  </div>

                  {/* Card 4: Necessidade de Novos Cursos */}
                  <div className="bg-white border-2 border-sky-200 print:border-slate-800 rounded-xl p-5 shadow-xs print-group-block break-inside-auto">
                    <h3 className="text-xs font-black text-sky-900 print:text-black uppercase tracking-wider border-b pb-2 mb-3 font-mono flex items-center gap-1.5 print-section-header print-avoid-break-after">
                      📚 Demandas e Sugestões de Novos Cursos
                    </h3>
                    <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1 custom-scrollbar print:max-h-none print:overflow-visible">
                      {filteredSubmissions.filter(sub => sub.necessidades_novos_cursos && sub.necessidades_novos_cursos.trim()).length === 0 ? (
                        <p className="text-xs text-slate-400 italic">Nenhuma solicitação de novo curso registrada.</p>
                      ) : (
                        filteredSubmissions
                          .filter(sub => sub.necessidades_novos_cursos && sub.necessidades_novos_cursos.trim())
                          .map((sub, idx) => {
                            const stud = allStudents.find(a => a.id === sub.aluno_id);
                            const nome = stud?.nome || sub.aluno?.nome || 'Aluno';
                            const posto = stud?.posto_graduacao || sub.aluno?.posto_graduacao || '';
                            const om = stud?.om || sub.aluno?.om || '';

                            return (
                              <div key={`novocurso-${sub.id || idx}`} className="bg-sky-50/40 print:bg-white p-3 rounded-lg border border-sky-100 print:border-slate-300 text-xs break-inside-avoid print-avoid-break relatorio-comentario-item">
                                <p className="text-slate-800 font-medium leading-relaxed whitespace-pre-wrap">{sub.necessidades_novos_cursos}</p>
                                <span className="text-[11px] font-bold text-sky-950 print:text-black uppercase block mt-1.5 font-mono">
                                  <span data-print-hidden={hideStudentNamesInPrint ? 'true' : undefined} className={hideStudentNamesInPrint ? 'screen-only-inline print:hidden' : ''}>
                                    — {posto ? `${posto} ` : ''}{nome}{om ? ` (${om})` : ''}
                                  </span>
                                  {hideStudentNamesInPrint && (
                                    <span className="print-only-inline">
                                      — Participante #{idx + 1} (Nome Oculto)
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: RELATÓRIO DO INSTRUTOR */}
          {activeTab === 'instrutor' && (
            <div className="space-y-8">
              {/* Selector instructor focused */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm print:hidden">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 font-mono uppercase">Selecionar Foco de Instrutor</h3>
                    <p className="text-xs text-slate-500">Mapeie as médias e considerações individualizadas de cada conselho docente.</p>
                  </div>
                  <select
                    value={focusedInstructor}
                    onChange={(e) => setFocusedInstructor(e.target.value)}
                    className="bg-slate-100 print:bg-white border text-xs px-3 py-2 rounded-lg font-semibold focus:outline-none focus:ring-1 text-slate-800 w-full md:w-64"
                  >
                    {instructorsList.map(name => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {focusedInstructor ? (
                (() => {
                  // Filter submissions specifically for this instructor
                  const instSubmissions = submissions.filter(sub => 
                    (sub.instrutor_nome === focusedInstructor || sub.turma?.instrutor === focusedInstructor)
                  );

                  const instAverageScore = calculateAverage(instSubmissions, instAvgKeys);
                  
                  // Compute scores questions
                  const qScores = INSTRUTOR_QUESTIONS.map(q => ({
                    ...q,
                    score: calculateQuestionAverage(instSubmissions, q.key)
                  }));

                  // Compute Strengths >= 4.0, improvement < 3.5
                  const strengths = qScores.filter(s => s.score >= 4.0);
                  const improvement = qScores.filter(s => s.score < 3.5);

                  return (
                    <div className="space-y-8">
                      {/* Performance Header summary */}
                      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-6 break-inside-avoid print-avoid-break relatorio-card">
                        <div className="flex items-center gap-4">
                          <div className="w-16 h-16 bg-slate-900 print:bg-white text-white print:text-slate-900 rounded-full flex items-center justify-center font-bold text-xl font-mono">
                            {focusedInstructor.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <h2 className="text-lg font-black text-slate-900">{focusedInstructor}</h2>
                            <p className="text-xs text-slate-500">Avaliador docente com base em {instSubmissions.length} questionários da turma.</p>
                          </div>
                        </div>

                        <div className="text-left md:text-right">
                          <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider font-mono">MÉDIA DOCENTE GERAL</span>
                          <p className="text-3xl font-black text-slate-900 mt-1">{instAverageScore.toFixed(2)}/5.00</p>
                          <span className={`px-2.5 py-0.5 rounded text-[11px] font-bold border ${getScoreBgColor(instAverageScore)}`}>
                            {getScaleLabel(instAverageScore)}
                          </span>
                        </div>
                      </div>

                      {/* Detailed list of instructor questions */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4 break-inside-avoid print-avoid-break relatorio-card">
                          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider border-b pb-2 font-mono print-section-header print-avoid-break-after">
                            Médias Claras por Questionário Objetivos
                          </h3>
                          <div className="space-y-4">
                            {qScores.map((q, idx) => (
                              <div key={q.key} className="space-y-2 break-inside-avoid print-avoid-break relatorio-questao-item">
                                <div className="flex justify-between text-xs">
                                  <span className="font-extrabold text-slate-950">{idx+1}. {q.label}</span>
                                  <span className="font-bold text-slate-900">{q.score.toFixed(2)} / 5.0</span>
                                </div>
                                <div className="h-2 bg-slate-100 print:bg-white rounded-full overflow-hidden">
                                  <div 
                                    className="h-full bg-slate-900 rounded-full"
                                    style={{ width: `${(q.score / 5) * 100}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Analysis of docent strengths and weaknesses */}
                        <div className="space-y-6">
                          {/* Strengths card */}
                          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm break-inside-avoid print-avoid-break relatorio-card">
                            <h3 className="text-xs font-bold text-emerald-800 uppercase tracking-wider border-b pb-2 mb-3.5 font-mono flex items-center gap-1.5">
                              <CheckCircle className="h-4 w-4 text-emerald-600" />
                              Pontos Fortes (Média ≥ 4.0)
                            </h3>
                            {strengths.length === 0 ? (
                              <p className="text-xs text-slate-400 italic">Nenhum critério atingiu média ótima até o momento.</p>
                            ) : (
                              <ul className="text-xs text-slate-650 space-y-2">
                                {strengths.map(s => (
                                  <li key={s.key} className="flex items-center gap-2 bg-emerald-50/40 p-2.5 rounded-lg border border-emerald-100/30 break-inside-avoid print-avoid-break">
                                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                                    <span>{s.label} ({s.score.toFixed(1)})</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>

                          {/* Points to improve */}
                          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm break-inside-avoid print-avoid-break relatorio-card">
                            <h3 className="text-xs font-bold text-amber-800 uppercase tracking-wider border-b pb-2 mb-3.5 font-mono flex items-center gap-1.5">
                              <AlertTriangle className="h-4 w-4 text-amber-500" />
                              Pontos a Melhorar (Média &lt; 3.5)
                            </h3>
                            {improvement.length === 0 ? (
                              <p className="text-xs text-slate-400 italic">Desempenho plenamente adequado em todos os itens de ensino.</p>
                            ) : (
                              <ul className="text-xs text-slate-650 space-y-2">
                                {improvement.map(s => (
                                  <li key={s.key} className="flex items-center gap-2 bg-amber-50/40 p-2.5 rounded-lg border border-amber-100/30 break-inside-avoid print-avoid-break">
                                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                                    <span>{s.label} ({s.score.toFixed(1)})</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                  <span className="text-xs text-slate-400">Selecione um instrutor para focar as médias estatísticas.</span>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: HISTÓRICO ESCOLAR DE ALUNO */}
          {activeTab === 'aluno' && (
            <div className="space-y-8">
              {/* Selector students list */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm print:hidden">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 font-mono uppercase">Selecionar Estudante para Avaliar</h3>
                    <p className="text-xs text-slate-500">Veja o boletim de autoavaliação, notas de infraestrutura e comentários assinados.</p>
                  </div>
                  {selectedTurma === 'ALL' ? (
                    <span className="text-xs text-rose-600 font-semibold bg-rose-50 border border-rose-100 px-3 py-1.5 rounded-lg font-mono">
                      ⚠️ Selecione uma turma nos filtros do topo primeiro
                    </span>
                  ) : (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
                      <button
                        onClick={async () => {
                          if (!selectedTurma) return;
                          
                          toast.promise(
                            (async () => {
                              const currentTurmaObj = turmas.find(t => t.id === selectedTurma);
                              const turmaNome = currentTurmaObj ? getCleanTurmaName(currentTurmaObj, currentTurmaObj.curso?.nome, 'Turma Única') : 'Turma';

                              const { data, error } = await supabase
                                .from('student_access_codes')
                                .select('access_code, student_id')
                                .in('student_id', studentsFilteredByTurma.map(s => s.id));
                                
                              if (error) throw error;
                              if (!data || data.length === 0) {
                                throw new Error('Nenhum código de acesso gerado para esta turma.');
                              }

                              const printWindow = window.open('', '_blank');
                              if (printWindow) {
                                const cardsHtml = data.map((codeObj: any) => {
                                  const student = studentsFilteredByTurma.find((a: any) => a.id === codeObj.student_id);
                                  const studentName = student ? (student.posto_graduacao ? `${student.posto_graduacao} ${student.nome}` : student.nome) : 'Estudante';
                                  return `
                                    <div class="card">
                                      <img src="${window.location.origin}/assets/aistudio/WhatsApp_Image_2026-02-11_at_22.02.18_8edf921e.jpeg" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; object-position: center; padding: 8px; box-sizing: border-box; opacity: 0.18; pointer-events: none; z-index: 0;" />
                                      <div style="position: relative; z-index: 1;">
                                        <div style="display: flex; justify-content: center; margin-bottom: 8px;">
                                          <img src="${window.location.origin}${(navalMissionLogo as any)?.src || navalMissionLogo}" alt="Logo Missão Naval" style="width: 60px; height: 60px; object-fit: contain; mix-blend-mode: multiply;" />
                                        </div>
                                        <h3>CARTEIRINHA DE ACESSO</h3>
                                        <p class="label">Aluno</p>
                                        <p class="value">${studentName}</p>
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
                                        h3 { margin: 0 0 8px 0; color: #1e3a8a; font-size: 13px; letter-spacing: 0.5px; border-bottom: 2px solid #ef4444; padding-bottom: 6px; text-transform: uppercase; }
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
                                      <div style="margin-bottom: 24px; border-bottom: 2px solid #1e3a8a; padding-bottom: 14px; display: flex; align-items: center; gap: 20px;">
                                        <img src="${window.location.origin}${(navalMissionLogo as any)?.src || navalMissionLogo}" alt="Logo Missão Naval" style="width: 80px; height: 80px; object-fit: contain;" />
                                        <div>
                                          <h1 style="margin: 0; font-size: 15px; font-weight: 900; color: #0f172a; text-transform: uppercase; letter-spacing: 0.5px;">MISSÃO DE ASSESSORIA NAVAL DO BRASIL EM SÃO TOMÉ E PRÍNCIPE</h1>
                                          <h2 style="margin: 3px 0 0 0; font-size: 13px; color: #1e3a8a;">Carteirinhas de Acesso QR da Turma: ${turmaNome} (${data.length} carteirinhas)</h2>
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
                        className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wider bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3.5 py-2 rounded-lg transition-all cursor-pointer shadow-sm shadow-blue-50"
                        title="Imprimir carteirinhas com código QR para todos os alunos desta turma"
                      >
                        🖨️ Carteirinhas QR (Lote)
                      </button>

                      <select
                        value={focusedStudent}
                        onChange={(e) => setFocusedStudent(e.target.value)}
                        className="bg-slate-100 print:bg-white border text-xs px-3 py-2 rounded-lg font-semibold focus:outline-none focus:ring-1 text-slate-800 w-full md:w-64"
                      >
                        <option value="">Selecione um aluno...</option>
                        {studentsFilteredByTurma.map(stud => (
                          <option key={stud.id} value={stud.id}>
                            {stud.responded ? "✅" : "⚠️ (Pendente)"} {stud.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {focusedStudent && (
                <div className="bg-slate-50 print:bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-sm print:hidden">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 shrink-0 animate-pulse" />
                    <span className="text-xs font-bold text-slate-800 font-mono uppercase tracking-wide">
                      Estudante em Foco: <span className="text-indigo-600 font-sans normal-case">{allStudents.find(s => s.id === focusedStudent)?.nome || "Carregando..."}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedStudent('');
                      setActiveTab('geral');
                    }}
                    className="flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold px-4 py-2 rounded-lg transition-all cursor-pointer shadow-sm hover:shadow uppercase tracking-wider font-mono shrink-0"
                  >
                    📊 Voltar para Estatísticas da Turma
                  </button>
                </div>
              )}

              {focusedStudent ? (
                (() => {
                  const studentSub = submissions.find(sub => sub.aluno_id === focusedStudent);
                  const studentDetails = allStudents.find(stud => stud.id === focusedStudent);
                  
                  if (isAdminFilling) {
                    return (
                      <div className="bg-white border border-slate-200 rounded-xl p-6 md:p-8 shadow-sm space-y-6 max-w-4xl mx-auto">
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center border-b pb-4 gap-4">
                          <div>
                            <span className="text-[10px] uppercase tracking-wider font-mono bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded font-bold">
                              Painel de Administração
                            </span>
                            <h3 className="text-base font-bold text-slate-900 uppercase font-mono mt-1">
                              {studentSub ? "Editar Questionário:" : "Preencher Questionário:"} {studentDetails?.nome || "Selecionado"}
                            </h3>
                            <p className="text-xs text-slate-500 mt-1">
                              {studentSub 
                                ? "Altere as notas ou observações conforme necessário. Ao salvar, as alterações atualizarão os relatórios." 
                                : "Insira as notas para cada pergunta. Estas respostas farão parte dos relatórios agregados."}
                            </p>
                          </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => handleQuickPrefill(5)}
                                className="bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-850 text-[11px] px-2.5 py-1.5 rounded-lg font-mono font-semibold transition cursor-pointer"
                              >
                                🟢 Concordo Plenamente (Tudo 5)
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQuickPrefill(3)}
                                className="bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-850 text-[11px] px-2.5 py-1.5 rounded-lg font-mono font-semibold transition cursor-pointer"
                              >
                                🟡 Concordo Parcialmente (Tudo 3)
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQuickPrefill(1)}
                                className="bg-rose-50 hover:bg-rose-100 border border-rose-250 text-rose-850 text-[11px] px-2.5 py-1.5 rounded-lg font-mono font-semibold transition cursor-pointer"
                              >
                                🔴 Discordo/Não se aplica (Tudo 1)
                              </button>
                            </div>
                          </div>

                          <form onSubmit={(e) => handleAdminSubmit(e, studentDetails)} className="space-y-8">
                            {/* Section 1: Curso */}
                            <div className="space-y-4">
                              <h4 className="text-xs font-black uppercase tracking-widest text-slate-600 border-b pb-1.5 font-mono">
                                I. Avaliação sobre o Curso
                              </h4>
                              <div className="divide-y divide-slate-100 space-y-3.5 pt-1">
                                {CURSO_QUESTIONS.map((q, idx) => (
                                  <div key={q.key} className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 first:pt-0">
                                    <span className="text-xs font-extrabold text-slate-950">
                                      {idx + 1}. {q.label}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      {[
                                        { val: 5, label: "CP", title: "Concordo Plenamente", bgSel: "bg-emerald-600 border-emerald-600 text-white" },
                                        { val: 3, label: "CPa", title: "Concordo Parcialmente", bgSel: "bg-sky-600 border-sky-600 text-white" },
                                        { val: 1, label: "D/NA", title: "Discordo / Não se Aplica", bgSel: "bg-rose-600 border-rose-600 text-white" }
                                      ].map(({ val, label, title, bgSel }) => {
                                        const isSelected = adminAnswers[q.key] === val;
                                        return (
                                          <button
                                            key={val}
                                            type="button"
                                            title={title}
                                            onClick={() => setAdminAnswers(prev => ({ ...prev, [q.key]: val }))}
                                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold flex items-center justify-center transition-all cursor-pointer ${
                                              isSelected
                                                ? `${bgSel} font-black scale-105 shadow-md`
                                                : "bg-slate-50 print:bg-white border-slate-200 text-slate-600 hover:bg-slate-100 print:bg-white"
                                            }`}
                                          >
                                            {label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Section 2: Instrutor */}
                            <div className="space-y-4">
                              <h4 className="text-xs font-black uppercase tracking-widest text-slate-600 border-b pb-1.5 font-mono">
                                II. Desempenho do Instrutor
                              </h4>
                              <div className="divide-y divide-slate-100 space-y-3.5 pt-1">
                                {INSTRUTOR_QUESTIONS.map((q, idx) => (
                                  <div key={q.key} className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 first:pt-0">
                                    <span className="text-xs font-extrabold text-slate-955">
                                      {idx + 1}. {q.label}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      {[
                                        { val: 5, label: "CP", title: "Concordo Plenamente", bgSel: "bg-emerald-600 border-emerald-600 text-white" },
                                        { val: 3, label: "CPa", title: "Concordo Parcialmente", bgSel: "bg-sky-600 border-sky-600 text-white" },
                                        { val: 1, label: "D/NA", title: "Discordo / Não se Aplica", bgSel: "bg-rose-600 border-rose-600 text-white" }
                                      ].map(({ val, label, title, bgSel }) => {
                                        const isSelected = adminAnswers[q.key] === val;
                                        return (
                                          <button
                                            key={val}
                                            type="button"
                                            title={title}
                                            onClick={() => setAdminAnswers(prev => ({ ...prev, [q.key]: val }))}
                                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold flex items-center justify-center transition-all cursor-pointer ${
                                              isSelected
                                                ? `${bgSel} font-black scale-105 shadow-md`
                                                : "bg-slate-50 print:bg-white border-slate-200 text-slate-600 hover:bg-slate-100 print:bg-white"
                                            }`}
                                          >
                                            {label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Section 3: Auto & Infra */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-2">
                              {/* Autoavaliação */}
                              <div className="space-y-4">
                                <h4 className="text-xs font-black uppercase tracking-widest text-slate-600 border-b pb-1.5 font-mono">
                                  III. Autoavaliação do Aluno
                                </h4>
                                <div className="space-y-3 pt-1">
                                  {AUTO_QUESTIONS.map((q, idx) => (
                                    <div key={q.key} className="flex flex-col gap-1.5">
                                      <span className="text-xs font-extrabold text-slate-955">
                                        {idx + 1}. {q.label}
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        {[
                                          { val: 5, label: "CP", title: "Concordo Plenamente", bgSel: "bg-emerald-600 border-emerald-600 text-white" },
                                          { val: 3, label: "CPa", title: "Concordo Parcialmente", bgSel: "bg-sky-600 border-sky-600 text-white" },
                                          { val: 1, label: "D/NA", title: "Discordo / Não se Aplica", bgSel: "bg-rose-600 border-rose-600 text-white" }
                                        ].map(({ val, label, title, bgSel }) => {
                                          const isSelected = adminAnswers[q.key] === val;
                                          return (
                                            <button
                                              key={val}
                                              type="button"
                                              title={title}
                                              onClick={() => setAdminAnswers(prev => ({ ...prev, [q.key]: val }))}
                                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold flex items-center justify-center transition-all cursor-pointer ${
                                                isSelected
                                                  ? `${bgSel} font-black scale-105 shadow-md`
                                                  : "bg-slate-50 print:bg-white border-slate-200 text-slate-600 hover:bg-slate-100 print:bg-white"
                                              }`}
                                            >
                                              {label}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>

                              {/* Infraestrutura */}
                              <div className="space-y-4">
                                <h4 className="text-xs font-black uppercase tracking-widest text-slate-600 border-b pb-1.5 font-mono">
                                  IV. Infraestrutura de Ensino
                                </h4>
                                <div className="space-y-3 pt-1">
                                  {INFRA_QUESTIONS.map((q, idx) => (
                                    <div key={q.key} className="flex flex-col gap-1.5">
                                      <span className="text-xs font-extrabold text-slate-955">
                                        {idx + 1}. {q.label}
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        {[
                                          { val: 5, label: "CP", title: "Concordo Plenamente", bgSel: "bg-emerald-600 border-emerald-600 text-white" },
                                          { val: 3, label: "CPa", title: "Concordo Parcialmente", bgSel: "bg-sky-600 border-sky-600 text-white" },
                                          { val: 1, label: "D/NA", title: "Discordo / Não se Aplica", bgSel: "bg-rose-600 border-rose-600 text-white" }
                                        ].map(({ val, label, title, bgSel }) => {
                                          const isSelected = adminAnswers[q.key] === val;
                                          return (
                                            <button
                                              key={val}
                                              type="button"
                                              title={title}
                                              onClick={() => setAdminAnswers(prev => ({ ...prev, [q.key]: val }))}
                                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold flex items-center justify-center transition-all cursor-pointer ${
                                                isSelected
                                                  ? `${bgSel} font-black scale-105 shadow-md`
                                                  : "bg-slate-50 print:bg-white border-slate-200 text-slate-650 hover:bg-slate-100 print:bg-white"
                                              }`}
                                            >
                                              {label}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>

                            {/* Section 4: Comentários */}
                            <div className="space-y-4 pt-2">
                              <h4 className="text-xs font-black uppercase tracking-widest text-slate-600 border-b pb-1.5 font-mono">
                                V. Comentários, Elogios e Críticas (Opcional)
                              </h4>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                                <div className="space-y-1">
                                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-mono">Sugestões de Melhoria</label>
                                  <textarea
                                    value={adminComments.sugestoes_melhoria}
                                    onChange={(e) => setAdminComments(prev => ({ ...prev, sugestoes_melhoria: e.target.value }))}
                                    rows={3}
                                    className="w-full text-xs text-slate-800 bg-slate-50 print:bg-white border border-slate-200 rounded-lg p-2.5 focus:bg-white focus:ring-1 focus:ring-slate-800 focus:outline-none"
                                    placeholder="O que pode ser aprimorado..."
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-mono">Críticas Construtivas</label>
                                  <textarea
                                    value={adminComments.criticas_construtivas}
                                    onChange={(e) => setAdminComments(prev => ({ ...prev, criticas_construtivas: e.target.value }))}
                                    rows={3}
                                    className="w-full text-xs text-slate-800 bg-slate-50 print:bg-white border border-slate-200 rounded-lg p-2.5 focus:bg-white focus:ring-1 focus:ring-slate-800 focus:outline-none"
                                    placeholder="Obstáculos ou falhas apontadas..."
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-mono">Elogios ao Curso/Instrutor</label>
                                  <textarea
                                    value={adminComments.elogios}
                                    onChange={(e) => setAdminComments(prev => ({ ...prev, elogios: e.target.value }))}
                                    rows={3}
                                    className="w-full text-xs text-slate-800 bg-slate-50 print:bg-white border border-slate-200 rounded-lg p-2.5 focus:bg-white focus:ring-1 focus:ring-slate-800 focus:outline-none"
                                    placeholder="Pontos de excelência observados..."
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-mono">Outros Comentários Gerais</label>
                                  <textarea
                                    value={adminComments.comentarios_adicionais}
                                    onChange={(e) => setAdminComments(prev => ({ ...prev, comentarios_adicionais: e.target.value }))}
                                    rows={3}
                                    className="w-full text-xs text-slate-800 bg-slate-50 print:bg-white border border-slate-200 rounded-lg p-2.5 focus:bg-white focus:ring-1 focus:ring-slate-800 focus:outline-none"
                                    placeholder="Análise complementar..."
                                  />
                                </div>
                              </div>
                            </div>

                            <div className="flex justify-end gap-3 border-t pt-5">
                              <button
                                type="button"
                                onClick={() => setIsAdminFilling(false)}
                                className="bg-white border text-xs px-5 py-2.5 rounded-lg text-slate-600 font-semibold hover:bg-slate-50 print:bg-white transition cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                id="btn-finalizar-admin-avaliacao"
                                type="submit"
                                disabled={adminSubmitting}
                                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs px-8 py-3 rounded-lg font-extrabold uppercase shadow-[0_0_15px_rgba(16,185,129,0.5)] border border-emerald-400 flex items-center gap-2 cursor-pointer transition duration-250 disabled:opacity-50 tracking-wider animate-pulse"
                              >
                                {adminSubmitting ? "Salvando..." : (studentSub ? "Salvar Alterações" : "Enviar Questionário pelo Admin")}
                              </button>
                            </div>
                        </form>
                      </div>
                    );
                  }

                  if (!studentSub) {
                    return (
                      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-xl mx-auto shadow-sm space-y-5">
                        <div className="w-16 h-16 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-center mx-auto shadow-sm">
                          <AlertTriangle className="h-6 w-6 text-amber-600 animate-pulse" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-widest font-mono">Avaliação Pendente</h3>
                          <p className="text-slate-500 text-xs mt-1.5 leading-relaxed">
                            O aluno{' '}
                            <strong
                              data-print-hidden={hideStudentNamesInPrint ? 'true' : undefined}
                              className={`text-xl font-black text-slate-900 uppercase mx-1 ${
                                hideStudentNamesInPrint ? 'screen-only-inline print:hidden' : ''
                              }`}
                            >
                              {studentDetails?.posto_graduacao ? `${studentDetails.posto_graduacao} ` : ''}{studentDetails?.nome || "Selecionado"}
                            </strong>
                            {hideStudentNamesInPrint && (
                              <strong className="print-only-inline text-xl font-black text-slate-900 uppercase mx-1">
                                Anônimo (Nome Oculto)
                              </strong>
                            )}{' '}
                            ainda não enviou as respostas do questionário de conclusão.
                          </p>
                        </div>
                        <div className="bg-slate-50 print:bg-white rounded-lg p-3.5 border text-xs text-slate-600 font-mono text-left space-y-1 max-w-xs mx-auto">
                          <p>
                            <strong>OM:</strong>{' '}
                            <span data-print-hidden={hideStudentNamesInPrint ? 'true' : undefined} className={hideStudentNamesInPrint ? 'screen-only-inline print:hidden' : ''}>
                              {studentDetails?.om || "Não disponível"}
                            </span>
                            {hideStudentNamesInPrint && <span className="print-only-inline">Oculto no impresso</span>}
                          </p>
                          <p><strong>Frequência:</strong> Dependente de envio</p>
                        </div>
                        <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row justify-center gap-3">
                          <button
                            type="button"
                            onClick={async () => {
                              if (!studentDetails?.id) return;
                              toast.promise(
                                (async () => {
                                  const { data, error } = await supabase
                                    .from('student_access_codes')
                                    .select('access_code')
                                    .eq('student_id', studentDetails.id)
                                    .single();
                                  if (error) throw error;
                                  if (!data?.access_code) throw new Error('Código de acesso não encontrado.');
                                  
                                  const currentTurmaObj = turmas.find(t => t.id === studentDetails.turma_id);
                                  const turmaNome = currentTurmaObj ? currentTurmaObj.nome : 'Turma';
                                  
                                  handlePrintQRCode(studentDetails.nome, data.access_code, turmaNome);
                                  return data;
                                })(),
                                {
                                  loading: 'Gerando QR Code da carteirinha...',
                                  success: 'Carteirinha gerada!',
                                  error: (err: any) => `${err.message || 'Erro ao gerar.'}`
                                }
                              );
                            }}
                            className="bg-cyan-400 hover:bg-cyan-300 text-cyan-950 font-black text-xs px-5 py-3 rounded-lg border-b-[4px] border-r-[2px] border-cyan-600 shadow-[0_0_18px_rgba(34,211,238,0.95)] hover:shadow-[0_0_25px_rgba(34,211,238,1.0)] select-none transition-all duration-150 active:translate-y-[2px] active:border-b-[2px] flex items-center justify-center gap-2 cursor-pointer border border-cyan-500 font-sans uppercase tracking-widest"
                            title="Visualizar e Baixar Carteirinha com código de acesso QR do Aluno"
                          >
                            <FileText className="h-4 w-4" />
                            <span>CARTEIRINHA QR</span>
                          </button>
                          
                          {(profile?.role === 'admin' || profile?.role === 'instrutor') && (
                            <button
                              type="button"
                              onClick={() => setIsAdminFilling(true)}
                              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-4 py-2.5 rounded-lg shadow-sm transition flex items-center justify-center gap-2 cursor-pointer border border-indigo-500"
                            >
                              <Edit3 className="h-4 w-4" />
                              Preencher/Editar Questionário
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  }

                  const studentAllScores = [...courseAvgKeys, ...instAvgKeys, ...autoAvgKeys, ...infraAvgKeys];
                  const studentAvg = calculateAverage([studentSub], studentAllScores);
                  
                  return (
                    <div className="space-y-8">
                      {/* Identity profile card */}
                      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-6 break-inside-avoid print-avoid-break relatorio-card">
                        <div className="md:col-span-2 space-y-4">
                          <div className="flex items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                              <Building className="h-5 w-5 text-slate-500" />
                              <h3 className="text-3xl font-black text-slate-900 uppercase tracking-tight shadow-sm px-1" style={{ textShadow: "0 1px 2px rgba(0,0,0,0.1)" }}>
                                <span
                                  data-print-hidden={hideStudentNamesInPrint ? 'true' : undefined}
                                  className={hideStudentNamesInPrint ? 'screen-only-inline print:hidden' : ''}
                                >
                                  {studentSub.aluno?.posto_graduacao ? `${studentSub.aluno.posto_graduacao} ` : ''}{studentSub.aluno?.nome}
                                </span>
                                {hideStudentNamesInPrint && (
                                  <span className="print-only-inline">Avaliação Individual (Nome Oculto)</span>
                                )}
                              </h3>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 print:hidden">
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!studentSub.aluno_id) return;
                                  toast.promise(
                                    (async () => {
                                      const { data, error } = await supabase
                                        .from('student_access_codes')
                                        .select('access_code')
                                        .eq('student_id', studentSub.aluno_id)
                                        .single();
                                      if (error) throw error;
                                      if (!data?.access_code) throw new Error('Código de acesso não encontrado.');
                                      
                                      const currentTurmaObj = turmas.find(t => t.id === studentSub.turma_id);
                                      const turmaNome = currentTurmaObj ? currentTurmaObj.nome : 'Turma';
                                      
                                      handlePrintQRCode(studentSub.aluno?.nome || 'Estudante', data.access_code, turmaNome);
                                      return data;
                                    })(),
                                    {
                                      loading: 'Gerando QR Code da carteirinha...',
                                      success: 'Carteirinha gerada!',
                                      error: (err: any) => `${err.message || 'Erro ao gerar.'}`
                                    }
                                  );
                                }}
                                className="bg-cyan-400 hover:bg-cyan-300 text-cyan-950 text-xs px-4 py-2.5 rounded-lg font-black border-b-[4px] border-r-[2px] border-cyan-600 shadow-[0_0_18px_rgba(34,211,238,0.95)] hover:shadow-[0_0_25px_rgba(34,211,238,1.0)] select-none transition-all duration-150 active:translate-y-[2px] active:border-b-[2px] flex items-center gap-1.5 cursor-pointer font-sans uppercase tracking-widest border border-cyan-500"
                              >
                                <FileText className="h-4 w-4" />
                                <span>CARTEIRINHA QR</span>
                              </button>

                              {(profile?.role === 'admin' || profile?.role === 'instrutor') && (
                                <button
                                  type="button"
                                  onClick={() => setIsAdminFilling(true)}
                                  className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs px-3.5 py-2 rounded-lg font-bold border border-indigo-200 transition flex items-center gap-1 cursor-pointer font-sans"
                                  title="Editar as notas ou comentários desta resposta"
                                >
                                  <Edit3 className="h-3.5 w-3.5" /> EDITAR RESPOSTA
                                </button>
                              )}

                              {(profile?.role === 'admin' || profile?.role === 'instrutor') && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSubmission(studentSub.id)}
                                  className="bg-rose-50 hover:bg-rose-150 text-rose-700 hover:text-rose-800 text-xs px-3.5 py-2 rounded-lg font-bold border border-rose-250 transition flex items-center gap-1 cursor-pointer font-sans"
                                  title="Deletar permanentemente esta resposta para que possa ser preenchida novamente"
                                >
                                  🗑️ EXCLUIR RESPOSTA
                                </button>
                              )}
                            </div>
                          </div>
                          
                          <div className="grid grid-cols-2 gap-4 text-xs font-mono">
                            <div>
                              <span className="text-slate-400 block font-bold">POSTO / GRADUAÇÃO:</span>
                              <span
                                data-print-hidden={hideStudentNamesInPrint ? 'true' : undefined}
                                className={`text-slate-800 font-semibold ${
                                  hideStudentNamesInPrint ? 'screen-only-inline print:hidden' : ''
                                }`}
                              >
                                {studentSub.aluno?.posto_graduacao || "Soldado"}
                              </span>
                              {hideStudentNamesInPrint && (
                                <span className="print-only-inline text-slate-800 font-semibold">Oculto no impresso</span>
                              )}
                            </div>
                            <div>
                              <span className="text-slate-400 block font-bold">ORGANIZAÇÃO MILITAR (OM):</span>
                              <span
                                data-print-hidden={hideStudentNamesInPrint ? 'true' : undefined}
                                className={`text-slate-800 font-semibold ${
                                  hideStudentNamesInPrint ? 'screen-only-inline print:hidden' : ''
                                }`}
                              >
                                {studentSub.aluno?.om || "Não especificado"}
                              </span>
                              {hideStudentNamesInPrint && (
                                <span className="print-only-inline text-slate-800 font-semibold">Oculto no impresso</span>
                              )}
                            </div>
                            <div>
                              <span className="text-slate-400 block font-bold">CURSO REALIZADO:</span>
                              <span className="text-slate-800 font-semibold">{studentSub.turma?.curso?.nome || "Não especificado"}</span>
                            </div>
                            <div>
                              <span className="text-slate-400 block font-bold">TURMA EM CURSO:</span>
                              <span className="text-slate-800 font-semibold">{getCleanTurmaName(studentSub.turma, studentSub.turma?.curso?.nome, "Turma Única")}</span>
                            </div>
                          </div>
                        </div>

                        <div className="border-l pl-6 flex flex-col justify-center max-md:border-l-0 max-md:pl-0">
                          <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider font-mono">Sinalização de Média Individual</span>
                          <p className="text-3xl font-black text-slate-900 mt-1">{studentAvg.toFixed(2)}/5.0</p>
                          <span className={`px-2.5 py-0.5 rounded text-[11px] font-bold border inline-block mt-1 ${getScoreBgColor(studentAvg)}`}>
                            {getScaleLabel(studentAvg)}
                          </span>
                        </div>
                      </div>

                      {/* Display breakdown of elements */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Course evaluation details */}
                        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4 break-inside-avoid print-avoid-break relatorio-card">
                          <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider font-mono border-b pb-2">
                            Média por Categoria (Comparado com Média da Turma)
                          </h4>
                          
                          <div className="space-y-4">
                            {/* 1. Curso */}
                            <div className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="font-semibold text-slate-700">I. Expectativas sobre o Curso</span>
                                <span className="font-bold text-slate-900">{calculateAverage([studentSub], courseAvgKeys).toFixed(1)} / 5</span>
                              </div>
                              <div className="h-1.5 bg-slate-100 print:bg-white rounded-full">
                                <div className="h-full bg-slate-800 rounded-full" style={{ width: `${(calculateAverage([studentSub], courseAvgKeys) / 5) * 100}%` }} />
                              </div>
                            </div>

                            {/* 2. Instrutor */}
                            <div className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="font-semibold text-slate-700">II. Grau de Satisfação com Instrutor</span>
                                <span className="font-bold text-slate-900">{calculateAverage([studentSub], instAvgKeys).toFixed(1)} / 5</span>
                              </div>
                              <div className="h-1.5 bg-slate-100 print:bg-white rounded-full">
                                <div className="h-full bg-slate-800 rounded-full" style={{ width: `${(calculateAverage([studentSub], instAvgKeys) / 5) * 100}%` }} />
                              </div>
                            </div>

                            {/* 3. Autoavaliação */}
                            <div className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="font-semibold text-slate-700 font-mono font-mono">III. Nota de Autoavaliação do Aluno</span>
                                <span className="font-bold text-slate-900">{calculateAverage([studentSub], autoAvgKeys).toFixed(1)} / 5</span>
                              </div>
                              <div className="h-1.5 bg-slate-100 print:bg-white rounded-full">
                                <div className="h-full bg-slate-800 rounded-full" style={{ width: `${(calculateAverage([studentSub], autoAvgKeys) / 5) * 100}%` }} />
                              </div>
                            </div>

                            {/* 4. Infra */}
                            <div className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="font-semibold text-slate-700">IV. Avaliação da Infraestrutura</span>
                                <span className="font-bold text-slate-900">{calculateAverage([studentSub], infraAvgKeys).toFixed(1)} / 5</span>
                              </div>
                              <div className="h-1.5 bg-slate-100 print:bg-white rounded-full">
                                <div className="h-full bg-slate-800 rounded-full" style={{ width: `${(calculateAverage([studentSub], infraAvgKeys) / 5) * 100}%` }} />
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Qualitative observations card */}
                        <div className="bg-white border-2 border-slate-300 print:border-slate-800 rounded-xl p-6 shadow-xs space-y-4 break-inside-avoid print-avoid-break relatorio-card">
                          <h4 className="text-xs font-black text-slate-800 print:text-black uppercase tracking-wider font-mono border-b pb-2 flex items-center gap-1.5">
                            <Edit3 className="h-4 w-4 text-slate-700" />
                            Observações e Comentários Escritos pelo Aluno
                          </h4>
                          
                          <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar text-xs print:max-h-none print:overflow-visible">
                            {studentSub.sugestoes_melhoria && (
                              <div>
                                <span className="font-bold text-indigo-900 print:text-black block font-mono">💡 Sugestões de Melhorias:</span>
                                <p className="text-slate-800 bg-slate-50 print:bg-white p-2.5 rounded-lg border border-slate-200 print:border-slate-300 mt-0.5 leading-relaxed whitespace-pre-wrap">{studentSub.sugestoes_melhoria}</p>
                              </div>
                            )}
                            {studentSub.criticas_construtivas && (
                              <div>
                                <span className="font-bold text-amber-900 print:text-black block font-mono">⚠️ Críticas Construtivas:</span>
                                <p className="text-slate-800 bg-slate-50 print:bg-white p-2.5 rounded-lg border border-slate-200 print:border-slate-300 mt-0.5 leading-relaxed whitespace-pre-wrap">{studentSub.criticas_construtivas}</p>
                              </div>
                            )}
                            {studentSub.elogios && (
                              <div>
                                <span className="font-bold text-emerald-900 print:text-black block font-mono">⭐ Elogios Registrados:</span>
                                <p className="text-slate-800 bg-slate-50 print:bg-white p-2.5 rounded-lg border border-slate-200 print:border-slate-300 mt-0.5 leading-relaxed whitespace-pre-wrap">{studentSub.elogios}</p>
                              </div>
                            )}
                            {studentSub.necessidades_novos_cursos && (
                              <div>
                                <span className="font-bold text-sky-900 print:text-black block font-mono">📚 Necessidade de Novos Cursos:</span>
                                <p className="text-slate-800 bg-slate-50 print:bg-white p-2.5 rounded-lg border border-slate-200 print:border-slate-300 mt-0.5 leading-relaxed whitespace-pre-wrap">{studentSub.necessidades_novos_cursos}</p>
                              </div>
                            )}
                            {studentSub.comentarios_adicionais && (
                              <div>
                                <span className="font-bold text-slate-900 print:text-black block font-mono">📝 Comentários Adicionais:</span>
                                <p className="text-slate-800 bg-slate-50 print:bg-white p-2.5 rounded-lg border border-slate-200 print:border-slate-300 mt-0.5 leading-relaxed whitespace-pre-wrap">{studentSub.comentarios_adicionais}</p>
                              </div>
                            )}
                            {!studentSub.sugestoes_melhoria && !studentSub.criticas_construtivas && !studentSub.elogios && !studentSub.necessidades_novos_cursos && !studentSub.comentarios_adicionais && (
                              <p className="text-slate-400 italic">O aluno enviou a avaliação sem observações abertas por escrito.</p>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Detailed Questionnaire Responses - Faithful to the actual form */}
                      <div className="bg-white border-2 border-slate-900 rounded-xl p-6 shadow-xs space-y-6 print:rounded-none print:border-slate-950 print-group-block break-inside-auto">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b pb-4 gap-2 print-section-header print-avoid-break-after">
                          <div>
                            <h4 className="text-sm font-extrabold text-slate-900 font-mono uppercase tracking-wide flex items-center gap-1.5">
                              📝 Respostas Fielmente Registradas no Questionário
                            </h4>
                            <p className="text-xs text-slate-500 mt-0.5">Visão fiel do formulário preenchido e das questões marcadas pelo aluno.</p>
                          </div>
                          <div className="flex flex-wrap gap-2 text-[10px] font-mono">
                            <span className="bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 rounded font-bold">CP: Concordo Plenamente (5)</span>
                            <span className="bg-sky-50 border border-sky-200 text-sky-700 px-2 py-0.5 rounded font-bold">CPa: Concordo Parcialmente (3)</span>
                            <span className="bg-rose-50 border border-rose-200 text-rose-700 px-2 py-0.5 rounded font-bold">D/NA: Discordo / Não se Aplica (1)</span>
                          </div>
                        </div>

                        {/* We organize it by the same 4 blocks */}
                        <div className="space-y-8">
                          {/* Part 1: Curso */}
                          <div className="space-y-4 break-inside-avoid print-avoid-break">
                            <h5 className="text-xs font-black text-indigo-700 uppercase tracking-widest bg-indigo-50 border border-indigo-100 px-3 py-2 rounded-lg flex items-center gap-1.5 print-section-header print-avoid-break-after">
                              <span>📂</span> I. Avaliação do Curso
                            </h5>
                            <div className="grid grid-cols-1 gap-3">
                              {CURSO_QUESTIONS.map((q, idx) => {
                                const val = studentSub[q.key];
                                return (
                                  <div key={q.key} className="p-3.5 bg-slate-50 print:bg-white rounded-lg border border-slate-150 flex flex-col md:flex-row md:items-center md:justify-between gap-4 transition hover:bg-slate-50 print:bg-white break-inside-avoid print-avoid-break relatorio-questao-item">
                                    <p className="text-xs font-bold text-slate-855 leading-relaxed">
                                      {idx + 1}. {q.label}
                                    </p>
                                    <div className="flex max-md:grid max-md:grid-cols-3 gap-2 shrink-0">
                                      {[
                                        { value: 5, label: "CONCORDO PLENAMENTE", activeClass: "bg-slate-900 print:bg-white text-white print:text-slate-900 border-slate-900 shadow-sm" },
                                        { value: 3, label: "CONCORDO PARCIALMENTE", activeClass: "bg-slate-900 print:bg-white text-white print:text-slate-900 border-slate-900 shadow-sm" },
                                        { value: 1, label: "DISCORDO/ NÃO SE APLICA", activeClass: "bg-slate-900 print:bg-white text-white print:text-slate-900 border-slate-900 shadow-sm" }
                                      ].map((opt) => {
                                        const isSelected = val === opt.value;
                                        return (
                                          <div
                                            key={opt.value}
                                            className={`px-3 py-1.5 rounded-lg text-center text-[10px] font-bold border select-none transition-all duration-150 ${
                                              isSelected
                                                ? opt.activeClass + " font-black scale-102"
                                                : "bg-white text-slate-400 border-slate-200 opacity-60"
                                            }`}
                                          >
                                            {opt.label}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Part 2: Instrutor */}
                          <div className="space-y-4 break-inside-avoid print-avoid-break">
                            <h5 className="text-xs font-black text-amber-700 uppercase tracking-widest bg-amber-50 border border-amber-100 px-3 py-2 rounded-lg flex items-center gap-1.5 print-section-header print-avoid-break-after">
                              <span>👨‍🏫</span> II. Avaliação do Instrutor ({studentSub.instrutor_nome || "Não especificado"})
                            </h5>
                            <div className="grid grid-cols-1 gap-3">
                              {INSTRUTOR_QUESTIONS.map((q, idx) => {
                                const val = studentSub[q.key];
                                return (
                                  <div key={q.key} className="p-3.5 bg-slate-50 print:bg-white rounded-lg border border-slate-150 flex flex-col md:flex-row md:items-center md:justify-between gap-4 transition hover:bg-slate-50 print:bg-white break-inside-avoid print-avoid-break relatorio-questao-item">
                                    <p className="text-xs font-bold text-slate-855 leading-relaxed">
                                      {idx + 1}. {q.label}
                                    </p>
                                    <div className="flex max-md:grid max-md:grid-cols-3 gap-2 shrink-0">
                                      {[
                                        { value: 5, label: "CONCORDO PLENAMENTE", activeClass: "bg-slate-900 print:bg-white text-white print:text-slate-900 border-slate-900 shadow-sm" },
                                        { value: 3, label: "CONCORDO PARCIALMENTE", activeClass: "bg-slate-900 print:bg-white text-white print:text-slate-900 border-slate-900 shadow-sm" },
                                        { value: 1, label: "DISCORDO/ NÃO SE APLICA", activeClass: "bg-slate-900 print:bg-white text-white print:text-slate-900 border-slate-900 shadow-sm" }
                                      ].map((opt) => {
                                        const isSelected = val === opt.value;
                                        return (
                                          <div
                                            key={opt.value}
                                            className={`px-3 py-1.5 rounded-lg text-center text-[10px] font-bold border select-none transition-all duration-150 ${
                                              isSelected
                                                ? opt.activeClass + " font-black scale-102"
                                                : "bg-white text-slate-400 border-slate-200 opacity-60"
                                            }`}
                                          >
                                            {opt.label}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Part 3: Autoavaliação */}
                          <div className="space-y-4 break-inside-avoid print-avoid-break">
                            <h5 className="text-xs font-black text-emerald-700 uppercase tracking-widest bg-emerald-50 border border-emerald-100 px-3 py-2 rounded-lg flex items-center gap-1.5 print-section-header print-avoid-break-after">
                              <span>👤</span> III. Autoavaliação do Aluno
                            </h5>
                            <div className="grid grid-cols-1 gap-3">
                              {AUTO_QUESTIONS.map((q, idx) => {
                                const val = studentSub[q.key];
                                return (
                                  <div key={q.key} className="p-3.5 bg-slate-50 print:bg-white rounded-lg border border-slate-150 flex flex-col md:flex-row md:items-center md:justify-between gap-4 transition hover:bg-slate-50 print:bg-white break-inside-avoid print-avoid-break relatorio-questao-item">
                                    <p className="text-xs font-bold text-slate-855 leading-relaxed">
                                      {idx + 1}. {q.label}
                                    </p>
                                    <div className="flex max-md:grid max-md:grid-cols-3 gap-2 shrink-0">
                                      {[
                                        { value: 5, label: "CONCORDO PLENAMENTE", activeClass: "bg-slate-900 print:bg-white text-white print:text-slate-900 border-slate-900 shadow-sm" },
                                        { value: 3, label: "CONCORDO PARCIALMENTE", activeClass: "bg-slate-900 print:bg-white text-white print:text-slate-900 border-slate-900 shadow-sm" },
                                        { value: 1, label: "DISCORDO/ NÃO SE APLICA", activeClass: "bg-slate-900 print:bg-white text-white print:text-slate-900 border-slate-900 shadow-sm" }
                                      ].map((opt) => {
                                        const isSelected = val === opt.value;
                                        return (
                                          <div
                                            key={opt.value}
                                            className={`px-3 py-1.5 rounded-lg text-center text-[10px] font-bold border select-none transition-all duration-150 ${
                                              isSelected
                                                ? opt.activeClass + " font-black scale-102"
                                                : "bg-white text-slate-400 border-slate-200 opacity-60"
                                            }`}
                                          >
                                            {opt.label}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Part 4: Infraestrutura */}
                          <div className="space-y-4 break-inside-avoid print-avoid-break">
                            <h5 className="text-xs font-black text-rose-700 uppercase tracking-widest bg-rose-50 border border-rose-100 px-3 py-2 rounded-lg flex items-center gap-1.5 print-section-header print-avoid-break-after">
                              <span>🏢</span> IV. Avaliação da Infraestrutura
                            </h5>
                            <div className="grid grid-cols-1 gap-3">
                              {INFRA_QUESTIONS.map((q, idx) => {
                                const val = studentSub[q.key];
                                return (
                                  <div key={q.key} className="p-3.5 bg-slate-50 print:bg-white rounded-lg border border-slate-150 flex flex-col md:flex-row md:items-center md:justify-between gap-4 transition hover:bg-slate-50 print:bg-white break-inside-avoid print-avoid-break relatorio-questao-item">
                                    <p className="text-xs font-bold text-slate-855 leading-relaxed">
                                      {idx + 1}. {q.label}
                                    </p>
                                    <div className="flex max-md:grid max-md:grid-cols-3 gap-2 shrink-0">
                                      {[
                                        { value: 5, label: "CONCORDO PLENAMENTE", activeClass: "bg-slate-900 print:bg-white text-white print:text-slate-900 border-slate-900 shadow-sm" },
                                        { value: 3, label: "CONCORDO PARCIALMENTE", activeClass: "bg-slate-900 print:bg-white text-white print:text-slate-900 border-slate-900 shadow-sm" },
                                        { value: 1, label: "DISCORDO/ NÃO SE APLICA", activeClass: "bg-slate-900 print:bg-white text-white print:text-slate-900 border-slate-900 shadow-sm" }
                                      ].map((opt) => {
                                        const isSelected = val === opt.value;
                                        return (
                                          <div
                                            key={opt.value}
                                            className={`px-3 py-1.5 rounded-lg text-center text-[10px] font-bold border select-none transition-all duration-150 ${
                                              isSelected
                                                ? opt.activeClass + " font-black scale-102"
                                                : "bg-white text-slate-400 border-slate-200 opacity-60"
                                            }`}
                                          >
                                            {opt.label}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Part 5: Comentários e Sugestões Abertas do Aluno */}
                          <div className="space-y-4 pt-4 border-t border-slate-200 break-inside-auto print-group-block">
                            <h5 className="text-xs font-black text-indigo-700 uppercase tracking-widest bg-indigo-50 border border-indigo-100 px-3 py-2 rounded-lg flex items-center gap-1.5 font-mono print-section-header print-avoid-break-after">
                              <span>💬</span> V. Observações, Sugestões e Comentários Abertos do Aluno
                            </h5>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div className="bg-slate-50 print:bg-white p-3.5 rounded-lg border border-slate-200 print:border-slate-300 md:col-span-2 break-inside-avoid print-avoid-break relatorio-comentario-item">
                                <span className="text-[11px] font-bold text-indigo-900 print:text-black uppercase block mb-1 font-mono">
                                  💡 1. Sugestões de Melhoria para o Curso e Instrução:
                                </span>
                                <p className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-wrap">
                                  {studentSub.sugestoes_melhoria && studentSub.sugestoes_melhoria.trim() 
                                    ? studentSub.sugestoes_melhoria.trim() 
                                    : <span className="text-slate-400 italic">Nenhuma sugestão registrada.</span>}
                                </p>
                              </div>

                              <div className="bg-slate-50 print:bg-white p-3.5 rounded-lg border border-slate-200 print:border-slate-300 break-inside-avoid print-avoid-break relatorio-comentario-item">
                                <span className="text-[11px] font-bold text-amber-900 print:text-black uppercase block mb-1 font-mono">
                                  ⚠️ 2. Críticas Construtivas e Pontos Fracos:
                                </span>
                                <p className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-wrap">
                                  {studentSub.criticas_construtivas && studentSub.criticas_construtivas.trim() 
                                    ? studentSub.criticas_construtivas.trim() 
                                    : <span className="text-slate-400 italic">Nenhuma crítica registrada.</span>}
                                </p>
                              </div>

                              <div className="bg-slate-50 print:bg-white p-3.5 rounded-lg border border-slate-200 print:border-slate-300 break-inside-avoid print-avoid-break relatorio-comentario-item">
                                <span className="text-[11px] font-bold text-emerald-900 print:text-black uppercase block mb-1 font-mono">
                                  ⭐ 3. Elogios e Pontos Fortes:
                                </span>
                                <p className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-wrap">
                                  {studentSub.elogios && studentSub.elogios.trim() 
                                    ? studentSub.elogios.trim() 
                                    : <span className="text-slate-400 italic">Nenhum elogio registrado.</span>}
                                </p>
                              </div>

                              <div className="bg-slate-50 print:bg-white p-3.5 rounded-lg border border-slate-200 print:border-slate-300 break-inside-avoid print-avoid-break relatorio-comentario-item">
                                <span className="text-[11px] font-bold text-sky-900 print:text-black uppercase block mb-1 font-mono">
                                  📚 4. Necessidade de Novos Cursos ou Temas Futuros:
                                </span>
                                <p className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-wrap">
                                  {studentSub.necessidades_novos_cursos && studentSub.necessidades_novos_cursos.trim() 
                                    ? studentSub.necessidades_novos_cursos.trim() 
                                    : <span className="text-slate-400 italic">Nenhum novo curso solicitado.</span>}
                                </p>
                              </div>

                              <div className="bg-slate-50 print:bg-white p-3.5 rounded-lg border border-slate-200 print:border-slate-300 break-inside-avoid print-avoid-break relatorio-comentario-item">
                                <span className="text-[11px] font-bold text-slate-900 print:text-black uppercase block mb-1 font-mono">
                                  📝 5. Comentários e Observações Adicionais:
                                </span>
                                <p className="text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-wrap">
                                  {studentSub.comentarios_adicionais && studentSub.comentarios_adicionais.trim() 
                                    ? studentSub.comentarios_adicionais.trim() 
                                    : <span className="text-slate-400 italic">Nenhum comentário adicional registrado.</span>}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Audit verification tag */}
                      <div className="bg-slate-50 print:bg-white border border-slate-200 rounded-lg p-4 text-xs font-mono flex items-center justify-between break-inside-avoid print-avoid-break">
                        <div>
                          <strong className="text-slate-850">ASSINATURA DIGITAL DO INSTRUMENTO DE QUALIDADE</strong>
                          <p
                            data-print-hidden={hideStudentNamesInPrint ? 'true' : undefined}
                            className={`text-slate-500 mt-1 ${
                              hideStudentNamesInPrint ? 'screen-only-inline print:hidden' : ''
                            }`}
                          >
                            {studentSub.assinatura_digital}
                          </p>
                          {hideStudentNamesInPrint && (
                            <p className="print-only-block text-slate-500 mt-1">
                              Assinatura digital registrada (identidade do aluno oculta na impressão)
                            </p>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider bg-slate-100 print:bg-white border px-2 py-1 rounded">AUDITADO</span>
                      </div>

                      {/* Bottom Return CTA */}
                      <div className="flex justify-center pt-2 print:hidden">
                        <button
                          type="button"
                          onClick={() => {
                            setFocusedStudent('');
                            setActiveTab('geral');
                          }}
                          className="flex items-center gap-2 bg-slate-100 print:bg-white hover:bg-slate-200 border border-slate-200 text-slate-800 text-xs font-bold uppercase tracking-wider font-mono px-6 py-3 rounded-lg transition-all cursor-pointer shadow-sm hover:shadow"
                        >
                          📊 Voltar para Estatísticas da Turma
                        </button>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-400">
                  Nenhum estudante selecionado no subfiltro.
                </div>
              )}
            </div>
          )}

        </div>
      )}
        </>
      )}

      {/* FOOTER METADATA MARKERS */}
      <div className="text-center font-mono text-[10px] text-slate-400 border-t pt-4 space-y-1 print:block">
        <p>© Escola de Qualidade Pedagógica Integrada — Relatórios de Feedback Gerencial</p>
        <p>Sistema permanentemente auditado em conformidade com as diretrizes acadêmicas vigentes.</p>
      </div>

    </div>
  );
}

export default function RelatorioAvaliacaoAdminPage() {
  return (
    <Suspense fallback={
      <div className="py-24 flex flex-col items-center justify-center bg-slate-50 print:bg-white min-h-[75vh] print:min-h-0 print:py-8">
        <div className="relative">
          <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-slate-900"></div>
          <BarChart3 className="absolute inset-0 m-auto text-slate-900" size={24} />
        </div>
        <p className="mt-4 text-slate-500 font-mono text-[10px] uppercase tracking-wider animate-pulse">Carregando Relatórios...</p>
      </div>
    }>
      <RelatorioAvaliacaoAdminContent />
    </Suspense>
  );
}

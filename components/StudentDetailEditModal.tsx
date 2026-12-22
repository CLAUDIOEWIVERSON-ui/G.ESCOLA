'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import Modal from './Modal';
import Image from 'next/image';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { 
  Camera, 
  CheckCircle, 
  AlertTriangle, 
  Calendar, 
  User, 
  Mail, 
  Phone, 
  Award, 
  FileText, 
  Layers,
  Copy,
  Check,
  Percent,
  Clock,
  Download,
  Loader2,
  GraduationCap,
  MapPin,
  School,
  Globe,
  Printer
} from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { mutate } from 'swr';
import { toast } from 'sonner';
import { useI18n } from '@/lib/i18n/LanguageContext';
import { useUser } from '@/lib/auth/UserContext';
import { cn } from '@/lib/utils';
import { downloadElementAsPDF } from '@/lib/printDocumentUtils';
import maleAvatar from '@/src/assets/images/avatar_male_1778977230783.png';
import femaleAvatar from '@/src/assets/images/avatar_female_1778977246051.png';
import militaryMaleAvatar from '@/src/assets/images/avatar_military_male_1779964887322.png';
import militaryFemaleAvatar from '@/src/assets/images/avatar_military_female_1779964903107.png';
import navalMissionLogo from '@/src/assets/images/regenerated_image_1782409801823.png';
import { format } from 'date-fns';

interface StudentDetailEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  aluno: any | null;
  turmaId?: string;
  onSave?: () => Promise<void> | void;
}

export default function StudentDetailEditModal({
  isOpen,
  onClose,
  aluno,
  turmaId,
  onSave
}: StudentDetailEditModalProps) {
  const { language } = useI18n();
  const { isConvidado } = useUser();
  const isReadOnly = Boolean(isConvidado);
  const [currentAluno, setCurrentAluno] = useState<any>({});
  const [saving, setSaving] = useState(false);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [attendanceStats, setAttendanceStats] = useState<{
    presentes: number;
    faltas: number;
    total: number;
    percentPresenca: number;
    percentFalta: number;
  }>({
    presentes: 0,
    faltas: 0,
    total: 0,
    percentPresenca: 0,
    percentFalta: 0
  });
  const [studentAccess, setStudentAccess] = useState<any>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [turmaInfo, setTurmaInfo] = useState<any>(null);
  const [allTurmas, setAllTurmas] = useState<any[]>([]);
  const [allCursos, setAllCursos] = useState<any[]>([]);
  const [selectedCursoId, setSelectedCursoId] = useState<string>('');
  const [turmaInputText, setTurmaInputText] = useState<string>('');
  const [cursoInputText, setCursoInputText] = useState<string>('');
  const [manualTurmaMode, setManualTurmaMode] = useState<boolean>(false);
  const [manualCursoMode, setManualCursoMode] = useState<boolean>(false);
  const [mounted, setMounted] = useState(false);
  const [bannerBgMode, setBannerBgMode] = useState<'blue' | 'white'>('blue');

  useEffect(() => {
    setMounted(true);
    try {
      const saved = localStorage.getItem('student_ficha_banner_bg');
      if (saved === 'blue' || saved === 'white') {
        setBannerBgMode(saved);
      }
    } catch {
      // ignore storage access errors
    }
  }, []);

  const handleToggleBannerBg = () => {
    const nextMode = bannerBgMode === 'blue' ? 'white' : 'blue';
    setBannerBgMode(nextMode);
    try {
      localStorage.setItem('student_ficha_banner_bg', nextMode);
    } catch {
      // ignore storage access errors
    }
  };

  // Identifica se o aluno pertence à categoria / módulo de cursos no exterior
  const isAlunoExterior = useMemo(() => {
    const effectiveCursoId = currentAluno?.curso_id || selectedCursoId || aluno?.curso_id || aluno?.turma?.curso_id;
    const effectiveTurmaId = currentAluno?.turma_id || turmaId || aluno?.turma_id || aluno?.turma?.id;
    const cObj = allCursos.find((c: any) => c.id === effectiveCursoId);
    const tObj = allTurmas.find((t: any) => t.id === effectiveTurmaId);

    const alTurma = Array.isArray(aluno?.turma) ? aluno.turma[0] : aluno?.turma;
    const alCurso = Array.isArray(alTurma?.curso) ? alTurma.curso[0] : (alTurma?.curso || aluno?.curso);
    const curTurma = Array.isArray(currentAluno?.turma) ? currentAluno.turma[0] : currentAluno?.turma;
    const curCurso = Array.isArray(curTurma?.curso) ? curTurma.curso[0] : (curTurma?.curso || currentAluno?.curso);

    const isExplicitInternacional = Boolean(
      turmaInfo?.internacional === true ||
      tObj?.internacional === true ||
      cObj?.internacional === true ||
      currentAluno?.internacional === true ||
      aluno?.internacional === true ||
      alTurma?.internacional === true ||
      alCurso?.internacional === true ||
      curTurma?.internacional === true ||
      curCurso?.internacional === true
    );

    const checkExteriorText = (str?: string | null) => {
      if (!str) return false;
      const lower = str.toLowerCase();
      return lower.includes('exterior') || lower.includes('internacional') || lower.includes('missão no exterior') || lower.includes('missao no exterior');
    };

    const hasExteriorText = Boolean(
      checkExteriorText(turmaInfo?.localizacao) ||
      checkExteriorText(turmaInfo?.curso?.categoria) ||
      checkExteriorText(tObj?.localizacao) ||
      checkExteriorText(cObj?.categoria) ||
      checkExteriorText(alTurma?.localizacao) ||
      checkExteriorText(alCurso?.categoria) ||
      checkExteriorText(curTurma?.localizacao) ||
      checkExteriorText(curCurso?.categoria) ||
      checkExteriorText(currentAluno?.curso_categoria) ||
      checkExteriorText(currentAluno?.categoria) ||
      checkExteriorText(currentAluno?.turma_nome) ||
      checkExteriorText(currentAluno?.curso_nome) ||
      checkExteriorText(turmaInputText) ||
      checkExteriorText(cursoInputText) ||
      checkExteriorText(aluno?.turma_nome) ||
      checkExteriorText(aluno?.curso_nome)
    );

    const hasPassportOnly = Boolean(
      currentAluno?.passaporte && 
      currentAluno.passaporte.trim() !== '' && 
      (!currentAluno?.cpf || currentAluno.cpf.trim() === '')
    );

    return isExplicitInternacional || hasExteriorText || hasPassportOnly;
  }, [
    turmaInfo, 
    allCursos, 
    allTurmas, 
    currentAluno, 
    selectedCursoId, 
    aluno, 
    turmaId, 
    turmaInputText, 
    cursoInputText
  ]);

  const isManualRegistration = useMemo(() => {
    return !currentAluno?.id || !aluno?.id;
  }, [currentAluno?.id, aluno?.id]);

  const loadAllTurmasAndCursos = async () => {
    try {
      const [cursosRes, turmasRes] = await Promise.all([
        supabase
          .from('cursos')
          .select('id, nome, categoria, grupo_responsavel')
          .is('deleted_at', null)
          .order('nome'),
        supabase
          .from('turmas')
          .select('id, nome, codigo, curso_id, internacional, localizacao, curso:cursos(id, nome, categoria)')
          .is('deleted_at', null)
          .order('nome')
      ]);

      if (cursosRes.data) setAllCursos(cursosRes.data);
      if (turmasRes.data) setAllTurmas(turmasRes.data);
    } catch (err) {
      console.error('Error loading turmas & cursos:', err);
    }
  };

  useEffect(() => {
    // Check admin role
    const checkRole = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', session.user.id)
          .single();
        setIsAdmin(profile?.role === 'admin' || profile?.role === 'superadmin' || session.user.user_metadata?.role === 'admin');
      }
    };
    checkRole();
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadAllTurmasAndCursos();
      if (aluno) {
        const studentCursoId = aluno.curso_id || aluno.curso?.id || aluno.turma?.curso_id || aluno.turma?.curso?.id || '';
        const effectiveTurmaId = aluno.turma_id || aluno.turma?.id || turmaId || null;
        const initialTurmaName = aluno.turma?.nome || aluno.turma_nome || aluno.turma_manual || '';
        const initialCursoName = aluno.curso?.nome || aluno.curso_nome || '';

        setCurrentAluno({
          ...aluno,
          curso_id: studentCursoId,
          turma_id: effectiveTurmaId,
          turma_nome: initialTurmaName,
          curso_nome: initialCursoName
        });
        setSelectedCursoId(studentCursoId);
        setTurmaInputText(initialTurmaName);
        setCursoInputText(initialCursoName);
        loadAttendance(aluno.id);
        loadStudentAccess(aluno.id);
        loadTurmaInfo(effectiveTurmaId, studentCursoId);

        // Fetch fresh full student record from database to guarantee 100% synchronization across all modules
        if (aluno.id) {
          supabase
            .from('alunos')
            .select('*, turma:turmas(id, nome, codigo, curso_id, internacional, localizacao, data_inicio, data_fim, curso:cursos(id, nome, categoria))')
            .eq('id', aluno.id)
            .maybeSingle()
            .then(({ data: freshAluno, error }: { data: any; error: any }) => {
              if (!error && freshAluno) {
                const freshCursoId = freshAluno.curso_id || freshAluno.curso?.id || freshAluno.turma?.curso_id || freshAluno.turma?.curso?.id || studentCursoId;
                const freshTurmaId = freshAluno.turma_id || freshAluno.turma?.id || effectiveTurmaId;
                const freshTurmaName = freshAluno.turma?.nome || freshAluno.turma_nome || freshAluno.turma_manual || initialTurmaName;
                const freshCursoName = freshAluno.turma?.curso?.nome || freshAluno.curso?.nome || freshAluno.curso_nome || initialCursoName;

                setCurrentAluno((prev: any) => ({
                  ...(prev || {}),
                  ...freshAluno,
                  curso_id: freshCursoId,
                  turma_id: freshTurmaId,
                  turma_nome: freshTurmaName,
                  curso_nome: freshCursoName
                }));
                setTurmaInputText(freshTurmaName);
                setCursoInputText(freshCursoName);
                if (freshCursoId) {
                  setSelectedCursoId(freshCursoId);
                }
                loadTurmaInfo(freshTurmaId, freshCursoId);
              }
            });
        }
      } else {
        setCurrentAluno({
          tipo_aluno: 'militar',
          genero: 'masculino',
          status: 'ativo',
          turma_id: turmaId || null,
          turma_nome: '',
          curso_id: null,
          curso_nome: '',
          data_inicio_curso: '',
          data_fim_curso: '',
          nif: '',
          passaporte: ''
        });
        setAttendanceStats({
          presentes: 0,
          faltas: 0,
          total: 0,
          percentPresenca: 0,
          percentFalta: 0
        });
        setStudentAccess(null);
        setSelectedCursoId('');
        setTurmaInputText('');
        setCursoInputText('');
        loadTurmaInfo(turmaId, '');
      }
    }
  }, [isOpen, aluno, turmaId]);

  const handleTurmaChange = (val: string) => {
    setTurmaInputText(val);
    const trimmedVal = val.trim();
    
    // Procura por ID ou Nome ou Código
    const foundTurma = allTurmas.find(t => 
      t.id === trimmedVal || 
      t.nome?.toLowerCase() === trimmedVal.toLowerCase() ||
      `${t.nome} (${t.codigo})`.toLowerCase() === trimmedVal.toLowerCase() ||
      (t.codigo && t.codigo.toLowerCase() === trimmedVal.toLowerCase())
    );

    if (foundTurma) {
      const associatedCursoId = foundTurma.curso_id || foundTurma.curso?.id || '';
      const associatedCursoNome = foundTurma.curso?.nome || allCursos.find(c => c.id === associatedCursoId)?.nome || '';

      setCurrentAluno((prev: any) => ({
        ...prev,
        turma_id: foundTurma.id,
        turma_nome: foundTurma.nome,
        turma_manual: null,
        curso_id: associatedCursoId || prev?.curso_id,
        curso_nome: associatedCursoNome || prev?.curso_nome
      }));

      if (associatedCursoId) {
        setSelectedCursoId(associatedCursoId);
      }
      if (associatedCursoNome) {
        setCursoInputText(associatedCursoNome);
      }
      loadTurmaInfo(foundTurma.id, associatedCursoId);
    } else {
      // Valor digitado manualmente
      setCurrentAluno((prev: any) => ({
        ...prev,
        turma_id: null,
        turma_nome: val,
        turma_manual: val
      }));
      setTurmaInfo(null);
    }
  };

  const handleCursoChange = (val: string) => {
    setCursoInputText(val);
    const trimmedVal = val.trim();

    // Procura curso por ID ou Nome
    const foundCurso = allCursos.find(c => 
      c.id === trimmedVal || 
      c.nome?.toLowerCase() === trimmedVal.toLowerCase() ||
      `${c.nome} (${c.categoria})`.toLowerCase() === trimmedVal.toLowerCase()
    );

    if (foundCurso) {
      setSelectedCursoId(foundCurso.id);
      setCurrentAluno((prev: any) => ({
        ...prev,
        curso_id: foundCurso.id,
        curso_nome: foundCurso.nome,
        curso_manual: null
      }));
    } else {
      // Valor de curso digitado manualmente
      setSelectedCursoId('');
      setCurrentAluno((prev: any) => ({
        ...prev,
        curso_id: null,
        curso_nome: val,
        curso_manual: val
      }));
    }
  };

  const loadTurmaInfo = async (tId?: string | null, initialCursoId?: string) => {
    if (!tId) {
      setTurmaInfo(null);
      if (initialCursoId) {
        setSelectedCursoId(initialCursoId);
      }
      return;
    }
    try {
      const { data } = await supabase
        .from('turmas')
        .select('id, nome, codigo, internacional, localizacao, curso_id, curso:cursos(id, nome, categoria)')
        .eq('id', tId)
        .maybeSingle();
      if (data) {
        setTurmaInfo(data);
        const associatedCursoId = data.curso_id || data.curso?.id || '';
        const finalCursoId = initialCursoId || associatedCursoId;
        if (finalCursoId) {
          setSelectedCursoId(finalCursoId);
          setCurrentAluno((prev: any) => ({
            ...prev,
            curso_id: prev?.curso_id || finalCursoId
          }));
        }
      } else {
        setTurmaInfo(null);
      }
    } catch (err) {
      console.error('Error loading turma info:', err);
    }
  };

  const loadAttendance = async (studentId?: string) => {
    if (!studentId) return;
    setLoadingAttendance(true);
    try {
      const currentYear = new Date().getFullYear();
      const startDate = `${currentYear}-01-01`;
      const endDate = `${currentYear}-12-31`;

      const { data, error } = await supabase
        .from('frequencia')
        .select('id, data, presente, observacao')
        .eq('aluno_id', studentId)
        .gte('data', startDate)
        .lte('data', endDate);

      if (error) throw error;

      const records = data || [];
      const total = records.length;
      const presentes = records.filter((r: any) => r.presente).length;
      const faltas = records.filter((r: any) => !r.presente).length;

      const percentPresenca = total > 0 ? Math.round((presentes / total) * 100) : 0;
      const percentFalta = total > 0 ? (100 - percentPresenca) : 0;

      setAttendanceStats({
        presentes,
        faltas,
        total,
        percentPresenca,
        percentFalta
      });
    } catch (err) {
      console.error('Error loading student attendance:', err);
    } finally {
      setLoadingAttendance(false);
    }
  };

  const loadStudentAccess = async (studentId?: string) => {
    if (!studentId) return;
    try {
      const { data } = await supabase
        .from('student_access_codes')
        .select('*')
        .eq('student_id', studentId)
        .maybeSingle();
      if (data) {
        setStudentAccess(data);
      } else {
        setStudentAccess(null);
      }
    } catch (err) {
      console.error('Error loading student access code:', err);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isReadOnly) {
      toast.error(
        language === 'pt'
          ? 'Acesso restrito: Usuários com perfil de convidado não têm permissão para alterar a foto do aluno.'
          : 'Restricted access: Guest users cannot update student photos.'
      );
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error(
        language === 'pt'
          ? 'Por favor, selecione um arquivo de imagem válido (JPG, PNG, WebP).'
          : 'Please select a valid image file (JPG, PNG, WebP).'
      );
      return;
    }

    setSaving(true);
    const toastId = toast.loading(
      language === 'pt' ? 'Carregando foto do aluno...' : 'Uploading student photo...'
    );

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
        throw new Error(data.error || 'Falha ao processar a foto.');
      }

      setCurrentAluno((prev: any) => ({ ...prev, foto_url: data.publicUrl }));
      toast.dismiss(toastId);
      toast.success(
        language === 'pt' ? 'Foto do aluno carregada com sucesso!' : 'Student photo uploaded successfully!'
      );
    } catch (err: any) {
      console.error('Erro no upload da foto:', err);
      toast.dismiss(toastId);
      toast.error(
        err.message || (language === 'pt' ? 'Erro ao fazer upload da foto.' : 'Error uploading photo.')
      );
    } finally {
      setSaving(false);
      e.target.value = '';
    }
  };

  const handleSaveStudent = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) e.preventDefault();
    if (saving) return;

    if (isReadOnly) {
      toast.error(
        language === 'pt'
          ? 'Acesso restrito: Usuários com perfil de convidado possuem permissão exclusivamente de leitura e não podem alterar dados.'
          : 'Restricted access: Guest users have read-only permissions and cannot modify data.'
      );
      return;
    }

    setSaving(true);

    try {
      if (!currentAluno?.nome || currentAluno.nome.trim().length < 2) {
        toast.error(language === 'pt' ? 'Nome é obrigatório (mínimo 2 caracteres)' : 'Name is required (min 2 characters)');
        setSaving(false);
        return;
      }

      let matricula = currentAluno.matricula;
      if (!matricula || matricula.trim().length < 2) {
        matricula = `MAT${new Date().getFullYear()}${Math.floor(100000 + Math.random() * 899999)}`;
      }

      const dataToSave: any = {
        nome: currentAluno.nome.trim(),
        matricula: matricula.trim(),
        turma_id: currentAluno.turma_id !== undefined ? (currentAluno.turma_id || null) : (turmaId || null),
      };

      dataToSave.email = (currentAluno.email && currentAluno.email.includes('@')) ? currentAluno.email.trim() : null;
      dataToSave.tipo_aluno = currentAluno.tipo_aluno || 'militar';
      dataToSave.posto_graduacao = currentAluno.posto_graduacao ? currentAluno.posto_graduacao.trim() : null;
      dataToSave.nome_guerra = currentAluno.nome_guerra ? currentAluno.nome_guerra.trim() : null;
      dataToSave.rg = currentAluno.rg ? currentAluno.rg.trim() : null;
      dataToSave.titulo_eleitor = currentAluno.titulo_eleitor ? currentAluno.titulo_eleitor.trim() : null;
      dataToSave.nome_pai = currentAluno.nome_pai ? currentAluno.nome_pai.trim() : null;
      dataToSave.nome_mae = currentAluno.nome_mae ? currentAluno.nome_mae.trim() : null;
      dataToSave.om = currentAluno.om ? currentAluno.om.trim() : null;
      dataToSave.genero = currentAluno.genero || 'masculino';
      dataToSave.telefone = currentAluno.telefone ? currentAluno.telefone.trim() : null;
      dataToSave.whatsapp = currentAluno.whatsapp ? currentAluno.whatsapp.trim() : null;
      dataToSave.endereco = currentAluno.endereco ? currentAluno.endereco.trim() : null;
      dataToSave.foto_url = currentAluno.foto_url || null;
      dataToSave.status = (currentAluno.status || 'ativo').toString().toLowerCase().trim();
      dataToSave.tipo_sanguineo = currentAluno.tipo_sanguineo || null;
      dataToSave.fator_rh = currentAluno.fator_rh || null;
      dataToSave.altura = currentAluno.altura || null;
      dataToSave.peso = currentAluno.peso || null;
      dataToSave.estado_civil = currentAluno.estado_civil || null;
      dataToSave.data_nascimento = currentAluno.data_nascimento || null;
      dataToSave.funcao = currentAluno.funcao || null;
      dataToSave.observacoes = currentAluno.observacoes || null;

      dataToSave.nif = currentAluno.nif ? currentAluno.nif.trim() : null;
      dataToSave.passaporte = currentAluno.passaporte ? currentAluno.passaporte.trim() : null;
      dataToSave.data_inicio_curso = currentAluno.data_inicio_curso || null;
      dataToSave.data_fim_curso = currentAluno.data_fim_curso || null;

      const parsedAno = currentAluno.ano_admissao ? parseInt(currentAluno.ano_admissao.toString()) : NaN;
      if (!isNaN(parsedAno)) dataToSave.ano_admissao = parsedAno;

      const targetCursoId = currentAluno.curso_id || selectedCursoId || null;
      dataToSave.curso_id = targetCursoId;

      let savedSuccessfully = false;

      // 1. Try server-side API route first (bypasses RLS issues)
      try {
        const apiRes = await fetch('/api/alunos/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: currentAluno.id || null, dataToSave })
        });

        if (apiRes.ok) {
          const resJson = await apiRes.json();
          if (resJson.success) {
            savedSuccessfully = true;
          } else if (resJson.error) {
            console.warn('[handleSaveStudent] API route warning:', resJson.error);
          }
        }
      } catch (apiErr) {
        console.warn('[handleSaveStudent] API route fetch failed, trying direct Supabase client fallback:', apiErr);
      }

      // 2. Direct Supabase client fallback if API route was not successful
      if (!savedSuccessfully) {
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

        if (saveError && (saveError.code === '42703' || (saveError.message && saveError.message.includes('curso_id')))) {
          delete dataToSave.curso_id;
          if (currentAluno.id) {
            const { error: retryError } = await supabase
              .from('alunos')
              .update(dataToSave)
              .eq('id', currentAluno.id);
            saveError = retryError;
          } else {
            const { error: retryError } = await supabase
              .from('alunos')
              .insert([dataToSave]);
            saveError = retryError;
          }
        }

        if (saveError) throw saveError;
      }

      // Trigger SWR cache invalidation and custom event to sync all modules immediately
      try {
        mutate(
          (key: any) => typeof key === 'string' && (key.startsWith('supabase:') || key.includes('alunos') || key.includes('turmas') || key.includes('dashboard')),
          undefined,
          { revalidate: true }
        );
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('student-updated', { detail: { id: currentAluno.id } }));
        }
      } catch (mutateErr) {
        console.warn('Cache mutate error:', mutateErr);
      }

      toast.success(language === 'pt' ? 'Aluno salvo com sucesso!' : 'Student saved successfully!');
      if (onSave) {
        await onSave();
      }
      onClose();
    } catch (err: any) {
      console.error('Error saving student:', err);
      toast.error(err.message || 'Erro ao salvar aluno.');
    } finally {
      setSaving(false);
    }
  };

  const getAvatarImage = () => {
    if (currentAluno?.tipo_aluno === 'civil') {
      return currentAluno?.genero === 'feminino' ? femaleAvatar : maleAvatar;
    }
    return currentAluno?.genero === 'feminino' ? militaryFemaleAvatar : militaryMaleAvatar;
  };

  const [isDownloadingPDF, setIsDownloadingPDF] = useState(false);

  const handleDownloadPDF = async () => {
    try {
      setIsDownloadingPDF(true);
      toast.loading(language === 'pt' ? 'Gerando PDF da ficha cadastral...' : 'Generating registration form PDF...');
      const element = document.getElementById('student-ficha-printable');
      if (element) {
        element.classList.remove('hidden');
      }
      await downloadElementAsPDF('student-ficha-printable', {
        orientation: 'portrait',
        filename: `ficha_cadastral_${(currentAluno?.nome || 'aluno').replace(/\s+/g, '_')}.pdf`,
        scale: 2,
      });
      if (element) {
        element.classList.add('hidden');
      }
      toast.dismiss();
      toast.success(language === 'pt' ? 'Ficha cadastral baixada em PDF!' : 'Registration form downloaded as PDF!');
    } catch (err: any) {
      toast.dismiss();
      console.error('Erro ao gerar PDF da ficha:', err);
      toast.error(language === 'pt' ? 'Erro ao gerar PDF da ficha.' : 'Error generating registration PDF.');
    } finally {
      setIsDownloadingPDF(false);
    }
  };

  const handlePrintFicha = () => {
    try {
      const element = document.getElementById('student-ficha-printable');
      if (element) {
        element.classList.remove('hidden');
      }
      document.body.classList.add('printing-student-ficha');
      window.print();
      setTimeout(() => {
        document.body.classList.remove('printing-student-ficha');
        if (element) {
          element.classList.add('hidden');
        }
      }, 1000);
    } catch (err) {
      console.error('Erro ao imprimir ficha:', err);
    }
  };

  const pieData = attendanceStats.total > 0 ? [
    {
      name: language === 'pt' ? 'Presenças' : 'Present',
      value: attendanceStats.presentes,
      percent: attendanceStats.percentPresenca,
      color: '#10b981'
    },
    {
      name: language === 'pt' ? 'Faltas' : 'Absent',
      value: attendanceStats.faltas,
      percent: attendanceStats.percentFalta,
      color: '#f43f5e'
    }
  ].filter(item => item.value > 0) : [
    {
      name: language === 'pt' ? 'Sem dados' : 'No records',
      value: 1,
      percent: 0,
      color: '#e2e8f0'
    }
  ];

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={currentAluno?.id ? (language === 'pt' ? 'Detalhes e Edição do Aluno' : 'Student Details & Edit') : (language === 'pt' ? 'Adicionar Novo Aluno' : 'Add New Student')}
        className="max-w-lg lg:max-w-6xl xl:max-w-[1150px] lg:w-[94vw] lg:h-[94vh] lg:max-h-[960px] transition-all duration-200"
      >
        <form onSubmit={handleSaveStudent} noValidate className="space-y-5 max-h-[82vh] lg:max-h-none overflow-y-auto px-1 print:hidden">
          {/* BANNER INSTITUCIONAL OFICIAL (Exibido com suporte a Fundo Azul e Fundo Branco) */}
          <div 
            id="student-modal-header-banner"
            style={{
              backgroundColor: bannerBgMode === 'blue' ? '#002776' : '#FFFFFF',
              color: bannerBgMode === 'blue' ? '#FFFFFF' : '#000000',
              WebkitPrintColorAdjust: 'exact',
              printColorAdjust: 'exact'
            }}
            className={cn(
              "flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 rounded-xl gap-4 transition-all duration-200 shadow-sm border",
              bannerBgMode === 'blue' 
                ? "bg-[#002776] text-white border-blue-900 banner-bg-blue" 
                : "bg-white text-black border-2 border-slate-300 banner-bg-white"
            )}
          >
            <div className="flex items-center gap-4">
              <div 
                className={cn(
                  "w-16 h-16 shrink-0 rounded-xl p-1.5 flex items-center justify-center transition-colors shadow-inner",
                  bannerBgMode === 'blue'
                    ? "bg-white/15 border border-white/25"
                    : "bg-slate-100 border border-slate-300"
                )}
              >
                <img
                  src={typeof navalMissionLogo === 'string' ? navalMissionLogo : (navalMissionLogo as any)?.src || navalMissionLogo}
                  alt="Brasão"
                  className={cn(
                    "w-14 h-14 object-contain transition-all duration-200",
                    bannerBgMode === 'blue' ? "brightness-0 invert" : ""
                  )}
                  style={{
                    filter: bannerBgMode === 'blue' ? 'brightness(0) invert(1)' : 'none'
                  }}
                />
              </div>
              <div>
                <span 
                  className={cn(
                    "text-[10px] font-black tracking-widest uppercase block leading-none transition-colors",
                    bannerBgMode === 'blue' ? "text-white !text-white" : "text-black !text-black"
                  )}
                >
                  SISTEMA ESCOLAR E ACADÊMICO • FICHA INDIVIDUAL DO ALUNO
                </span>
                <h2 
                  className={cn(
                    "text-base font-extrabold uppercase tracking-wide mt-1.5 transition-colors",
                    bannerBgMode === 'blue' ? "text-white !text-white" : "text-black !text-black"
                  )}
                >
                  {currentAluno?.nome ? `FICHA OFICIAL: ${currentAluno.nome}` : 'FICHA DE CADASTRO DO ALUNO'}
                </h2>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 self-end sm:self-center">
              {/* Alternador dinâmico de Fundo Azul / Fundo Branco */}
              <button
                type="button"
                onClick={handleToggleBannerBg}
                className={cn(
                  "px-2.5 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-2xs border cursor-pointer",
                  bannerBgMode === 'blue'
                    ? "bg-white/15 hover:bg-white/25 text-white border-white/30"
                    : "bg-slate-100 hover:bg-slate-200 text-black border-slate-300"
                )}
                title={bannerBgMode === 'blue' ? 'Mudar para Fundo Branco com Letras Pretas' : 'Mudar para Fundo Azul com Letras e Logo Brancos'}
              >
                <span 
                  className={cn(
                    "w-2.5 h-2.5 rounded-full border shrink-0",
                    bannerBgMode === 'blue' 
                      ? "bg-white border-slate-200" 
                      : "bg-[#002776] border-blue-900"
                  )} 
                />
                <span className={bannerBgMode === 'blue' ? 'text-white' : 'text-black'}>
                  {bannerBgMode === 'blue' 
                    ? (language === 'pt' ? 'Fundo Branco' : 'White Bg') 
                    : (language === 'pt' ? 'Fundo Azul' : 'Blue Bg')}
                </span>
              </button>
              <button
                type="button"
                onClick={handlePrintFicha}
                className="btn-print-sheet px-3 py-1.5 text-xs font-black rounded-lg transition-colors flex items-center gap-1.5 shadow-sm border border-slate-300 bg-white hover:bg-slate-100 text-black cursor-pointer"
                style={{ color: '#000000' }}
                title={language === 'pt' ? 'Imprimir Ficha Cadastral (A4)' : 'Print Registration Form (A4)'}
              >
                <Printer size={14} className="text-black shrink-0" style={{ color: '#000000' }} />
                <span 
                  className="text-black !text-black btn-text-black font-black"
                  style={{ color: '#000000' }}
                >
                  {language === 'pt' ? 'Imprimir Ficha' : 'Print Sheet'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPDF}
                disabled={isDownloadingPDF}
                className="btn-print-sheet px-3 py-1.5 text-xs font-black rounded-lg transition-colors flex items-center gap-1.5 shadow-sm border border-slate-300 bg-white hover:bg-slate-100 text-black cursor-pointer disabled:opacity-50"
                style={{ color: '#000000' }}
                title={language === 'pt' ? 'Baixar Ficha Cadastral em PDF' : 'Download Registration Form as PDF'}
              >
                {isDownloadingPDF ? (
                  <Loader2 size={14} className="text-black shrink-0 animate-spin" style={{ color: '#000000' }} />
                ) : (
                  <Download size={14} className="text-black shrink-0" style={{ color: '#000000' }} />
                )}
                <span 
                  className="text-black !text-black btn-text-black font-black"
                  style={{ color: '#000000' }}
                >
                  {isDownloadingPDF 
                    ? (language === 'pt' ? 'Gerando...' : 'Generating...') 
                    : (language === 'pt' ? 'Baixar Ficha (PDF)' : 'Download Sheet (PDF)')}
                </span>
              </button>
            </div>
          </div>

          {isReadOnly && (
            <div className="bg-amber-50 border border-amber-200/80 text-amber-900 px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-xs shadow-xs">
              <div className="flex items-center gap-2.5">
                <span className="text-base shrink-0">🛡️</span>
                <p className="font-medium leading-relaxed">
                  {language === 'pt'
                    ? 'Acesso de Convidado (Somente Leitura): Você pode visualizar todas as informações deste aluno, consultar frequência, gerar a ficha cadastral em PDF e emitir documentos. Alterações cadastrais e alteração de foto estão bloqueadas.'
                    : 'Guest Access (Read Only): You can view all information, check attendance, and export documents, but modifications are restricted.'}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-md bg-amber-200/70 text-amber-900 text-[10px] font-bold uppercase tracking-wider shrink-0 border border-amber-300/60">
                {language === 'pt' ? 'Convidado' : 'Guest'}
              </span>
            </div>
          )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT COLUMN: Photo, Summary & Attendance Donut Chart */}
          <div className="lg:col-span-5 space-y-4">
            {/* Student Photo and Avatar Header */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col items-center text-center shadow-sm">
              <div className={cn(
                "relative group w-32 h-40 bg-white rounded-xl border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-400 overflow-hidden p-2 shadow-inner mb-3",
                isReadOnly ? "cursor-default" : "cursor-pointer hover:border-blue-400 hover:text-blue-500 transition-all"
              )}>
                {currentAluno?.foto_url ? (
                  <Image
                    src={currentAluno.foto_url}
                    alt={currentAluno.nome || 'Aluno'}
                    fill
                    className="object-cover"
                    sizes="128px"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 group-hover:text-blue-600 transition-colors pointer-events-none bg-slate-50">
                    <span className="text-sm font-black tracking-widest uppercase text-slate-600">
                      {language === 'pt' ? 'FOTO' : 'PHOTO'}
                    </span>
                  </div>
                )}
                {saving && (
                  <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs flex flex-col items-center justify-center text-white z-20 pointer-events-none">
                    <Loader2 size={24} className="animate-spin text-white mb-1" />
                    <span className="text-[10px] font-bold uppercase tracking-wider">
                      {language === 'pt' ? 'Carregando...' : 'Uploading...'}
                    </span>
                  </div>
                )}
                {!isReadOnly && (
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="absolute inset-0 opacity-0 cursor-pointer z-10"
                    title={language === 'pt' ? 'Alterar foto do aluno' : 'Change student photo'}
                  />
                )}
              </div>

              {currentAluno?.foto_url && !isReadOnly && (
                <button
                  type="button"
                  onClick={() => setCurrentAluno((prev: any) => ({ ...prev, foto_url: null }))}
                  className="text-[10px] font-bold text-rose-600 hover:text-rose-800 underline mb-2 cursor-pointer transition-colors"
                >
                  {language === 'pt' ? 'Remover foto' : 'Remove photo'}
                </button>
              )}

              <h3 className="text-base font-bold text-slate-800 line-clamp-1">
                {currentAluno?.nome || (language === 'pt' ? 'Novo Aluno' : 'New Student')}
              </h3>

              <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2">
                <span className={cn(
                  "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider",
                  currentAluno?.tipo_aluno === 'civil' 
                    ? "bg-slate-200 text-slate-700" 
                    : "bg-blue-100 text-blue-700"
                )}>
                  {currentAluno?.tipo_aluno || 'militar'}
                </span>
                {currentAluno?.status && (
                  <span className={cn(
                    "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider",
                    currentAluno.status === 'Ativo' ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                  )}>
                    {currentAluno.status}
                  </span>
                )}
              </div>
            </div>

            {/* Attendance Donut Chart (Gráfico de Rosca) - Ocultado para cadastro manual e alunos no exterior */}
            {!isManualRegistration && (
              !isAlunoExterior ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Calendar size={16} className="text-blue-600" />
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      {language === 'pt' ? 'Frequência do Período Letivo' : 'Current Term Attendance'}
                    </span>
                  </div>
                  {loadingAttendance ? (
                    <span className="text-[10px] text-slate-400 font-mono animate-pulse">
                      {language === 'pt' ? 'Carregando...' : 'Loading...'}
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                      {attendanceStats.total} {language === 'pt' ? 'aulas' : 'classes'}
                    </span>
                  )}
                </div>

                <div className="h-48 w-full flex items-center justify-center relative my-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={72}
                        paddingAngle={attendanceStats.total > 0 ? 5 : 0}
                        dataKey="value"
                      >
                        {pieData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      {attendanceStats.total > 0 && (
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#ffffff',
                            borderRadius: '10px',
                            border: '1px solid #cbd5e1',
                            fontSize: '11px',
                            fontWeight: 'bold',
                            color: '#0f172a'
                          }}
                          formatter={(value: any, name: any) => [
                            `${value} dia(s) (${name === (language === 'pt' ? 'Presenças' : 'Present') ? attendanceStats.percentPresenca : attendanceStats.percentFalta}%)`,
                            name
                          ]}
                        />
                      )}
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                      {language === 'pt' ? 'Presença' : 'Attendance'}
                    </span>
                    <span className={cn(
                      "text-xl font-black font-mono",
                      attendanceStats.total === 0
                        ? "text-slate-400"
                        : attendanceStats.percentPresenca >= 75
                        ? "text-emerald-600"
                        : "text-rose-600"
                    )}>
                      {attendanceStats.total > 0 ? `${attendanceStats.percentPresenca}%` : '--'}
                    </span>
                  </div>
                </div>

                {/* Attendance Legend and Summary */}
                {attendanceStats.total > 0 ? (
                  <div className="space-y-2 pt-1 border-t border-slate-100 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                        <span className="text-slate-600 font-medium">
                          {language === 'pt' ? 'Presenças registradas' : 'Present days'}
                        </span>
                      </div>
                      <span className="font-bold font-mono text-emerald-600">
                        {attendanceStats.presentes} ({attendanceStats.percentPresenca}%)
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                        <span className="text-slate-600 font-medium">
                          {language === 'pt' ? 'Faltas registradas' : 'Absent days'}
                        </span>
                      </div>
                      <span className="font-bold font-mono text-rose-600">
                        {attendanceStats.faltas} ({attendanceStats.percentFalta}%)
                      </span>
                    </div>

                    <div className="pt-2">
                      {attendanceStats.percentPresenca >= 75 ? (
                        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-2 flex items-center gap-2">
                          <CheckCircle size={16} className="text-emerald-600 shrink-0" />
                          <span className="text-[11px] font-bold leading-tight">
                            {language === 'pt' 
                              ? 'Frequência regular (mínimo exigido de 75% atingido)' 
                              : 'Good attendance (meets 75% requirement)'}
                          </span>
                        </div>
                      ) : (
                        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-2 flex items-center gap-2">
                          <AlertTriangle size={16} className="text-rose-600 shrink-0" />
                          <span className="text-[11px] font-bold leading-tight">
                            {language === 'pt'
                              ? 'Atenção: Abaixo do mínimo exigido de 75% de presença'
                              : 'Warning: Below 75% required attendance'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-2 text-xs text-slate-400 italic">
                    {language === 'pt' ? 'Nenhum registro de frequência lançado para este aluno no período.' : 'No attendance records logged for this student yet.'}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                  <Globe size={16} className="text-blue-600" />
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    {language === 'pt' ? 'Missão / Curso no Exterior' : 'International Mission'}
                  </span>
                </div>
                <div className="p-3 bg-blue-50/60 border border-blue-200/80 rounded-xl space-y-1.5">
                  <div className="flex items-center gap-1.5 text-blue-900 font-bold text-xs">
                    <CheckCircle size={14} className="text-blue-600 shrink-0" />
                    <span>{language === 'pt' ? 'Frequência e Assiduidade' : 'Attendance & Punctuality'}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {language === 'pt' 
                      ? 'Registro de frequência e assiduidade dispensado da ficha de cadastro para alunos em missão ou curso no exterior.' 
                      : 'Attendance and punctuality records are exempted from the registration sheet for students on missions abroad.'}
                  </p>
                </div>
              </div>
            )
          )}
        </div>

          {/* RIGHT COLUMN: Edit Student Form */}
          <fieldset disabled={isReadOnly} className="lg:col-span-7 space-y-4 border-0 p-0 m-0 disabled:opacity-95">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider border-b border-slate-100 pb-2.5 flex items-center gap-2">
                <User size={15} className="text-blue-600" />
                {language === 'pt' ? 'Dados Cadastrais' : 'Personal Details'}
              </h4>

              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    {language === 'pt' ? 'Nome Completo' : 'Full Name'} <span className="text-red-500">*</span>
                  </label>
                  <input
                    required
                    type="text"
                    value={currentAluno?.nome || ''}
                    onChange={(e) => setCurrentAluno({ ...currentAluno, nome: e.target.value })}
                    placeholder={language === 'pt' ? 'Nome completo do aluno' : 'Student full name'}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm transition-all"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Posto / Graduação' : 'Rank / Grade'}
                    </label>
                    <input
                      type="text"
                      list="list-posto-graduacao"
                      value={currentAluno?.posto_graduacao || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, posto_graduacao: e.target.value })}
                      placeholder={language === 'pt' ? 'Selecione ou digite o posto (Ex: 1º Ten, Sgt...)' : 'Select or type rank'}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500 font-medium"
                    />
                    <datalist id="list-posto-graduacao">
                      <option value="Almirante de Esquadra" />
                      <option value="Vice-Almirante" />
                      <option value="Contra-Almirante" />
                      <option value="Capitão de Mar e Guerra" />
                      <option value="Capitão de Fragata" />
                      <option value="Capitão de Corveta" />
                      <option value="Capitão-Tenente" />
                      <option value="1º Tenente" />
                      <option value="2º Tenente" />
                      <option value="Guarda-Marinha" />
                      <option value="Suboficial" />
                      <option value="1º Sargento" />
                      <option value="2º Sargento" />
                      <option value="3º Sargento" />
                      <option value="Cabo" />
                      <option value="Marinheiro" />
                      <option value="Soldado" />
                      <option value="Grumete" />
                      <option value="GR" />
                      <option value="Cadete" />
                      <option value="Civil" />
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Nome de Guerra' : 'War Name'}
                    </label>
                    <input
                      type="text"
                      value={currentAluno?.nome_guerra || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, nome_guerra: e.target.value })}
                      placeholder={language === 'pt' ? 'Ex: Silva, Santos' : 'War Name'}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500 font-medium"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Militar / Civil' : 'Military / Civil'}
                    </label>
                    <input
                      type="text"
                      list="list-tipo-aluno"
                      value={currentAluno?.tipo_aluno || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, tipo_aluno: e.target.value })}
                      placeholder={language === 'pt' ? 'militar, civil ou digite...' : 'militar, civil or type...'}
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500 font-medium"
                    />
                    <datalist id="list-tipo-aluno">
                      <option value="militar">{language === 'pt' ? 'Militar' : 'Military'}</option>
                      <option value="civil">{language === 'pt' ? 'Civil' : 'Civilian'}</option>
                      <option value="militar estrangeiro">{language === 'pt' ? 'Militar Estrangeiro' : 'Foreign Military'}</option>
                      <option value="policial">{language === 'pt' ? 'Policial / Segurança' : 'Police / Security'}</option>
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Gênero' : 'Gender'}
                    </label>
                    <input
                      type="text"
                      list="list-genero"
                      value={currentAluno?.genero || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, genero: e.target.value })}
                      placeholder={language === 'pt' ? 'masculino, feminino...' : 'male, female...'}
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500 font-medium"
                    />
                    <datalist id="list-genero">
                      <option value="masculino">{language === 'pt' ? 'Masculino' : 'Male'}</option>
                      <option value="feminino">{language === 'pt' ? 'Feminino' : 'Female'}</option>
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Status' : 'Status'}
                    </label>
                    <input
                      type="text"
                      list="list-status-aluno"
                      value={currentAluno?.status || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, status: e.target.value })}
                      placeholder={language === 'pt' ? 'ativo, inativo...' : 'ativo, inativo...'}
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500 font-medium capitalize"
                    />
                    <datalist id="list-status-aluno">
                      <option value="ativo">{language === 'pt' ? 'Ativo' : 'Active'}</option>
                      <option value="inativo">{language === 'pt' ? 'Inativo' : 'Inactive'}</option>
                      <option value="transferido">{language === 'pt' ? 'Transferido' : 'Transferred'}</option>
                      <option value="desligado">{language === 'pt' ? 'Desligado' : 'Dismissed'}</option>
                      <option value="trancado">{language === 'pt' ? 'Trancado' : 'On Leave'}</option>
                      <option value="concluido">{language === 'pt' ? 'Concluído' : 'Completed'}</option>
                    </datalist>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    {language === 'pt' ? 'E-mail do Aluno' : 'Email Address'}
                  </label>
                  <input
                    type="email"
                    value={currentAluno?.email || ''}
                    onChange={(e) => setCurrentAluno({ ...currentAluno, email: e.target.value })}
                    placeholder="aluno@exemplo.com"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Telefone' : 'Phone'}
                    </label>
                    <input
                      type="text"
                      value={currentAluno?.telefone || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, telefone: e.target.value })}
                      placeholder="+55 (11) 90000-0000"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'WhatsApp' : 'WhatsApp'}
                    </label>
                    <input
                      type="text"
                      value={currentAluno?.whatsapp || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, whatsapp: e.target.value })}
                      placeholder="+55 (11) 90000-0000"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Campo de Endereço do Aluno */}
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    {language === 'pt' ? 'Endereço Residencial Completo' : 'Full Residential Address'}
                  </label>
                  <input
                    type="text"
                    value={currentAluno?.endereco || ''}
                    onChange={(e) => setCurrentAluno({ ...currentAluno, endereco: e.target.value })}
                    placeholder={language === 'pt' ? 'Rua, nº, complemento, bairro, cidade - UF, CEP' : 'Street address, Apt/Suite, City, State, Zip'}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                  />
                </div>

                {/* Seleção de Curso do Aluno */}
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <GraduationCap className="text-blue-600" size={16} />
                      <span>{language === 'pt' ? 'Curso de Matrícula' : 'Enrolled Course'}</span>
                    </label>
                    {turmaInfo?.internacional && (
                      <span className="text-[9px] bg-blue-600 text-white font-black px-2 py-0.5 rounded uppercase tracking-wider">
                        🌐 {language === 'pt' ? 'Inscrição no Exterior' : 'International'}
                      </span>
                    )}
                  </div>

                  {/* SELEÇÃO DIRETA DO CURSO (INDIVIDUAL DO ALUNO) */}
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Curso ao qual está Matriculado' : 'Enrolled Course'} <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={currentAluno?.curso_id || selectedCursoId || ''}
                      onChange={(e) => {
                        const cId = e.target.value || null;
                        setSelectedCursoId(cId || '');
                        const cObj = allCursos.find((c: any) => c.id === cId);
                        setCurrentAluno((prev: any) => ({ 
                          ...prev, 
                          curso_id: cId,
                          curso_nome: cObj?.nome || ''
                        }));
                      }}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500 font-semibold text-slate-800 shadow-2xs cursor-pointer"
                    >
                      <option value="">{language === 'pt' ? '-- Selecione o Curso --' : '-- Select Course --'}</option>
                      {allCursos.map((curso: any) => (
                        <option key={curso.id} value={curso.id}>
                          {curso.nome} {curso.categoria ? `(${curso.categoria})` : ''} {curso.grupo_responsavel ? `• [${curso.grupo_responsavel}]` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Data de Nascimento' : 'Date of Birth'}
                    </label>
                    <input
                      type="date"
                      value={currentAluno?.data_nascimento || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, data_nascimento: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'RG' : 'ID Document (RG)'}
                    </label>
                    <input
                      type="text"
                      value={currentAluno?.rg || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, rg: e.target.value })}
                      placeholder="RG"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'NIF (Identificação Fiscal)' : 'Tax ID (NIF)'}
                    </label>
                    <input
                      type="text"
                      value={currentAluno?.nif || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, nif: e.target.value })}
                      placeholder="NIF / Identificação Fiscal"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <Globe size={11} className={turmaInfo?.internacional ? "text-amber-500" : "text-blue-500"} />
                        {language === 'pt' ? 'Passaporte' : 'Passport'}
                      </span>
                      {turmaInfo?.internacional && (
                        <span className="text-[8px] bg-amber-500/10 text-amber-600 font-black px-1 rounded uppercase">Exterior</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={currentAluno?.passaporte || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, passaporte: e.target.value })}
                      placeholder={language === 'pt' ? 'Nº do Passaporte' : 'Passport Number'}
                      className={cn(
                        "w-full px-3 py-2 border rounded-lg text-sm outline-none transition-colors",
                        turmaInfo?.internacional
                          ? "bg-amber-50/60 border-amber-300 focus:border-amber-500 font-semibold text-slate-900 placeholder:text-amber-700/40"
                          : "bg-slate-50 border-slate-200 focus:border-blue-500"
                      )}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Início do Curso / Missão' : 'Course / Mission Start'}
                    </label>
                    <input
                      type="date"
                      value={currentAluno?.data_inicio_curso || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, data_inicio_curso: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Término do Curso / Missão' : 'Course / Mission End'}
                    </label>
                    <input
                      type="date"
                      value={currentAluno?.data_fim_curso || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, data_fim_curso: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Organização Militar (OM)' : 'Military Organization'}
                    </label>
                    <input
                      type="text"
                      list="list-om-options"
                      value={currentAluno?.om || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, om: e.target.value })}
                      placeholder={language === 'pt' ? 'Ex: CIAMPA, CIAA, ComOpNav, 1º DN ou digite...' : 'OM (select or type...)'}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500 font-medium"
                    />
                    <datalist id="list-om-options">
                      <option value="CIAMPA (Centro de Instrução Almirante Milcíades Portela Alves)" />
                      <option value="CIAA (Centro de Instrução Almirante Alexandrino)" />
                      <option value="ComOpNav (Comando de Operações Navais)" />
                      <option value="ComFFE (Comando da Força de Fuzileiros da Esquadra)" />
                      <option value="1º Distrito Naval (1º DN - RJ)" />
                      <option value="2º Distrito Naval (2º DN - BA)" />
                      <option value="3º Distrito Naval (3º DN - RN)" />
                      <option value="4º Distrito Naval (4º DN - PA)" />
                      <option value="5º Distrito Naval (5º DN - RS)" />
                      <option value="6º Distrito Naval (6º DN - MS)" />
                      <option value="7º Distrito Naval (7º DN - DF)" />
                      <option value="8º Distrito Naval (8º DN - SP)" />
                      <option value="9º Distrito Naval (9º DN - AM)" />
                      <option value="DEnsM (Diretoria de Ensino da Marinha)" />
                      <option value="Arsenal de Marinha do Rio de Janeiro (AMRJ)" />
                      <option value="Batalhão Naval" />
                      <option value="Marinha do Brasil (MB)" />
                      <option value="Exército Brasileiro (EB)" />
                      <option value="Força Aérea Brasileira (FAB)" />
                      <option value="Polícia Militar (PM)" />
                      <option value="Corpo de Bombeiros Militar (CBM)" />
                      <option value="Órgão Público / Ministério" />
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Título de Eleitor' : 'Voter Title'}
                    </label>
                    <input
                      type="text"
                      value={currentAluno?.titulo_eleitor || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, titulo_eleitor: e.target.value })}
                      placeholder="Título de Eleitor"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Ano de Admissão' : 'Admission Year'}
                    </label>
                    <input
                      type="number"
                      value={currentAluno?.ano_admissao || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, ano_admissao: e.target.value })}
                      placeholder="Ex: 2024"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Nome do Pai' : 'Father Name'}
                    </label>
                    <input
                      type="text"
                      value={currentAluno?.nome_pai || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, nome_pai: e.target.value })}
                      placeholder="Nome do Pai"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Nome da Mãe' : 'Mother Name'}
                    </label>
                    <input
                      type="text"
                      value={currentAluno?.nome_mae || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, nome_mae: e.target.value })}
                      placeholder="Nome da Mãe"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Tipo Sanguíneo' : 'Blood Type'}
                    </label>
                    <input
                      type="text"
                      list="list-tipo-sanguineo"
                      value={currentAluno?.tipo_sanguineo || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, tipo_sanguineo: e.target.value })}
                      placeholder={language === 'pt' ? 'Ex: A, B, AB, O' : 'A, B, AB, O'}
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500 font-medium uppercase"
                    />
                    <datalist id="list-tipo-sanguineo">
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="AB">AB</option>
                      <option value="O">O</option>
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Fator RH' : 'RH Factor'}
                    </label>
                    <input
                      type="text"
                      list="list-fator-rh"
                      value={currentAluno?.fator_rh || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, fator_rh: e.target.value })}
                      placeholder={language === 'pt' ? 'Ex: + ou -' : '+ or -'}
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500 font-medium"
                    />
                    <datalist id="list-fator-rh">
                      <option value="+">Positivo (+)</option>
                      <option value="-">Negativo (-)</option>
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Estado Civil' : 'Marital Status'}
                    </label>
                    <input
                      type="text"
                      list="list-estado-civil"
                      value={currentAluno?.estado_civil || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, estado_civil: e.target.value })}
                      placeholder={language === 'pt' ? 'Ex: Solteiro(a), Casado(a)' : 'Single, Married'}
                      className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500 font-medium"
                    />
                    <datalist id="list-estado-civil">
                      <option value="Solteiro(a)">{language === 'pt' ? 'Solteiro(a)' : 'Single'}</option>
                      <option value="Casado(a)">{language === 'pt' ? 'Casado(a)' : 'Married'}</option>
                      <option value="Divorciado(a)">{language === 'pt' ? 'Divorciado(a)' : 'Divorced'}</option>
                      <option value="Viúvo(a)">{language === 'pt' ? 'Viúvo(a)' : 'Widowed'}</option>
                      <option value="União Estável">{language === 'pt' ? 'União Estável' : 'Domestic Partnership'}</option>
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Altura (m)' : 'Height (m)'}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={currentAluno?.altura || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, altura: e.target.value })}
                      placeholder="Ex: 1.75"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Peso (kg)' : 'Weight (kg)'}
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={currentAluno?.peso || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, peso: e.target.value })}
                      placeholder="Ex: 70.5"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      {language === 'pt' ? 'Função / Cargo' : 'Role / Function'}
                    </label>
                    <input
                      type="text"
                      list="list-funcoes-options"
                      value={currentAluno?.funcao || ''}
                      onChange={(e) => setCurrentAluno({ ...currentAluno, funcao: e.target.value })}
                      placeholder={language === 'pt' ? 'Ex: Aluno, Chefe de Turma, Monitor ou digite...' : 'Role (select or type...)'}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500 font-medium"
                    />
                    <datalist id="list-funcoes-options">
                      <option value="Aluno(a)" />
                      <option value="Chefe de Turma" />
                      <option value="Subchefe de Turma" />
                      <option value="Oficial Aluno" />
                      <option value="Monitor de Turma" />
                      <option value="Auxiliar de Instrução" />
                      <option value="Encarregado de Divisão" />
                      <option value="Membro de Comitiva" />
                      <option value="Especialista" />
                      <option value="Estagiário(a)" />
                    </datalist>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    {language === 'pt' ? 'Observações Pedagógicas e Disciplinares' : 'Pedagogical & Disciplinary Notes'}
                  </label>
                  <textarea
                    value={currentAluno?.observacoes || ''}
                    onChange={(e) => setCurrentAluno({ ...currentAluno, observacoes: e.target.value })}
                    rows={3}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm outline-none resize-none focus:border-blue-500 shadow-inner"
                    placeholder={language === 'pt' ? 'Insira observações sobre o rendimento pedagógico, comportamento ou justificativas...' : 'Enter academic performance or behavioral notes...'}
                  />
                </div>
              </div>
            </div>

            {/* Access Code for Admin */}
            {currentAluno?.id && isAdmin && (
              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-200 pb-2">
                  🔒 {language === 'pt' ? 'Acesso à Área do Aluno' : 'Student Portal Access'}
                </h4>
                
                <div className="flex items-center justify-between">
                  <div>
                    <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">
                      {language === 'pt' ? 'Código de Acesso Individual' : 'Access Code'}
                    </span>
                    {studentAccess?.access_code ? (
                      <div className="flex items-center gap-2">
                        <code className="px-3 py-1 bg-blue-50 border border-blue-200 text-blue-700 font-mono font-bold rounded-lg text-sm">
                          {studentAccess.access_code}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(studentAccess.access_code);
                            setCopiedCode(true);
                            toast.success(language === 'pt' ? 'Código copiado!' : 'Code copied!');
                            setTimeout(() => setCopiedCode(false), 2000);
                          }}
                          className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-slate-700 font-medium text-xs flex items-center gap-1.5 transition-colors shadow-sm"
                        >
                          {copiedCode ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                          {copiedCode ? (language === 'pt' ? 'Copiado' : 'Copied') : (language === 'pt' ? 'Copiar' : 'Copy')}
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 italic">
                        {language === 'pt' ? 'Nenhum código gerado para este aluno' : 'No access code generated yet'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </fieldset>
        </div>

        {/* Modal Action Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-slate-200 sticky bottom-0 bg-white pb-1">
          <div className="flex items-center gap-2 mr-auto">
            <button
              type="button"
              onClick={handlePrintFicha}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl text-sm font-bold transition-colors flex items-center gap-2 print:hidden cursor-pointer"
              title={language === 'pt' ? 'Imprimir Ficha Cadastral diretamente em A4' : 'Print Registration Form directly to A4'}
            >
              <Printer size={16} />
              <span>{language === 'pt' ? 'Imprimir Ficha (A4)' : 'Print Sheet (A4)'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPDF}
              disabled={isDownloadingPDF}
              className="px-3.5 py-2 bg-slate-800 text-white rounded-xl text-sm font-bold hover:bg-slate-900 transition-colors flex items-center gap-2 print:hidden disabled:opacity-50 cursor-pointer"
              title={language === 'pt' ? 'Baixar Ficha Cadastral em PDF' : 'Download Registration Form as PDF'}
            >
              {isDownloadingPDF ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              {isDownloadingPDF 
                ? (language === 'pt' ? 'Gerando PDF...' : 'Generating PDF...') 
                : (language === 'pt' ? 'Baixar Ficha (PDF)' : 'Download Sheet (PDF)')}
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-bold hover:bg-slate-50 transition-colors print:hidden"
          >
            {language === 'pt' ? 'Cancelar / Fechar' : 'Cancel / Close'}
          </button>
          {!isReadOnly && (
            <button
              type="button"
              disabled={saving}
              onClick={(e) => handleSaveStudent(e)}
              className="px-6 py-2 bg-blue-600 print:hidden hover:bg-blue-700 text-white rounded-xl text-sm font-bold shadow-sm transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
            >
              {saving 
                ? (language === 'pt' ? 'Salvando...' : 'Saving...') 
                : (language === 'pt' ? 'Salvar Alterações' : 'Save Changes')}
            </button>
          )}
        </div>
      </form>
    </Modal>

      {/* ========================================================================= */}
      {/* PRINT-ONLY OFFICIAL DOCUMENT: FICHA INDIVIDUAL DO ALUNO (MODELO / OFICIAL) */}
      {/* ========================================================================= */}
      {mounted && isOpen && createPortal(
        <div 
          id="student-ficha-printable"
          data-document-sheet="true"
          className="hidden print:block student-ficha-printable-doc official-document-sheet text-slate-900 bg-white px-7 py-5 font-sans text-xs w-full max-w-[210mm] mx-auto box-border"
          style={{
            fontFamily: "'Liberation Sans', Arial, Helvetica, sans-serif"
          }}
        >
          <div className="flex flex-col justify-between min-h-[277mm] w-full">
          {/* Cabeçalho Institucional */}
          {isManualRegistration ? (
            <header className="mb-3.5">
              <div
                className="h-[4px] w-full bg-[#002776] mb-3"
                style={{ backgroundColor: '#002776', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
              />
              <div className="flex flex-col items-center text-center">
                <div className="flex items-center justify-center w-full gap-5 mb-2">
                  <div className="flex-1 border-t border-slate-300" />
                  <div className="shrink-0 flex items-center justify-center px-2">
                    <img
                      src={typeof navalMissionLogo === 'string' ? navalMissionLogo : (navalMissionLogo as any)?.src || navalMissionLogo}
                      alt="Brasão Oficial"
                      className="object-contain shrink-0 block"
                      style={{ width: '124px', height: '110px' }}
                    />
                  </div>
                  <div className="flex-1 border-t border-slate-300" />
                </div>
                <h1 className="text-[11px] font-black uppercase tracking-[0.14em] text-slate-900 leading-tight">
                  MISSÃO DE ASSESSORIA NAVAL DO BRASIL EM SÃO TOMÉ E PRÍNCIPE
                </h1>
                <h2 className="text-[13.5px] font-black uppercase tracking-[0.08em] text-[#002776] leading-tight mt-0.5">
                  ESCOLA DE FORMAÇÃO E APERFEIÇOAMENTO MILITAR
                </h2>
              </div>
              <div
                className="mt-2.5 px-3 py-2 border-t border-slate-300 border-b-2 border-[#002776] bg-slate-50/90 flex items-center justify-between gap-4"
                style={{ backgroundColor: '#f8fafc', borderBottomColor: '#002776', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
              >
                <div className="min-w-0">
                  <p className="text-[12px] font-black text-slate-950 uppercase tracking-[0.06em] leading-tight">
                    FICHA DE CADASTRO DO ALUNO
                  </p>
                  <p className="text-[8.5px] font-bold text-slate-600 uppercase tracking-[0.09em] mt-0.5 leading-none">
                    Modelo para Preenchimento Manual &middot; Uso Interno e Controle
                  </p>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <div className="font-mono tabular-nums text-slate-700 text-[8.5px] leading-none">
                    Emissão: {new Date().toLocaleDateString('pt-BR')} {new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </div>
                  <div className="inline-block px-2 py-0.5 text-[8.5px] font-black uppercase border border-slate-800 bg-white text-slate-900 leading-none">
                    SITUAÇÃO: CADASTRO OFICIAL
                  </div>
                </div>
              </div>
            </header>
          ) : (
            <div className="border-b-2 border-slate-900 pb-3 mb-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 shrink-0 flex items-center justify-center">
                  <img
                    src={typeof navalMissionLogo === 'string' ? navalMissionLogo : (navalMissionLogo as any)?.src || navalMissionLogo}
                    alt="Brasão"
                    className="w-20 h-20 object-contain shrink-0"
                    style={{ width: '80px', height: '80px' }}
                  />
                </div>
                <div>
                  <h1 className="text-[11px] font-black uppercase tracking-widest text-slate-700 leading-tight">
                    MISSÃO DE ASSESSORIA NAVAL DO BRASIL EM SÃO TOMÉ E PRÍNCIPE
                  </h1>
                  <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 leading-tight mt-0.5">
                    ESCOLA DE FORMAÇÃO E APERFEIÇOAMENTO MILITAR
                  </h2>
                  <p className="text-xs font-black text-[#002776] uppercase tracking-widest mt-1">
                    FICHA INDIVIDUAL DE CADASTRO DO ALUNO
                  </p>
                </div>
              </div>
              <div className="text-right text-[9.5px] space-y-1 shrink-0">
                <div className="font-mono text-slate-600 text-[8.5px]">
                  Emissão: {new Date().toLocaleDateString('pt-BR')} {new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                </div>
                <div className="inline-block px-2.5 py-0.5 rounded text-[8.5px] font-black uppercase border border-slate-400 bg-slate-50">
                  SITUAÇÃO: {currentAluno?.status?.toUpperCase() || 'ATIVO'}
                </div>
              </div>
            </div>
          )}

          {/* Corpo central distribuído uniformemente na folha A4 */}
          <div className="flex-1 flex flex-col justify-evenly gap-3 py-1">
          {/* Perfil do Aluno: Foto 3x4 + Identificadores Principais */}
          <div className="flex border border-slate-500 rounded-lg p-3.5 bg-slate-50/50 gap-4 items-center">
            {/* Foto 3x4 Oficial - Somente palavra FOTO em cadastro manual ou sem foto */}
            <div className="w-28 shrink-0 flex flex-col items-center justify-center border-r border-slate-400 pr-4">
              <div className="w-24 h-32 border-2 border-slate-800 rounded bg-white overflow-hidden shadow-sm flex flex-col items-center justify-center">
                {currentAluno?.foto_url ? (
                  <img
                    src={currentAluno.foto_url}
                    alt={currentAluno?.nome || 'Foto do Aluno'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-white border border-dashed border-slate-300 p-2">
                    <span className="text-sm font-black tracking-widest text-slate-800 uppercase">
                      FOTO
                    </span>
                    <span className="text-[8.5px] font-bold text-slate-400 uppercase mt-1">
                      3x4 cm
                    </span>
                  </div>
                )}
              </div>
              <span className="text-[7.5px] font-bold text-slate-600 uppercase tracking-wider mt-1.5">FOTO OFICIAL 3x4</span>
            </div>

            {/* Identificação do Aluno em Tabela Espaçada e Redimensionada */}
            <table className="w-full text-xs border-collapse">
              <tbody>
                <tr className="border-b border-slate-400">
                  <td colSpan={2} className="pb-2">
                    <span className="text-[8.5px] font-bold text-slate-500 uppercase block leading-none mb-1">Nome Completo</span>
                    <span className="text-sm font-black text-slate-900 uppercase leading-snug">
                      {currentAluno?.nome || (isManualRegistration ? '____________________________________________________________________' : 'NÃO INFORMADO')}
                    </span>
                  </td>
                </tr>
                <tr className="border-b border-slate-400">
                  <td className="py-2 w-1/2 pr-3">
                    <span className="text-[8.5px] font-bold text-slate-500 uppercase block leading-none mb-1">Nome de Guerra / Apelido</span>
                    <span className="font-bold text-slate-800 uppercase leading-snug text-xs">
                      {currentAluno?.nome_guerra || (isManualRegistration ? '______________________________' : '-')}
                    </span>
                  </td>
                  <td className="py-2 w-1/2">
                    <span className="text-[8.5px] font-bold text-slate-500 uppercase block leading-none mb-1">Posto / Graduação</span>
                    <span className="font-bold text-slate-800 uppercase leading-snug text-xs">
                      {currentAluno?.posto_graduacao || (isManualRegistration ? '______________________________' : '-')}
                    </span>
                  </td>
                </tr>
                <tr className="border-b border-slate-400">
                  <td className="py-2 pr-3">
                    <span className="text-[8.5px] font-bold text-slate-500 uppercase block leading-none mb-1">Categoria / Tipo</span>
                    <span className="font-bold text-slate-800 uppercase leading-snug text-xs">
                      {currentAluno?.tipo_aluno || (isManualRegistration ? 'Militar (   )   Civil (   )' : 'Militar')}
                    </span>
                  </td>
                  <td className="py-2">
                    <span className="text-[8.5px] font-bold text-slate-500 uppercase block leading-none mb-1">Organização Militar (OM)</span>
                    <span className="font-bold text-slate-800 uppercase leading-snug text-xs">
                      {currentAluno?.om || (isManualRegistration ? '______________________________' : '-')}
                    </span>
                  </td>
                </tr>
                <tr className="border-b border-slate-400">
                  <td colSpan={2} className="py-2">
                    <span className="text-[8.5px] font-bold text-slate-500 uppercase block leading-none mb-1">
                      {turmaInfo?.internacional ? 'Curso (Inscrição no Exterior) / Turma' : 'Curso de Matrícula'}
                    </span>
                    <span className="font-bold text-blue-900 uppercase leading-snug text-xs">
                      {(() => {
                        const cursoNome = (cursoInputText || turmaInfo?.curso?.nome || allCursos.find(c => c.id === currentAluno?.curso_id || c.id === selectedCursoId)?.nome || currentAluno?.curso_nome || currentAluno?.curso || '').trim();
                        const turmaNome = (turmaInputText || turmaInfo?.nome || allTurmas.find(t => t.id === currentAluno?.turma_id)?.nome || currentAluno?.turma_nome || currentAluno?.turma || currentAluno?.turma_manual || '').trim();

                        const isDuplicated = !turmaNome || 
                          cursoNome.toLowerCase() === turmaNome.toLowerCase() || 
                          cursoNome.toLowerCase().includes(turmaNome.toLowerCase()) || 
                          turmaNome.toLowerCase().includes(cursoNome.toLowerCase());

                        if (cursoNome && turmaNome && !isDuplicated) {
                          return (
                            <>
                              <span className="text-blue-900 font-extrabold">{cursoNome}</span>
                              <span className="text-slate-700 font-bold ml-1 font-mono">({turmaNome})</span>
                            </>
                          );
                        }
                        if (cursoNome) {
                          return <span className="text-blue-900 font-extrabold">{cursoNome}</span>;
                        }
                        if (turmaNome) {
                          return <span className="text-blue-900 font-extrabold">{turmaNome}</span>;
                        }
                        return <span className="text-slate-700">{isManualRegistration ? '____________________________________________________________' : 'Não informado'}</span>;
                      })()}
                      {turmaInfo?.localizacao && (
                        <span className="ml-2 text-slate-600 font-semibold text-[10px]">📍 {turmaInfo.localizacao}</span>
                      )}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td colSpan={2} className="pt-2">
                    <span className="text-[8.5px] font-bold text-slate-500 uppercase block leading-none mb-1">
                      Período de Realização do Curso / Missão
                    </span>
                    <span className="font-bold text-slate-800 uppercase leading-snug font-mono text-[11px]">
                      {currentAluno?.data_inicio_curso ? format(new Date(currentAluno.data_inicio_curso), 'dd/MM/yyyy') : (turmaInfo?.data_inicio ? format(new Date(turmaInfo.data_inicio), 'dd/MM/yyyy') : (isManualRegistration ? '___ / ___ / ______' : '-'))}
                      {' a '}
                      {currentAluno?.data_fim_curso ? format(new Date(currentAluno.data_fim_curso), 'dd/MM/yyyy') : (turmaInfo?.data_fim ? format(new Date(turmaInfo.data_fim), 'dd/MM/yyyy') : (isManualRegistration ? '___ / ___ / ______' : '-'))}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Seção 1: Dados Pessoais e Documentação Civil - Redimensionada e Ampliada */}
          <div className="print-avoid-break break-inside-avoid">
            <h3 
              style={{ backgroundColor: '#002776', color: '#ffffff', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
              className="text-[10.5px] font-black uppercase tracking-wider bg-[#002776] text-white px-3.5 py-1.5 rounded-t section-blue-bar !text-white !bg-[#002776]"
            >
              1. DADOS PESSOAIS E DOCUMENTAÇÃO CIVIL
            </h3>
            <table className="w-full border-collapse border border-slate-500 text-xs">
              <tbody>
                <tr className="border-b border-slate-400">
                  <td className="py-2.5 px-3 font-bold bg-slate-100 w-1/4 border-r border-slate-400 text-slate-700">Gênero:</td>
                  <td className="py-2.5 px-3 w-1/4 border-r border-slate-400 capitalize">{currentAluno?.genero || (isManualRegistration ? 'Masc (  )  Fem (  )' : '-')}</td>
                  <td className="py-2.5 px-3 font-bold bg-slate-100 w-1/4 border-r border-slate-400 text-slate-700">Data de Nascimento:</td>
                  <td className="py-2.5 px-3 w-1/4 font-mono">{currentAluno?.data_nascimento ? format(new Date(currentAluno.data_nascimento), 'dd/MM/yyyy') : (isManualRegistration ? '____ / ____ / ________' : '-')}</td>
                </tr>
                <tr className="border-b border-slate-400">
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">RG:</td>
                  <td className="py-2.5 px-3 font-mono border-r border-slate-400">{currentAluno?.rg || (isManualRegistration ? '________________________' : '-')}</td>
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">NIF (Identificação Fiscal):</td>
                  <td className="py-2.5 px-3 font-mono">{currentAluno?.nif || (isManualRegistration ? '________________________' : '-')}</td>
                </tr>
                <tr className="border-b border-slate-400">
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">Passaporte:</td>
                  <td className="py-2.5 px-3 font-mono border-r border-slate-400 font-bold text-slate-900">{currentAluno?.passaporte || (isManualRegistration ? '________________________' : '-')}</td>
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">Título de Eleitor:</td>
                  <td className="py-2.5 px-3 font-mono">{currentAluno?.titulo_eleitor || (isManualRegistration ? '________________________' : '-')}</td>
                </tr>
                <tr className="border-b border-slate-400">
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">Tipo Sanguíneo / Fator RH:</td>
                  <td className="py-2.5 px-3 font-mono border-r border-slate-400">{currentAluno?.tipo_sanguineo ? `${currentAluno.tipo_sanguineo}${currentAluno.fator_rh || ''}` : (isManualRegistration ? '[       ]  /  Fator: [  +  /  -  ]' : '-')}</td>
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">Altura / Peso:</td>
                  <td className="py-2.5 px-3 font-mono">
                    {currentAluno?.altura ? `${currentAluno.altura} m` : (isManualRegistration ? '_______ m' : '-')} / {currentAluno?.peso ? `${currentAluno.peso} kg` : (isManualRegistration ? '_______ kg' : '-')}
                  </td>
                </tr>
                <tr className="border-b border-slate-400">
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">Nome do Pai:</td>
                  <td className="py-2.5 px-3 uppercase border-r border-slate-400" colSpan={3}>{currentAluno?.nome_pai || (isManualRegistration ? '____________________________________________________________________' : '-')}</td>
                </tr>
                <tr className="border-b border-slate-400">
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">Nome da Mãe:</td>
                  <td className="py-2.5 px-3 uppercase border-r border-slate-400" colSpan={3}>{currentAluno?.nome_mae || (isManualRegistration ? '____________________________________________________________________' : '-')}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">Ano de Admissão:</td>
                  <td className="py-2.5 px-3 font-mono border-r border-slate-400">{currentAluno?.ano_admissao || (isManualRegistration ? '____________' : '-')}</td>
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">Função / Cargo:</td>
                  <td className="py-2.5 px-3 uppercase">{currentAluno?.funcao || (isManualRegistration ? '________________________________________' : '-')}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Seção 2: Contato e Comunicação - Redimensionada e Ampliada */}
          <div className="print-avoid-break break-inside-avoid">
            <h3 
              style={{ backgroundColor: '#002776', color: '#ffffff', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
              className="text-[10.5px] font-black uppercase tracking-wider bg-[#002776] text-white px-3.5 py-1.5 rounded-t section-blue-bar !text-white !bg-[#002776]"
            >
              2. CONTATO E COMUNICAÇÃO
            </h3>
            <table className="w-full border-collapse border border-slate-500 text-xs">
              <tbody>
                <tr className="border-b border-slate-400">
                  <td className="py-2.5 px-3 font-bold bg-slate-100 w-1/6 border-r border-slate-400 text-slate-700">E-mail:</td>
                  <td className="py-2.5 px-3 font-mono w-2/6 border-r border-slate-400">{currentAluno?.email || (isManualRegistration ? '________________________________________' : '-')}</td>
                  <td className="py-2.5 px-3 font-bold bg-slate-100 w-1/6 border-r border-slate-400 text-slate-700">Telefone:</td>
                  <td className="py-2.5 px-3 font-mono w-2/6">{currentAluno?.telefone || (isManualRegistration ? '(_____) ____________________' : '-')}</td>
                </tr>
                <tr className="border-b border-slate-400">
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">WhatsApp:</td>
                  <td className="py-2.5 px-3 font-mono border-r border-slate-400">{currentAluno?.whatsapp || (isManualRegistration ? '(_____) ____________________' : '-')}</td>
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">Código de Acesso:</td>
                  <td className="py-2.5 px-3 font-mono font-bold text-blue-900">{studentAccess?.access_code || (isManualRegistration ? '____________________' : '-')}</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 font-bold bg-slate-100 border-r border-slate-400 text-slate-700">Endereço Residencial:</td>
                  <td className="py-2.5 px-3 uppercase border-r border-slate-400 font-medium" colSpan={3}>
                    {currentAluno?.endereco || (isManualRegistration ? '____________________________________________________________________' : '-')}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          </div>

          {/* Bloco inferior ancorado no rodapé da folha A4 */}
          <div className="mt-auto pt-2 shrink-0">
          {/* Declaração de Veracidade e Responsabilidade */}
          <div className="mb-3 text-center print-avoid-break break-inside-avoid">
            <p className="text-[9.5px] font-medium text-slate-600 italic">
              Declaro sob as penas cabíveis que todas as informações acima prestadas são verdadeiras e exatas, assumindo total responsabilidade pelas mesmas.
            </p>
          </div>

          {/* Termo de Assinaturas - Espaçamento Amplo e Nobre */}
          <div className="pt-6 mt-4 grid grid-cols-2 gap-12 text-center text-xs print-avoid-break break-inside-avoid">
            <div>
              <div className="border-b-2 border-slate-800 w-4/5 mx-auto mb-2"></div>
              <p className="font-black text-slate-900 uppercase text-xs">
                {currentAluno?.nome || 'ASSINATURA DO ALUNO / CANDIDATO'}
              </p>
              <p className="text-[8.5px] font-bold text-slate-500 uppercase mt-0.5">Assinatura do Aluno / Candidato</p>
            </div>
            <div>
              <div className="border-b-2 border-slate-800 w-4/5 mx-auto mb-2"></div>
              <p className="font-black text-slate-900 uppercase text-xs">
                COORDENADOR DE CURSOS
              </p>
              <p className="text-[8.5px] font-bold text-slate-500 uppercase mt-0.5">Assinatura e Carimbo Oficial</p>
            </div>
          </div>

          {/* Datação e Localidade Oficial */}
          <div className="mt-5 text-center text-[10px] font-bold text-slate-800 font-mono print-avoid-break break-inside-avoid">
            São Tomé, _____ de ____________________ de 20____.
          </div>

          {/* Rodapé Oficial da Ficha */}
          <div className="border-t-2 border-slate-300 mt-5 pt-2 flex items-center justify-between text-[8px] font-bold text-slate-500 uppercase print-avoid-break break-inside-avoid">
            <span>MISSÃO DE ASSESSORIA NAVAL DO BRASIL EM SÃO TOMÉ E PRÍNCIPE</span>
            <span>{isManualRegistration ? 'USO INTERNO E CONTROLE • FICHA DE REGISTRO E CONTROLE ACADÊMICO' : 'FICHA DE REGISTRO E CONTROLE ACADÊMICO'}</span>
          </div>
          </div>
          </div>
        </div>,
        document.body
      )}
    </>

  );
}

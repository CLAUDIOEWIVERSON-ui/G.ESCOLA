import crypto from 'crypto';
import {
  RecadoRecord,
  SYSTEM_COMPLETION_SENDER_ID,
  SYSTEM_COMPLETION_SENDER_NAME,
  isMissingRecadosTableError,
  readStorageRecados,
  writeStorageRecados,
} from '@/lib/recadosStore';

const INACTIVE_STUDENT_STATUSES = new Set([
  'inativo',
  'transferido',
  'desligado',
  'trancado',
  'desistente',
  'cancelado',
]);

const COMPLETED_TURMA_STATUSES = new Set(['concluída', 'concluida', 'finalizada']);

export interface CompletionDispatchSummary {
  turmaId: string;
  dispatched: boolean;
  sentCount: number;
  updatedCount: number;
  totalRanked: number;
}

function parseNumericGrade(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function formatStudentGreeting(aluno: any): string {
  const rank = (aluno?.posto_graduacao || '').trim();
  const displayName = (aluno?.nome_guerra || aluno?.nome || 'Aluno').trim();
  return [rank, displayName].filter(Boolean).join(' ').trim();
}

function buildCompletionMessageContent(
  aluno: any,
  rank: number,
  cursoNome: string,
  turmaNome: string
): { titulo: string; mensagem: string } {
  const saudacao = formatStudentGreeting(aluno);
  const cursoLabel = cursoNome ? `curso ${cursoNome}` : 'curso';
  const turmaLabel = turmaNome ? ` (${turmaNome})` : '';

  if (rank === 1) {
    return {
      titulo: 'Conclusão do Curso — 1º Lugar na Turma!',
      mensagem: `Parabéns, ${saudacao}! Você concluiu a prova do último módulo do ${cursoLabel}${turmaLabel} e obteve o 1º lugar na turma! Parabenizamos você pela excelente conquista e pela conclusão do curso.`,
    };
  }

  return {
    titulo: 'Conclusão do Curso — Classificação na Turma',
    mensagem: `Parabéns pela conclusão do ${cursoLabel}${turmaLabel}, ${saudacao}! Após a realização da prova do último módulo, sua colocação na turma foi o ${rank}º lugar. Desejamos muito sucesso em sua trajetória!`,
  };
}

/**
 * Evaluates whether a class has completed the final module exam and, if ready,
 * dispatches personalized completion/placement messages to every completing student.
 * - 1st place receives congratulations for achieving 1st place and completing the course.
 * - All other students receive only their placement in the class and congratulations for course completion.
 */
export async function evaluateAndDispatchCourseCompletionMessages(
  db: any,
  turmaId: string
): Promise<CompletionDispatchSummary> {
  const emptyResult: CompletionDispatchSummary = {
    turmaId,
    dispatched: false,
    sentCount: 0,
    updatedCount: 0,
    totalRanked: 0,
  };

  if (!turmaId) return emptyResult;

  // 1. Fetch class and course module count
  const { data: turma, error: turmaErr } = await db
    .from('turmas')
    .select('id, nome, status, curso_id')
    .eq('id', turmaId)
    .maybeSingle();

  if (turmaErr || !turma) return emptyResult;

  let cursoNome = '';
  let qtdModulos = 4;
  if (turma.curso_id) {
    const { data: curso } = await db
      .from('cursos')
      .select('id, nome, qtd_modulos')
      .eq('id', turma.curso_id)
      .maybeSingle();
    if (curso) {
      cursoNome = (curso.nome || '').trim();
      if (curso.qtd_modulos) {
        qtdModulos = Math.min(Math.max(Number(curso.qtd_modulos), 1), 20);
      }
    }
  }

  // 2. Fetch enrolled students in this class
  const { data: alunosRaw, error: alunosErr } = await db
    .from('alunos')
    .select('id, nome, nome_guerra, posto_graduacao, status')
    .eq('turma_id', turmaId)
    .is('deleted_at', null);

  if (alunosErr || !alunosRaw || alunosRaw.length === 0) return emptyResult;

  const activeAlunos = alunosRaw.filter((a: any) => {
    const st = (a.status || 'ativo').toString().toLowerCase().trim();
    return !INACTIVE_STUDENT_STATUSES.has(st);
  });

  if (activeAlunos.length === 0) return emptyResult;

  // 3. Fetch all grade rows for this class
  const { data: notasRaw, error: notasErr } = await db
    .from('notas')
    .select('*')
    .eq('turma_id', turmaId);

  if (notasErr || !notasRaw || notasRaw.length === 0) return emptyResult;

  // 4. Compute last-module grade & overall average for each active student
  const turmaStatusLower = (turma.status || '').toString().toLowerCase().trim();
  const isTurmaMarkedCompleted = COMPLETED_TURMA_STATUSES.has(turmaStatusLower);

  const studentEvaluations = activeAlunos.map((aluno: any) => {
    const studentNotas = notasRaw.filter((n: any) => n.aluno_id === aluno.id);

    // Collect modular grades 1..qtdModulos across all student grade rows
    const moduleGrades: Array<number | null> = [];
    for (let m = 1; m <= qtdModulos; m++) {
      let foundVal: number | null = null;
      for (const row of studentNotas) {
        const candidate = parseNumericGrade(row[`nota${m}`] ?? row[`nota_u${m}`]);
        if (candidate !== null) {
          foundVal = foundVal === null ? candidate : Math.max(foundVal, candidate);
        }
      }
      // Single-module course fallback to nota_final if nota1 wasn't written directly
      if (foundVal === null && qtdModulos === 1 && m === 1) {
        for (const row of studentNotas) {
          const fallbackFinal = parseNumericGrade(row.nota_final);
          if (fallbackFinal !== null) {
            foundVal = fallbackFinal;
            break;
          }
        }
      }
      moduleGrades.push(foundVal);
    }

    const lastModuleGrade = moduleGrades[qtdModulos - 1] ?? null;
    const validScores = moduleGrades.filter((g): g is number => g !== null);

    let overallAvg: number | null = null;
    if (validScores.length > 0) {
      overallAvg =
        Math.round((validScores.reduce((sum, v) => sum + v, 0) / validScores.length) * 100) / 100;
    } else {
      for (const row of studentNotas) {
        const explicitFinal = parseNumericGrade(row.nota_final);
        if (explicitFinal !== null) {
          overallAvg = Math.round(explicitFinal * 100) / 100;
          break;
        }
      }
    }

    return {
      aluno,
      lastModuleGrade,
      hasCompletedLastModule: lastModuleGrade !== null,
      overallAvg,
    };
  });

  const completedStudents = studentEvaluations.filter(
    (s: any) => s.hasCompletedLastModule && s.overallAvg !== null
  );

  if (completedStudents.length === 0) return emptyResult;

  // Require all active students to have completed the last module exam unless the class itself is already concluded
  const allActiveCompleted = completedStudents.length === activeAlunos.length;
  if (!allActiveCompleted && !isTurmaMarkedCompleted) {
    return emptyResult;
  }

  // 5. Sort descending by overall average, alphabetical tiebreaker
  completedStudents.sort((a: any, b: any) => {
    if ((b.overallAvg as number) !== (a.overallAvg as number)) {
      return (b.overallAvg as number) - (a.overallAvg as number);
    }
    return (a.aluno.nome || '').localeCompare(b.aluno.nome || '', 'pt-BR');
  });

  // Standard competition ranking (1, 1, 3... on exact ties; 1, 2, 3... when distinct)
  let currentRank = 1;
  const rankedStudents = completedStudents.map((entry: any, idx: number) => {
    if (idx > 0 && entry.overallAvg !== completedStudents[idx - 1].overallAvg) {
      currentRank = idx + 1;
    }
    const { titulo, mensagem } = buildCompletionMessageContent(
      entry.aluno,
      currentRank,
      cursoNome,
      turma.nome || ''
    );
    return {
      alunoId: entry.aluno.id as string,
      rank: currentRank,
      titulo,
      mensagem,
    };
  });

  // 6. Idempotent persistence in recados_alunos (with Storage bucket fallback)
  let existingRows: RecadoRecord[] = [];
  let useStorageFallback = false;

  const { data: tableExisting, error: fetchErr } = await db
    .from('recados_alunos')
    .select('*')
    .eq('turma_id', turmaId)
    .eq('sender_id', SYSTEM_COMPLETION_SENDER_ID);

  if (fetchErr && isMissingRecadosTableError(fetchErr)) {
    useStorageFallback = true;
    const allStorage = await readStorageRecados();
    existingRows = allStorage.filter(
      (r) => r.turma_id === turmaId && r.sender_id === SYSTEM_COMPLETION_SENDER_ID
    );
  } else if (fetchErr) {
    throw fetchErr;
  } else {
    existingRows = (tableExisting || []) as RecadoRecord[];
  }

  const existingByAlunoId = new Map<string, RecadoRecord>();
  for (const row of existingRows) {
    if (!existingByAlunoId.has(row.aluno_id)) {
      existingByAlunoId.set(row.aluno_id, row);
    }
  }

  const nowIso = new Date().toISOString();
  let sentCount = 0;
  let updatedCount = 0;

  if (useStorageFallback) {
    const allStorage = await readStorageRecados();
    let changed = false;

    for (const item of rankedStudents) {
      const existing = existingByAlunoId.get(item.alunoId);
      if (!existing) {
        allStorage.unshift({
          id: crypto.randomUUID(),
          turma_id: turmaId,
          aluno_id: item.alunoId,
          sender_id: SYSTEM_COMPLETION_SENDER_ID,
          sender_name: SYSTEM_COMPLETION_SENDER_NAME,
          titulo: item.titulo,
          mensagem: item.mensagem,
          lido: false,
          lido_em: null,
          created_at: nowIso,
        });
        sentCount++;
        changed = true;
      } else if (existing.titulo !== item.titulo || existing.mensagem !== item.mensagem) {
        const idx = allStorage.findIndex((r) => r.id === existing.id);
        if (idx !== -1) {
          allStorage[idx] = {
            ...allStorage[idx],
            titulo: item.titulo,
            mensagem: item.mensagem,
            lido: false,
            lido_em: null,
            created_at: nowIso,
          };
          updatedCount++;
          changed = true;
        }
      }
    }

    if (changed) {
      await writeStorageRecados(allStorage);
    }
  } else {
    const toInsert: RecadoRecord[] = [];

    for (const item of rankedStudents) {
      const existing = existingByAlunoId.get(item.alunoId);
      if (!existing) {
        toInsert.push({
          id: crypto.randomUUID(),
          turma_id: turmaId,
          aluno_id: item.alunoId,
          sender_id: SYSTEM_COMPLETION_SENDER_ID,
          sender_name: SYSTEM_COMPLETION_SENDER_NAME,
          titulo: item.titulo,
          mensagem: item.mensagem,
          lido: false,
          lido_em: null,
          created_at: nowIso,
        });
      } else if (existing.titulo !== item.titulo || existing.mensagem !== item.mensagem) {
        const { error: updErr } = await db
          .from('recados_alunos')
          .update({
            titulo: item.titulo,
            mensagem: item.mensagem,
            lido: false,
            lido_em: null,
            created_at: nowIso,
          })
          .eq('id', existing.id);
        if (!updErr) {
          updatedCount++;
        }
      }
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await db.from('recados_alunos').insert(toInsert);
      if (insErr) {
        throw insErr;
      }
      sentCount = toInsert.length;
    }
  }

  return {
    turmaId,
    dispatched: sentCount > 0 || updatedCount > 0,
    sentCount,
    updatedCount,
    totalRanked: rankedStudents.length,
  };
}

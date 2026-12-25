const normalizeText = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const isTruthyFlag = (value: unknown): boolean => {
  if (value === true || value === 1) return true;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'sim';
  }
  return false;
};

const getLinkedCurso = (turma: any, linkedCurso?: any) => {
  if (linkedCurso) return linkedCurso;
  if (!turma?.curso) return null;
  return Array.isArray(turma.curso) ? turma.curso[0] || null : turma.curso;
};

const matchesAllowedCategoriaLabel = (rawCat: unknown): boolean => {
  const cat = normalizeText(rawCat);
  return (
    cat === 'expedito' ||
    cat === 'expeditos' ||
    cat === 'carreira' ||
    cat === 'carreiras' ||
    cat === 'especial' ||
    cat === 'especiais' ||
    cat === 'exterior' ||
    cat === 'internacional'
  );
};

const isExcludedCategoriaLabel = (rawCat: unknown): boolean => {
  const cat = normalizeText(rawCat);
  return cat === 'ead' || cat.includes('distancia');
};

/**
 * Retorna true apenas para turmas em vigor (ativas):
 * exclui excluídas, arquivadas, concluídas, finalizadas, encerradas,
 * canceladas, pré-inscritas e inativas.
 */
export const isTurmaEmVigor = (turma: any): boolean => {
  if (!turma) return false;
  if (turma.deleted_at) return false;
  if (isTruthyFlag(turma.arquivada)) return false;

  const status = normalizeText(turma.status);
  if (
    status &&
    (status.includes('arquiv') ||
      status.includes('conclu') ||
      status.includes('finaliz') ||
      status.includes('encerr') ||
      status.includes('cancel') ||
      status.includes('pre-inscrit') ||
      status.includes('pre inscrit') ||
      status.includes('inativ'))
  ) {
    return false;
  }

  if (turma.ativa === false && !status) {
    return false;
  }

  return true;
};

/**
 * Retorna true apenas se a turma pertencer a uma das 4 categorias permitidas:
 * Expedito, Carreira, Especial ou Exterior (internacional).
 */
export const isAllowedTurmaCategoria = (turma: any, linkedCurso?: any): boolean => {
  if (!turma) return false;
  const curso = getLinkedCurso(turma, linkedCurso);

  // Turmas/cursos do Exterior (internacionais) são permitidos
  if (isTruthyFlag(turma.internacional) || isTruthyFlag(curso?.internacional)) {
    return true;
  }

  const tCat = normalizeText(turma.categoria);
  const cCat = normalizeText(curso?.categoria);

  // Excluir explicitamente EaD / educação a distância
  if (isExcludedCategoriaLabel(tCat)) return false;
  if (isExcludedCategoriaLabel(cCat) && (!tCat || tCat === 'expedito' || tCat === 'expeditos')) {
    return false;
  }

  if (tCat) {
    return matchesAllowedCategoriaLabel(tCat);
  }

  if (cCat) {
    return matchesAllowedCategoriaLabel(cCat);
  }

  // Turmas legadas sem categoria explícita assumem 'expedito' por padrão no sistema
  return true;
};

/**
 * Retorna true se a turma ou o curso vinculado for do Exterior (internacional).
 */
export const isTurmaExterior = (turma: any, linkedCurso?: any): boolean => {
  if (!turma) return false;
  const curso = getLinkedCurso(turma, linkedCurso);
  if (isTruthyFlag(turma.internacional) || isTruthyFlag(curso?.internacional)) {
    return true;
  }
  const tCat = normalizeText(turma.categoria);
  const cCat = normalizeText(curso?.categoria);
  return (
    tCat === 'exterior' ||
    tCat === 'internacional' ||
    cCat === 'exterior' ||
    cCat === 'internacional'
  );
};

/**
 * Critério unificado para filtros e seletores:
 * turma em vigor AND pertencente a Expedito, Carreira, Especial ou Exterior.
 */
export const isTurmaEmVigorPermitida = (turma: any, linkedCurso?: any): boolean => {
  return isTurmaEmVigor(turma) && isAllowedTurmaCategoria(turma, linkedCurso);
};

/**
 * Retorna true se o curso pertencer a Expedito, Carreira, Especial ou Exterior.
 */
export const isAllowedCursoCategoria = (curso: any): boolean => {
  if (!curso) return false;
  if (curso.deleted_at) return false;
  if (isTruthyFlag(curso.internacional)) return true;

  const cCat = normalizeText(curso.categoria);
  if (isExcludedCategoriaLabel(cCat)) return false;
  if (!cCat) return false;

  return matchesAllowedCategoriaLabel(cCat);
};

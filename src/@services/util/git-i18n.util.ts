export interface GitProgressSample {
  translatedLine: string;
  percent: number | null;
  phaseKey: string;
  hasPercent: boolean;
}

const STAGE_TRANSLATIONS: Record<string, string> = {
  cloning: 'Clonando',
  clone: 'Clonando',
  'clone-app': 'Clonando',
  pulling: 'Actualizando',
  pull: 'Actualizando',
  'pull-app': 'Actualizando',
  merging: 'Fusionando',
  merge: 'Fusionando',
  'merge-app': 'Fusionando',
  pushing: 'Publicando',
  push: 'Publicando',
  fetching: 'Descargando',
  fetch: 'Descargando',
  checkout: 'Cambiando rama',
  symlinking: 'Enlazando',
  symlink: 'Enlazando',
  linking: 'Enlazando',
  connecting: 'Conectando',
  init: 'Iniciando',
  starting: 'Iniciando',
  preparing: 'Preparando',
  syncing: 'Sincronizando',
  running: 'En ejecución',
  done: 'Completado',
  finished: 'Finalizado',
  completed: 'Completado',
  success: 'Completado',
  error: 'Error',
  failed: 'Error',
  conflict: 'Conflicto',
  git: 'Git',
};

const ACTION_TRANSLATIONS: Record<string, string> = {
  'clone-app': 'clonación',
  'pull-app': 'actualización',
  'merge-app': 'fusión',
  clone: 'clonación',
  pull: 'actualización',
  merge: 'fusión',
};

const LINE_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bCloning into\b/gi, 'Clonando en'],
  [/^\s*remote:\s*/i, 'Remoto: '],
  [/\bEnumerating objects:/gi, 'Enumerando objetos:'],
  [/\bCounting objects:/gi, 'Contando objetos:'],
  [/\bCompressing objects:/gi, 'Comprimiendo objetos:'],
  [/\bReceiving objects:/gi, 'Recibiendo objetos:'],
  [/\bResolving deltas:/gi, 'Resolviendo diferencias:'],
  [/\bUpdating files:/gi, 'Actualizando archivos:'],
  [/\bFiltering content:/gi, 'Filtrando contenido:'],
  [/\bChecking out files:/gi, 'Extrayendo archivos:'],
  [/\bWriting objects:/gi, 'Escribiendo objetos:'],
  [/\bAlready up[- ]to[- ]date\.?/gi, 'El repositorio ya está actualizado.'],
  [/\bEverything up[- ]to[- ]date\b/gi, 'Todo está actualizado'],
  [/\bFast-forward\b/gi, 'Avance rápido'],
  [/\bSwitched to a new branch\b/gi, 'Cambiado a la nueva rama'],
  [/\bSwitched to branch\b/gi, 'Cambiado a la rama'],
  [/\bAlready on\b/gi, 'Ya se encuentra en la rama'],
  [/\bYour branch is up to date with\b/gi, 'Tu rama está actualizada con'],
  [/\bYour branch is behind\b/gi, 'Tu rama está retrasada respecto a'],
  [/\bYour branch is ahead of\b/gi, 'Tu rama está adelantada respecto a'],
  [/\bMerge made by the\b/gi, 'Fusión completada mediante'],
  [/\bMerge made by\b/gi, 'Fusión completada mediante'],
  [/\bAutomatic merge failed\b/gi, 'La fusión automática falló'],
  [/\bCONFLICT\b/g, 'CONFLICTO'],
  [/\bAuthentication failed\b/gi, 'Error de autenticación'],
  [/\bRepository not found\b/gi, 'Repositorio no encontrado'],
  [/\bCould not resolve host\b/gi, 'No se pudo resolver el servidor'],
  [/\bPermission denied\b/gi, 'Permiso denegado'],
  [/\bUpdating\s+([0-9a-f]+\.\.[0-9a-f]+)/gi, 'Actualizando $1'],
  [/^\s*From\s+/i, 'Desde '],
  [/\bpack-reused\b/gi, 'empaquetados reutilizados'],
  [/\breused\b/gi, 'reutilizados'],
  [/\bdelta\b/gi, 'diferencias'],
  [/,\s*done\.?\s*$/i, ', completado.'],
  [/\s+done\.?\s*$/i, ' completado.'],
  [/^\s*fatal:\s*/i, 'Error: '],
  [/^\s*error:\s*/i, 'Error: '],
  [/^\s*warning:\s*/i, 'Aviso: '],
  [/\bHEAD is now at\b/gi, 'La cabecera ahora está en'],
  [/\bnew branch\b/gi, 'nueva rama'],
  [/\bbranch\b/gi, 'rama'],
  [/\bfiles? changed\b/gi, 'archivo(s) modificado(s)'],
  [/\binsertions?\(\+\)/gi, 'inserciones (+)'],
  [/\bdeletions?\(-\)/gi, 'eliminaciones (-)'],
];

export function traducirEtapaGit(stage?: string): string {
  const key = String(stage || '').toLowerCase().trim();
  if (!key) return 'En proceso';
  return STAGE_TRANSLATIONS[key] || 'En proceso';
}

export function traducirAccionGit(accion?: string): string {
  const key = String(accion || '').toLowerCase().trim();
  return ACTION_TRANSLATIONS[key] || 'operación Git';
}

export function traducirLineaGit(rawLine?: string): string {
  let text = String(rawLine || '').trim();
  if (!text) return '';

  for (const [pattern, replacement] of LINE_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }
  return text.replace(/\s{2,}/g, ' ').trim();
}

export function analizarProgresoGit(rawLine?: string): GitProgressSample {
  const translatedLine = traducirLineaGit(rawLine);
  const pctMatch = translatedLine.match(/(\d{1,3})\s*%/);
  const percent = pctMatch ? Math.min(100, Math.max(0, Number(pctMatch[1]))) : null;

  let phaseKey = '';
  if (percent !== null) {
    const colonIdx = translatedLine.indexOf(':');
    phaseKey =
      colonIdx > 0
        ? translatedLine.slice(0, colonIdx).toLowerCase().trim()
        : 'progreso';
  }

  return {
    translatedLine,
    percent,
    phaseKey,
    hasPercent: percent !== null,
  };
}

/** Fuso horário IANA usado para os horários locais de Brasília. */
export const TIME_ZONE = 'America/Sao_Paulo' as const;

/** Texto no formato estrito aceito por um campo `datetime-local`. */
export type BrasiliaLocalDateTime = string;

/** Instante ISO 8601 com `Z` ou deslocamento explícito. */
export type IsoTimestamp = string;

interface DateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const LOCAL_INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const ISO_INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;

const BRASILIA_PARTS_FORMATTER = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function utcEpochFromParts(parts: DateTimeParts): number {
  // setUTCFullYear evita a regra especial de Date.UTC para os anos 0 a 99.
  const date = new Date(0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  date.setUTCHours(parts.hour, parts.minute, parts.second, 0);
  return date.getTime();
}

function parseLocalDateTime(value: string): DateTimeParts | null {
  const match = LOCAL_INPUT_PATTERN.exec(value);
  if (!match) return null;

  const parts: DateTimeParts = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: 0,
  };

  if (
    parts.year < 1 || parts.month < 1 || parts.month > 12 ||
    parts.day < 1 || parts.day > 31 || parts.hour > 23 || parts.minute > 59
  ) return null;

  const epoch = utcEpochFromParts(parts);
  const check = new Date(epoch);
  if (
    check.getUTCFullYear() !== parts.year || check.getUTCMonth() + 1 !== parts.month ||
    check.getUTCDate() !== parts.day || check.getUTCHours() !== parts.hour ||
    check.getUTCMinutes() !== parts.minute
  ) return null;

  return parts;
}

function partsAtInstant(epochMs: number): DateTimeParts {
  const values: Record<string, number> = {};
  for (const part of BRASILIA_PARTS_FORMATTER.formatToParts(new Date(epochMs))) {
    if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  // `hourCycle: 'h23'` should produce 00–23; normalize defensively if an
  // Intl implementation nevertheless emits 24 for midnight.
  const hour = values.hour === 24 ? 0 : values.hour;
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour,
    minute: values.minute,
    second: values.second,
  };
}

function sameLocalMinute(a: DateTimeParts, b: DateTimeParts): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day &&
    a.hour === b.hour && a.minute === b.minute;
}

function offsetAt(epochMs: number): number {
  const local = partsAtInstant(epochMs);
  const localAsUtc = utcEpochFromParts(local);
  return localAsUtc - epochMs;
}

/**
 * Verifica se uma entrada corresponde estritamente a `YYYY-MM-DDTHH:mm` e
 * representa uma data/hora civil válida (sem presumir o fuso do servidor).
 */
export function isValidBrasiliaLocalDateTime(value: unknown): value is BrasiliaLocalDateTime {
  if (typeof value !== 'string') return false;
  const parts = parseLocalDateTime(value);
  if (!parts) return false;

  try {
    // Além da sintaxe e do calendário, exige exatamente um instante que faça
    // roundtrip para o mesmo horário de parede em São Paulo.
    return brasiliaLocalDateTimeToIso(value) !== null;
  } catch {
    return false;
  }
}

/**
 * Converte `YYYY-MM-DDTHH:mm` de Brasília para ISO UTC (`...Z`). Retorna null
 * para sintaxe/calendário inválidos, horários inexistentes ou ambíguos.
 */
export function brasiliaLocalDateTimeToIso(value: string): IsoTimestamp | null {
  const target = parseLocalDateTime(value);
  if (!target) return null;

  const naiveUtc = utcEpochFromParts(target);
  const offsets = new Set<number>();
  // A coleta de offsets em uma janela ampla cobre os dois lados de transições
  // de horário de verão sem recorrer ao timezone configurado no processo.
  for (let hours = -48; hours <= 48; hours += 3) {
    offsets.add(offsetAt(naiveUtc + hours * 60 * 60 * 1000));
  }

  const candidates = new Set<number>();
  for (const offset of offsets) {
    const candidate = naiveUtc - offset;
    if (sameLocalMinute(partsAtInstant(candidate), target)) candidates.add(candidate);
  }

  // Nenhum candidato significa horário inexistente; mais de um significa
  // horário repetido/ambíguo. Ambos são rejeitados deliberadamente.
  if (candidates.size !== 1) return null;
  return new Date([...candidates][0]).toISOString();
}

function parseIsoInstant(value: string): number | null {
  if (!ISO_INSTANT_PATTERN.test(value)) return null;
  const epoch = Date.parse(value);
  return Number.isFinite(epoch) ? epoch : null;
}

/** Converte um instante ISO para `YYYY-MM-DDTHH:mm` no fuso de Brasília. */
export function isoToBrasiliaLocalDateTime(value: string): BrasiliaLocalDateTime | null {
  const epoch = parseIsoInstant(value);
  if (epoch === null) return null;
  const p = partsAtInstant(epoch);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}T${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/**
 * Retorna true somente quando `now` é estritamente posterior ao corte das
 * vendas. No instante exato do corte, as vendas ainda estão abertas.
 * Lança `RangeError` se qualquer argumento não for um instante ISO válido.
 */
export function areSalesClosed(now: IsoTimestamp, salesCutoffAt: IsoTimestamp): boolean {
  const nowEpoch = parseIsoInstant(now);
  const cutoffEpoch = parseIsoInstant(salesCutoffAt);
  if (nowEpoch === null) throw new RangeError('now deve ser um timestamp ISO válido.');
  if (cutoffEpoch === null) throw new RangeError('salesCutoffAt deve ser um timestamp ISO válido.');
  return nowEpoch > cutoffEpoch;
}

/** Formata um instante ISO para exibição em português do Brasil e fuso de Brasília. */
export function formatBrasiliaDateTime(
  value: IsoTimestamp,
  options: Intl.DateTimeFormatOptions = {},
): string {
  const epoch = parseIsoInstant(value);
  if (epoch === null) throw new RangeError('value deve ser um timestamp ISO válido.');

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...options,
    timeZone: TIME_ZONE,
  }).format(new Date(Number.isFinite(epoch) ? epoch : 0));
}

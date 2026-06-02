export type ScaleClass = "XS" | "S" | "M" | "L" | "XL";

export const SCALE_LABELS: Record<ScaleClass, string> = {
  XS: "XS — нулевой или незаметный эффект",
  S: "S — небольшой эффект",
  M: "M — заметный эффект",
  L: "L — сильный эффект",
  XL: "XL — очень сильный эффект / редкий большой выигрыш",
};

/** Вес каждого критерия (0–2 × вес, max 50) */
export const CRITERIA_WEIGHTS: Record<string, number> = {
  "Прямая связь с ARPU/выручкой": 5,
  "Близость к оплате": 5,
  "Ожидаемое влияние на conversion": 4,
  "Retention/LTV": 3,
  "Core-воронка": 4,
  "Охват релевантной аудитории": 3,
  "Частота касаний": 2,
  "Персонализация/триггерность/соревновательность": 2,
  Энэйблерность: 4,
  "Потенциал масштаба/тиражируемость": 2,
  "Стратегическая важность": 2,
  "Новизна поверхности": 1,
  "Денежная поверхность родителя": 3,
};

/** Распарсенный критерий из descClass.value */
export interface ParsedCriterion {
  name: string;
  score: number; // 0–2 (new format) or 0–5 (legacy format)
  weight: number; // multiplier
  weightedScore: number; // score × weight
  justification: string;
  maxScore?: number; // 2 for new format, 5 for legacy format
}

/** Распарсенный штраф */
export interface ParsedPenalty {
  value: number; // 0 to -8
  justification: string;
}

/** Распарсенные правила-исключения */
export interface ParsedExceptionRules {
  applied: string;
}

/** Распарсенная строка ARPU */
export interface ParsedArpu {
  range: string;
  justification: string;
}

/** Итоговая строка оценки */
export interface ParsedTotal {
  points: number;
  scaleClass: ScaleClass;
}

/** Результат парсинга descClass.value */
export interface ParsedDescription {
  normalization: string;
  criteria: ParsedCriterion[];
  penalty: ParsedPenalty | null;
  total: ParsedTotal | null;
  exceptionRules: ParsedExceptionRules | null;
  arpuAllUsers: ParsedArpu | null;
  arpuAppUsers: ParsedArpu | null;
  rawRemaining: string;
}

export interface UsedTestInfo {
  ab_test_id: number;
  name: string;
  description: string;
}

export interface ResearchResult {
  class: { title: string; value: ScaleClass };
  percentClass: { title: string; value: number };
  descClass: { title: string; value: string };
  metrics: string[];
  usedTests: UsedTestInfo[];
  arpuAllUsers: { title: string; value: string };
  arpuAppUsers: { title: string; value: string };
}

/** Ответ оркестратора — документ отклонён */
export interface RejectionResult {
  accepted: false;
  reason: string;
}

/** Ответ оркестратора — успех */
export interface SuccessResult {
  accepted: true;
  data: ResearchResult;
}

export type OrchestratorResponse = RejectionResult | SuccessResult;

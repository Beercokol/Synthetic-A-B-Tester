export type ScaleClass = "XS" | "S" | "M" | "L" | "XL";

export const SCALE_LABELS: Record<ScaleClass, string> = {
  XS: "XS — нулевой или незаметный эффект",
  S: "S — небольшой эффект",
  M: "M — заметный эффект",
  L: "L — сильный эффект",
  XL: "XL — очень сильный эффект / редкий большой выигрыш",
};

/** Вес каждого критерия (1–5) */
export const CRITERIA_WEIGHTS: Record<string, number> = {
  "Влияние на конверсию": 5,
  "Охват аудитории": 4,
  "Длительность эффекта": 3,
  Вовлеченность: 3,
  "Влияние на LTV": 4,
  "Сложность реализации": 2,
  "Влияние на UX": 3,
  "Гибкость и масштабируемость": 3,
  "Влияние на репутацию продукта": 2,
  "Время жизни фичи": 2,
  "Влияние на рост": 3,
  "Влияние на удержание": 3,
  "Влияние на вовлеченность": 3,
  "Влияние на доход": 5,
  "Влияние на лояльность": 2,
};

/** Распарсенный критерий из descClass.value */
export interface ParsedCriterion {
  name: string;
  score: number; // 1–5
  weight: number; // 1–5
  justification: string;
}

/** Итоговая строка оценки */
export interface ParsedTotal {
  points: number;
  scaleClass: ScaleClass;
}

/** Результат парсинга descClass.value */
export interface ParsedDescription {
  criteria: ParsedCriterion[];
  total: ParsedTotal | null;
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

export type ScaleClass = "XS" | "S" | "M" | "L" | "XL";

export const SCALE_LABELS: Record<ScaleClass, string> = {
  XS: "XS — скорее нулевой или незаметный эффект",
  S: "S — небольшой эффект",
  M: "M — заметный эффект",
  L: "L — сильный эффект",
  XL: "XL — очень сильный эффект / редкий большой выигрыш",
};

export interface MetricOption {
  id: string;
  label: string;
}

export interface ResearchResult {
  class: { title: string; value: ScaleClass };
  percentClass: { title: string; value: number };
  descClass: { title: string; value: string };
  metrics: string[];
}

export interface ResearchRequest {
  query: string;
  metrics: string[];
}

/** Ответ оркестратора, когда документ не прошёл классификацию */
export interface RejectionResult {
  accepted: false;
  reason: string;
}

/** Успешный результат пайплайна */
export interface SuccessResult {
  accepted: true;
  data: ResearchResult;
}

export type OrchestratorResponse = RejectionResult | SuccessResult;

/** Элемент базы тестов */
export interface TestKnowledgeEntry {
  id: string;
  title: string;
  description: string;
  tags: string[];
  confluenceUrl?: string;
}

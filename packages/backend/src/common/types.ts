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

/** Элемент базы тестов — структура из tests-kb.json */
export interface TestKnowledgeEntry {
  ab_test_id: number;
  name: string;
  start_date: string;
  end_date: string;
  description: string;
  conclusion: string | null;
  result_label: string | null;
  metrics_values: Record<string, number | null>;
  metrics_p_values: Record<string, number | null>;
}

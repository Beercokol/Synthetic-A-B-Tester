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

/** === SSE-события для стриминга прогресса пайплайна === */

export type PipelineStageId =
  | "fetch_page"
  | "classify"
  | "search_similar"
  | "gather_context"
  | "synthesize";

/** SSE-событие: стадия начата */
export interface StageStartedEvent {
  type: "stage_started";
  stage: PipelineStageId;
}

/** SSE-событие: стадия завершена */
export interface StageCompletedEvent {
  type: "stage_completed";
  stage: PipelineStageId;
  detail?: string;
}

/** SSE-событие: документ отклонён */
export interface RejectedEvent {
  type: "rejected";
  reason: string;
}

/** SSE-событие: финальный результат */
export interface ResultEvent {
  type: "result";
  data: ResearchResult;
}

/** SSE-событие: ошибка */
export interface ErrorEvent {
  type: "error";
  message: string;
}

export type ResearchSSEEvent =
  | StageStartedEvent
  | StageCompletedEvent
  | RejectedEvent
  | ResultEvent
  | ErrorEvent;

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

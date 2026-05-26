export type ScaleClass = "XS" | "S" | "M" | "L" | "XL";

export const SCALE_LABELS: Record<ScaleClass, string> = {
  XS: "XS — скорее нулевой или незаметный эффект",
  S: "S — небольшой эффект",
  M: "M — заметный эффект",
  L: "L — сильный эффект",
  XL: "XL — очень сильный эффект / редкий большой выигрыш",
};

export interface ResearchResult {
  class: { title: string; value: ScaleClass };
  percentClass: { title: string; value: number };
  descClass: { title: string; value: string };
  metrics: string[];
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

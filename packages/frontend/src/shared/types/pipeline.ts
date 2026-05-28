/** События, которые сервер отправляет клиенту через SSE */

export type PipelineStageId =
  | "fetch_page"
  | "classify"
  | "search_similar"
  | "gather_context"
  | "synthesize";

export interface PipelineStageInfo {
  id: PipelineStageId;
  label: string;
  description: string;
}

/** Все стадии пайплайна в порядке выполнения */
export const PIPELINE_STAGES: PipelineStageInfo[] = [
  {
    id: "fetch_page",
    label: "Загрузка страницы",
    description: "Получаем текст страницы из Confluence",
  },
  {
    id: "classify",
    label: "Классификация документа",
    description: "Определяем тип документа через LLM",
  },
  {
    id: "search_similar",
    label: "Поиск похожих тестов",
    description: "Векторный семантический поиск в базе знаний",
  },
  {
    id: "gather_context",
    label: "Сбор контекста",
    description: "Собираем дополнительный контекст из Confluence",
  },
  {
    id: "synthesize",
    label: "Синтез результата",
    description: "Генерируем результат исследования через LLM",
  },
];

/** SSE-событие: стадия начата */
export interface StageStartedEvent {
  type: "stage_started";
  stage: PipelineStageId;
}

/** SSE-событие: стадия завершена */
export interface StageCompletedEvent {
  type: "stage_completed";
  stage: PipelineStageId;
  /** Опциональная деталь (например, количество найденных тестов) */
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
  data: import("./research").ResearchResult;
}

/** Код категории ошибки — определяет тип проблемы */
export type ErrorCode =
  | "TIMEOUT"
  | "NETWORK"
  | "LLM_VALIDATION"
  | "LLM_EMPTY"
  | "LLM_API"
  | "CONFLUENCE"
  | "VECTOR_DB"
  | "UNKNOWN";

/** SSE-событие: ошибка */
export interface ErrorEvent {
  type: "error";
  message: string;
  /** Стадия пайплайна, на которой произошла ошибка */
  stage?: PipelineStageId;
  /** Код категории ошибки */
  code?: ErrorCode;
  /** Технические детали */
  details?: string;
}

export type ResearchSSEEvent =
  | StageStartedEvent
  | StageCompletedEvent
  | RejectedEvent
  | ResultEvent
  | ErrorEvent;

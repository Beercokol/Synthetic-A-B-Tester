import { useState, useCallback, useRef } from "react";
import type {
  PipelineStageId,
  ResearchSSEEvent,
  ResearchResult,
  ErrorCode,
} from "@/shared/types";
import { PIPELINE_STAGES } from "@/shared/types";

export type StageStatus = "pending" | "active" | "completed" | "failed";

export interface PipelineErrorInfo {
  message: string;
  stage?: PipelineStageId;
  code?: ErrorCode;
  details?: string;
}

export interface PipelineState {
  stages: Record<PipelineStageId, StageStatus>;
  stageDetails: Partial<Record<PipelineStageId, string>>;
  currentStage: PipelineStageId | null;
  progress: number;
  streaming: boolean;
  result: ResearchResult | null;
  rejectionReason: string | null;
  error: PipelineErrorInfo | null;
}

const initialStages = (): Record<PipelineStageId, StageStatus> => {
  const entries = PIPELINE_STAGES.map((s) => [s.id, "pending" as StageStatus]);
  return Object.fromEntries(entries) as Record<PipelineStageId, StageStatus>;
};

const INITIAL_STATE: PipelineState = {
  stages: initialStages(),
  stageDetails: {},
  currentStage: null,
  progress: 0,
  streaming: false,
  result: null,
  rejectionReason: null,
  error: null,
};

export function useResearchStream() {
  const [state, setState] = useState<PipelineState>(INITIAL_STATE);
  const abortRef = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setState(INITIAL_STATE);
  }, []);

  const start = useCallback(
    (confluenceUrl: string, metrics?: string[], additionalInfo?: string) => {
      reset();

      abortRef.current = new AbortController();
      const { signal } = abortRef.current;

      setState((prev) => ({ ...prev, streaming: true }));

      fetch("/api/research/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          confluenceUrl,
          metrics: metrics && metrics.length > 0 ? metrics : undefined,
          additionalInfo: additionalInfo || undefined,
        }),
        signal,
      })
        .then(async (res) => {
          if (!res.ok) {
            const body = await res.json().catch(() => null);
            const msg =
              body?.message ?? `HTTP ${res.status}: ${res.statusText}`;
            setState((prev) => ({
              ...prev,
              streaming: false,
              error: {
                message: msg,
                code: res.status >= 500 ? "NETWORK" : "UNKNOWN",
                details: `HTTP ${res.status} ${res.statusText}${body?.message ? ` — ${body.message}` : ""}`,
              },
            }));
            return;
          }

          const reader = res.body?.getReader();
          if (!reader) {
            setState((prev) => ({
              ...prev,
              streaming: false,
              error: {
                message: "Сервер не вернул тело ответа",
                code: "NETWORK",
              },
            }));
            return;
          }

          const decoder = new TextDecoder();
          let buffer = "";

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";

            for (const line of lines) {
              if (line.startsWith("data: ")) {
                const jsonStr = line.slice(6).trim();
                if (!jsonStr || jsonStr === "[DONE]") continue;

                try {
                  const event: ResearchSSEEvent = JSON.parse(jsonStr);
                  setState((prev) => applyEvent(prev, event));
                } catch {
                  // skip invalid JSON
                }
              }
            }
          }

          // Process remaining buffer
          if (buffer.startsWith("data: ")) {
            const jsonStr = buffer.slice(6).trim();
            if (jsonStr && jsonStr !== "[DONE]") {
              try {
                const event: ResearchSSEEvent = JSON.parse(jsonStr);
                setState((prev) => applyEvent(prev, event));
              } catch {
                // skip
              }
            }
          }

          setState((prev) => ({ ...prev, streaming: false }));
        })
        .catch((err) => {
          if (signal.aborted) return;
          const isTimeout =
            err instanceof DOMException && err.name === "TimeoutError";
          setState((prev) => ({
            ...prev,
            streaming: false,
            error: {
              message: isTimeout
                ? "Запрос превысил время ожидания. Попробуйте повторить позже."
                : "Не удалось подключиться к серверу. Проверьте подключение к интернету.",
              code: isTimeout ? "TIMEOUT" : "NETWORK",
              details: err instanceof Error ? err.message : String(err),
            },
          }));
        });
    },
    [reset],
  );

  const abort = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setState((prev) => ({ ...prev, streaming: false }));
  }, []);

  return { state, start, reset, abort };
}

function applyEvent(
  prev: PipelineState,
  event: ResearchSSEEvent,
): PipelineState {
  switch (event.type) {
    case "stage_started":
      return {
        ...prev,
        currentStage: event.stage,
        stages: { ...prev.stages, [event.stage]: "active" },
      };

    case "stage_completed": {
      const newStages = { ...prev.stages, [event.stage]: "completed" };
      const completedCount = Object.values(newStages).filter(
        (s) => s === "completed",
      ).length;
      const progress = Math.round(
        (completedCount / PIPELINE_STAGES.length) * 100,
      );
      return {
        ...prev,
        stages: newStages,
        stageDetails: event.detail
          ? { ...prev.stageDetails, [event.stage]: event.detail }
          : prev.stageDetails,
        progress,
      };
    }

    case "rejected":
      return {
        ...prev,
        streaming: false,
        rejectionReason: event.reason,
      };

    case "result":
      return {
        ...prev,
        streaming: false,
        result: event.data,
        stages: Object.fromEntries(
          PIPELINE_STAGES.map((s) => [s.id, "completed" as StageStatus]),
        ) as Record<PipelineStageId, StageStatus>,
        progress: 100,
      };

    case "error":
      return {
        ...prev,
        streaming: false,
        error: {
          message: event.message,
          stage: event.stage,
          code: event.code,
          details: event.details,
        },
        // Помечаем стадию как failed, если она указана
        stages: event.stage
          ? { ...prev.stages, [event.stage]: "failed" as StageStatus }
          : prev.stages,
      };
  }
}

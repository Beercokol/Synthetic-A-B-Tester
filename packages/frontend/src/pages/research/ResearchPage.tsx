import { useState, useCallback, useEffect } from "react";
import {
  Box,
  Stack,
  Typography,
  Button,
  CircularProgress,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import {
  SmartInput,
  isInputValid,
  detectContentType,
} from "@/features/smart-input";
import { MetricsSelect } from "@/features/metrics-select";
import { ResearchResultView } from "@/features/research-result";
import { ResearchError } from "@/features/research-error";
import { useStreamingText } from "@/shared/hooks";
import { api } from "@/shared/api";
import type {
  ResearchResult,
  OrchestratorResponse,
  MetricOption,
} from "@/shared/types";

const DESC_STREAM_ID = "description";

export default function ResearchPage() {
  const [query, setQuery] = useState("");
  const [metrics, setMetrics] = useState<string[]>([]);
  const [metricOptions, setMetricOptions] = useState<MetricOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ResearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const {
    state: stream,
    start: startStream,
    reset: resetStream,
  } = useStreamingText(5);

  useEffect(() => {
    api.url("/metrics").get().json<MetricOption[]>().then(setMetricOptions);
  }, []);

  const isValid = isInputValid(query);
  const canSubmit = isValid && !loading && !stream.streaming;

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;

    setResult(null);
    setError(null);
    resetStream();
    setLoading(true);

    try {
      const inputType = detectContentType(query);

      // Формируем payload в зависимости от типа ввода
      const payload: Record<string, unknown> = { metrics };
      if (inputType === "link") {
        payload.confluenceUrl = query.trim();
      } else {
        // Для текстового ввода пока отправляем как есть —
        // бэкенд в будущем может поддержать текстовый ввод
        payload.confluenceUrl = query.trim();
      }

      const response = await api
        .url("/research")
        .post(payload)
        .json<OrchestratorResponse>();

      setLoading(false);

      if (!response.accepted) {
        setError(response.reason);
        return;
      }

      const researchResult = response.data;
      setResult(researchResult);

      startStream([
        { id: DESC_STREAM_ID, text: researchResult.descClass.value },
      ]);
    } catch (err: unknown) {
      setLoading(false);

      // Попытка извлечь сообщение об ошибке из ответа NestJS
      if (err && typeof err === "object" && "json" in err) {
        try {
          const body = await (
            err as { json: () => Promise<{ message?: string | string[] }> }
          ).json();
          const msg = Array.isArray(body.message)
            ? body.message.join(". ")
            : (body.message ?? "Произошла ошибка при выполнении запроса");
          setError(msg);
          return;
        } catch {
          // не удалось распарсить JSON
        }
      }

      const message =
        err instanceof Error ? err.message : "Произошла неизвестная ошибка";
      setError(message);
    }
  }, [canSubmit, query, metrics, resetStream, startStream]);

  const handleDismissError = useCallback(() => {
    setError(null);
  }, []);

  const descriptionPartial =
    stream.partials[DESC_STREAM_ID] ?? result?.descClass.value ?? "";
  const descriptionStreaming =
    stream.streaming && !stream.done.has(DESC_STREAM_ID);

  return (
    <Box sx={{ mt: 4, px: 2 }}>
      <Stack spacing={3}>
        <Typography variant="h4">Research</Typography>
        <SmartInput value={query} onChange={setQuery} />
        <MetricsSelect
          options={metricOptions}
          value={metrics}
          onChange={setMetrics}
        />
        <Box>
          <Button
            variant="contained"
            size="large"
            disabled={!canSubmit}
            onClick={handleSubmit}
            startIcon={
              loading ? (
                <CircularProgress size={20} color="inherit" />
              ) : (
                <SearchIcon />
              )
            }
          >
            {loading ? "Идёт ресёрч..." : "Провести ресёрч"}
          </Button>
        </Box>

        {loading && (
          <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
            <Stack spacing={2} sx={{ alignItems: "center" }}>
              <CircularProgress />
              <Typography variant="body2" color="text.secondary">
                Анализируем данные...
              </Typography>
            </Stack>
          </Box>
        )}

        {error && !loading && (
          <ResearchError message={error} onDismiss={handleDismissError} />
        )}

        {result && !loading && (
          <ResearchResultView
            result={result}
            descriptionPartial={descriptionPartial}
            descriptionStreaming={descriptionStreaming}
          />
        )}
      </Stack>
    </Box>
  );
}

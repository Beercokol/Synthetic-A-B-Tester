import { useState, useCallback, useEffect } from "react";
import {
  Box,
  Stack,
  Typography,
  Button,
  Divider,
  Paper,
  TextField,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import StopIcon from "@mui/icons-material/Stop";
import { UrlInput, isUrlValid } from "@/features/smart-input";
import { MetricsSelect } from "@/features/metrics-select";
import { ResearchResultView } from "@/features/research-result";
import { ResearchError } from "@/features/research-error";
import { PipelineProgress } from "@/shared/ui";
import {
  useResearchStream,
  useStreamingText,
  useBrowserNotification,
} from "@/shared/hooks";
import { api } from "@/shared/api";
import type { MetricOption } from "@/shared/types";

const DESC_STREAM_ID = "description";

export default function ResearchPage() {
  const [url, setUrl] = useState("");
  const [additionalInfo, setAdditionalInfo] = useState("");
  const [metrics, setMetrics] = useState<string[]>([]);
  const [metricOptions, setMetricOptions] = useState<MetricOption[]>([]);

  const {
    state: pipeline,
    start: startPipeline,
    abort: abortPipeline,
    reset: resetPipeline,
  } = useResearchStream();

  const { notify } = useBrowserNotification();

  const {
    state: stream,
    start: startStream,
    reset: resetStream,
  } = useStreamingText(5);

  useEffect(() => {
    api.url("/metrics").get().json<MetricOption[]>().then(setMetricOptions);
  }, []);

  const isValid = isUrlValid(url);
  const canSubmit = isValid && !pipeline.streaming;

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;

    resetStream();

    const trimmedInfo = additionalInfo.trim();

    startPipeline(url.trim(), metrics, trimmedInfo || undefined);
  }, [canSubmit, url, additionalInfo, metrics, resetStream, startPipeline]);

  const handleAbort = useCallback(() => {
    abortPipeline();
  }, [abortPipeline]);

  const handleDismissError = useCallback(() => {
    // Сбрасываем ошибку пайплайна через сброс всего состояния
    resetPipeline();
  }, [resetPipeline]);

  // Когда приходит результат — запускаем стриминг описания
  useEffect(() => {
    if (pipeline.result) {
      startStream([
        { id: DESC_STREAM_ID, text: pipeline.result.descClass.value },
      ]);
    }
  }, [pipeline.result, startStream]);

  // Пуш-уведомление когда анализ завершён и результат готов
  useEffect(() => {
    if (pipeline.result && !pipeline.streaming) {
      notify("Анализ завершён", {
        body: "Результат ресёрча готов — нажмите, чтобы посмотреть",
      });
    }
  }, [pipeline.result, pipeline.streaming, notify]);

  // Ошибка из пайплайна — приоритет: pipeline.error > pipeline.rejectionReason
  const displayError =
    pipeline.error ??
    (pipeline.rejectionReason
      ? { message: pipeline.rejectionReason, code: "UNKNOWN" as const }
      : null);

  const descriptionPartial =
    stream.partials[DESC_STREAM_ID] ?? pipeline.result?.descClass.value ?? "";
  const descriptionStreaming =
    stream.streaming && !stream.done.has(DESC_STREAM_ID);

  const showPipeline = pipeline.streaming;

  return (
    <Box sx={{ mt: 4, px: 2 }}>
      <Stack spacing={3}>
        <Typography variant="h4">Research</Typography>
        <UrlInput value={url} onChange={setUrl} />
        <TextField
          fullWidth
          multiline
          minRows={2}
          maxRows={6}
          placeholder="Дополнительная информация (необязательно)..."
          value={additionalInfo}
          onChange={(e) => setAdditionalInfo(e.target.value)}
        />
        <MetricsSelect
          options={metricOptions}
          value={metrics}
          onChange={setMetrics}
        />
        <Box sx={{ display: "flex", gap: 1 }}>
          <Button
            variant="contained"
            size="large"
            disabled={!canSubmit}
            onClick={handleSubmit}
            startIcon={<SearchIcon />}
          >
            Провести ресёрч
          </Button>
          {pipeline.streaming && (
            <Button
              variant="outlined"
              color="error"
              size="large"
              onClick={handleAbort}
              startIcon={<StopIcon />}
            >
              Отменить
            </Button>
          )}
        </Box>

        {/* Прогресс пайплайна */}
        {showPipeline && (
          <Paper
            elevation={0}
            sx={{ p: 3, bgcolor: "action.hover", borderRadius: 3 }}
          >
            <PipelineProgress
              stages={pipeline.stages}
              stageDetails={pipeline.stageDetails}
              progress={pipeline.progress}
              streaming={pipeline.streaming}
            />
          </Paper>
        )}

        {/* Ошибка / отказ */}
        {displayError && !pipeline.streaming && (
          <>
            <Divider />
            <ResearchError
              error={displayError}
              onDismiss={handleDismissError}
              onRetry={canSubmit ? handleSubmit : undefined}
            />
          </>
        )}

        {/* Результат */}
        {pipeline.result && !pipeline.streaming && (
          <>
            <Divider />
            <ResearchResultView
              result={pipeline.result}
              descriptionPartial={descriptionPartial}
              descriptionStreaming={descriptionStreaming}
            />
          </>
        )}
      </Stack>
    </Box>
  );
}

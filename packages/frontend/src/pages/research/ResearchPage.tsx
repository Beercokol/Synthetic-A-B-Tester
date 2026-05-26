import { useState, useCallback, useEffect } from "react";
import {
  Box,
  Stack,
  Typography,
  Button,
  CircularProgress,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import { SmartInput, isInputValid } from "@/features/smart-input";
import { MetricsSelect } from "@/features/metrics-select";
import { ResearchResultView } from "@/features/research-result";
import { useStreamingText } from "@/shared/hooks";
import { api } from "@/shared/api";
import type { ResearchResult, MetricOption } from "@/shared/types";

const DESC_STREAM_ID = "description";

export default function ResearchPage() {
  const [query, setQuery] = useState("");
  const [metrics, setMetrics] = useState<string[]>([]);
  const [metricOptions, setMetricOptions] = useState<MetricOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ResearchResult | null>(null);

  const {
    state: stream,
    start: startStream,
    reset: resetStream,
  } = useStreamingText(5);

  useEffect(() => {
    api
      .url("/metrics")
      .get()
      .json<MetricOption[]>()
      .then(setMetricOptions);
  }, []);

  const isValid = isInputValid(query);
  const canSubmit = isValid && !loading && !stream.streaming;

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;

    setResult(null);
    resetStream();
    setLoading(true);

    try {
      const mockResult = await api
        .url("/research")
        .post({ query: query.trim(), metrics })
        .json<ResearchResult>();

      setLoading(false);
      setResult(mockResult);

      startStream([
        { id: DESC_STREAM_ID, text: mockResult.descClass.value },
      ]);
    } catch {
      setLoading(false);
    }
  }, [canSubmit, query, metrics, resetStream, startStream]);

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

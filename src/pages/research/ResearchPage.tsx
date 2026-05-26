import { useState, useCallback } from "react";
import {
  Box,
  Stack,
  Typography,
  Button,
  CircularProgress,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import { SmartInput, isInputValid } from "@/features/smart-input";
import { MetricsSelect, MOCK_METRICS } from "@/features/metrics-select";
import { ResearchResultView } from "@/features/research-result";
import { useStreamingText } from "@/shared/hooks";
import { generateMockResult } from "@/shared/api/mock-research";
import type { ResearchResult } from "@/shared/types";

const DESC_STREAM_ID = "description";

export default function ResearchPage() {
  const [query, setQuery] = useState("");
  const [metrics, setMetrics] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ResearchResult | null>(null);

  const {
    state: stream,
    start: startStream,
    reset: resetStream,
  } = useStreamingText(5);

  const isValid = isInputValid(query);
  const canSubmit = isValid && !loading && !stream.streaming;

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;

    setResult(null);
    resetStream();
    setLoading(true);

    const payload = { query: query.trim(), metrics };

    // mock: 2s delay simulating server response
    await new Promise((resolve) => setTimeout(resolve, 2000));

    const mockResult = generateMockResult(payload.metrics);
    setLoading(false);
    setResult(mockResult);

    startStream([{ id: DESC_STREAM_ID, text: mockResult.descClass.value }]);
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
          options={MOCK_METRICS}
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

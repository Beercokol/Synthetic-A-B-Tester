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

interface ResearchPayload {
  query: string;
  metrics?: string[];
}

function mockResearch(
  _payload: ResearchPayload,
): Promise<{ id: string; status: string }> {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({ id: crypto.randomUUID(), status: "started" });
    }, 2000);
  });
}

export default function ResearchPage() {
  const [query, setQuery] = useState("");
  const [metrics, setMetrics] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const isValid = isInputValid(query);
  const canSubmit = isValid && !loading;

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;
    setLoading(true);
    try {
      const payload: ResearchPayload = { query: query.trim() };
      if (metrics.length > 0) payload.metrics = metrics;
      const result = await mockResearch(payload);
      console.log("Research started:", result);
    } finally {
      setLoading(false);
    }
  }, [canSubmit, query, metrics]);

  return (
    <Box sx={{ mt: 8, px: 2 }}>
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
      </Stack>
    </Box>
  );
}

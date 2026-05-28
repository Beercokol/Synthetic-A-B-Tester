import {
  Box,
  Typography,
  Chip,
  LinearProgress,
  Paper,
  Stack,
  Divider,
} from "@mui/material";
import type { ResearchResult } from "@/shared/types/research";
import { SCALE_LABELS } from "@/shared/types/research";

const SCALE_COLORS: Record<
  string,
  "default" | "primary" | "success" | "warning" | "error"
> = {
  XS: "default",
  S: "primary",
  M: "success",
  L: "warning",
  XL: "error",
};

interface ResearchResultViewProps {
  result: ResearchResult;
  /** Currently visible portion of the description (streamed) */
  descriptionPartial: string;
  /** Whether description is still being streamed */
  descriptionStreaming: boolean;
}

export default function ResearchResultView({
  result,
  descriptionPartial,
  descriptionStreaming,
}: ResearchResultViewProps) {
  const scaleValue = result.class.value;
  const percentValue = result.percentClass.value as number;

  return (
    <Paper
      elevation={0}
      sx={{ p: 3, bgcolor: "action.hover", borderRadius: 3 }}
    >
      <Stack spacing={3}>
        {/* Класс масштаба */}
        <Box>
          <Typography variant="overline" color="text.secondary">
            {result.class.title}
          </Typography>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 0.5 }}>
            <Chip
              label={scaleValue}
              color={SCALE_COLORS[scaleValue]}
              sx={{ fontWeight: 700, fontSize: "1rem", px: 1 }}
            />
            <Typography variant="body2" color="text.secondary">
              {SCALE_LABELS[scaleValue]}
            </Typography>
          </Box>
        </Box>

        {/* % вероятности */}
        <Box>
          <Typography variant="overline" color="text.secondary">
            {result.percentClass.title}
          </Typography>
          <Box sx={{ display: "flex", alignItems: "center", gap: 2, mt: 0.5 }}>
            <LinearProgress
              variant="determinate"
              value={percentValue}
              sx={{ flexGrow: 1, height: 10, borderRadius: 5 }}
            />
            <Typography variant="h6" sx={{ minWidth: 48, textAlign: "right" }}>
              {percentValue}%
            </Typography>
          </Box>
        </Box>

        {/* Объяснение */}
        <Box>
          <Typography variant="overline" color="text.secondary">
            {result.descClass.title}
          </Typography>
          <Box sx={{ mt: 0.5, whiteSpace: "pre-wrap", minHeight: 24 }}>
            <Typography variant="body1" sx={{ lineHeight: 1.7 }}>
              {descriptionPartial}
              {descriptionStreaming && (
                <Box
                  component="span"
                  sx={{
                    display: "inline-block",
                    width: 2,
                    height: "1em",
                    bgcolor: "text.primary",
                    ml: 0.5,
                    verticalAlign: "text-bottom",
                    animation: "cursor-blink 0.7s step-end infinite",
                  }}
                />
              )}
            </Typography>
          </Box>
        </Box>

        {/* Метрики */}
        {result.metrics.length > 0 && (
          <Box>
            <Typography variant="overline" color="text.secondary">
              Метрики
            </Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 0.5 }}>
              {result.metrics.map((m) => (
                <Chip key={m} label={m} variant="outlined" size="small" />
              ))}
            </Box>
          </Box>
        )}

        {/* Использованные тесты из базы знаний */}
        {result.usedTests.length > 0 && (
          <>
            <Divider />
            <Box>
              <Typography variant="overline" color="text.secondary">
                Тесты из базы знаний ({result.usedTests.length})
              </Typography>
              <Stack spacing={1.5} sx={{ mt: 1 }}>
                {result.usedTests.map((test) => (
                  <Paper
                    key={test.ab_test_id}
                    variant="outlined"
                    sx={{
                      p: 1.5,
                      bgcolor: "background.default",
                      borderRadius: 2,
                    }}
                  >
                    <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                      #{test.ab_test_id} — {test.name}
                    </Typography>
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ mt: 0.5 }}
                    >
                      {test.description}
                    </Typography>
                  </Paper>
                ))}
              </Stack>
            </Box>
          </>
        )}

        <style>{`
          @keyframes cursor-blink {
            50% { opacity: 0; }
          }
        `}</style>
      </Stack>
    </Paper>
  );
}

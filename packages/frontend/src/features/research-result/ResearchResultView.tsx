import { useMemo } from "react";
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
import {
  SCALE_LABELS,
  CRITERIA_WEIGHTS,
  type ParsedCriterion,
  type ParsedDescription,
} from "@/shared/types/research";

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

/** Цвет полосы оценки по значению 1–5 */
const SCORE_COLORS: Record<number, string> = {
  1: "#ef5350",
  2: "#ff9800",
  3: "#ffc107",
  4: "#66bb6a",
  5: "#2e7d32",
};

/** Цвет веса критерия */
const WEIGHT_COLORS: Record<number, string> = {
  1: "#78909c",
  2: "#5c6bc0",
  3: "#42a5f5",
  4: "#ab47bc",
  5: "#ec407a",
};

interface ResearchResultViewProps {
  result: ResearchResult;
  /** Currently visible portion of the description (streamed) */
  descriptionPartial: string;
  /** Whether description is still being streamed */
  descriptionStreaming: boolean;
}

/**
 * Парсит descClass.value в структурированный список критериев.
 * Формат строки:
 *   Критерий: X/5 — обоснование
 *   ...
 *   Итоговая оценка: N баллов → Класс
 */
function parseDescription(text: string): ParsedDescription {
  const criteria: ParsedCriterion[] = [];
  let total = null;
  const rawRemaining: string[] = [];

  const lines = text.split("\n");

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Попытка распарсить критерий: "Название: X/5 — обоснование"
    const criterionMatch = trimmed.match(
      /^(.+?):\s*(\d)\s*\/\s*5\s*[—–-]\s*(.+)$/,
    );
    if (criterionMatch) {
      const name = criterionMatch[1].trim();
      const score = Number(criterionMatch[2]);
      const justification = criterionMatch[3].trim();
      const weight = CRITERIA_WEIGHTS[name] ?? 3;
      criteria.push({ name, score, weight, justification });
      continue;
    }

    // Попытка распарсить итоговую оценку: "Итоговая оценка: N баллов → Класс"
    const totalMatch = trimmed.match(
      /Итоговая оценка:\s*(\d+)\s*баллов?\s*[→>]\s*(XS|S|M|L|XL)/i,
    );
    if (totalMatch) {
      total = {
        points: Number(totalMatch[1]),
        scaleClass: totalMatch[2].toUpperCase() as
          | "XS"
          | "S"
          | "M"
          | "L"
          | "XL",
      };
      continue;
    }

    rawRemaining.push(trimmed);
  }

  return { criteria, total, rawRemaining: rawRemaining.join("\n") };
}

/** Одна строка критерия с полосой оценки */
function CriterionRow({ criterion }: { criterion: ParsedCriterion }) {
  const { name, score, weight, justification } = criterion;
  const scoreColor = SCORE_COLORS[score] ?? "#9e9e9e";

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 2,
        bgcolor: "background.default",
        borderRadius: 2,
        transition: "box-shadow 0.2s",
        "&:hover": { boxShadow: 2 },
      }}
    >
      <Stack spacing={1}>
        {/* Заголовок: название + вес + оценка */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            flexWrap: "wrap",
          }}
        >
          <Typography variant="subtitle2" sx={{ fontWeight: 600, flexGrow: 1 }}>
            {name}
          </Typography>
          <Chip
            label={`Вес ${weight}`}
            size="small"
            sx={{
              bgcolor: `${WEIGHT_COLORS[weight]}18`,
              color: WEIGHT_COLORS[weight],
              fontWeight: 600,
              fontSize: "0.7rem",
              height: 22,
            }}
          />
          <Chip
            label={`${score}/5`}
            size="small"
            sx={{
              bgcolor: `${scoreColor}18`,
              color: scoreColor,
              fontWeight: 700,
              fontSize: "0.8rem",
              height: 24,
              minWidth: 44,
            }}
          />
        </Box>

        {/* Полоса оценки */}
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          <LinearProgress
            variant="determinate"
            value={(score / 5) * 100}
            sx={{
              flexGrow: 1,
              height: 6,
              borderRadius: 3,
              bgcolor: "action.hover",
              "& .MuiLinearProgress-bar": {
                bgcolor: scoreColor,
                borderRadius: 3,
              },
            }}
          />
          <Typography
            variant="caption"
            sx={{ color: "text.secondary", minWidth: 20, textAlign: "right" }}
          >
            {score}
          </Typography>
        </Box>

        {/* Обоснование */}
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ lineHeight: 1.5 }}
        >
          {justification}
        </Typography>
      </Stack>
    </Paper>
  );
}

export default function ResearchResultView({
  result,
  descriptionPartial,
  descriptionStreaming,
}: ResearchResultViewProps) {
  const scaleValue = result.class.value;
  const percentValue = result.percentClass.value as number;

  const parsed = useMemo(
    () => parseDescription(descriptionPartial),
    [descriptionPartial],
  );

  const hasStructuredData = parsed.criteria.length > 0;
  const totalScore = parsed.criteria.reduce((sum, c) => sum + c.score, 0);

  return (
    <Paper
      elevation={0}
      sx={{ p: 3, bgcolor: "action.hover", borderRadius: 3 }}
    >
      <Stack spacing={3}>
        {/* Заголовок результата */}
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

        <Divider />

        {/* Обоснование по критериям */}
        {hasStructuredData ? (
          <Box>
            <Typography
              variant="overline"
              color="text.secondary"
              sx={{ mb: 1, display: "block" }}
            >
              {result.descClass.title}
            </Typography>
            <Stack spacing={1.5}>
              {parsed.criteria.map((criterion) => (
                <CriterionRow key={criterion.name} criterion={criterion} />
              ))}
            </Stack>

            {/* Итоговая оценка */}
            {(parsed.total || parsed.criteria.length > 0) && (
              <Paper
                variant="outlined"
                sx={{
                  mt: 2,
                  p: 2,
                  borderRadius: 2,
                  bgcolor: "background.paper",
                  border: "2px solid",
                  borderColor: "divider",
                }}
              >
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 2,
                    flexWrap: "wrap",
                  }}
                >
                  <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                    Итоговая оценка
                  </Typography>
                  <Chip
                    label={`${totalScore} из 75 баллов`}
                    color="primary"
                    sx={{ fontWeight: 700 }}
                  />
                  {parsed.total && (
                    <Chip
                      label={parsed.total.scaleClass}
                      color={SCALE_COLORS[parsed.total.scaleClass]}
                      sx={{ fontWeight: 700, fontSize: "1rem", px: 1 }}
                    />
                  )}
                </Box>
                {/* Шкала интервалов */}
                <Box
                  sx={{ mt: 1.5, display: "flex", gap: 0.5, flexWrap: "wrap" }}
                >
                  {(
                    [
                      { label: "XS", range: "0–15" },
                      { label: "S", range: "16–30" },
                      { label: "M", range: "31–50" },
                      { label: "L", range: "51–65" },
                      { label: "XL", range: "66–75" },
                    ] as const
                  ).map((interval) => {
                    const isActive = parsed.total
                      ? parsed.total.scaleClass === interval.label
                      : false;
                    return (
                      <Chip
                        key={interval.label}
                        label={`${interval.label}: ${interval.range}`}
                        size="small"
                        variant={isActive ? "filled" : "outlined"}
                        color={
                          isActive ? SCALE_COLORS[interval.label] : undefined
                        }
                        sx={{
                          fontWeight: isActive ? 700 : 400,
                          fontSize: "0.72rem",
                        }}
                      />
                    );
                  })}
                </Box>
              </Paper>
            )}

            {/* Нераспарсенный остаток (если есть) */}
            {parsed.rawRemaining && (
              <Box sx={{ mt: 1 }}>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ whiteSpace: "pre-wrap" }}
                >
                  {parsed.rawRemaining}
                </Typography>
              </Box>
            )}

            {/* Курсор стриминга */}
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
          </Box>
        ) : (
          /* Fallback: старый формат без критериев — просто текст */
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
        )}

        {/* Метрики */}
        {result.metrics.length > 0 && (
          <>
            <Divider />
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
          </>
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

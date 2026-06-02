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
  type ParsedArpu,
  type ScaleClass,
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

/** Цвет полосы оценки по значению 0–2 */
const SCORE_COLORS_2: Record<number, string> = {
  0: "#9e9e9e",
  1: "#ff9800",
  2: "#2e7d32",
};

/** Цвет полосы оценки по значению 0–5 */
const SCORE_COLORS_5: Record<number, string> = {
  0: "#9e9e9e",
  1: "#e53935",
  2: "#ff9800",
  3: "#fdd835",
  4: "#66bb6a",
  5: "#2e7d32",
};

/** Получить цвет для оценки с учётом максимального балла */
function getScoreColor(score: number, maxScore: number): string {
  const map = maxScore <= 2 ? SCORE_COLORS_2 : SCORE_COLORS_5;
  return map[score] ?? "#9e9e9e";
}

/** Доли шкалы от максимума (0–1) */
const SCALE_THRESHOLDS: { label: ScaleClass; fraction: number }[] = [
  { label: "XS", fraction: 0.2 },
  { label: "S", fraction: 0.4 },
  { label: "M", fraction: 0.7 },
  { label: "L", fraction: 0.9 },
  { label: "XL", fraction: 1.0 },
];

/** Определить класс шкалы по баллам и максимуму */
function getScaleClass(points: number, maxTotal: number): ScaleClass {
  for (const { label, fraction } of SCALE_THRESHOLDS) {
    if (points <= Math.round(maxTotal * fraction)) return label;
  }
  return "XL";
}

/** Построить интервалы шкалы для заданного максимума */
function buildScaleIntervals(maxTotal: number) {
  const bounds = SCALE_THRESHOLDS.map((t) => Math.round(maxTotal * t.fraction));
  return SCALE_THRESHOLDS.map((t, i) => {
    const lo = i === 0 ? 0 : bounds[i - 1] + 1;
    const hi = bounds[i];
    return { label: t.label, range: `${lo}–${hi}` };
  });
}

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
 * Новый формат строки:
 *   Нормализация: <3-6 строк>
 *   Критерий: 0/1/2 (×W) = <балл> — обоснование
 *   ...
 *   Штраф: <от 0 до -8> — обоснование
 *   Итого: N баллов → Класс
 *   Правила-исключения: <текст или 'нет'>
 *   ARPU all users: <диапазон> — обоснование
 *   ARPU app users: <диапазон> — обоснование
 */
function parseDescription(text: string): ParsedDescription {
  const criteria: ParsedCriterion[] = [];
  let normalization = "";
  let penalty: ParsedDescription["penalty"] = null;
  let total: ParsedDescription["total"] = null;
  let exceptionRules: ParsedDescription["exceptionRules"] = null;
  let arpuAllUsers: ParsedDescription["arpuAllUsers"] = null;
  let arpuAppUsers: ParsedDescription["arpuAppUsers"] = null;
  const rawRemaining: string[] = [];

  const lines = text.split("\n");

  // Собираем нормализацию (строки до первого критерия)
  let normalizationLines: string[] = [];
  let foundFirstCriterion = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Попытка распарсить критерий: "Название: 0/1/2 (×5) = 10 — обоснование"
    // Поддерживает ×, x, X как символ множителя и опциональный пробел внутри скобок
    const criterionMatch = trimmed.match(
      /^(.+?):\s*(\d)\s*\/\s*[12]\s*\([×xX]\s*(\d+)\)\s*=\s*(\d+)\s*[—–-]\s*(.+)$/,
    );
    if (criterionMatch) {
      foundFirstCriterion = true;
      const name = criterionMatch[1].trim();
      const score = Number(criterionMatch[2]);
      const weight = Number(criterionMatch[3]);
      const weightedScore = Number(criterionMatch[4]);
      const justification = criterionMatch[5].trim();
      criteria.push({
        name,
        score,
        weight,
        weightedScore,
        justification,
        maxScore: 2,
      });
      continue;
    }

    // Fallback: старый формат "Название: X/5 — обоснование"
    const legacyMatch = trimmed.match(
      /^(.+?):\s*(\d)\s*\/\s*5\s*[—–-]\s*(.+)$/,
    );
    if (legacyMatch) {
      foundFirstCriterion = true;
      const name = legacyMatch[1].trim();
      const score = Number(legacyMatch[2]);
      const justification = legacyMatch[3].trim();
      const weight = CRITERIA_WEIGHTS[name] ?? 3;
      criteria.push({
        name,
        score,
        weight,
        weightedScore: score * weight,
        justification,
        maxScore: 5,
      });
      continue;
    }

    // Штраф: "Штраф: -4 — обоснование"
    const penaltyMatch = trimmed.match(/^Штраф:\s*(-?\d+)\s*[—–-]\s*(.+)$/);
    if (penaltyMatch) {
      foundFirstCriterion = true;
      penalty = {
        value: Number(penaltyMatch[1]),
        justification: penaltyMatch[2].trim(),
      };
      continue;
    }

    // Итого: "Итого: 35 баллов → M" или "Итоговая оценка: 35 баллов → Класс M"
    const totalMatch = trimmed.match(
      /(?:Итого|Итоговая оценка):\s*(-?\d+)\s*балл(?:ов|а)?\s*[→>]\s*(?:Класс\s+)?(XS|S|M|L|XL)/i,
    );
    if (totalMatch) {
      foundFirstCriterion = true;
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

    // Правила-исключения: "Правила-исключения: ..."
    const exceptionMatch = trimmed.match(/^Правила-исключения:\s*(.+)$/);
    if (exceptionMatch) {
      foundFirstCriterion = true;
      exceptionRules = { applied: exceptionMatch[1].trim() };
      continue;
    }

    // ARPU all users: "ARPU all users: ±0-0.5% — обоснование"
    // Разделяем по em/en dash, а не по обычному дефису,
    // чтобы не разрезать значения вида "±0-0.5%" или "-0.5-1%"
    let arpuAllMatch = trimmed.match(/^ARPU all users:\s*(.+?)\s*[—–]\s*(.+)$/);
    // Fallback: разделитель " - " (дефис с пробелами)
    if (!arpuAllMatch) {
      arpuAllMatch = trimmed.match(/^ARPU all users:\s*(.+?)\s+-\s+(.+)$/);
    }
    if (arpuAllMatch) {
      foundFirstCriterion = true;
      arpuAllUsers = {
        range: arpuAllMatch[1].trim(),
        justification: arpuAllMatch[2].trim(),
      };
      continue;
    }

    // ARPU app users: "ARPU app users: ±0-1% — обоснование"
    let arpuAppMatch = trimmed.match(/^ARPU app users:\s*(.+?)\s*[—–]\s*(.+)$/);
    if (!arpuAppMatch) {
      arpuAppMatch = trimmed.match(/^ARPU app users:\s*(.+?)\s+-\s+(.+)$/);
    }
    if (arpuAppMatch) {
      foundFirstCriterion = true;
      arpuAppUsers = {
        range: arpuAppMatch[1].trim(),
        justification: arpuAppMatch[2].trim(),
      };
      continue;
    }

    // Если ещё не нашли первый критерий — это нормализация
    if (!foundFirstCriterion) {
      normalizationLines.push(trimmed);
    } else {
      rawRemaining.push(trimmed);
    }
  }

  normalization = normalizationLines
    .join("\n")
    .replace(/^Нормализация:\s*/, "");

  return {
    normalization,
    criteria,
    penalty,
    total,
    exceptionRules,
    arpuAllUsers,
    arpuAppUsers,
    rawRemaining: rawRemaining.join("\n"),
  };
}

/** Одна строка критерия с полосой оценки */
function CriterionRow({ criterion }: { criterion: ParsedCriterion }) {
  const {
    name,
    score,
    weight,
    weightedScore,
    justification,
    maxScore = 2,
  } = criterion;
  const scoreColor = getScoreColor(score, maxScore);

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
            label={`×${weight}`}
            size="small"
            sx={{
              bgcolor: `${WEIGHT_COLORS[weight] ?? "#78909c"}18`,
              color: WEIGHT_COLORS[weight] ?? "#78909c",
              fontWeight: 600,
              fontSize: "0.7rem",
              height: 22,
            }}
          />
          <Chip
            label={`${score}/${maxScore}`}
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
          <Chip
            label={`= ${weightedScore}`}
            size="small"
            variant="outlined"
            sx={{
              fontWeight: 700,
              fontSize: "0.75rem",
              height: 24,
            }}
          />
        </Box>

        {/* Полоса оценки */}
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          <LinearProgress
            variant="determinate"
            value={(score / maxScore) * 100}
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

/** Блок ARPU-оценки */
function ArpuBlock({
  arpu,
  title,
}: {
  arpu: ParsedArpu | null;
  title: string;
}) {
  if (!arpu) return null;
  return (
    <Paper
      variant="outlined"
      sx={{
        p: 2,
        bgcolor: "background.default",
        borderRadius: 2,
      }}
    >
      <Stack spacing={0.5}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
            {title}
          </Typography>
          <Chip
            label={arpu.range}
            size="small"
            color="primary"
            sx={{ fontWeight: 700, fontSize: "0.8rem" }}
          />
        </Box>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ lineHeight: 1.5 }}
        >
          {arpu.justification}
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

  // Максимум возможных баллов из критериев
  const maxTotal = parsed.criteria.reduce(
    (sum, c) => sum + (c.maxScore ?? 2) * c.weight,
    0,
  );
  // Считаем взвешенный итог из критериев
  const weightedTotal = parsed.criteria.reduce(
    (sum, c) => sum + c.weightedScore,
    0,
  );
  const totalWithPenalty = weightedTotal + (parsed.penalty?.value ?? 0);
  const computedTotal = Math.min(maxTotal, Math.max(0, totalWithPenalty));
  // Авторитетный итог: из текста если есть, иначе из критериев
  const finalTotal = Math.min(
    maxTotal,
    Math.max(0, parsed.total?.points ?? computedTotal),
  );
  const finalScaleClass =
    parsed.total?.scaleClass ?? getScaleClass(computedTotal, maxTotal);
  const scaleIntervals = buildScaleIntervals(maxTotal);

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

        {/* ARPU-оценка (из JSON-полей) */}
        {(result.arpuAllUsers || result.arpuAppUsers) && (
          <>
            <Divider />
            <Box>
              <Typography variant="overline" color="text.secondary">
                Ожидаемое влияние на ARPU
              </Typography>
              <Stack spacing={1.5} sx={{ mt: 1 }}>
                {result.arpuAllUsers && (
                  <ArpuBlock
                    title={result.arpuAllUsers.title}
                    arpu={
                      parsed.arpuAllUsers ?? {
                        range: result.arpuAllUsers.value,
                        justification: "",
                      }
                    }
                  />
                )}
                {result.arpuAppUsers && (
                  <ArpuBlock
                    title={result.arpuAppUsers.title}
                    arpu={
                      parsed.arpuAppUsers ?? {
                        range: result.arpuAppUsers.value,
                        justification: "",
                      }
                    }
                  />
                )}
              </Stack>
            </Box>
          </>
        )}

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

            {/* Нормализация */}
            {parsed.normalization && (
              <Paper
                variant="outlined"
                sx={{
                  p: 2,
                  mb: 1.5,
                  bgcolor: "background.default",
                  borderRadius: 2,
                  borderLeft: "3px solid",
                  borderColor: "primary.main",
                }}
              >
                <Typography
                  variant="subtitle2"
                  sx={{ fontWeight: 600, mb: 0.5, color: "primary.main" }}
                >
                  Нормализация
                </Typography>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}
                >
                  {parsed.normalization}
                </Typography>
              </Paper>
            )}

            {/* Критерии */}
            <Stack spacing={1.5}>
              {parsed.criteria.map((criterion) => (
                <CriterionRow key={criterion.name} criterion={criterion} />
              ))}
            </Stack>

            {/* Штраф */}
            {parsed.penalty && (
              <Paper
                variant="outlined"
                sx={{
                  mt: 1.5,
                  p: 2,
                  borderRadius: 2,
                  bgcolor: "#ef535008",
                  borderLeft: "3px solid #ef5350",
                }}
              >
                <Stack spacing={0.5}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Typography
                      variant="subtitle2"
                      sx={{ fontWeight: 600, color: "#ef5350" }}
                    >
                      Штраф
                    </Typography>
                    <Chip
                      label={parsed.penalty.value}
                      size="small"
                      sx={{
                        bgcolor: "#ef535018",
                        color: "#ef5350",
                        fontWeight: 700,
                        fontSize: "0.8rem",
                      }}
                    />
                  </Box>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ lineHeight: 1.5 }}
                  >
                    {parsed.penalty.justification}
                  </Typography>
                </Stack>
              </Paper>
            )}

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
                    label={`${computedTotal} из ${maxTotal} баллов`}
                    color="primary"
                    sx={{ fontWeight: 700 }}
                  />
                  {parsed.penalty && (
                    <Typography variant="caption" color="text.secondary">
                      ({weightedTotal} − {Math.abs(parsed.penalty.value)} штраф)
                    </Typography>
                  )}
                  {(parsed.total || parsed.criteria.length > 0) && (
                    <Chip
                      label={finalScaleClass}
                      color={SCALE_COLORS[finalScaleClass]}
                      sx={{ fontWeight: 700, fontSize: "1rem", px: 1 }}
                    />
                  )}
                </Box>
                {/* Шкала интервалов */}
                <Box
                  sx={{ mt: 1.5, display: "flex", gap: 0.5, flexWrap: "wrap" }}
                >
                  {scaleIntervals.map((interval) => {
                    const isActive = finalScaleClass === interval.label;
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

            {/* Правила-исключения */}
            {parsed.exceptionRules &&
              parsed.exceptionRules.applied !== "нет" && (
                <Paper
                  variant="outlined"
                  sx={{
                    mt: 1.5,
                    p: 2,
                    borderRadius: 2,
                    bgcolor: "#ab47bc08",
                    borderLeft: "3px solid #ab47bc",
                  }}
                >
                  <Typography
                    variant="subtitle2"
                    sx={{ fontWeight: 600, color: "#ab47bc", mb: 0.5 }}
                  >
                    Правила-исключения
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ lineHeight: 1.5 }}
                  >
                    {parsed.exceptionRules.applied}
                  </Typography>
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

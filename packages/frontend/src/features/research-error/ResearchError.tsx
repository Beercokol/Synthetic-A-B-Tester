import { useState } from "react";
import {
  Box,
  Typography,
  IconButton,
  Stack,
  Collapse,
  Chip,
  Button,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import RefreshIcon from "@mui/icons-material/Refresh";
import type { PipelineErrorInfo } from "@/shared/hooks/useResearchStream";
import type { ErrorCode, PipelineStageId } from "@/shared/types";
import { PIPELINE_STAGES } from "@/shared/types";

/** Человекочитаемые названия кодов ошибок */
const ERROR_CODE_LABELS: Record<ErrorCode, string> = {
  TIMEOUT: "Таймаут",
  NETWORK: "Сеть",
  LLM_VALIDATION: "Валидация LLM",
  LLM_EMPTY: "Пустой ответ LLM",
  LLM_API: "Ошибка LLM API",
  CONFLUENCE: "Confluence",
  VECTOR_DB: "Векторная БД",
  UNKNOWN: "Неизвестно",
};

/** Цвета чипов по коду ошибки */
const ERROR_CODE_COLORS: Record<
  ErrorCode,
  "default" | "warning" | "error" | "info"
> = {
  TIMEOUT: "warning",
  NETWORK: "error",
  LLM_VALIDATION: "info",
  LLM_EMPTY: "warning",
  LLM_API: "error",
  CONFLUENCE: "default",
  VECTOR_DB: "default",
  UNKNOWN: "default",
};

/** Рекомендации по коду ошибки */
const ERROR_SUGGESTIONS: Record<ErrorCode, string> = {
  TIMEOUT:
    "Запрос к сервису превысил время ожидания. Попробуйте повторить позже — возможно, сервис перегружен.",
  NETWORK:
    "Не удалось подключиться к серверу. Проверьте подключение к интернету и доступность сервера.",
  LLM_VALIDATION:
    "LLM вернула ответ в неверном формате. Обычно повторный запрос решает проблему.",
  LLM_EMPTY: "LLM вернула пустой ответ. Попробуйте повторить запрос.",
  LLM_API:
    "LLM-сервис вернул ошибку. Возможные причины: неверный API-ключ, превышение лимитов, сбой сервиса.",
  CONFLUENCE:
    "Ошибка при работе с Confluence. Проверьте URL страницы и доступность Confluence.",
  VECTOR_DB:
    "Ошибка при поиске в базе знаний. Убедитесь, что база данных инициализирована (pnpm build-vector-db).",
  UNKNOWN: "Произошла непредвиденная ошибка. Попробуйте повторить запрос.",
};

interface ResearchErrorProps {
  error: PipelineErrorInfo;
  onDismiss: () => void;
  onRetry?: () => void;
}

export default function ResearchError({
  error,
  onDismiss,
  onRetry,
}: ResearchErrorProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);

  const stageLabel = error.stage
    ? PIPELINE_STAGES.find((s) => s.id === error.stage)?.label
    : null;

  const errorCode = error.code ?? "UNKNOWN";
  const suggestion = ERROR_SUGGESTIONS[errorCode];

  return (
    <Box
      sx={(theme) => ({
        position: "relative",
        p: 3,
        borderRadius: 3,
        bgcolor: theme.palette.mode === "dark" ? "error.900" : "error.50",
        border: "1px solid",
        borderColor: theme.palette.mode === "dark" ? "error.800" : "error.200",
      })}
    >
      {/* Кнопка закрытия */}
      <IconButton
        size="small"
        onClick={onDismiss}
        sx={(theme) => ({
          position: "absolute",
          top: 8,
          right: 8,
          color: theme.palette.mode === "dark" ? "error.300" : "error.400",
          "&:hover": {
            color: theme.palette.mode === "dark" ? "error.200" : "error.600",
          },
        })}
      >
        <CloseIcon fontSize="small" />
      </IconButton>

      <Stack direction="row" spacing={2} alignItems="flex-start">
        {/* SVG иконка-предупреждение */}
        <Box
          sx={(theme) => ({
            flexShrink: 0,
            mt: 0.25,
            color: theme.palette.mode === "dark" ? "error.400" : "error.700",
          })}
        >
          <svg
            width="40"
            height="40"
            viewBox="0 0 40 40"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <circle
              cx="20"
              cy="20"
              r="18"
              stroke="currentColor"
              strokeWidth="2"
              opacity="0.3"
            />
            <circle cx="20" cy="20" r="18" fill="currentColor" opacity="0.08" />
            <rect
              x="18.5"
              y="12"
              width="3"
              height="11"
              rx="1.5"
              fill="currentColor"
              opacity="0.8"
            />
            <circle
              cx="20"
              cy="27.5"
              r="1.75"
              fill="currentColor"
              opacity="0.8"
            />
          </svg>
        </Box>

        {/* Контент ошибки */}
        <Box sx={{ pr: 4, flex: 1 }}>
          {/* Заголовок */}
          <Typography
            variant="subtitle2"
            sx={(theme) => ({
              color: theme.palette.mode === "dark" ? "error.300" : "error.700",
              fontWeight: 600,
              mb: 0.5,
            })}
          >
            Не удалось выполнить ресёрч
          </Typography>

          {/* Теги: стадия + код ошибки */}
          <Stack direction="row" spacing={1} sx={{ mb: 1, flexWrap: "wrap" }}>
            {stageLabel && (
              <Chip
                label={`Этап: ${stageLabel}`}
                size="small"
                variant="outlined"
                color="error"
                sx={{ height: 22, fontSize: "0.72rem" }}
              />
            )}
            <Chip
              label={ERROR_CODE_LABELS[errorCode]}
              size="small"
              variant="filled"
              color={ERROR_CODE_COLORS[errorCode]}
              sx={{ height: 22, fontSize: "0.72rem" }}
            />
          </Stack>

          {/* Пользовательское сообщение */}
          <Typography
            variant="body2"
            sx={(theme) => ({
              color: theme.palette.mode === "dark" ? "error.200" : "error.600",
              lineHeight: 1.6,
              mb: 1,
            })}
          >
            {error.message}
          </Typography>

          {/* Рекомендация */}
          <Typography
            variant="body2"
            sx={(theme) => ({
              color:
                theme.palette.mode === "dark"
                  ? "text.secondary"
                  : "text.secondary",
              lineHeight: 1.6,
              mb: 1,
              fontStyle: "italic",
            })}
          >
            💡 {suggestion}
          </Typography>

          {/* Раскрываемые технические детали */}
          {error.details && (
            <>
              <Button
                size="small"
                onClick={() => setDetailsOpen((v) => !v)}
                endIcon={detailsOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                sx={(theme) => ({
                  color:
                    theme.palette.mode === "dark" ? "error.300" : "error.600",
                  textTransform: "none",
                  p: 0,
                  minWidth: 0,
                  fontSize: "0.75rem",
                  mb: detailsOpen ? 1 : 0,
                })}
              >
                Технические детали
              </Button>
              <Collapse in={detailsOpen}>
                <Box
                  sx={(theme) => ({
                    bgcolor:
                      theme.palette.mode === "dark"
                        ? "rgba(0,0,0,0.3)"
                        : "rgba(0,0,0,0.04)",
                    borderRadius: 1,
                    p: 1.5,
                    mt: 0.5,
                    maxHeight: 200,
                    overflow: "auto",
                  })}
                >
                  <Typography
                    variant="caption"
                    component="pre"
                    sx={{
                      fontFamily: "monospace",
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-all",
                      m: 0,
                      lineHeight: 1.5,
                    }}
                  >
                    {error.details}
                  </Typography>
                </Box>
              </Collapse>
            </>
          )}

          {/* Кнопка «Повторить» */}
          {onRetry && (
            <Button
              size="small"
              variant="outlined"
              color="error"
              startIcon={<RefreshIcon />}
              onClick={onRetry}
              sx={{ mt: 1.5, textTransform: "none" }}
            >
              Повторить
            </Button>
          )}
        </Box>
      </Stack>
    </Box>
  );
}

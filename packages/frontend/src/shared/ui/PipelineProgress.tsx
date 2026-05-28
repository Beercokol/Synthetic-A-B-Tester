import { Box, Typography, LinearProgress, Stack, Chip } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import RadioButtonUncheckedIcon from "@mui/icons-material/RadioButtonUnchecked";
import AutorenewIcon from "@mui/icons-material/Autorenew";
import ErrorIcon from "@mui/icons-material/Error";
import type { PipelineStageId } from "@/shared/types";
import { PIPELINE_STAGES } from "@/shared/types";
import type { StageStatus } from "@/shared/hooks";

interface PipelineProgressProps {
  stages: Record<PipelineStageId, StageStatus>;
  stageDetails: Partial<Record<PipelineStageId, string>>;
  progress: number;
  streaming: boolean;
}

const STATUS_ICON: Record<StageStatus, React.ReactNode> = {
  pending: (
    <RadioButtonUncheckedIcon sx={{ fontSize: 20, color: "grey.400" }} />
  ),
  active: (
    <AutorenewIcon
      sx={{
        fontSize: 20,
        color: "primary.main",
        animation: "spin 1.2s linear infinite",
      }}
    />
  ),
  completed: <CheckCircleIcon sx={{ fontSize: 20, color: "success.main" }} />,
  failed: <ErrorIcon sx={{ fontSize: 20, color: "error.main" }} />,
};

export default function PipelineProgress({
  stages,
  stageDetails,
  progress,
  streaming,
}: PipelineProgressProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";

  return (
    <Box>
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>

      {/* Общий прогресс-бар */}
      <Box sx={{ mb: 3 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", mb: 1 }}>
          <Typography variant="overline" color="text.secondary">
            Прогресс анализа
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {progress}%
          </Typography>
        </Box>
        <LinearProgress
          variant="determinate"
          value={progress}
          sx={{
            height: 6,
            borderRadius: 3,
            bgcolor: isDark ? "rgba(255,255,255,0.12)" : "grey.200",
            "& .MuiLinearProgress-bar": {
              borderRadius: 3,
              transition: "width 0.5s ease-in-out",
            },
          }}
        />
      </Box>

      {/* Список стадий */}
      <Stack spacing={1.5}>
        {PIPELINE_STAGES.map((stage, index) => {
          const status = stages[stage.id];
          const detail = stageDetails[stage.id];
          const isActive = status === "active";
          const isFailed = status === "failed";

          return (
            <Box
              key={stage.id}
              sx={{
                display: "flex",
                alignItems: "flex-start",
                gap: 1.5,
                py: 1,
                px: 1.5,
                borderRadius: 2,
                bgcolor: isActive
                  ? isDark
                    ? "rgba(144,202,249,0.12)"
                    : "primary.50"
                  : isFailed
                    ? isDark
                      ? "rgba(239,83,80,0.12)"
                      : "error.50"
                    : "transparent",
                border: "1px solid",
                borderColor: isActive
                  ? isDark
                    ? "rgba(144,202,249,0.24)"
                    : "primary.200"
                  : isFailed
                    ? isDark
                      ? "rgba(239,83,80,0.24)"
                      : "error.200"
                    : "transparent",
                transition: "all 0.3s ease",
              }}
            >
              {/* Номер + иконка */}
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  flexShrink: 0,
                  mt: "2px",
                }}
              >
                <Typography
                  variant="caption"
                  sx={{
                    width: 18,
                    height: 18,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: "50%",
                    bgcolor:
                      status === "completed"
                        ? isDark
                          ? "rgba(129,199,132,0.16)"
                          : "success.100"
                        : isActive
                          ? isDark
                            ? "rgba(144,202,249,0.16)"
                            : "primary.100"
                          : isFailed
                            ? isDark
                              ? "rgba(239,83,80,0.16)"
                              : "error.100"
                            : isDark
                              ? "rgba(255,255,255,0.08)"
                              : "grey.100",
                    color:
                      status === "completed"
                        ? isDark
                          ? "success.light"
                          : "success.dark"
                        : isActive
                          ? isDark
                            ? "primary.light"
                            : "primary.dark"
                          : isFailed
                            ? isDark
                              ? "error.light"
                              : "error.dark"
                            : "grey.500",
                    fontWeight: 600,
                    fontSize: "0.7rem",
                  }}
                >
                  {index + 1}
                </Typography>
                {STATUS_ICON[status]}
              </Box>

              {/* Текст стадии */}
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography
                  variant="body2"
                  sx={{
                    fontWeight: isActive || isFailed ? 600 : 400,
                    color:
                      status === "pending"
                        ? "text.disabled"
                        : isFailed
                          ? "error.main"
                          : "text.primary",
                  }}
                >
                  {stage.label}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    color:
                      status === "pending"
                        ? "text.disabled"
                        : isFailed
                          ? "error.light"
                          : "text.secondary",
                    lineHeight: 1.4,
                  }}
                >
                  {stage.description}
                </Typography>
                {detail && status === "completed" && (
                  <Chip
                    label={detail}
                    size="small"
                    variant="outlined"
                    color="success"
                    sx={{ mt: 0.5, height: 20, fontSize: "0.7rem" }}
                  />
                )}
                {isFailed && (
                  <Chip
                    label="Ошибка"
                    size="small"
                    variant="outlined"
                    color="error"
                    sx={{ mt: 0.5, height: 20, fontSize: "0.7rem" }}
                  />
                )}
              </Box>
            </Box>
          );
        })}
      </Stack>

      {/* Анимированная точка во время работы */}
      {streaming && (
        <Typography
          variant="caption"
          color="primary.main"
          sx={{ mt: 2, display: "block", textAlign: "center" }}
        >
          Анализируем данные…
        </Typography>
      )}
    </Box>
  );
}

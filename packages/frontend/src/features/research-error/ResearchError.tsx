import { Box, Typography, IconButton, Stack } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";

interface ResearchErrorProps {
  message: string;
  onDismiss: () => void;
}

export default function ResearchError({
  message,
  onDismiss,
}: ResearchErrorProps) {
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

        {/* Текст ошибки */}
        <Box sx={{ pr: 4 }}>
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
          <Typography
            variant="body2"
            sx={(theme) => ({
              color: theme.palette.mode === "dark" ? "error.200" : "error.600",
              lineHeight: 1.6,
            })}
          >
            {message}
          </Typography>
        </Box>
      </Stack>
    </Box>
  );
}

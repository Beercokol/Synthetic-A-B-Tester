import { useRef, useEffect } from "react";
import { Box, TextField, FormHelperText } from "@mui/material";

const ALLOWED_DOMAIN = "confluence.vk.team";

function isConfluenceLink(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;

  try {
    const url = new URL(trimmed);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.hostname === ALLOWED_DOMAIN
    );
  } catch {
    return false;
  }
}

export function isUrlValid(value: string): boolean {
  return isConfluenceLink(value);
}

interface UrlInputProps {
  value: string;
  onChange: (value: string) => void;
}

export default function UrlInput({ value, onChange }: UrlInputProps) {
  const fieldRef = useRef<HTMLInputElement>(null);

  const trimmed = value.trim();
  const isEmpty = trimmed.length === 0;
  const isValid = isConfluenceLink(trimmed);
  const showError = !isEmpty && !isValid;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value);
  };

  useEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      <TextField
        fullWidth
        placeholder="Вставьте ссылку на Confluence..."
        value={value}
        onChange={handleChange}
        error={showError}
        slotProps={{
          input: {
            ref: fieldRef,
            sx: {
              resize: "none",
              overflow: "hidden",
              fieldSizing: "content",
            },
          },
        }}
      />

      {showError && (
        <FormHelperText error>
          Допустимы только ссылки с {ALLOWED_DOMAIN}
        </FormHelperText>
      )}
    </Box>
  );
}

import { useRef, useEffect } from "react";
import {
  Box,
  TextField,
  Chip,
  Typography,
  FormHelperText,
} from "@mui/material";
import LinkIcon from "@mui/icons-material/Link";
import ErrorIcon from "@mui/icons-material/Error";

const ALLOWED_DOMAIN = "confluence.vk.team";

export type ContentType = "empty" | "link" | "text";

export function detectContentType(value: string): ContentType {
  const trimmed = value.trim();
  if (!trimmed) return "empty";

  try {
    const url = new URL(trimmed);
    if (url.protocol === "http:" || url.protocol === "https:") return "link";
  } catch {
    // not a URL
  }

  const urlPattern = /^https?:\/\/\S+$/i;
  if (urlPattern.test(trimmed)) return "link";

  return "text";
}

function extractLinks(value: string): string[] {
  const urlRegex = /https?:\/\/[^\s,)}\]]+/gi;
  return value.match(urlRegex) ?? [];
}

function isConfluenceLink(link: string): boolean {
  try {
    const url = new URL(link);
    return url.hostname === ALLOWED_DOMAIN;
  } catch {
    return false;
  }
}

export function isInputValid(value: string): boolean {
  const type = detectContentType(value);
  if (type === "empty") return false;
  if (type === "link") {
    const links = extractLinks(value);
    return links.length === 1 && isConfluenceLink(links[0]);
  }
  return value.trim().length >= 100;
}

export function isTextTooShort(value: string): boolean {
  return detectContentType(value) === "text" && value.trim().length < 100;
}

interface SmartInputProps {
  value: string;
  onChange: (value: string) => void;
}

export default function SmartInput({ value, onChange }: SmartInputProps) {
  const fieldRef = useRef<HTMLInputElement>(null);

  const type = detectContentType(value);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value);
  };

  useEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  const links = type !== "empty" ? extractLinks(value) : [];

  const confluenceLinks = links.filter(isConfluenceLink);
  const invalidLinks = links.filter((link) => !isConfluenceLink(link));
  const hasInvalidLinks = invalidLinks.length > 0;
  const hasOnlyInvalidLink = type === "link" && hasInvalidLinks;
  const textTooShort =
    type === "text" && value.trim().length < 100 && value.trim().length > 0;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      <TextField
        fullWidth
        multiline
        minRows={1}
        maxRows={12}
        placeholder="Вставьте ссылку или опишите идею..."
        value={value}
        onChange={handleChange}
        error={hasOnlyInvalidLink || textTooShort}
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

      {hasOnlyInvalidLink && (
        <FormHelperText error>
          Допустимы только ссылки с {ALLOWED_DOMAIN}
        </FormHelperText>
      )}

      {textTooShort && (
        <FormHelperText error>
          Описание должно содержать не менее 100 символов ({value.trim().length}
          /100)
        </FormHelperText>
      )}

      {type !== "empty" && (
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            gap: 1,
            alignItems: "center",
          }}
        >
          <Chip
            size="small"
            label={type === "link" ? "Ссылка" : "Текст"}
            color={
              hasOnlyInvalidLink
                ? "error"
                : type === "link"
                  ? "primary"
                  : "default"
            }
            variant="outlined"
          />
          {links.length > 0 && type === "text" && (
            <Typography variant="caption" color="text.secondary">
              Ссылок найдено: {links.length}
            </Typography>
          )}
        </Box>
      )}

      {type === "text" && links.length > 0 && (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
          {confluenceLinks.map((link) => (
            <Chip
              key={link}
              size="small"
              icon={<LinkIcon />}
              label={link.length > 60 ? `${link.slice(0, 57)}…` : link}
              variant="outlined"
              color="primary"
              sx={{ justifyContent: "flex-start" }}
            />
          ))}
          {invalidLinks.map((link) => (
            <Chip
              key={link}
              size="small"
              icon={<ErrorIcon />}
              label={link.length > 60 ? `${link.slice(0, 57)}…` : link}
              variant="outlined"
              color="error"
              sx={{ justifyContent: "flex-start" }}
            />
          ))}
        </Box>
      )}
    </Box>
  );
}

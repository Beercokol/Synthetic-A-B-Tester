import { useMemo } from "react";
import {
  FormControl,
  InputLabel,
  Select,
  Chip,
  Box,
  MenuItem,
  Checkbox,
  ListItemText,
} from "@mui/material";
import type { SelectChangeEvent } from "@mui/material";
import type { MetricOption } from "@/shared/types";

interface MetricsSelectProps {
  options: MetricOption[];
  value: string[];
  onChange: (value: string[]) => void;
}

export default function MetricsSelect({
  options,
  value,
  onChange,
}: MetricsSelectProps) {
  const labelId = "metrics-select-label";

  const valueSet = useMemo(() => new Set(value), [value]);

  const handleChange = (e: SelectChangeEvent<string[]>) => {
    const selected =
      typeof e.target.value === "string" ? [e.target.value] : e.target.value;
    onChange(selected);
  };

  return (
    <FormControl fullWidth>
      <InputLabel id={labelId}>Метрики</InputLabel>
      <Select<string[]>
        multiple
        labelId={labelId}
        label="Метрики"
        value={value}
        onChange={handleChange}
        renderValue={(selected) => (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
            {selected.map((id) => {
              const option = options.find((o) => o.id === id);
              return <Chip key={id} label={option?.label ?? id} size="small" />;
            })}
          </Box>
        )}
      >
        {options.map((option) => (
          <MenuItem key={option.id} value={option.id}>
            <Checkbox checked={valueSet.has(option.id)} size="small" />
            <ListItemText primary={option.label} />
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

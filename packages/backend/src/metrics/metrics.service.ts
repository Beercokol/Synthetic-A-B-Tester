import type { MetricOption } from '../common/types';

export const METRICS: MetricOption[] = [
  { id: 'ctr', label: 'CTR (Click-Through Rate)' },
  { id: 'conversion', label: 'Конверсия' },
  { id: 'retention', label: 'Удержание (Retention)' },
  { id: 'session_duration', label: 'Длительность сессии' },
  { id: 'bounce_rate', label: 'Показатель отказов' },
  { id: 'arpu', label: 'ARPU' },
];

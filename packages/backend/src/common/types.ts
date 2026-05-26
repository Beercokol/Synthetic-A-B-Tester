export type ScaleClass = 'XS' | 'S' | 'M' | 'L' | 'XL';

export interface MetricOption {
  id: string;
  label: string;
}

export interface ResearchResult {
  class: { title: string; value: ScaleClass };
  percentClass: { title: string; value: number };
  descClass: { title: string; value: string };
  metrics: string[];
}

export interface ResearchRequest {
  query: string;
  metrics: string[];
}

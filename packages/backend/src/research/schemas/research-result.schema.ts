import { z } from "zod";
import { SCALE_LABELS, type ScaleClass } from "../../common/types";

const scaleValues = Object.keys(SCALE_LABELS) as [ScaleClass, ...ScaleClass[]];

export const researchResultSchema = z.object({
  class: z.object({
    title: z.string(),
    value: z.enum(scaleValues),
  }),
  percentClass: z.object({
    title: z.string(),
    value: z.number().min(0).max(100),
  }),
  descClass: z.object({
    title: z.string(),
    value: z.string().min(10),
  }),
  metrics: z.array(z.string()),
  arpuAllUsers: z.object({
    title: z.string(),
    value: z.string(),
  }),
  arpuAppUsers: z.object({
    title: z.string(),
    value: z.string(),
  }),
});

export type ResearchResultSchema = z.infer<typeof researchResultSchema>;

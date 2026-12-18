import { z } from "zod";

const NormalizedPointSchema = z.object({
  x: z.number().min(0).max(1000),
  y: z.number().min(0).max(1000),
});

export const AiAnalysisSchema = z.object({
  unreadable: z.boolean().default(false),
  unreadableReason: z.string().nullable().default(null),
  overallDimensionsText: z.string().nullable().default(null),
  rooms: z
    .array(
      z.object({
        label: z.string().min(1),
        type: z.string().default("room"),
        point: NormalizedPointSchema,
        confidence: z.number().min(0).max(1).default(0.5),
      })
    )
    .default([]),
  dimensions: z
    .array(
      z.object({
        text: z.string().min(1),
        valueMeters: z.number().positive().nullable().default(null),
        start: NormalizedPointSchema,
        end: NormalizedPointSchema,
        confidence: z.number().min(0).max(1).default(0.5),
      })
    )
    .default([]),
  openings: z
    .array(
      z.object({
        type: z.enum(["door", "window"]),
        point: NormalizedPointSchema,
        widthMeters: z.number().positive().nullable().default(null),
        confidence: z.number().min(0).max(1).default(0.5),
      })
    )
    .default([]),
  stairs: z
    .array(
      z.object({
        point: NormalizedPointSchema,
        confidence: z.number().min(0).max(1).default(0.5),
      })
    )
    .default([]),
  notes: z.array(z.string()).optional(),
});

export type ValidatedAiAnalysis = z.infer<typeof AiAnalysisSchema>;

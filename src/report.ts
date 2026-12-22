import * as z from "zod/v4";
import type { ScanReport } from "./types.js";

const text = z.string();
const amount = z.number().nullable();

const checkpoint = z.looseObject({
  checkpoint_id: text,
  name: text,
  role: text,
  status: text,
  score: amount,
  max_score: amount,
  applicable: z.boolean(),
  details: text.nullable(),
  recommendation: text.nullable(),
});

const gateMessage = z.looseObject({ message: z.looseObject({ text }) }).nullable();

/** The parts of report contract 4.0 that the tools read. Other fields can change. */
const report = z.looseObject({
  id: text,
  outcome: z.looseObject({
    status: z.enum(["scored", "not_measurable", "incomplete"]),
    reason: text.nullable(),
  }),
  access_gate: z.looseObject({
    passed: z.boolean().nullable(),
    checkpoint: checkpoint.nullable(),
    blocker: gateMessage,
    remedy: gateMessage,
  }),
  categories: z.array(
    z
      .looseObject({
        id: text,
        label: text,
        weight: z.number(),
        state: z.enum(["scored", "not_applicable", "unavailable"]),
        score: amount,
        max_score: amount,
        percentage: amount,
        unavailable_reason: text.nullable(),
        checkpoints: z.array(checkpoint),
      })
      .refine(
        ({ state, score, max_score, percentage }) =>
          state !== "scored" ||
          (score !== null && max_score !== null && percentage !== null && percentage >= 0 && percentage <= 100),
      ),
  ),
  panels: z.array(z.looseObject({ id: text, label: text, checkpoints: z.array(checkpoint) })),
});

export const isScanReport = (value: unknown): value is ScanReport => report.safeParse(value).success;

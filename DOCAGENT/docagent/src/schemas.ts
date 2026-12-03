import { z } from "zod";

export const RewriteSchema = z.object({
  corrected: z.string(),
  changes: z.array(
    z.object({
      before: z.string(),
      after: z.string(),
      reason: z.string(),
    })
  ),
});
export type Rewrite = z.infer<typeof RewriteSchema>;
export const StructureSchema = z.object({
  documentType: z.string(),
  title: z.string(),
  sections: z.array(z.object({ heading: z.string(), content: z.string() })),
  keyInfo: z.array(z.object({ label: z.string(), value: z.string() })),
});
export type Structure = z.infer<typeof StructureSchema>;

export const ConsistencySchema = z.object({
  verdict: z.string(),
  issues: z.array(
    z.object({
      type: z.enum(["contradiction", "missing_info", "inconsistency", "reference_conflict"]),      severity: z.enum(["low", "medium", "high"]),
      excerpt: z.string(),
      explanation: z.string(),
    })
  ),
});
export type Consistency = z.infer<typeof ConsistencySchema>;

export const SummarySchema = z.object({
  summary: z.string(),
  keyPoints: z.array(z.string()),
});
export type Summary = z.infer<typeof SummarySchema>;
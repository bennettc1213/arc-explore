import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

export const MAX_RUBRIC_CHARS = 12_000;
export const MAX_CRITIQUE_ESSAY_CHARS = 20_000;

const criterionSchema = z.object({
  criterion: z.string().trim().min(1).max(160),
  score: z.number().int().min(0).max(100),
  feedback: z.string().trim().min(1).max(900),
  evidence: z.string().trim().max(500).nullable(),
});

const critiqueSchema = z.object({
  score: z.number().int().min(0).max(100),
  grade: z.string().trim().regex(/^(?:A|B|C|D|F)(?:[+-])?$/),
  summary: z.string().trim().min(1).max(1200),
  criteria: z.array(criterionSchema).min(1).max(8),
  strengths: z.array(z.string().trim().min(1).max(400)).min(1).max(5),
  priorities: z.array(z.object({
    title: z.string().trim().min(1).max(160),
    feedback: z.string().trim().min(1).max(700),
  })).min(1).max(5),
  revision: z.string().trim().min(1).max(1000),
});

export type RubricCritique = z.infer<typeof critiqueSchema>;

export class EssayCritiqueError extends Error {}

const SYSTEM_PROMPT = `You are an exacting, encouraging writing instructor. Evaluate the student's essay against the supplied rubric only. Do not invent rubric requirements. If the rubric has no point values, infer a fair 100-point weighting from its stated priorities and briefly explain that in the summary.

Give an honest provisional grade, not false certainty: this is feedback, not an official instructor grade. Quote or closely identify evidence from the essay for every criterion. Assess the writing itself; do not speculate about the student's life, identity, intent, or whether events are true. Do not rewrite the whole essay. Make feedback specific enough for the student to revise.

Return the evaluation through the provided tool.`;

const CRITIQUE_TOOL: Anthropic.Tool = {
  name: "return_rubric_critique",
  description: "Return a structured rubric-based essay critique.",
  input_schema: {
    type: "object",
    properties: {
      score: { type: "integer", minimum: 0, maximum: 100 },
      grade: { type: "string", description: "A letter grade such as A-, B+, C, or F." },
      summary: { type: "string", description: "A concise overall assessment tied to the rubric." },
      criteria: {
        type: "array",
        items: {
          type: "object",
          properties: {
            criterion: { type: "string" }, score: { type: "integer", minimum: 0, maximum: 100 },
            feedback: { type: "string" }, evidence: { type: ["string", "null"] },
          }, required: ["criterion", "score", "feedback", "evidence"],
        },
      },
      strengths: { type: "array", items: { type: "string" } },
      priorities: {
        type: "array", items: { type: "object", properties: { title: { type: "string" }, feedback: { type: "string" } }, required: ["title", "feedback"] },
      },
      revision: { type: "string", description: "The highest-leverage next revision step." },
    },
    required: ["score", "grade", "summary", "criteria", "strengths", "priorities", "revision"],
  },
};

export function buildCritiqueMessage(rubric: string, essay: string): string {
  return ["## Rubric", rubric, "", "## Student essay", essay].join("\n");
}

export async function critiqueEssay(rubric: string, essay: string): Promise<RubricCritique> {
  if (!process.env.ANTHROPIC_API_KEY) throw new EssayCritiqueError("Essay critique is not configured yet.");
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1 });
  let message: Anthropic.Message;
  try {
    message = await client.messages.create({
      model: "claude-sonnet-5", max_tokens: 3000, system: SYSTEM_PROMPT,
      tools: [CRITIQUE_TOOL], tool_choice: { type: "tool", name: CRITIQUE_TOOL.name },
      messages: [{ role: "user", content: buildCritiqueMessage(rubric, essay) }],
    }, { timeout: 90_000 });
  } catch {
    throw new EssayCritiqueError("The critique could not be completed. Please try again.");
  }
  const toolUse = message.content.find((block) => block.type === "tool_use");
  const parsed = toolUse?.type === "tool_use" ? critiqueSchema.safeParse(toolUse.input) : null;
  if (!parsed?.success) throw new EssayCritiqueError("The critique response was incomplete. Please try again.");
  return parsed.data;
}

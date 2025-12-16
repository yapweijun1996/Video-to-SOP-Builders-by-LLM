import { Schema, Type } from "@google/genai";
import { SopStep } from "../types";

/**
 * Second-pass accuracy prompts/schemas:
 * - Refine existing steps using step screenshots (best for UI labels).
 * - Summarize metadata (title/purpose/prerequisites) from the final step list.
 */

const refinedStepSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING, description: "Original step id (must not change)" },
    action: { type: Type.STRING, description: "Corrected, specific instruction" },
    expectedResult: { type: Type.STRING, description: "What the user should see after completing the step" },
    startTime: { type: Type.NUMBER, description: "Keep the original startTime" },
    endTime: { type: Type.NUMBER, description: "Keep the original endTime" },
    uiLabels: { type: Type.ARRAY, items: { type: Type.STRING } },
    warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
    troubleshooting: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["id", "action", "expectedResult", "startTime", "endTime"],
};

export const refineStepsSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    steps: {
      type: Type.ARRAY,
      description: "Corrected steps with the SAME ids as input",
      items: refinedStepSchema,
    },
  },
  required: ["steps"],
};

export const sopMetadataSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: "Concise SOP title" },
    purpose: { type: Type.STRING, description: "What this procedure accomplishes and scope" },
    audience: { type: Type.STRING, description: "Target audience or roles" },
    prerequisites: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Tools, permissions, accounts, versions required",
    },
    postConditions: { type: Type.STRING, description: "System state after completion" },
    faq: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          answer: { type: Type.STRING },
        },
      },
    },
  },
  required: ["title", "purpose"],
};

export const buildRefineStepsPrompt = (steps: SopStep[]): string => {
  const stepsJson = steps.map((s) => ({
    id: s.id,
    order: s.order,
    startTime: s.startTime,
    endTime: s.endTime,
    action: s.action,
    expectedResult: s.expectedResult,
    uiLabels: s.uiLabels,
    warnings: s.warnings,
    troubleshooting: s.troubleshooting,
  }));

  return `
You are an expert Technical Writer and UI label extractor.
I will provide SOP steps (JSON) and then provide ONE screenshot per step at the exact step timestamp.

GOAL:
- Improve accuracy by reading the screenshot carefully.
- Extract exact UI labels (button text, menu names, field labels) into uiLabels.
- Fix action/expectedResult wording to match what is actually on screen.

STRICT RULES:
1. DO NOT change any step id.
2. DO NOT change startTime/endTime (keep them exactly as provided).
3. Do NOT guess UI labels. If you cannot see the exact text, keep the existing value.
4. Return JSON: { "steps": [ ... ] } matching the schema.

INPUT STEPS JSON:
${JSON.stringify(stepsJson)}
`;
};

export const buildMetadataPromptFromSteps = (steps: SopStep[]): string => {
  const compact = steps.map((s, idx) => {
    const ui = s.uiLabels && s.uiLabels.length > 0 ? ` UI: ${s.uiLabels.join(", ")}` : "";
    return `${idx + 1}. [${s.startTime.toFixed(2)}→${s.endTime.toFixed(2)}] ${s.action}${ui} | ${s.expectedResult}`;
  });

  return `
You are an expert Technical Writer.
Given the SOP steps below, generate SOP metadata fields.

RULES:
1. Do NOT rewrite the steps. Only output metadata JSON per schema.
2. Keep title short and specific.
3. Prerequisites should be concrete (tools/accounts/permissions/versions).

STEPS:
${compact.join("\n")}
`;
};

export const buildGapFillPrompt = (params: {
  validTimestampsList: string;
  timeWindowStart: number;
  timeWindowEnd: number;
  previousStepSummary?: string;
  nextStepSummary?: string;
  avoidStepsSummary?: string;
}): string => {
  const window = `[${params.timeWindowStart.toFixed(2)}s → ${params.timeWindowEnd.toFixed(2)}s]`;

  return `
You are an expert Technical Writer.
I am providing video frames from a tutorial. Each frame has a timestamp.

TASK:
- Find any MISSING steps that should exist in this TIME WINDOW: ${window}
- Return ONLY JSON with shape: { "steps": [ ... ] }

CONTEXT:
${params.previousStepSummary ? `Previous step(s):\n${params.previousStepSummary}\n` : ""}
${params.nextStepSummary ? `Next step(s):\n${params.nextStepSummary}\n` : ""}
${params.avoidStepsSummary ? `Steps to NOT repeat:\n${params.avoidStepsSummary}\n` : ""}

AVAILABLE FRAME TIMESTAMPS (seconds): [${params.validTimestampsList}]

CRITICAL RULES:
1. Use ONLY timestamps from the list above. Do NOT invent timestamps.
2. Create steps ONLY within the TIME WINDOW.
3. Do NOT repeat steps already listed in "Steps to NOT repeat".
4. Extract exact UI labels into uiLabels when visible.
`;
};


import { Schema, Type } from "@google/genai";
import { FrameData } from "./mediaService";

/**
 * Gemini schemas:
 * - First batch returns the full SOP document
 * - Subsequent batches return ONLY additional steps (to avoid repeating title/purpose every request)
 */
const sopStepSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    action: { type: Type.STRING, description: "Clear instruction of what to do" },
    expectedResult: { type: Type.STRING, description: "What the user should see or what should happen" },
    startTime: {
      type: Type.NUMBER,
      description: "Start time of this step in seconds based on the provided frame timestamps",
    },
    endTime: { type: Type.NUMBER, description: "End time of this step in seconds" },
    uiLabels: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Specific names of buttons, menus, or fields interacted with",
    },
    warnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Common mistakes or critical warnings",
    },
    troubleshooting: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Tips if the expected result is not met",
    },
  },
  required: ["action", "expectedResult", "startTime", "endTime"],
};

export const sopSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: "Title of the SOP" },
    purpose: { type: Type.STRING, description: "The purpose and scope of this procedure" },
    audience: { type: Type.STRING, description: "Target audience or roles" },
    prerequisites: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "List of tools, permissions, or versions required",
    },
    steps: {
      type: Type.ARRAY,
      description: "Ordered list of procedural steps",
      items: sopStepSchema,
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
  required: ["title", "purpose", "steps"],
};

export const sopStepsOnlySchema: Schema = {
  type: Type.OBJECT,
  properties: {
    steps: {
      type: Type.ARRAY,
      description: "Additional procedural steps only (no title/purpose)",
      items: sopStepSchema,
    },
  },
  required: ["steps"],
};

export type GeminiStep = {
  action?: string;
  expectedResult?: string;
  startTime?: number;
  endTime?: number;
  uiLabels?: string[];
  warnings?: string[];
  troubleshooting?: string[];
};

export type NormalizedStep = {
  action: string;
  expectedResult: string;
  startTime: number;
  endTime: number;
  uiLabels: string[];
  warnings: string[];
  troubleshooting: string[];
};

/**
 * Find the closest frame timestamp to align AI's timing with actual frames.
 * This ensures screenshots match exactly what AI analyzed.
 */
const findClosestFrameTimestamp = (targetTime: number, frameTimestamps: number[]): number => {
  if (frameTimestamps.length === 0) return targetTime;

  let closest = frameTimestamps[0];
  let minDiff = Math.abs(targetTime - closest);

  for (const ts of frameTimestamps) {
    const diff = Math.abs(targetTime - ts);
    if (diff < minDiff) {
      minDiff = diff;
      closest = ts;
    }
  }

  return closest;
};

// Rough estimate of base64 payload size (bytes) for inlineData (good enough for UI logs).
export const estimateInlineDataBytes = (frames: FrameData[]): number =>
  frames.reduce((sum, frame) => sum + Math.floor(frame.data.length * 0.75), 0);

export const buildBatchPrompt = (params: {
  validTimestampsList: string;
  timeWindowStart: number;
  timeWindowEnd: number;
  batchIndex: number;
  totalBatches: number;
  coveredUntilSeconds: number;
  includeDocumentFields: boolean;
  previousStepsSummary?: string;
}): string => {
  const window = `[${params.timeWindowStart.toFixed(2)}s → ${params.timeWindowEnd.toFixed(2)}s]`;
  const alreadyCovered =
    params.coveredUntilSeconds > 0 ? `Already covered up to: ${params.coveredUntilSeconds.toFixed(2)}s` : "";

  const outputInstruction = params.includeDocumentFields
    ? "Return a full SOP JSON document."
    : "Return ONLY JSON with this shape: { \"steps\": [ ... ] } (no title/purpose/audience/etc).";

  return `
    You are an expert Technical Writer.
    I am providing a sequence of video frames extracted from a tutorial.
    Each image comes with a timestamp. Use these visual cues to reconstruct the Standard Operating Procedure.

    BATCH: ${params.batchIndex + 1}/${params.totalBatches}
    TIME WINDOW: ${window}
    ${alreadyCovered}

    ${
      params.previousStepsSummary
        ? `ALREADY GENERATED STEPS (DO NOT REPEAT):\n${params.previousStepsSummary}\n`
        : ""
    }

    AVAILABLE FRAME TIMESTAMPS (in seconds): [${params.validTimestampsList}]

    OUTPUT:
    - ${outputInstruction}

    CRITICAL RULES:
    1. READ THE SCREEN: The images are high resolution. Look closely at button names, menu items, and input fields.
    2. Extract exact UI labels into the 'uiLabels' array.
    3. TIMING IS CRITICAL:
       - You MUST use ONLY timestamps from the AVAILABLE FRAME TIMESTAMPS list above.
       - Set 'startTime' to the EXACT timestamp of the frame that BEST shows the action being performed.
       - Do NOT interpolate, round, or create new timestamps.
    4. Create steps ONLY within the TIME WINDOW for this batch.
       - Do NOT create steps that start before ${params.timeWindowStart.toFixed(2)}s.
       - Do NOT create steps that end after ${params.timeWindowEnd.toFixed(2)}s.
       - If overlap frames show actions already covered in ALREADY GENERATED STEPS, SKIP them and continue.
    5. Do not summarize. Create actionable, numbered steps.
    6. Define the 'expectedResult' for every action showing what user should see AFTER completing the step.

    EXAMPLE: If frames are at [0.00, 0.40, 0.80, 1.20], use 0.40 or 0.80, NOT 0.55 or 1.00.
  `;
};

export const buildParts = (prompt: string, frames: FrameData[]): any[] => {
  // Build the multimodal payload: Interleave Text(Timestamp) and Image
  const parts: any[] = [{ text: prompt }];

  frames.forEach((frame) => {
    parts.push({ text: `[TIMESTAMP: ${frame.timestamp.toFixed(2)}s]` });
    parts.push({
      inlineData: {
        mimeType: frame.mimeType,
        data: frame.data,
      },
    });
  });

  return parts;
};

export const normalizeSteps = (
  rawSteps: GeminiStep[],
  frameTimestamps: number[],
  onProgress: (msg: string) => void,
  batchLabel: string
): NormalizedStep[] => {
  return (rawSteps || [])
    .map((step, index) => {
      const rawStartTime = Number(step.startTime) || 0;
      const rawEndTime = Number(step.endTime) || rawStartTime;

      const alignedStartTime = findClosestFrameTimestamp(rawStartTime, frameTimestamps);
      const alignedEndTime = findClosestFrameTimestamp(rawEndTime, frameTimestamps);

      if (Math.abs(rawStartTime - alignedStartTime) > 0.01) {
        onProgress(
          `${batchLabel} step ${index + 1}: Aligned ${rawStartTime.toFixed(2)}s → ${alignedStartTime.toFixed(2)}s`
        );
      }

      // Ensure time ordering is sane for the editor/timeline.
      const startTime = alignedStartTime;
      const endTime = alignedEndTime < startTime ? startTime : alignedEndTime;

      return {
        action: (step.action || "").trim(),
        expectedResult: (step.expectedResult || "").trim(),
        startTime,
        endTime,
        uiLabels: step.uiLabels || [],
        warnings: step.warnings || [],
        troubleshooting: step.troubleshooting || [],
      };
    })
    .filter((s) => s.action.length > 0 && s.expectedResult.length > 0);
};

export const dedupeSteps = (steps: NormalizedStep[]): NormalizedStep[] => {
  const seen = new Set<string>();
  const deduped: NormalizedStep[] = [];

  for (const step of steps) {
    const key = `${step.startTime.toFixed(2)}|${step.action.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(step);
  }

  return deduped;
};

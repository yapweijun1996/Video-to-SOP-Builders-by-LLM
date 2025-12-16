import { GoogleGenAI } from "@google/genai";
import { AiUsageReporter, INITIAL_SOP, SopDocument, VideoAnalysisSettings } from "../types";
import { createId } from "../utils/id";
import { parseJsonWithRepair } from "../utils/safeJson";
import { normalizeVideoAnalysisSettings } from "../utils/videoAnalysis";
import { extractHighResFrameBatchesForAI } from "./mediaService";
import {
  buildBatchPrompt,
  buildParts,
  dedupeSteps,
  estimateInlineDataBytes,
  GeminiStep,
  normalizeSteps,
  NormalizedStep,
  sopSchema,
  sopStepsOnlySchema,
} from "./geminiSopSupport";

const buildRecentStepsSummary = (steps: NormalizedStep[], limit: number): string => {
  const recent = steps.slice(-limit);
  return recent
    .map((s) => {
      const ui = s.uiLabels && s.uiLabels.length > 0 ? ` UI: ${s.uiLabels.join(", ")}` : "";
      return `- [${s.startTime.toFixed(2)} → ${s.endTime.toFixed(2)}] ${s.action}${ui}`;
    })
    .join("\n");
};

export const generateSopFromVideo = async (
  apiKey: string,
  videoFile: File,
  onProgress: (msg: string) => void,
  analysisSettings?: Partial<VideoAnalysisSettings>,
  usage?: AiUsageReporter
): Promise<SopDocument> => {
  const ai = new GoogleGenAI({ apiKey });
  const settings = normalizeVideoAnalysisSettings(analysisSettings);

  // STEP 1: Extract High Quality Frames (streamed in batches to avoid high memory usage)
  onProgress("Initializing video processing engine...");

  // Using 2.5 Flash as it is excellent for multimodal video analysis and faster
  const modelId = settings.modelId;

  // Some models may reject extremely large maxOutputTokens. We retry once without it if needed.
  const generateContent = async (args: {
    parts: any[];
    responseSchema: any;
    batchLabel: string;
  }) => {
    try {
      return await ai.models.generateContent({
        model: modelId,
        contents: { parts: args.parts },
        config: {
          responseMimeType: "application/json",
          responseSchema: args.responseSchema,
          temperature: 0.1, // Lower temperature for more precise timestamp selection
          maxOutputTokens: settings.maxOutputTokens,
        },
      });
    } catch (error: any) {
      const msg = String(error?.message || error);
      const looksLikeTokenConfigError =
        msg.toLowerCase().includes("maxoutputtokens") ||
        msg.toLowerCase().includes("max output tokens") ||
        msg.toLowerCase().includes("invalid argument");

      if (!looksLikeTokenConfigError) throw error;

      onProgress(`${args.batchLabel}: maxOutputTokens rejected by model, retrying without maxOutputTokens...`);
      return await ai.models.generateContent({
        model: modelId,
        contents: { parts: args.parts },
        config: {
          responseMimeType: "application/json",
          responseSchema: args.responseSchema,
          temperature: 0.1,
        },
      });
    }
  };

  try {
    const allSteps: NormalizedStep[] = [];
    let contextSteps: NormalizedStep[] = [];
    let docFields: Partial<SopDocument> = {};
    let coveredUntilSeconds = 0;
    let processedBatches = 0;

    const maxJsonParseAttempts = 2;

    for await (const batch of extractHighResFrameBatchesForAI(videoFile, onProgress, settings)) {
      processedBatches += 1;
      const batchFrames = batch.frames;
      if (batchFrames.length === 0) continue;
      const baseBatchLabel = `Batch ${batch.batchIndex + 1}/${batch.batchCount}`;

      const batchTimestamps = batchFrames.map((f) => f.timestamp);
      const timeWindowStart = batchTimestamps[0] ?? 0;
      const timeWindowEnd = batchTimestamps[batchTimestamps.length - 1] ?? timeWindowStart;

      const validTimestampsList = batchTimestamps.map((t) => t.toFixed(2)).join(", ");
      const previousStepsSummary =
        batch.batchIndex > 0 && contextSteps.length > 0 ? buildRecentStepsSummary(contextSteps, 8) : undefined;
      const prompt = buildBatchPrompt({
        validTimestampsList,
        timeWindowStart,
        timeWindowEnd,
        batchIndex: batch.batchIndex,
        totalBatches: batch.batchCount,
        coveredUntilSeconds,
        includeDocumentFields: batch.batchIndex === 0,
        previousStepsSummary,
      });

      const parts = buildParts(prompt, batchFrames);
      const approxMb = (estimateInlineDataBytes(batchFrames) / 1024 / 1024).toFixed(1);

      let parsed: Partial<SopDocument> & { steps?: GeminiStep[] } | null = null;

      for (let attempt = 1; attempt <= maxJsonParseAttempts; attempt++) {
        const batchLabel = attempt === 1 ? baseBatchLabel : `${baseBatchLabel} (retry ${attempt})`;
        onProgress(`${batchLabel}: Connecting to Gemini API (${modelId})...`);
        onProgress(`${batchLabel}: Sending ${batchFrames.length} frames (~${approxMb} MB inline images)...`);

        const requestStartedAt = Date.now();
        const response = await generateContent({
          parts,
          responseSchema: batch.batchIndex === 0 ? sopSchema : sopStepsOnlySchema,
          batchLabel,
        });

        const elapsedSeconds = (Date.now() - requestStartedAt) / 1000;
        onProgress(`${batchLabel}: Response received in ${elapsedSeconds.toFixed(1)}s. Parsing JSON...`);

        // Record usage (tokens may be undefined depending on API response).
        usage?.onUsage({
          id: createId("usage"),
          runId: usage.runId,
          createdAt: Date.now(),
          modelId,
          phase: "initial",
          label: batchLabel,
          elapsedSeconds,
          frameCount: batchFrames.length,
          inlineImageBytes: estimateInlineDataBytes(batchFrames),
          promptTokens: response.usageMetadata?.promptTokenCount,
          candidateTokens: response.usageMetadata?.candidatesTokenCount,
          totalTokens: response.usageMetadata?.totalTokenCount,
        });

        if (!response.text) {
          onProgress(`${batchLabel}: Empty response text, retrying...`);
          continue;
        }

        try {
          parsed = parseJsonWithRepair(response.text, batchLabel) as Partial<SopDocument> & { steps?: GeminiStep[] };
          break;
        } catch (error: any) {
          const msg = String(error?.message || error);
          onProgress(`${batchLabel}: Invalid JSON (${msg}).`);
          if (attempt < maxJsonParseAttempts) onProgress(`${batchLabel}: Retrying...`);
        }
      }

      if (!parsed) throw new Error(`${baseBatchLabel}: Failed to parse JSON after ${maxJsonParseAttempts} attempt(s)`);

      if (batch.batchIndex === 0) docFields = parsed;

      const rawSteps = (parsed.steps || []) as GeminiStep[];
      onProgress(`${baseBatchLabel}: Parsed ${rawSteps.length} steps. Aligning timestamps...`);

      const processed = normalizeSteps(rawSteps, batchTimestamps, onProgress, baseBatchLabel);
      allSteps.push(...processed);
      contextSteps = dedupeSteps([...contextSteps, ...processed]).sort((a, b) => a.startTime - b.startTime);

      coveredUntilSeconds = Math.max(coveredUntilSeconds, timeWindowEnd);
    }

    if (processedBatches === 0) throw new Error("No frames extracted from video");

    const mergedSteps = dedupeSteps(allSteps).sort((a, b) => a.startTime - b.startTime);

    const processedSteps = mergedSteps.map((step, index) => ({
      id: `step-${Date.now()}-${index}`,
      order: index + 1,
      action: step.action,
      expectedResult: step.expectedResult,
      startTime: step.startTime,
      endTime: step.endTime,
      uiLabels: step.uiLabels,
      warnings: step.warnings,
      troubleshooting: step.troubleshooting,
      screenshots: [],
    }));

    onProgress(`Final result: ${processedSteps.length} steps (merged across ${processedBatches} batch(es)).`);

    return {
      ...INITIAL_SOP,
      ...docFields,
      steps: processedSteps,
    } as SopDocument;
  } catch (error) {
    console.error("Gemini Generation Error:", error);
    throw error;
  }
};

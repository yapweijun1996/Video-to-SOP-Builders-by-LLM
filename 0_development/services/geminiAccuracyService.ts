import { GoogleGenAI } from "@google/genai";
import { AiUsageReporter, SopDocument, SopStep, VideoAnalysisSettings } from "../types";
import { createId } from "../utils/id";
import { parseJsonWithRepair } from "../utils/safeJson";
import { normalizeVideoAnalysisSettings } from "../utils/videoAnalysis";
import { extractHighResFrameBatchesForAI, FrameData } from "./mediaService";
import {
  buildGapFillPrompt,
  buildMetadataPromptFromSteps,
  buildRefineStepsPrompt,
  refineStepsSchema,
  sopMetadataSchema,
} from "./geminiAccuracySupport";
import { GeminiStep, normalizeSteps, sopStepsOnlySchema, dedupeSteps, NormalizedStep, estimateInlineDataBytes, buildParts } from "./geminiSopSupport";
import {
  buildScreenshotParts,
  buildStepsContext,
  chunkArray,
  getVideoDurationSeconds,
  mergeStepsPreserveExisting,
  parseDataUrl,
} from "./geminiAccuracyUtils";

/**
 * Second pass (accuracy mode):
 * 1) Refine step text + uiLabels using step screenshots.
 * 2) Scan large gaps and generate missing steps for those windows.
 * 3) Re-generate title/purpose/prerequisites based on the final step list.
 */
export const refineSopForAccuracy = async (
  apiKey: string,
  videoFile: File,
  sop: SopDocument,
  onProgress: (msg: string) => void,
  analysisSettings?: Partial<VideoAnalysisSettings>,
  usage?: AiUsageReporter
): Promise<SopDocument> => {
  const settings = normalizeVideoAnalysisSettings(analysisSettings);
  if (!settings.enableRefinePass) return sop;

  const ai = new GoogleGenAI({ apiKey });
  const modelId = settings.modelId;

  const generateContent = async (args: {
    parts: any[];
    responseSchema: any;
    label: string;
    maxOutputTokens?: number;
  }) => {
    try {
      return await ai.models.generateContent({
        model: modelId,
        contents: { parts: args.parts },
        config: {
          responseMimeType: "application/json",
          responseSchema: args.responseSchema,
          temperature: 0.1,
          maxOutputTokens: args.maxOutputTokens ?? settings.maxOutputTokens,
        },
      });
    } catch (error: any) {
      const msg = String(error?.message || error);
      const looksLikeTokenConfigError =
        msg.toLowerCase().includes("maxoutputtokens") ||
        msg.toLowerCase().includes("max output tokens") ||
        msg.toLowerCase().includes("invalid argument");

      if (!looksLikeTokenConfigError) throw error;

      onProgress(`${args.label}: maxOutputTokens rejected by model, retrying without maxOutputTokens...`);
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

  // --- Pass 2A: Refine existing steps using screenshots ---
  const stepsSorted = [...sop.steps].sort((a, b) => a.startTime - b.startTime);
  const stepsWithShots = stepsSorted.filter((s) => s.screenshots && s.screenshots.length > 0);

  onProgress(`Accuracy pass: refining ${stepsWithShots.length} step(s) using screenshots...`);

  const refinedStepsMap = new Map<string, Partial<SopStep>>();
  const stepBatches = chunkArray(stepsWithShots, 6);

  for (let i = 0; i < stepBatches.length; i++) {
    const batch = stepBatches[i];
    const label = `Refine ${i + 1}/${stepBatches.length}`;
    const prompt = buildRefineStepsPrompt(batch);
    const parts = buildScreenshotParts(prompt, batch);
    const screenshotFrames: FrameData[] = batch
      .map((s) => s.screenshots?.[0])
      .filter((sc) => Boolean(sc?.dataUrl))
      .map((sc) => {
        const { mimeType, base64Data } = parseDataUrl(sc!.dataUrl);
        return { mimeType, data: base64Data, timestamp: sc!.timestamp };
      });

    onProgress(`${label}: sending ${batch.length} screenshot(s)...`);
    const requestStartedAt = Date.now();
    const response = await generateContent({ parts, responseSchema: refineStepsSchema, label });
    const elapsedSeconds = (Date.now() - requestStartedAt) / 1000;
    if (!response.text) throw new Error(`${label}: Empty response from AI`);

    usage?.onUsage({
      id: createId("usage"),
      runId: usage.runId,
      createdAt: Date.now(),
      modelId,
      phase: "refine",
      label,
      elapsedSeconds,
      screenshotCount: screenshotFrames.length,
      inlineImageBytes: estimateInlineDataBytes(screenshotFrames),
      promptTokens: response.usageMetadata?.promptTokenCount,
      candidateTokens: response.usageMetadata?.candidatesTokenCount,
      totalTokens: response.usageMetadata?.totalTokenCount,
    });

    const parsed = parseJsonWithRepair<{ steps?: any[] }>(response.text, label);
    for (const step of parsed.steps || []) {
      if (typeof step?.id !== "string") continue;
      refinedStepsMap.set(step.id, step);
    }
  }

  const refinedSteps = stepsSorted.map((s) => {
    const refined = refinedStepsMap.get(s.id);
    if (!refined) return s;

    // Keep timestamps stable (screenshots are captured at these times).
    return {
      ...s,
      action: (refined.action || s.action).trim(),
      expectedResult: (refined.expectedResult || s.expectedResult).trim(),
      uiLabels: Array.isArray(refined.uiLabels) ? refined.uiLabels : s.uiLabels,
      warnings: Array.isArray(refined.warnings) ? refined.warnings : s.warnings,
      troubleshooting: Array.isArray(refined.troubleshooting) ? refined.troubleshooting : s.troubleshooting,
    };
  });

  // --- Pass 2B: Fill missing steps in large gaps ---
  const durationSeconds = await getVideoDurationSeconds(videoFile);
  const gapMinSeconds = Math.max(6, settings.secondsPerFrame * 20);

  const gaps: { start: number; end: number; prev?: SopStep; next?: SopStep }[] = [];
  const first = refinedSteps[0];
  if (first && first.startTime > gapMinSeconds) gaps.push({ start: 0, end: first.startTime, next: first });

  for (let i = 0; i < refinedSteps.length - 1; i++) {
    const prev = refinedSteps[i];
    const next = refinedSteps[i + 1];
    const prevEnd = Math.max(prev.startTime, prev.endTime);
    const gapStart = prevEnd;
    const gapEnd = next.startTime;
    if (gapEnd - gapStart > gapMinSeconds) gaps.push({ start: gapStart, end: gapEnd, prev, next });
  }

  const last = refinedSteps[refinedSteps.length - 1];
  if (last) {
    const lastEnd = Math.max(last.startTime, last.endTime);
    if (durationSeconds - lastEnd > gapMinSeconds) gaps.push({ start: lastEnd, end: durationSeconds, prev: last });
  }

  let mergedSteps: SopStep[] = refinedSteps;
  if (gaps.length > 0) {
    onProgress(`Accuracy pass: scanning ${gaps.length} gap(s) (> ${gapMinSeconds.toFixed(1)}s) for missing steps...`);
  }

  for (let gapIndex = 0; gapIndex < gaps.length; gapIndex++) {
    const gap = gaps[gapIndex];
    const label = `Gap ${gapIndex + 1}/${gaps.length}`;

    const prevSummary = gap.prev ? buildStepsContext([gap.prev], 1) : undefined;
    const nextSummary = gap.next ? buildStepsContext([gap.next], 1) : undefined;

    const avoidSummary = buildStepsContext(
      mergedSteps.filter((s) => s.startTime >= gap.start - 2 && s.startTime <= gap.end + 2),
      12
    );

    const newStepsNormalized: NormalizedStep[] = [];

    for await (const frameBatch of extractHighResFrameBatchesForAI(
      videoFile,
      onProgress,
      settings,
      { startSeconds: gap.start, endSeconds: gap.end, label }
    )) {
      const requestLabel = `${label} batch ${frameBatch.batchIndex + 1}/${frameBatch.batchCount}`;
      const batchFrames = frameBatch.frames;
      const batchTimestamps = batchFrames.map((f) => f.timestamp);
      const validTimestampsList = batchTimestamps.map((t) => t.toFixed(2)).join(", ");

      const prompt = buildGapFillPrompt({
        validTimestampsList,
        timeWindowStart: gap.start,
        timeWindowEnd: gap.end,
        previousStepSummary: prevSummary,
        nextStepSummary: nextSummary,
        avoidStepsSummary: avoidSummary,
      });

      const parts = buildParts(prompt, batchFrames as FrameData[]);
      const approxMb = (estimateInlineDataBytes(batchFrames) / 1024 / 1024).toFixed(1);
      onProgress(`${requestLabel}: sending ${batchFrames.length} frames (~${approxMb} MB)...`);

      const requestStartedAt = Date.now();
      const response = await generateContent({ parts, responseSchema: sopStepsOnlySchema, label: requestLabel });
      const elapsedSeconds = (Date.now() - requestStartedAt) / 1000;
      if (!response.text) throw new Error(`${label}: Empty response from AI`);

      usage?.onUsage({
        id: createId("usage"),
        runId: usage.runId,
        createdAt: Date.now(),
        modelId,
        phase: "gapFill",
        label: requestLabel,
        elapsedSeconds,
        frameCount: batchFrames.length,
        inlineImageBytes: estimateInlineDataBytes(batchFrames),
        promptTokens: response.usageMetadata?.promptTokenCount,
        candidateTokens: response.usageMetadata?.candidatesTokenCount,
        totalTokens: response.usageMetadata?.totalTokenCount,
      });

      const parsed = parseJsonWithRepair<{ steps?: GeminiStep[] }>(response.text, requestLabel);
      const processed = normalizeSteps(parsed.steps || [], batchTimestamps, onProgress, label);
      newStepsNormalized.push(...processed);
    }

    const dedupedNew = dedupeSteps(newStepsNormalized).sort((a, b) => a.startTime - b.startTime);
    if (dedupedNew.length === 0) continue;

    const newSopSteps: SopStep[] = dedupedNew.map((s, idx) => ({
      id: `step-${Date.now()}-gap-${gapIndex}-${idx}`,
      order: 0,
      action: s.action,
      expectedResult: s.expectedResult,
      startTime: s.startTime,
      endTime: s.endTime,
      uiLabels: s.uiLabels,
      warnings: s.warnings,
      troubleshooting: s.troubleshooting,
      screenshots: [],
    }));

    mergedSteps = mergeStepsPreserveExisting(mergedSteps, newSopSteps);
    onProgress(`${label}: added ${newSopSteps.length} missing step(s).`);
  }

  // --- Pass 2C: Re-generate title/purpose/prerequisites based on final steps ---
  const metaMaxTokens = Math.min(settings.maxOutputTokens, 4096);
  onProgress(`Accuracy pass: generating final title/purpose/prerequisites from steps... (${mergedSteps.length} steps)`);
  const metaParts: any[] = [{ text: buildMetadataPromptFromSteps(mergedSteps) }];
  const metaStart = Date.now();
  const metaResponse = await generateContent({
    parts: metaParts,
    responseSchema: sopMetadataSchema,
    label: "Metadata",
    maxOutputTokens: metaMaxTokens,
  });
  if (!metaResponse.text) throw new Error("Metadata: Empty response from AI");
  const metaElapsedSeconds = (Date.now() - metaStart) / 1000;
  onProgress(`Metadata: response received in ${metaElapsedSeconds.toFixed(1)}s.`);

  usage?.onUsage({
    id: createId("usage"),
    runId: usage.runId,
    createdAt: Date.now(),
    modelId,
    phase: "metadata",
    label: "Metadata",
    elapsedSeconds: metaElapsedSeconds,
    promptTokens: metaResponse.usageMetadata?.promptTokenCount,
    candidateTokens: metaResponse.usageMetadata?.candidatesTokenCount,
    totalTokens: metaResponse.usageMetadata?.totalTokenCount,
  });

  const meta = parseJsonWithRepair<Partial<SopDocument>>(metaResponse.text, "Metadata");

  return {
    ...sop,
    ...meta,
    steps: mergedSteps,
  } as SopDocument;
};

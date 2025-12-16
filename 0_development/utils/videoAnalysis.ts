import { DEFAULT_VIDEO_ANALYSIS_SETTINGS, VideoAnalysisSettings } from "../types";

// Small helpers to keep user-provided settings safe and predictable.
const toFiniteNumber = (value: unknown): number | null => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
};

const toPositiveInt = (value: unknown, fallback: number): number => {
  const n = toFiniteNumber(value);
  if (n === null) return fallback;
  return Math.max(1, Math.floor(n));
};

const toPositiveNumber = (value: unknown, fallback: number): number => {
  const n = toFiniteNumber(value);
  if (n === null) return fallback;
  // Allow decimals, but never allow 0/negative which would break sampling math.
  return Math.max(Number.EPSILON, n);
};

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = toFiniteNumber(value);
  if (n === null) return fallback;
  const asInt = Math.floor(n);
  return Math.min(max, Math.max(min, asInt));
};

/**
 * Normalizes settings (types + ranges) so downstream logic doesn't need defensive checks everywhere.
 */
export const normalizeVideoAnalysisSettings = (
  overrides?: Partial<VideoAnalysisSettings>
): VideoAnalysisSettings => {
  const merged = { ...DEFAULT_VIDEO_ANALYSIS_SETTINGS, ...(overrides || {}) };

  const maxFramesPerRequest = toPositiveInt(
    merged.maxFramesPerRequest,
    DEFAULT_VIDEO_ANALYSIS_SETTINGS.maxFramesPerRequest
  );

  // Backward compatible: older settings used `minIntervalSeconds`, we treat it as `secondsPerFrame`.
  const legacySecondsPerFrame = (overrides as any)?.minIntervalSeconds;
  const secondsPerFrame = toPositiveNumber(
    merged.secondsPerFrame ?? legacySecondsPerFrame,
    DEFAULT_VIDEO_ANALYSIS_SETTINGS.secondsPerFrame
  );

  // Allow users to type custom model ids (e.g., when Google releases a new model).
  const modelId =
    typeof merged.modelId === "string" && merged.modelId.trim().length > 0
      ? merged.modelId.trim()
      : DEFAULT_VIDEO_ANALYSIS_SETTINGS.modelId;

  const maxOutputTokens = clampInt(
    merged.maxOutputTokens,
    1,
    1_000_000,
    DEFAULT_VIDEO_ANALYSIS_SETTINGS.maxOutputTokens
  );

  // Prefer PNG for UI text; still allow JPEG if user explicitly chooses it.
  const imageMimeType =
    merged.imageMimeType === "image/jpeg" || merged.imageMimeType === "image/png"
      ? merged.imageMimeType
      : DEFAULT_VIDEO_ANALYSIS_SETTINGS.imageMimeType;

  // 0 = use original width (no downscale). We still clamp to a sane upper bound to avoid accidental huge numbers.
  const maxWidthPx = clampInt(merged.maxWidthPx, 0, 10_000, DEFAULT_VIDEO_ANALYSIS_SETTINGS.maxWidthPx);

  // Overlap must be smaller than the batch size, otherwise batching can't progress.
  const overlapFrames = clampInt(
    merged.overlapFrames,
    0,
    Math.max(0, maxFramesPerRequest - 1),
    DEFAULT_VIDEO_ANALYSIS_SETTINGS.overlapFrames
  );

  const enableRefinePass = Boolean((merged as any).enableRefinePass);

  return {
    secondsPerFrame,
    modelId,
    maxOutputTokens,
    imageMimeType,
    maxWidthPx,
    maxFramesPerRequest,
    overlapFrames,
    enableRefinePass,
  };
};

/**
 * Computes a deterministic sampling plan:
 * - Sample by secondsPerFrame (fixed interval)
 * - Includes both start and end of the video (end is clamped when seeking)
 */
export const planFrameSampling = (
  durationSeconds: number,
  settings: Partial<VideoAnalysisSettings>
): { frameCount: number; intervalSeconds: number; batchCount: number } => {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return { frameCount: 0, intervalSeconds: 0, batchCount: 0 };
  }

  const normalized = normalizeVideoAnalysisSettings(settings);

  // We intentionally add an "end frame" if the last interval doesn't land near the end,
  // so the model still sees the final UI state (common in tutorials).
  const endEpsilonSeconds = 0.001;
  const baseCount = Math.floor(durationSeconds / normalized.secondsPerFrame) + 1; // includes 0s
  const lastTime = (baseCount - 1) * normalized.secondsPerFrame;
  const includeEndFrame = durationSeconds - lastTime > endEpsilonSeconds;
  const frameCount = includeEndFrame ? baseCount + 1 : baseCount;
  const intervalSeconds = normalized.secondsPerFrame;

  const batchCount = countBatches(frameCount, normalized.maxFramesPerRequest, normalized.overlapFrames);
  return { frameCount, intervalSeconds, batchCount };
};

const countBatches = (itemCount: number, batchSize: number, overlap: number): number => {
  if (itemCount <= 0) return 0;
  if (itemCount <= batchSize) return 1;

  const safeBatchSize = Math.max(1, Math.floor(batchSize));
  const safeOverlap = Math.min(Math.max(0, Math.floor(overlap)), safeBatchSize - 1);
  const step = Math.max(1, safeBatchSize - safeOverlap);

  // First batch covers `batchSize` items, each subsequent batch adds `step` new items.
  return 1 + Math.ceil((itemCount - safeBatchSize) / step);
};

/**
 * Chunks an array into batches with a configurable overlap.
 * Useful when a single Gemini request would be too large.
 */
export const chunkWithOverlap = <T>(
  items: T[],
  batchSize: number,
  overlap: number
): T[][] => {
  const safeBatchSize = Math.max(1, Math.floor(batchSize));
  const safeOverlap = Math.min(Math.max(0, Math.floor(overlap)), safeBatchSize - 1);
  const step = Math.max(1, safeBatchSize - safeOverlap);

  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += step) {
    const chunk = items.slice(start, start + safeBatchSize);
    chunks.push(chunk);
    if (start + safeBatchSize >= items.length) break;
  }

  return chunks;
};

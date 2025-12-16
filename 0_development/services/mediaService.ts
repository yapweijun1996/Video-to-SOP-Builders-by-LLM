import { SopStep, SopScreenshot, VideoAnalysisSettings } from "../types";
import { normalizeVideoAnalysisSettings, planFrameSampling } from "../utils/videoAnalysis";

// Exported frame data type for type safety
export interface FrameData {
  mimeType: string;
  data: string;
  timestamp: number;
}

export interface FrameBatch {
  batchIndex: number;
  batchCount: number;
  totalFramesEstimate: number;
  frames: FrameData[];
}

// Helper to create video element
const createVideoElement = (videoUrl: string): Promise<HTMLVideoElement> => {
  const video = document.createElement("video");
  video.src = videoUrl;
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = "anonymous";
  return new Promise((resolve, reject) => {
    video.onloadedmetadata = () => resolve(video);
    video.onerror = () => reject(new Error("Failed to load video metadata"));
  });
};

// Seeking exactly to `duration` can be flaky in browsers; keep a tiny margin.
const SEEK_END_EPSILON_SECONDS = 0.001;

const waitForSeeked = (video: HTMLVideoElement): Promise<void> =>
  new Promise((resolve) => {
    const handler = () => {
      video.removeEventListener("seeked", handler);
      resolve();
    };
    video.addEventListener("seeked", handler);
  });

/**
 * Extracts high-resolution frames in batches for AI analysis.
 * This keeps memory bounded for long videos (we don't store every frame at once).
 */
export async function* extractHighResFrameBatchesForAI(
  videoFile: File,
  onProgress: (msg: string) => void,
  analysisSettings?: Partial<VideoAnalysisSettings>,
  timeRange?: { startSeconds: number; endSeconds: number; label?: string }
): AsyncGenerator<FrameBatch, void, void> {
  const videoUrl = URL.createObjectURL(videoFile);
  const settings = normalizeVideoAnalysisSettings(analysisSettings);

  let video: HTMLVideoElement | null = null;

  try {
    video = await createVideoElement(videoUrl);

	    const canvas = document.createElement("canvas");
	    const ctx = canvas.getContext("2d");
	    if (!ctx) throw new Error("Canvas context missing");

	    // For accuracy (UI text), prefer higher resolution + lossless PNG if selected.
	    // We still allow downscaling via maxWidthPx to avoid pathological memory usage.
	    const maxWidthPx = settings.maxWidthPx === 0 ? video.videoWidth : settings.maxWidthPx;
	    const ratio = video.videoWidth / video.videoHeight;
	    const width = Math.min(video.videoWidth, maxWidthPx);
	    const height = width / ratio;

	    canvas.width = width;
	    canvas.height = height;

	    const totalDuration = video.duration;
	    if (!Number.isFinite(totalDuration) || totalDuration <= 0) {
	      throw new Error("Invalid video duration (unable to sample frames)");
	    }

	    const rangeStart = Math.max(0, Math.min(timeRange?.startSeconds ?? 0, totalDuration));
	    const rangeEnd = Math.max(rangeStart, Math.min(timeRange?.endSeconds ?? totalDuration, totalDuration));
	    const safeRangeEnd = Math.min(rangeEnd, Math.max(0, totalDuration - SEEK_END_EPSILON_SECONDS));
	    const rangeDuration = Math.max(0, safeRangeEnd - rangeStart);

	    const plan =
	      rangeDuration <= 0
	        ? { frameCount: 1, intervalSeconds: settings.secondsPerFrame, batchCount: 1 }
	        : planFrameSampling(rangeDuration, settings);
	    onProgress(
	      `${timeRange?.label ? `${timeRange.label} · ` : ""}Sampling plan: ${settings.imageMimeType}, ${Math.round(
	        width
	      )}px wide, every ${settings.secondsPerFrame.toFixed(2)}s (~${plan.frameCount} frames, ${
	        plan.batchCount
	      } request${
	        plan.batchCount === 1 ? "" : "s"
	      })`
	    );

    const maxFramesPerRequest = settings.maxFramesPerRequest;
    const overlapFrames = settings.overlapFrames;

    let batchIndex = 0;
    let framesExtracted = 0;
    let newFramesInCurrentBatch = 0;
    let currentBatch: FrameData[] = [];

    const pushFrame = async (timestamp: number): Promise<FrameBatch | null> => {
      video!.currentTime = timestamp;
      await waitForSeeked(video!);

	      ctx.drawImage(video!, 0, 0, width, height);

	      // PNG is lossless (best for UI labels). JPEG is optional for speed/size.
	      const dataUrl =
	        settings.imageMimeType === "image/jpeg"
	          ? canvas.toDataURL("image/jpeg", 0.95)
	          : canvas.toDataURL("image/png");
	      const base64Data = dataUrl.split(",")[1];

	      currentBatch.push({
	        mimeType: settings.imageMimeType,
	        data: base64Data,
	        timestamp,
	      });

      framesExtracted += 1;
      newFramesInCurrentBatch += 1;

      if (framesExtracted % 5 === 0) {
        onProgress(`Extracted frame: ${framesExtracted}/${plan.frameCount} [${timestamp.toFixed(1)}s]`);
      }

      if (currentBatch.length >= maxFramesPerRequest) {
        const fullBatch: FrameBatch = {
          batchIndex,
          batchCount: plan.batchCount,
          totalFramesEstimate: plan.frameCount,
          frames: currentBatch,
        };

        batchIndex += 1;
        newFramesInCurrentBatch = 0;
        currentBatch = overlapFrames > 0 ? currentBatch.slice(-overlapFrames) : [];
        return fullBatch;
      }

      return null;
    };

	    // Fixed-interval sampling within the requested range.
	    // We also force an "end frame" to capture the final UI state of that range.
	    if (rangeDuration <= 0) {
	      const maybeBatch = await pushFrame(rangeStart);
	      if (maybeBatch) yield maybeBatch;
	    } else {
	      for (let offset = 0; offset < rangeDuration - SEEK_END_EPSILON_SECONDS; offset += settings.secondsPerFrame) {
	        const t = Math.max(0, Math.min(rangeStart + offset, safeRangeEnd));
	        const maybeBatch = await pushFrame(t);
	        if (maybeBatch) yield maybeBatch;
	      }
	    }

	    const endTime = safeRangeEnd;
	    const lastTimestamp = currentBatch.length > 0 ? currentBatch[currentBatch.length - 1].timestamp : -1;
	    if (endTime - lastTimestamp > SEEK_END_EPSILON_SECONDS) {
	      const maybeBatch = await pushFrame(endTime);
	      if (maybeBatch) yield maybeBatch;
	    }

	    // Flush remaining frames (but don't flush if we only have overlap frames with no new content).
	    if (currentBatch.length > 0 && newFramesInCurrentBatch > 0) {
	      yield {
        batchIndex,
        batchCount: plan.batchCount,
        totalFramesEstimate: plan.frameCount,
        frames: currentBatch,
      };
    }
  } finally {
    URL.revokeObjectURL(videoUrl);
    video?.remove();
  }
}

/**
 * Legacy helper: returns all frames in memory (NOT recommended for long videos).
 * Prefer `extractHighResFrameBatchesForAI` to keep memory bounded.
 */
export const extractHighResFramesForAI = async (
  videoFile: File,
  onProgress: (msg: string) => void,
  analysisSettings?: Partial<VideoAnalysisSettings>
): Promise<FrameData[]> => {
  const settings = normalizeVideoAnalysisSettings(analysisSettings);
  const allFrames: FrameData[] = [];

  for await (const batch of extractHighResFrameBatchesForAI(videoFile, onProgress, settings)) {
    if (batch.batchIndex === 0 || settings.overlapFrames === 0) {
      allFrames.push(...batch.frames);
    } else {
      allFrames.push(...batch.frames.slice(settings.overlapFrames));
    }
  }

  return allFrames;
};

export const captureScreenshotsForSop = async (
  videoUrl: string,
  steps: SopStep[],
  onProgress: (current: number, total: number) => void,
  analysisSettings?: Partial<VideoAnalysisSettings>,
  options?: { onlyMissing?: boolean }
): Promise<SopStep[]> => {
  const video = await createVideoElement(videoUrl);
  const settings = normalizeVideoAnalysisSettings(analysisSettings);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");

  if (!ctx) throw new Error("Canvas 2D context not available");

  const maxWidthPx = settings.maxWidthPx === 0 ? video.videoWidth : settings.maxWidthPx;
  const ratio = video.videoWidth / video.videoHeight;
  const width = Math.min(video.videoWidth, maxWidthPx);
  const height = width / ratio;

  canvas.width = width;
  canvas.height = height;

  const updatedSteps: SopStep[] = [];

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    onProgress(i + 1, steps.length);

    // When doing a second pass that inserts new steps, we only need to capture for the new ones.
    if (options?.onlyMissing && step.screenshots && step.screenshots.length > 0) {
      updatedSteps.push(step);
      continue;
    }

    // CRITICAL FIX: Use exact start time from AI to match the analyzed frame.
    // Previously used an offset (startTime + 1.0) which caused content mismatch.
    let captureTime = step.startTime;
    
    if (captureTime > video.duration) captureTime = video.duration - 0.1;
    if (captureTime < 0) captureTime = 0;

    video.currentTime = captureTime;

    await new Promise<void>((resolve) => {
      const handler = () => {
        video.removeEventListener("seeked", handler);
        resolve();
      };
      video.addEventListener("seeked", handler);
    });

    ctx.drawImage(video, 0, 0, width, height);

    const dataUrl =
      settings.imageMimeType === "image/jpeg"
        ? canvas.toDataURL("image/jpeg", 0.95)
        : canvas.toDataURL("image/png");

    const screenshot: SopScreenshot = {
      id: `auto-${step.id}-${i}`,
      timestamp: captureTime,
      dataUrl: dataUrl,
      caption: step.action
    };

    updatedSteps.push({
      ...step,
      screenshots: [screenshot]
    });
  }

  video.remove();

  return updatedSteps;
};

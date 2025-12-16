import { AiUsageEvent, AiUsageReporter, SopDocument, VideoAnalysisSettings } from "../types";
import { createId } from "../utils/id";
import { refineSopForAccuracy } from "./geminiAccuracyService";
import { generateSopFromVideo } from "./geminiService";
import { captureScreenshotsForSop } from "./mediaService";

const withVideoUrl = async <T,>(videoFile: File, fn: (videoUrl: string) => Promise<T>): Promise<T> => {
  const url = URL.createObjectURL(videoFile);
  try {
    return await fn(url);
  } finally {
    URL.revokeObjectURL(url);
  }
};

interface RunSopPipelineParams {
  apiKey: string;
  videoFile: File;
  analysisSettings: VideoAnalysisSettings;
  onProgress: (msg: string) => void;
}

export interface SopPipelineResult {
  sop: SopDocument;
  usageEvents: AiUsageEvent[];
  runId: string;
}

/**
 * 一次完整 SOP 產生流程（含 Accuracy Pass）。
 * 這裡同時收集 Gemini API 用量資料，讓 Project 可以顯示 costing table。
 */
export const runSopPipeline = async ({
  apiKey,
  videoFile,
  analysisSettings,
  onProgress,
}: RunSopPipelineParams): Promise<SopPipelineResult> => {
  const runId = createId("run");
  const usageEvents: AiUsageEvent[] = [];

  const usage: AiUsageReporter = {
    runId,
    onUsage: (event) => usageEvents.push(event),
  };

  let sop = await generateSopFromVideo(apiKey, videoFile, onProgress, analysisSettings, usage);

  // 先抓第一輪 SOP 的截圖（Accuracy refine 會用到）。
  if (sop.steps.length > 0) {
    onProgress("Capturing screenshots...");
    sop = {
      ...sop,
      steps: await withVideoUrl(videoFile, (videoUrl) =>
        captureScreenshotsForSop(
          videoUrl,
          sop.steps,
          (current, total) => {
            if (current % 2 === 0 || current === total) onProgress(`Capturing: ${current}/${total}`);
          },
          analysisSettings
        )
      ),
    };
  }

  if (analysisSettings.enableRefinePass && sop.steps.length > 0) {
    onProgress("Accuracy pass: refining SOP for higher accuracy...");
    sop = await refineSopForAccuracy(apiKey, videoFile, sop, onProgress, analysisSettings, usage);

    // Accuracy pass 可能新增步驟，需要補抓新步驟截圖。
    const hasMissingScreenshots = sop.steps.some((s) => !s.screenshots || s.screenshots.length === 0);
    if (hasMissingScreenshots) {
      onProgress("Capturing screenshots for newly added steps...");
      sop = {
        ...sop,
        steps: await withVideoUrl(videoFile, (videoUrl) =>
          captureScreenshotsForSop(
            videoUrl,
            sop.steps,
            (current, total) => {
              if (current % 2 === 0 || current === total) onProgress(`Capturing (added): ${current}/${total}`);
            },
            analysisSettings,
            { onlyMissing: true }
          )
        ),
      };
    }
  }

  return { sop, usageEvents, runId };
};


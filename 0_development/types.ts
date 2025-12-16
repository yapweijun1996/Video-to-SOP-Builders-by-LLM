export interface SopScreenshot {
  id: string;
  timestamp: number; // Seconds in video
  dataUrl: string; // Base64 image
  caption?: string;
}

export interface SopStep {
  id: string;
  order: number;
  action: string;
  expectedResult: string;
  startTime: number; // Seconds
  endTime: number; // Seconds
  uiLabels: string[]; // Buttons, menus, etc.
  warnings: string[];
  troubleshooting: string[];
  screenshots: SopScreenshot[];
}

export interface SopDocument {
  title: string;
  purpose: string;
  audience: string;
  prerequisites: string[];
  steps: SopStep[];
  postConditions: string;
  faq: { question: string; answer: string }[];
}

export interface SopProject {
  id: string;
  name: string;
  created: number;
  updated: number;
  sop: SopDocument;
  videoBlob?: Blob; // Stored in IndexedDB, not always loaded in memory
  videoFileName?: string; // Helps restore the original file name after refresh
  videoMimeType?: string; // Helps restore correct mime type (mp4/webm) after refresh
  usageEvents?: AiUsageEvent[]; // Gemini API usage logs (tokens/bytes) per run
}

/**
 * Gemini API 用量事件（每一次 generateContent 都記一筆）。
 * 目的：讓每個專案都能回看「用量/花費」組成，方便你做準確度 vs. 成本的取捨。
 *
 * 注意：`usageMetadata` 在部分 Gemini API 情況可能是空的，所以 tokens 欄位是 optional。
 */
export type AiUsagePhase = "initial" | "refine" | "gapFill" | "metadata";

export interface AiUsageEvent {
  id: string;
  runId: string;
  createdAt: number;
  modelId: string;
  phase: AiUsagePhase;
  label: string; // e.g. "Batch 1/5", "Refine 2/8", "Gap 1/3 batch 1/2", "Metadata"
  elapsedSeconds?: number;
  frameCount?: number;
  screenshotCount?: number;
  inlineImageBytes?: number;
  promptTokens?: number;
  candidateTokens?: number;
  totalTokens?: number;
}

export interface AiUsageReporter {
  runId: string;
  onUsage: (event: AiUsageEvent) => void;
}

/**
 * Video analysis settings (frame extraction + Gemini batching).
 * Keeping this configurable avoids hard-coding a single global frame limit (e.g. 150 frames),
 * which can be too sparse for long videos.
 */
export interface VideoAnalysisSettings {
  secondsPerFrame: number; // Sampling interval (smaller = more detail, slower & costlier)
  modelId: string; // Gemini model id (allow custom input for newly released models)
  maxOutputTokens: number; // Large output budget for long/complex SOPs
  imageMimeType: "image/png" | "image/jpeg"; // PNG is lossless (best for UI text)
  maxWidthPx: number; // 0 = use original video width, otherwise downscale to this max width
  maxFramesPerRequest: number; // Gemini request batch size (keeps payload manageable)
  overlapFrames: number; // Optional overlap between batches to reduce boundary misses
  enableRefinePass: boolean; // Second pass to correct UI labels & fill missing steps
}

// Default behavior is now based on a fixed time interval (seconds per frame).
export const DEFAULT_VIDEO_ANALYSIS_SETTINGS: VideoAnalysisSettings = {
  secondsPerFrame: 0.2,
  // Default to the latest "best accuracy" model (user can override in Analysis Settings).
  modelId: "gemini-3-pro-preview",
  maxOutputTokens: 100_000,
  imageMimeType: "image/png",
  maxWidthPx: 3840,
  maxFramesPerRequest: 150,
  overlapFrames: 10,
  enableRefinePass: true,
};

// Initial empty state
export const INITIAL_SOP: SopDocument = {
  title: "Untitled SOP",
  purpose: "",
  audience: "",
  prerequisites: [],
  steps: [],
  postConditions: "",
  faq: []
};

// Available Gemini Models
export const AI_MODELS = {
  FLASH: 'gemini-2.5-flash',
  PRO: 'gemini-3-pro-preview',
  PRO_2_5: 'gemini-2.5-pro',
};

import { SopStep } from "../types";

const SEEK_END_EPSILON_SECONDS = 0.001;

export const chunkArray = <T>(items: T[], size: number): T[][] => {
  const safeSize = Math.max(1, Math.floor(size));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) chunks.push(items.slice(i, i + safeSize));
  return chunks;
};

export const parseDataUrl = (dataUrl: string): { mimeType: string; base64Data: string } => {
  const [header, base64Data] = dataUrl.split(",");
  const match = header.match(/data:(.*?);base64/);
  const mimeType = match?.[1] || "image/png";
  return { mimeType, base64Data };
};

export const buildScreenshotParts = (prompt: string, steps: SopStep[]): any[] => {
  const parts: any[] = [{ text: prompt }];

  for (const step of steps) {
    const screenshot = step.screenshots?.[0];
    if (!screenshot?.dataUrl) continue;

    const { mimeType, base64Data } = parseDataUrl(screenshot.dataUrl);
    parts.push({ text: `[STEP_ID: ${step.id}] [TIMESTAMP: ${screenshot.timestamp.toFixed(2)}s]` });
    parts.push({ inlineData: { mimeType, data: base64Data } });
  }

  return parts;
};

export const buildStepsContext = (steps: SopStep[], limit: number): string => {
  return steps
    .slice(-limit)
    .map((s) => `- [${s.startTime.toFixed(2)}→${s.endTime.toFixed(2)}] ${s.action}`)
    .join("\n");
};

export const getVideoDurationSeconds = async (videoFile: File): Promise<number> => {
  const url = URL.createObjectURL(videoFile);
  const video = document.createElement("video");
  video.src = url;
  video.muted = true;
  video.playsInline = true;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Failed to load video metadata"));
    });

    // Seeking exactly to `duration` can be flaky; keep a tiny margin.
    return Math.max(0, video.duration - SEEK_END_EPSILON_SECONDS);
  } finally {
    URL.revokeObjectURL(url);
    video.remove();
  }
};

export const mergeStepsPreserveExisting = (existing: SopStep[], added: SopStep[]): SopStep[] => {
  const existingByKey = new Map<string, SopStep>();
  for (const s of existing) {
    const key = `${s.startTime.toFixed(2)}|${s.action.toLowerCase()}`;
    existingByKey.set(key, s);
  }

  const merged: SopStep[] = [...existing];
  for (const s of added) {
    const key = `${s.startTime.toFixed(2)}|${s.action.toLowerCase()}`;
    if (existingByKey.has(key)) continue;
    merged.push(s);
  }

  merged.sort((a, b) => a.startTime - b.startTime);
  return merged.map((s, idx) => ({ ...s, order: idx + 1 }));
};


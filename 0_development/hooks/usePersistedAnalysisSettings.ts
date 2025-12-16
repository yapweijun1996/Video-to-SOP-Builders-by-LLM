import { useEffect, useState } from "react";
import { VideoAnalysisSettings } from "../types";
import { STORAGE_KEYS } from "../constants/storageKeys";
import { normalizeVideoAnalysisSettings } from "../utils/videoAnalysis";

/**
 * Analysis 設定需要跨刷新保留，否則長影片每次都要重設。
 * 這裡統一做：讀取 -> normalize -> 存回。
 */
export function usePersistedAnalysisSettings(defaultSettings: VideoAnalysisSettings) {
  const [settings, setSettings] = useState<VideoAnalysisSettings>(defaultSettings);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.analysisSettings);
      if (saved) setSettings(normalizeVideoAnalysisSettings(JSON.parse(saved)));
    } catch {
      // Ignore storage parsing errors and fall back to defaults.
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.analysisSettings, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors.
    }
  }, [settings]);

  return [settings, setSettings] as const;
}


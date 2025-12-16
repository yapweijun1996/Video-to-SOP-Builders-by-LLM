import { ExportQualityPreset, ExportQualityPresetId } from "./exportTypes";

export const DEFAULT_EXPORT_QUALITY_PRESET_ID: ExportQualityPresetId = "balanced";

export const EXPORT_QUALITY_PRESETS: ExportQualityPreset[] = [
  {
    id: "high",
    label: "高畫質",
    description: "檔案較大；UI 文字更清楚",
    includeScreenshots: true,
    maxImageWidthPx: 2200,
    imageMimeType: "image/jpeg",
    jpegQuality: 0.92,
    pdfCompression: "SLOW",
  },
  {
    id: "balanced",
    label: "平衡（建議）",
    description: "清楚度/檔案大小較平衡",
    includeScreenshots: true,
    maxImageWidthPx: 1600,
    imageMimeType: "image/jpeg",
    jpegQuality: 0.82,
    pdfCompression: "MEDIUM",
  },
  {
    id: "small",
    label: "小檔案",
    description: "更小更快，但細字可能較糊",
    includeScreenshots: true,
    maxImageWidthPx: 1100,
    imageMimeType: "image/jpeg",
    jpegQuality: 0.68,
    pdfCompression: "FAST",
  },
  {
    id: "textOnly",
    label: "純文字",
    description: "不含截圖（檔案最小）",
    includeScreenshots: false,
    maxImageWidthPx: 0,
    imageMimeType: "image/jpeg",
    jpegQuality: 0.8,
    pdfCompression: "FAST",
  },
];

export const getExportQualityPreset = (presetId?: ExportQualityPresetId) => {
  if (!presetId) return EXPORT_QUALITY_PRESETS.find((p) => p.id === DEFAULT_EXPORT_QUALITY_PRESET_ID)!;
  return (
    EXPORT_QUALITY_PRESETS.find((p) => p.id === presetId) ??
    EXPORT_QUALITY_PRESETS.find((p) => p.id === DEFAULT_EXPORT_QUALITY_PRESET_ID)!
  );
};


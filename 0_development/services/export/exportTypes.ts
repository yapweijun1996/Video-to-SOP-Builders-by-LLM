export type ExportQualityPresetId = "high" | "balanced" | "small" | "textOnly";

export type PdfImageCompression = "NONE" | "FAST" | "MEDIUM" | "SLOW";

export interface ExportQualityPreset {
  id: ExportQualityPresetId;
  label: string;
  description: string;
  includeScreenshots: boolean;
  /**
   * 控制「嵌入檔案」的圖片像素寬度（不是頁面上顯示寬度）。
   * 數值越小，PDF/DOCX 檔案越小，但文字可能較糊。
   */
  maxImageWidthPx: number;
  /**
   * 匯出時重新編碼圖片格式（通常用 JPEG 可大幅縮小檔案）。
   */
  imageMimeType: "image/jpeg" | "image/png";
  /**
   * JPEG 0~1，數值越高越清楚但檔案越大（僅 jpeg 有效）。
   */
  jpegQuality: number;
  /**
   * jsPDF addImage 的壓縮等級（僅影響 PDF）。
   */
  pdfCompression: PdfImageCompression;
}

export interface ExportOptions {
  presetId?: ExportQualityPresetId;
}


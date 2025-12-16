import { ExportQualityPreset } from "./exportTypes";

export type DocxImageFormat = "jpg" | "png";
export type PdfImageFormat = "JPEG" | "PNG";

export const getDataUrlMimeType = (dataUrl: string): string | null => {
  const match = /^data:([^;]+);base64,/.exec(dataUrl);
  return match?.[1] ?? null;
};

export const toPdfImageFormat = (mimeType: string): PdfImageFormat => (mimeType === "image/png" ? "PNG" : "JPEG");

export const toDocxImageFormat = (mimeType: string): DocxImageFormat => (mimeType === "image/png" ? "png" : "jpg");

const loadImage = (dataUrl: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to load image"));
    img.src = dataUrl;
  });

/**
 * 匯出時重新縮放/轉檔，避免把超大 PNG 原圖直接塞進 PDF/DOCX（檔案會爆大）。
 */
export const prepareImageForExport = async (
  dataUrl: string,
  preset: ExportQualityPreset
): Promise<{ dataUrl: string; width: number; height: number; mimeType: string }> => {
  const img = await loadImage(dataUrl);
  const originalW = img.width;
  const originalH = img.height;

  const maxWidth = preset.maxImageWidthPx > 0 ? preset.maxImageWidthPx : originalW;
  const targetW = Math.max(1, Math.min(originalW, maxWidth));
  const targetH = Math.max(1, Math.round((originalH * targetW) / originalW));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context not available");

  ctx.drawImage(img, 0, 0, targetW, targetH);

  const mimeType = preset.imageMimeType;
  const nextDataUrl =
    mimeType === "image/jpeg" ? canvas.toDataURL("image/jpeg", preset.jpegQuality) : canvas.toDataURL("image/png");

  return {
    dataUrl: nextDataUrl,
    width: targetW,
    height: targetH,
    mimeType,
  };
};


import jsPDF from "jspdf";
import { SopDocument } from "../../types";
import { getExportQualityPreset } from "./exportPresets";
import { ExportOptions } from "./exportTypes";
import { prepareImageForExport, toPdfImageFormat } from "./imageTransform";

export const exportToPdf = async (sop: SopDocument, options?: ExportOptions) => {
  const preset = getExportQualityPreset(options?.presetId);
  const doc = new jsPDF({ compress: true });

  // Page configuration
  const margin = 20; // mm
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - margin * 2;
  const maxY = pageHeight - margin;

  let cursorY = margin;

  const addNewPage = () => {
    doc.addPage();
    cursorY = margin;
  };

  const ensureSpace = (heightNeeded: number) => {
    if (cursorY + heightNeeded > maxY) addNewPage();
  };

  // --- Measurements (pagination) ---
  // 目標：避免「步驟文字在上一頁、截圖跑到下一頁」造成閱讀斷裂。
  // 我們在渲染前先用 jsPDF 的 splitTextToSize 估算高度，必要時提前換頁。
  const measureTextAdvance = (
    text: string,
    options: {
      fontSize?: number;
      isBold?: boolean;
      bgColor?: [number, number, number];
      paddingBottom?: number;
    } = {}
  ) => {
    const { fontSize = 12, isBold = false, bgColor, paddingBottom = 4 } = options;
    doc.setFontSize(fontSize);
    doc.setFont("helvetica", isBold ? "bold" : "normal");

    const lineHeight = fontSize * 0.3528 * 1.3;
    const lines: string[] = doc.splitTextToSize(text, contentWidth);
    const blockHeight = lines.length * lineHeight + (bgColor ? 4 : 0);
    return blockHeight + paddingBottom;
  };

  const measureImageDrawHeight = (dataUrl: string) => {
    try {
      const props = doc.getImageProperties(dataUrl);
      const ratio = props.height / props.width;

      let finalW = contentWidth;
      let finalH = finalW * ratio;

      // 圖片過高時會在 renderImage 內縮放到一頁可放下，這裡要做同樣估算。
      const maxImageHeight = maxY - margin;
      if (finalH > maxImageHeight) {
        finalH = maxImageHeight;
        finalW = finalH / ratio;
      }

      return finalH;
    } catch {
      // 避免未知格式導致整個匯出失敗；用保守值估算即可。
      return 60;
    }
  };

  const renderText = (
    text: string,
    options: {
      fontSize?: number;
      isBold?: boolean;
      color?: [number, number, number];
      bgColor?: [number, number, number];
      paddingBottom?: number;
    } = {}
  ) => {
    const { fontSize = 12, isBold = false, color = [0, 0, 0], bgColor, paddingBottom = 4 } = options;

    doc.setFontSize(fontSize);
    doc.setFont("helvetica", isBold ? "bold" : "normal");
    doc.setTextColor(color[0], color[1], color[2]);

    const lineHeight = fontSize * 0.3528 * 1.3; // pt -> mm
    const lines: string[] = doc.splitTextToSize(text, contentWidth);

    if (bgColor) {
      const blockHeight = lines.length * lineHeight + 4;
      ensureSpace(blockHeight);

      doc.setFillColor(bgColor[0], bgColor[1], bgColor[2]);
      doc.rect(margin - 2, cursorY - 2, contentWidth + 4, blockHeight, "F");

      let textY = cursorY + fontSize * 0.3528;
      lines.forEach((line) => {
        doc.text(line, margin, textY);
        textY += lineHeight;
      });

      cursorY += blockHeight + paddingBottom;
      return;
    }

    lines.forEach((line) => {
      if (cursorY + lineHeight > maxY) addNewPage();
      doc.text(line, margin, cursorY + fontSize * 0.3528);
      cursorY += lineHeight;
    });
    cursorY += paddingBottom;
  };

  const renderImage = async (dataUrl: string) => {
    const processed = await prepareImageForExport(dataUrl, preset);
    const ratio = processed.height / processed.width;

    let finalW = contentWidth;
    let finalH = finalW * ratio;

    if (cursorY + finalH > maxY) addNewPage();

    // 如果圖片在空白頁仍過高，就縮小到可放下。
    const maxImageHeight = maxY - margin;
    if (finalH > maxImageHeight) {
      finalH = maxImageHeight;
      finalW = finalH / ratio;
    }

    doc.addImage(
      processed.dataUrl,
      toPdfImageFormat(processed.mimeType),
      margin,
      cursorY,
      finalW,
      finalH,
      undefined,
      preset.pdfCompression
    );

    doc.setDrawColor(220, 220, 220);
    doc.rect(margin, cursorY, finalW, finalH);

    cursorY += finalH + 6;
  };

  // --- Content generation ---
  cursorY = 50;
  renderText(sop.title, { fontSize: 26, isBold: true, paddingBottom: 10 });
  renderText(`Generated: ${new Date().toLocaleDateString()}`, {
    fontSize: 12,
    color: [100, 100, 100],
    paddingBottom: 20,
  });

  renderText("1. Purpose", { fontSize: 16, isBold: true, paddingBottom: 2 });
  renderText(sop.purpose || "—", { fontSize: 12, paddingBottom: 8 });

  renderText("2. Audience", { fontSize: 16, isBold: true, paddingBottom: 2 });
  renderText(sop.audience || "—", { fontSize: 12, paddingBottom: 8 });

  renderText("3. Prerequisites", { fontSize: 16, isBold: true, paddingBottom: 2 });
  if (sop.prerequisites.length > 0) {
    sop.prerequisites.forEach((p) => renderText(`• ${p}`, { fontSize: 12, paddingBottom: 2 }));
    cursorY += 6;
  } else {
    renderText("None", { fontSize: 12, paddingBottom: 8 });
  }

  addNewPage();
  renderText("4. Procedure", { fontSize: 18, isBold: true, paddingBottom: 10 });

  for (let i = 0; i < sop.steps.length; i++) {
    const step = sop.steps[i];
    const hasScreenshots = Boolean(preset.includeScreenshots && step.screenshots && step.screenshots.length > 0);

    // --- Smart pagination: keep step content + first screenshot on the same page (if feasible) ---
    if (hasScreenshots) {
      const firstShot = step.screenshots![0];
      const firstCaption = firstShot.caption || "";
      const captionAdvance = firstCaption
        ? measureTextAdvance(firstCaption, { fontSize: 9, paddingBottom: 1 })
        : 0;
      const firstImageDrawH = measureImageDrawHeight(firstShot.dataUrl);

      const headerAdvance = measureTextAdvance(`Step ${i + 1}: ${step.action}`, {
        fontSize: 14,
        isBold: true,
        bgColor: [245, 247, 250],
        paddingBottom: 4,
      });

      const warningsAdvance =
        step.warnings && step.warnings.length > 0
          ? step.warnings.reduce(
              (sum, w) =>
                sum +
                measureTextAdvance(`Warning: ${w}`, {
                  fontSize: 11,
                  isBold: true,
                  paddingBottom: 2,
                }),
              0
            ) + 2
          : 0;

      const expectedAdvance = measureTextAdvance(`Expected Result: ${step.expectedResult}`, {
        fontSize: 11,
        paddingBottom: 6,
      });

      // 這裡用「cursor advance + image draw height」做判斷，確保 renderImage 不會因為剩餘空間不足而自動換頁。
      const requiredToKeepTogether = headerAdvance + warningsAdvance + expectedAdvance + captionAdvance + firstImageDrawH;
      const available = maxY - cursorY;
      if (requiredToKeepTogether <= maxY - margin && requiredToKeepTogether > available) {
        addNewPage();
      }
    }

    if (cursorY > margin + 10) {
      doc.setDrawColor(230, 230, 230);
      doc.line(margin, cursorY - 4, margin + contentWidth, cursorY - 4);
    }

    renderText(`Step ${i + 1}: ${step.action}`, {
      fontSize: 14,
      isBold: true,
      bgColor: [245, 247, 250],
      paddingBottom: 4,
    });

    if (step.warnings && step.warnings.length > 0) {
      step.warnings.forEach((w) => {
        renderText(`Warning: ${w}`, { fontSize: 11, color: [220, 38, 38], isBold: true, paddingBottom: 2 });
      });
      cursorY += 2;
    }

    renderText(`Expected Result: ${step.expectedResult}`, { fontSize: 11, paddingBottom: 6 });

    if (hasScreenshots) {
      for (const sc of step.screenshots) {
        // Ensure caption + image stay on the same page.
        const caption = sc.caption || "";
        const captionAdvance = caption ? measureTextAdvance(caption, { fontSize: 9, paddingBottom: 1 }) : 0;
        const imgDrawH = measureImageDrawHeight(sc.dataUrl);
        ensureSpace(captionAdvance + imgDrawH);

        if (caption) renderText(caption, { fontSize: 9, color: [120, 120, 120], paddingBottom: 1 });
        try {
          await renderImage(sc.dataUrl);
        } catch (e) {
          console.warn("PDF Image Error", e);
        }
      }
    }

    cursorY += 4;
    ensureSpace(20);
  }

  doc.save(`${sop.title.replace(/\s+/g, "_")}_SOP.pdf`);
};

import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  TableOfContents,
  TextRun,
} from "docx";
import { SopDocument } from "../../types";
import { downloadBlob } from "./download";
import { getExportQualityPreset } from "./exportPresets";
import { ExportOptions } from "./exportTypes";
import { prepareImageForExport, toDocxImageFormat } from "./imageTransform";

export const exportToDocx = async (sop: SopDocument, options?: ExportOptions) => {
  const preset = getExportQualityPreset(options?.presetId);
  const children: any[] = [];

  // --- Title Page ---
  children.push(
    new Paragraph({
      text: sop.title,
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
      spacing: { after: 300 },
    }),
    new Paragraph({
      text: `Generated: ${new Date().toLocaleDateString()}`,
      alignment: AlignmentType.CENTER,
      spacing: { after: 800 },
    }),
    new Paragraph({ text: "Table of Contents", heading: HeadingLevel.HEADING_1 }),
    new TableOfContents("Summary", { hyperlink: true, headingStyleRange: "1-5" }),
    new Paragraph({ text: "", pageBreakBefore: true })
  );

  const addSection = (title: string, content: string | string[]) => {
    children.push(
      new Paragraph({
        text: title,
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 400, after: 200 },
      })
    );

    if (Array.isArray(content)) {
      content.forEach((c) =>
        children.push(
          new Paragraph({
            text: `• ${c}`,
            spacing: { after: 100 },
          })
        )
      );
      return;
    }

    children.push(
      new Paragraph({
        text: content,
        spacing: { after: 200 },
      })
    );
  };

  addSection("1. Purpose", sop.purpose);
  addSection("2. Audience", sop.audience);
  addSection("3. Prerequisites", sop.prerequisites);

  // --- Procedure Section ---
  children.push(
    new Paragraph({
      text: "4. Procedure",
      heading: HeadingLevel.HEADING_1,
      pageBreakBefore: true,
    })
  );

  // A4 內容區寬度大約 600px（固定顯示寬度；檔案大小由 export preset 決定）。
  const MAX_DOC_WIDTH = 600;

  for (let i = 0; i < sop.steps.length; i++) {
    const step = sop.steps[i];

    children.push(
      new Paragraph({
        text: `Step ${i + 1}: ${step.action}`,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 600, after: 200 },
        border: {
          bottom: { color: "E5E7EB", space: 10, style: BorderStyle.SINGLE, size: 6 },
        },
        keepNext: true,
        keepLines: true,
      })
    );

    if (step.warnings.length > 0) {
      step.warnings.forEach((w) => {
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: "⚠️ WARNING: ", bold: true, color: "FF0000" }),
              new TextRun({ text: w, color: "FF0000" }),
            ],
            spacing: { after: 200 },
            keepNext: true,
          })
        );
      });
    }

    children.push(
      new Paragraph({
        children: [new TextRun({ text: "Expected Result: ", bold: true }), new TextRun(step.expectedResult)],
        spacing: { after: 300 },
        keepNext: preset.includeScreenshots && step.screenshots.length > 0,
      })
    );

    if (!preset.includeScreenshots) continue;

    if (step.screenshots && step.screenshots.length > 0) {
      for (const sc of step.screenshots) {
        try {
          const processed = await prepareImageForExport(sc.dataUrl, preset);
          const rawBase64 = processed.dataUrl.split(",")[1];

          const scaleFactor = MAX_DOC_WIDTH / processed.width;
          const finalWidth = MAX_DOC_WIDTH;
          const finalHeight = Math.max(1, Math.round(processed.height * scaleFactor));

          children.push(
            new Paragraph({
              children: [
                new ImageRun({
                  data: rawBase64,
                  transformation: { width: finalWidth, height: finalHeight },
                  type: toDocxImageFormat(processed.mimeType),
                }),
              ],
              spacing: { after: 100 },
              keepNext: true,
            }),
            new Paragraph({
              children: [new TextRun({ text: sc.caption || `Figure ${i + 1}`, italics: true, size: 20, color: "666666" })],
              alignment: AlignmentType.CENTER,
              spacing: { after: 400 },
            })
          );
        } catch (e) {
          console.warn("Failed to add image to docx", e);
        }
      }
    }
  }

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `${sop.title.replace(/\s+/g, "_")}_SOP.docx`);
};


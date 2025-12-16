import { SopDocument } from "../../types";
import { downloadBlob } from "./download";

export const exportToJson = (sop: SopDocument) => {
  const jsonStr = JSON.stringify(sop, null, 2);
  const blob = new Blob([jsonStr], { type: "application/json" });
  downloadBlob(blob, `${sop.title.replace(/\s+/g, "_")}_SOP.json`);
};


/**
 * Gemini 有時會回傳「看起來像 JSON」但其實包含未轉義換行、或外層包了多餘文字。
 * 這裡提供一個「保守修復」工具，先嘗試 JSON.parse，失敗才做修復再 parse。
 *
 * 目標：
 * - 修復常見的「unterminated string」(字串內有 raw newline) 問題
 * - 去掉 code fence / 外層非 JSON 文字
 * - 不引入額外套件（維持專案簡單）
 */

const stripCodeFences = (text: string) => {
  const trimmed = text.trim();
  if (!trimmed.startsWith("```")) return trimmed;

  // ```json\n{...}\n``` or ```\n{...}\n```
  const withoutStart = trimmed.replace(/^```[a-zA-Z0-9_-]*\r?\n/, "");
  return withoutStart.replace(/\r?\n```$/, "").trim();
};

const extractJsonCandidate = (text: string) => {
  const cleaned = stripCodeFences(text);

  const firstObject = cleaned.indexOf("{");
  const lastObject = cleaned.lastIndexOf("}");
  if (firstObject !== -1 && lastObject !== -1 && lastObject > firstObject) {
    return cleaned.slice(firstObject, lastObject + 1);
  }

  const firstArray = cleaned.indexOf("[");
  const lastArray = cleaned.lastIndexOf("]");
  if (firstArray !== -1 && lastArray !== -1 && lastArray > firstArray) {
    return cleaned.slice(firstArray, lastArray + 1);
  }

  return cleaned;
};

/**
 * 把「字串內的 raw newline/tab」轉成 \\n / \\t，避免 JSON.parse 直接爆掉。
 * 這是用簡單 state machine 做的（只處理 JSON 的雙引號字串）。
 */
const escapeControlCharsInsideStrings = (text: string) => {
  let inString = false;
  let escapeNext = false;
  let out = "";

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (!inString) {
      if (ch === "\"") inString = true;
      out += ch;
      continue;
    }

    // inString
    if (escapeNext) {
      out += ch;
      escapeNext = false;
      continue;
    }

    if (ch === "\\") {
      out += ch;
      escapeNext = true;
      continue;
    }

    if (ch === "\"") {
      out += ch;
      inString = false;
      continue;
    }

    // JSON string 不允許 raw newline/tab；需要轉義
    if (ch === "\n") {
      out += "\\n";
      continue;
    }
    if (ch === "\r") {
      out += "\\r";
      continue;
    }
    if (ch === "\t") {
      out += "\\t";
      continue;
    }

    out += ch;
  }

  return out;
};

const removeTrailingCommas = (text: string) => {
  // 常見：{ "a": 1, } 或 [1,2,]
  // 這裡用簡單 regex 修；理論上 schema + responseMimeType 會讓這種情況少見。
  return text.replace(/,\s*([}\]])/g, "$1");
};

export const parseJsonWithRepair = <T>(text: string, context?: string): T => {
  // Fast path: 正常 JSON
  try {
    return JSON.parse(text) as T;
  } catch {
    // continue to repair
  }

  const candidate = extractJsonCandidate(text);
  const repaired = removeTrailingCommas(escapeControlCharsInsideStrings(candidate));

  try {
    return JSON.parse(repaired) as T;
  } catch (error: any) {
    const snippet = candidate.slice(0, 300);
    const msg = String(error?.message || error);
    const prefix = context ? `Invalid JSON from model (${context}):` : "Invalid JSON from model:";
    throw new Error(`${prefix} ${msg}. Snippet: ${snippet}`);
  }
};

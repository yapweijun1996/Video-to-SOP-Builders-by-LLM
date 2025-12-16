import React, { useMemo } from "react";
import { Minimize, Receipt } from "lucide-react";
import { AiUsageEvent, AiUsagePhase } from "../types";

interface UsageCostModalProps {
  show: boolean;
  setShow: (show: boolean) => void;
  usageEvents: AiUsageEvent[];
  projectName?: string;
}

const formatPhase = (phase: AiUsagePhase) => {
  switch (phase) {
    case "initial":
      return "初次生成";
    case "refine":
      return "校正";
    case "gapFill":
      return "補漏";
    case "metadata":
      return "收斂(標題/目的)";
    default:
      return phase;
  }
};

const toMb = (bytes: number) => bytes / 1024 / 1024;

const sumOptional = (items: (number | undefined)[]) => items.reduce((sum, v) => sum + (typeof v === "number" ? v : 0), 0);

/**
 * 顯示每個 Project 的 Gemini API 用量表：
 * - 每一次 generateContent 都是一筆（tokens / 影像 payload / 耗時）
 * - 方便你追溯「哪個階段最花」以及估算成本
 */
export const UsageCostModal: React.FC<UsageCostModalProps> = ({ show, setShow, usageEvents, projectName }) => {
  const rows = useMemo(() => [...usageEvents].sort((a, b) => a.createdAt - b.createdAt), [usageEvents]);

  const runIndexById = useMemo(() => {
    const runStart = new Map<string, number>();
    for (const row of rows) {
      const prev = runStart.get(row.runId);
      if (!prev || row.createdAt < prev) runStart.set(row.runId, row.createdAt);
    }
    const sorted = [...runStart.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id);
    const map = new Map<string, number>();
    sorted.forEach((id, idx) => map.set(id, idx + 1));
    return map;
  }, [rows]);

  const totals = useMemo(() => {
    const requestCount = rows.length;
    const frames = sumOptional(rows.map((r) => r.frameCount));
    const screenshots = sumOptional(rows.map((r) => r.screenshotCount));
    const inlineBytes = sumOptional(rows.map((r) => r.inlineImageBytes));
    const totalTokens = sumOptional(rows.map((r) => r.totalTokens));
    return { requestCount, frames, screenshots, inlineMb: toMb(inlineBytes), totalTokens: totalTokens || undefined };
  }, [rows]);

  if (!show) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-6 max-w-5xl w-full max-h-[85vh] overflow-hidden flex flex-col">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Receipt className="text-brand-500" size={22} /> 用量/花費表{projectName ? ` · ${projectName}` : ""}
          </h2>
          <button onClick={() => setShow(false)} className="text-slate-500 hover:text-white" title="Close">
            <Minimize size={18} />
          </button>
        </div>

        <div className="text-xs text-slate-400 bg-slate-950/40 border border-slate-800 rounded-lg p-3 mb-4">
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <div>Requests: {totals.requestCount}</div>
            <div>Frames: {totals.frames}</div>
            <div>Screenshots: {totals.screenshots}</div>
            <div>Inline Images: {totals.inlineMb.toFixed(1)} MB</div>
            <div>Total Tokens: {typeof totals.totalTokens === "number" ? totals.totalTokens : "—"}</div>
          </div>
          <div className="mt-2 text-[11px] text-slate-500">
            註：tokens 欄位取自 SDK `usageMetadata`，若 API 未回傳則會顯示「—」。
          </div>
        </div>

        <div className="flex-1 overflow-auto border border-slate-800 rounded-lg">
          <table className="min-w-full text-xs">
            <thead className="sticky top-0 bg-slate-900 border-b border-slate-800">
              <tr className="text-slate-300">
                <th className="text-left px-3 py-2 w-16">Run</th>
                <th className="text-left px-3 py-2 w-24">時間</th>
                <th className="text-left px-3 py-2 w-28">階段</th>
                <th className="text-left px-3 py-2">Label</th>
                <th className="text-left px-3 py-2 w-40">Model</th>
                <th className="text-right px-3 py-2 w-24">Images(MB)</th>
                <th className="text-right px-3 py-2 w-16">Frames</th>
                <th className="text-right px-3 py-2 w-18">Shots</th>
                <th className="text-right px-3 py-2 w-24">PromptTok</th>
                <th className="text-right px-3 py-2 w-24">OutTok</th>
                <th className="text-right px-3 py-2 w-24">TotalTok</th>
                <th className="text-right px-3 py-2 w-20">耗時(s)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-3 py-10 text-center text-slate-500">
                    尚無用量資料（請先產生 SOP）。
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const runIndex = runIndexById.get(row.runId) ?? 0;
                  const inlineMb = toMb(row.inlineImageBytes || 0);
                  return (
                    <tr key={row.id} className="text-slate-200">
                      <td className="px-3 py-2 text-slate-400">#{runIndex}</td>
                      <td className="px-3 py-2 text-slate-400">
                        {new Date(row.createdAt).toLocaleTimeString().split(" ")[0]}
                      </td>
                      <td className="px-3 py-2">{formatPhase(row.phase)}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{row.label}</td>
                      <td className="px-3 py-2 text-slate-300">{row.modelId}</td>
                      <td className="px-3 py-2 text-right">{inlineMb > 0 ? inlineMb.toFixed(1) : "—"}</td>
                      <td className="px-3 py-2 text-right">{typeof row.frameCount === "number" ? row.frameCount : "—"}</td>
                      <td className="px-3 py-2 text-right">
                        {typeof row.screenshotCount === "number" ? row.screenshotCount : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {typeof row.promptTokens === "number" ? row.promptTokens : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {typeof row.candidateTokens === "number" ? row.candidateTokens : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {typeof row.totalTokens === "number" ? row.totalTokens : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {typeof row.elapsedSeconds === "number" ? row.elapsedSeconds.toFixed(1) : "—"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            onClick={() => setShow(false)}
            className="px-6 py-2 bg-brand-600 hover:bg-brand-500 text-white text-sm font-bold rounded shadow-lg shadow-brand-900/20 transition-all"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};


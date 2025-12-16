import React, { useEffect, useState } from "react";
import { Minimize, RotateCcw, Settings } from "lucide-react";
import { DEFAULT_VIDEO_ANALYSIS_SETTINGS, VideoAnalysisSettings } from "../types";
import { normalizeVideoAnalysisSettings, planFrameSampling } from "../utils/videoAnalysis";

interface AnalysisConfigModalProps {
  show: boolean;
  setShow: (show: boolean) => void;
  settings: VideoAnalysisSettings;
  setSettings: (next: VideoAnalysisSettings) => void;
  videoDurationSeconds: number;
  isProcessing: boolean;
}

export const AnalysisConfigModal: React.FC<AnalysisConfigModalProps> = ({
  show,
  setShow,
  settings,
  setSettings,
  videoDurationSeconds,
  isProcessing,
}) => {
  // 允許使用者在輸入時暫時留空 modelId（不要強制立即回填預設值）。
  // 只有在按 Done 儲存時才做必填驗證，避免打字體驗被打斷。
  const [draft, setDraft] = useState<VideoAnalysisSettings>(settings);

  useEffect(() => {
    if (!show) return;
    setDraft(settings);
  }, [show, settings]);

  const plan = planFrameSampling(videoDurationSeconds, draft);
  if (!show) return null;

  // Keep updates safe (no negative/NaN values, overlap < batch size).
  const update = (partial: Partial<VideoAnalysisSettings>) => {
    setDraft((prev) => {
      const nextModelId = partial.modelId !== undefined ? partial.modelId : prev.modelId;

      // normalize 會把空的 modelId 強制回填預設值；這裡先用一個可用值跑 normalize，
      // 再把 modelId 還原成使用者目前輸入（可能為空）。
      const safeModelForNormalize =
        typeof nextModelId === "string" && nextModelId.trim().length > 0
          ? nextModelId.trim()
          : DEFAULT_VIDEO_ANALYSIS_SETTINGS.modelId;

      const normalized = normalizeVideoAnalysisSettings({
        ...prev,
        ...partial,
        modelId: safeModelForNormalize,
      });

      return { ...normalized, modelId: nextModelId };
    });
  };

  const handleDone = () => {
    const modelId = (draft.modelId || "").trim();
    if (!modelId) {
      alert("請選擇或輸入 Gemini Model 名稱");
      return;
    }
    setSettings(normalizeVideoAnalysisSettings({ ...draft, modelId }));
    setShow(false);
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-6 max-w-lg w-full">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Settings className="text-brand-500" size={24} /> Analysis Settings
          </h2>
          <button onClick={() => setShow(false)} className="text-slate-500 hover:text-white">
            <Minimize size={18} />
          </button>
        </div>

        <div className="space-y-5">
          <div className="text-xs text-slate-400 bg-slate-950/40 border border-slate-800 rounded-lg p-3 leading-relaxed">
            <div className="font-semibold text-slate-300 mb-1">Why this matters</div>
            <div>
              For accuracy, use a smaller sampling interval and lossless images so Gemini can read UI text clearly.
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block sm:col-span-2">
              <div className="text-xs font-semibold text-slate-300 mb-1">Gemini Model</div>
              <input
                type="text"
                list="gemini-model-options"
                value={draft.modelId}
                disabled={isProcessing}
                onChange={(e) => update({ modelId: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded py-2 px-3 text-sm focus:border-brand-500 outline-none transition-colors disabled:opacity-50"
                placeholder="e.g. gemini-3-pro-preview"
              />
              <datalist id="gemini-model-options">
                <option value="gemini-3-pro-preview" />
                <option value="gemini-2.5-pro" />
                <option value="gemini-2.5-flash" />
              </datalist>
              <div className="text-[11px] text-slate-500 mt-1">
                可手動輸入新模型名稱（官方更新後可直接使用）。
              </div>
            </label>

            <label className="block">
              <div className="text-xs font-semibold text-slate-300 mb-1">Seconds / Frame</div>
              <input
                type="number"
                min={0.01}
                step={0.05}
                value={draft.secondsPerFrame}
                disabled={isProcessing}
                onChange={(e) => update({ secondsPerFrame: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded py-2 px-3 text-sm focus:border-brand-500 outline-none transition-colors disabled:opacity-50"
              />
              <div className="text-[11px] text-slate-500 mt-1">越小越不漏細節（但更慢）。</div>
            </label>

            <label className="block">
              <div className="text-xs font-semibold text-slate-300 mb-1">Image Format</div>
              <select
                value={draft.imageMimeType}
                disabled={isProcessing}
                onChange={(e) => update({ imageMimeType: e.target.value as any })}
                className="w-full bg-slate-950 border border-slate-700 rounded py-2 px-3 text-sm focus:border-brand-500 outline-none transition-colors disabled:opacity-50"
              >
                <option value="image/png">PNG (lossless, best for UI text)</option>
                <option value="image/jpeg">JPEG (smaller, may blur text)</option>
              </select>
              <div className="text-[11px] text-slate-500 mt-1">準確度優先建議 PNG。</div>
            </label>

            <label className="block">
              <div className="text-xs font-semibold text-slate-300 mb-1">Max Width (px)</div>
              <input
                type="number"
                min={0}
                step={10}
                value={draft.maxWidthPx}
                disabled={isProcessing}
                onChange={(e) => update({ maxWidthPx: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded py-2 px-3 text-sm focus:border-brand-500 outline-none transition-colors disabled:opacity-50"
              />
              <div className="text-[11px] text-slate-500 mt-1">0 = 使用原始解析度；數值越大越清楚。</div>
            </label>

            <label className="block">
              <div className="text-xs font-semibold text-slate-300 mb-1">Max Output Tokens</div>
              <input
                type="number"
                min={1}
                step={1000}
                value={draft.maxOutputTokens}
                disabled={isProcessing}
                onChange={(e) => update({ maxOutputTokens: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded py-2 px-3 text-sm focus:border-brand-500 outline-none transition-colors disabled:opacity-50"
              />
              <div className="text-[11px] text-slate-500 mt-1">長 SOP 可提高輸出上限（若模型不支援會自動降級）。</div>
            </label>

            <label className="block">
              <div className="text-xs font-semibold text-slate-300 mb-1">Max Frames / Request</div>
              <input
                type="number"
                min={1}
                value={draft.maxFramesPerRequest}
                disabled={isProcessing}
                onChange={(e) => update({ maxFramesPerRequest: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded py-2 px-3 text-sm focus:border-brand-500 outline-none transition-colors disabled:opacity-50"
              />
              <div className="text-[11px] text-slate-500 mt-1">Auto-batches when total frames exceed this.</div>
            </label>

            <label className="block">
              <div className="text-xs font-semibold text-slate-300 mb-1">Batch Overlap (frames)</div>
              <input
                type="number"
                min={0}
                value={draft.overlapFrames}
                disabled={isProcessing}
                onChange={(e) => update({ overlapFrames: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded py-2 px-3 text-sm focus:border-brand-500 outline-none transition-colors disabled:opacity-50"
              />
              <div className="text-[11px] text-slate-500 mt-1">Helps with actions crossing batch boundaries.</div>
            </label>

            <label className="block sm:col-span-2">
              <div className="flex items-center justify-between bg-slate-950/40 border border-slate-800 rounded-lg p-3">
                <div>
                  <div className="text-xs font-semibold text-slate-200">Enable Accuracy Pass (Refine + Fill Gaps)</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    會用截圖回頭修正 UI labels，並掃描大段空白時間補漏（更慢但更準）。
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.enableRefinePass}
                  disabled={isProcessing}
                  onChange={(e) => update({ enableRefinePass: e.target.checked })}
                  className="h-4 w-4 accent-brand-500"
                />
              </div>
            </label>
          </div>

          <div className="bg-slate-950/40 border border-slate-800 rounded-lg p-3">
            <div className="text-xs font-semibold text-slate-300 mb-1">Estimate (current video)</div>
            {videoDurationSeconds > 0 ? (
              <div className="text-xs text-slate-400">
                ~{plan.frameCount} frames · every {plan.intervalSeconds.toFixed(2)}s · {plan.batchCount} request
                {plan.batchCount === 1 ? "" : "s"}
              </div>
            ) : (
              <div className="text-xs text-slate-500">Load a video to see frame/batch estimates.</div>
            )}
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-slate-800 flex justify-between gap-3">
          <button
            onClick={() => setDraft(DEFAULT_VIDEO_ANALYSIS_SETTINGS)}
            disabled={isProcessing}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-sm rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            title="Reset to defaults"
          >
            <RotateCcw size={16} /> Reset
          </button>
          <button
            onClick={handleDone}
            disabled={isProcessing}
            className="px-6 py-2 bg-brand-600 hover:bg-brand-500 text-white text-sm font-bold rounded shadow-lg shadow-brand-900/20 transition-all"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, FileVideo, FileText, File as FileIcon, Download, ShieldAlert, Key, Shield, Settings, Play, Receipt } from "lucide-react";
import { SopDocument } from "../types";
import {
  DEFAULT_EXPORT_QUALITY_PRESET_ID,
  EXPORT_QUALITY_PRESETS,
  exportToDocx,
  exportToJson,
  exportToPdf,
} from "../services/exportService";
import clsx from "clsx";
import { STORAGE_KEYS } from "../constants/storageKeys";
import type { ExportQualityPresetId } from "../services/exportService";

interface AppHeaderProps {
  onBack?: () => void;
  videoFile: File | null;
  isProcessing: boolean;
  sop: SopDocument;
  isKeyReady: boolean;
  useUserKey: boolean;
  setShowKeyModal: (show: boolean) => void;
  onOpenAnalysisSettings: () => void;
  onOpenUsage: () => void;
  usageCount: number;
  onGenerateSop: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  onBack,
  videoFile,
  isProcessing,
  sop,
  isKeyReady,
  useUserKey,
  setShowKeyModal,
  onOpenAnalysisSettings,
  onOpenUsage,
  usageCount,
  onGenerateSop,
}) => {
  const [exportPresetId, setExportPresetId] = useState<ExportQualityPresetId>(DEFAULT_EXPORT_QUALITY_PRESET_ID);
  const [isExporting, setIsExporting] = useState(false);

  const selectedPreset = useMemo(
    () => EXPORT_QUALITY_PRESETS.find((p) => p.id === exportPresetId) ?? EXPORT_QUALITY_PRESETS[0],
    [exportPresetId]
  );

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.exportQualityPresetId);
      if (saved && EXPORT_QUALITY_PRESETS.some((p) => p.id === saved)) {
        setExportPresetId(saved as ExportQualityPresetId);
      }
    } catch {
      // Ignore storage errors.
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.exportQualityPresetId, exportPresetId);
    } catch {
      // Ignore storage errors.
    }
  }, [exportPresetId]);

  return (
    <header className="h-14 bg-slate-900 border-b border-slate-800 flex items-center justify-between px-4 shrink-0 z-20">
      <div className="flex items-center gap-2">
        {onBack && (
          <button
            onClick={onBack}
            className="p-2 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
            title="Back"
          >
            <ArrowLeft size={18} />
          </button>
        )}
        <div className="bg-brand-600 p-1.5 rounded">
          <FileVideo size={20} className="text-white" />
        </div>
        <h1 className="font-bold text-lg tracking-tight">Gemini SOP Architect</h1>
      </div>

      <div className="flex items-center gap-4">
        {videoFile && (
          <div className="flex items-center gap-2 mr-2">
            <button
              onClick={onOpenAnalysisSettings}
              disabled={isProcessing}
              className="flex items-center gap-2 px-3 py-1.5 text-sm bg-slate-800 hover:bg-slate-700 rounded border border-slate-700 transition-colors disabled:opacity-50"
              title="Analysis Settings"
            >
              <Settings size={16} /> <span className="hidden sm:inline">Analysis</span>
            </button>

            {sop.steps.length === 0 && (
              <button
                onClick={onGenerateSop}
                disabled={!isKeyReady || isProcessing}
                className="flex items-center gap-2 px-3 py-1.5 text-sm bg-brand-600 hover:bg-brand-500 rounded transition-colors disabled:opacity-50"
                title={!isKeyReady ? "Missing API Key" : "Generate SOP"}
              >
                <Play size={16} /> <span className="hidden sm:inline">Generate SOP</span>
              </button>
            )}
          </div>
        )}

        {videoFile && !isProcessing && sop.steps.length > 0 && (
          <div className="flex items-center gap-2 mr-4">
            <button
              onClick={onOpenUsage}
              className="flex items-center gap-2 px-3 py-1.5 text-sm bg-slate-800 hover:bg-slate-700 rounded border border-slate-700 transition-colors"
              title={usageCount > 0 ? `Usage events: ${usageCount}` : "Usage / Cost"}
            >
              <Receipt size={16} /> <span className="hidden sm:inline">Usage</span>
            </button>

            <select
              value={exportPresetId}
              onChange={(e) => setExportPresetId(e.target.value as ExportQualityPresetId)}
              className="bg-slate-800 border border-slate-700 text-slate-200 text-xs rounded px-2 py-1.5 max-w-36"
              title={selectedPreset.description}
              aria-label="Export quality"
            >
              {EXPORT_QUALITY_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>

            <button
              onClick={async () => {
                setIsExporting(true);
                try {
                  await exportToDocx(sop, { presetId: exportPresetId });
                } finally {
                  setIsExporting(false);
                }
              }}
              disabled={isExporting}
              className="flex items-center gap-2 px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 rounded transition-colors disabled:opacity-50"
            >
              <FileText size={16} /> DOCX
            </button>
            <button
              onClick={async () => {
                setIsExporting(true);
                try {
                  await exportToPdf(sop, { presetId: exportPresetId });
                } finally {
                  setIsExporting(false);
                }
              }}
              disabled={isExporting}
              className="flex items-center gap-2 px-3 py-1.5 text-sm bg-red-600 hover:bg-red-500 rounded transition-colors disabled:opacity-50"
            >
              <FileIcon size={16} /> PDF
            </button>
            <button
              onClick={() => exportToJson(sop)}
              className="flex items-center gap-2 px-3 py-1.5 text-sm bg-slate-700 hover:bg-slate-600 rounded transition-colors"
            >
              <Download size={16} /> JSON
            </button>
          </div>
        )}

        {/* API Key Status Indicator */}
        <button
          onClick={() => setShowKeyModal(true)}
          className={clsx(
            "flex items-center gap-2 px-3 py-1.5 rounded border transition-colors",
            !isKeyReady
              ? "bg-red-900/20 border-red-800 text-red-400 hover:bg-red-900/30"
              : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700 hover:text-white"
          )}
          title="Configure API Key"
        >
          {!isKeyReady ? (
            <ShieldAlert size={16} />
          ) : useUserKey ? (
            <Key size={16} className="text-brand-400" />
          ) : (
            <Shield size={16} className="text-green-500" />
          )}
          <span className="text-xs font-medium hidden sm:inline">
            {!isKeyReady ? "Missing Key" : useUserKey ? "User Key" : "App Key"}
          </span>
        </button>
      </div>
    </header>
  );
};

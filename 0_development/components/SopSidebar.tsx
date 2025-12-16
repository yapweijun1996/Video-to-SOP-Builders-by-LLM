import React from "react";
import { SopDocument } from "../types";
import clsx from "clsx";

interface SopSidebarProps {
  sop: SopDocument;
  setSop: React.Dispatch<React.SetStateAction<SopDocument>>;
  selectedStepId: string | null;
  setSelectedStepId: (id: string | null) => void;
  handleSeek: (time: number) => void;
  isProcessing: boolean;
}

export const SopSidebar: React.FC<SopSidebarProps> = ({
  sop,
  setSop,
  selectedStepId,
  setSelectedStepId,
  handleSeek,
  isProcessing,
}) => {
  return (
    <div className="w-64 bg-slate-900 border-r border-slate-800 flex flex-col shrink-0">
      <div className="p-4 border-b border-slate-800">
        <h3 className="font-semibold text-slate-400 text-xs uppercase mb-2">SOP Structure</h3>
        <input
          value={sop.title}
          onChange={(e) => setSop({ ...sop, title: e.target.value })}
          className="w-full bg-slate-800 text-sm p-2 rounded border border-slate-700 focus:border-brand-500 outline-none"
          placeholder="SOP Title"
        />
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {sop.steps.map((step, idx) => (
          <button
            key={step.id}
            onClick={() => {
              setSelectedStepId(step.id);
              handleSeek(step.startTime);
            }}
            className={clsx(
              "w-full text-left p-2 rounded text-sm flex items-start gap-2 group transition-colors",
              selectedStepId === step.id
                ? "bg-brand-600/20 text-brand-200 border border-brand-600/50"
                : "hover:bg-slate-800 text-slate-300 border border-transparent"
            )}
          >
            <span className="bg-slate-800 px-1.5 rounded text-xs text-slate-500 font-mono mt-0.5 group-hover:text-slate-300">
              {idx + 1}
            </span>
            <span className="line-clamp-2 leading-tight">{step.action}</span>
          </button>
        ))}
        {sop.steps.length === 0 && (
          <div className="text-center text-slate-600 py-8 text-sm px-4">
            {isProcessing ? "Analyzing..." : "No steps yet. Upload a video to start."}
          </div>
        )}
      </div>
    </div>
  );
};
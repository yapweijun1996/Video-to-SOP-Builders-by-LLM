import React, { useEffect, useRef } from "react";
import { Terminal, Cpu, Network, Loader2 } from "lucide-react";
import clsx from "clsx";

interface ProcessingTerminalProps {
  logs: string[];
  isProcessing: boolean;
  modelId?: string;
}

const getModelLabel = (modelId?: string) => {
  const trimmed = (modelId || "").trim();
  return trimmed.length > 0 ? trimmed : "Gemini";
};

export const ProcessingTerminal: React.FC<ProcessingTerminalProps> = ({ logs, isProcessing, modelId }) => {
  const logsEndRef = useRef<HTMLDivElement>(null);

  // Auto scroll logs
  useEffect(() => {
    if (isProcessing && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs, isProcessing]);

  if (!isProcessing) return null;

  return (
    <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center z-50">
      <div className="w-[600px] max-w-full bg-black border border-slate-700 rounded-lg shadow-2xl overflow-hidden flex flex-col font-mono text-sm">
        {/* Terminal Header */}
        <div className="bg-slate-800 px-4 py-2 border-b border-slate-700 flex justify-between items-center">
          <div className="flex gap-2">
            <div className="w-3 h-3 rounded-full bg-red-500/80"></div>
            <div className="w-3 h-3 rounded-full bg-yellow-500/80"></div>
            <div className="w-3 h-3 rounded-full bg-green-500/80"></div>
          </div>
          <div className="text-slate-400 text-xs flex items-center gap-2">
            <Terminal size={12} /> sop-architect-cli — v1.2
          </div>
          <div className="w-8"></div> {/* spacer */}
        </div>

        {/* Terminal Body */}
        <div className="p-4 h-[300px] overflow-y-auto space-y-2 bg-black/50 text-slate-300 scrollbar-thin">
          {logs.map((log, i) => (
            <div key={i} className="flex gap-2 animate-in fade-in slide-in-from-bottom-1 duration-300">
              <span className="text-brand-500 shrink-0">➜</span>
              <span className={clsx(i === logs.length - 1 ? "text-white" : "text-slate-400")}>{log}</span>
            </div>
          ))}
          <div ref={logsEndRef} />

          {/* Blinking Cursor */}
          <div className="flex gap-2">
            <span className="text-brand-500">➜</span>
            <span className="w-2 h-4 bg-brand-500 animate-pulse"></span>
          </div>
        </div>

        {/* Status Footer */}
        <div className="bg-slate-900 p-3 border-t border-slate-800 flex justify-between items-center text-xs">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1 text-brand-400">
              <Cpu size={14} className="animate-pulse" /> Processing
            </div>
            <div className="flex items-center gap-1 text-blue-400 max-w-[280px]">
              <Network size={14} />
              <span className="truncate" title={getModelLabel(modelId)}>
                {getModelLabel(modelId)}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 text-slate-500">
            <Loader2 size={14} className="animate-spin" /> Working...
          </div>
        </div>
      </div>
    </div>
  );
};

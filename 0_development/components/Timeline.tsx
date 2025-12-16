import React, { useMemo } from "react";
import { SopStep } from "../types";
import clsx from "clsx";

interface TimelineProps {
  steps: SopStep[];
  duration: number;
  currentTime: number;
  selectedStepId: string | null;
  onSelectStep: (id: string) => void;
  onSeek: (time: number) => void;
}

export const Timeline: React.FC<TimelineProps> = ({ steps, duration, currentTime, selectedStepId, onSelectStep, onSeek }) => {
  
  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  // Handle click on the timeline track to seek
  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percentage = x / rect.width;
    onSeek(percentage * duration);
  };

  return (
    <div className="h-24 bg-slate-900 border-t border-slate-800 flex flex-col relative select-none">
      {/* Time Markers */}
      <div className="h-6 flex items-end px-4 text-xs text-slate-500 border-b border-slate-800 select-none pointer-events-none">
        {Array.from({ length: 11 }).map((_, i) => (
          <div key={i} className="flex-1 border-l border-slate-800 pl-1">
            {Math.floor((duration * i) / 10 / 60)}:{String(Math.floor(((duration * i) / 10) % 60)).padStart(2, "0")}
          </div>
        ))}
      </div>

      {/* Track Area */}
      <div 
        className="flex-1 relative mx-4 mt-2 mb-4 bg-slate-800 rounded cursor-pointer group"
        onClick={handleTrackClick}
      >
        {/* Step Segments */}
        {steps.map((step) => {
          const startPct = (step.startTime / duration) * 100;
          const endPct = (step.endTime / duration) * 100;
          const widthPct = Math.max(endPct - startPct, 0.5); // Min width visibility

          return (
            <div
              key={step.id}
              className={clsx(
                "absolute h-full top-0 rounded-sm border-l border-r border-slate-900/50 transition-colors opacity-80 hover:opacity-100",
                step.id === selectedStepId ? "bg-brand-600 z-10" : "bg-slate-600 hover:bg-slate-500"
              )}
              style={{ left: `${startPct}%`, width: `${widthPct}%` }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectStep(step.id);
                // Optionally seek to start of step on click?
                // onSeek(step.startTime); 
              }}
              title={`Step ${step.order}: ${step.action}`}
            >
              <div className="truncate text-[10px] px-1 text-white/80 w-full overflow-hidden">
                {step.order}
              </div>
            </div>
          );
        })}

        {/* Playhead */}
        <div 
          className="absolute top-[-4px] bottom-[-4px] w-[2px] bg-red-500 z-20 pointer-events-none transition-all duration-100"
          style={{ left: `${progressPercent}%` }}
        >
          <div className="w-3 h-3 bg-red-500 rounded-full absolute -top-1.5 -left-1.5 shadow" />
        </div>
      </div>
    </div>
  );
};

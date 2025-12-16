import React from "react";
import { SopStep, SopScreenshot } from "../types";
import { Trash2, AlertTriangle, Plus, Camera, Image as ImageIcon } from "lucide-react";

interface StepEditorProps {
  step: SopStep;
  videoRef: React.RefObject<HTMLVideoElement>;
  onUpdate: (updatedStep: SopStep) => void;
  onDelete: () => void;
  currentTime: number;
}

export const StepEditor: React.FC<StepEditorProps> = ({ step, videoRef, onUpdate, onDelete, currentTime }) => {

  const handleCaptureScreenshot = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/png");
    
    const newScreenshot: SopScreenshot = {
      id: `screen-${Date.now()}`,
      timestamp: video.currentTime,
      dataUrl,
      caption: `Screenshot at ${new Date(video.currentTime * 1000).toISOString().substr(14, 5)}`
    };

    onUpdate({
      ...step,
      screenshots: [...step.screenshots, newScreenshot]
    });
  };

  const removeScreenshot = (id: string) => {
    onUpdate({
      ...step,
      screenshots: step.screenshots.filter(s => s.id !== id)
    });
  };

  return (
    <div className="h-full flex flex-col bg-slate-900 border-l border-slate-800 overflow-y-auto">
      <div className="p-4 border-b border-slate-800 flex justify-between items-center sticky top-0 bg-slate-900 z-10">
        <h2 className="font-bold text-lg text-white">Step {step.order} Details</h2>
        <button 
          onClick={onDelete}
          className="text-red-400 hover:text-red-300 p-2 rounded hover:bg-red-900/20"
          title="Delete Step"
        >
          <Trash2 size={18} />
        </button>
      </div>

      <div className="p-4 space-y-6">
        {/* Action & Expected Result */}
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Action (What to do)</label>
            <textarea
              className="w-full bg-slate-800 text-white rounded p-3 border border-slate-700 focus:border-brand-500 focus:outline-none min-h-[80px]"
              value={step.action}
              onChange={(e) => onUpdate({ ...step, action: e.target.value })}
              placeholder="e.g. Click the 'Settings' button..."
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Expected Result (Success criteria)</label>
            <textarea
              className="w-full bg-slate-800 text-white rounded p-3 border border-slate-700 focus:border-brand-500 focus:outline-none min-h-[80px]"
              value={step.expectedResult}
              onChange={(e) => onUpdate({ ...step, expectedResult: e.target.value })}
              placeholder="e.g. The configuration panel opens..."
            />
          </div>
        </div>

        {/* Timestamps */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Start Time (s)</label>
            <input
              type="number"
              step="0.1"
              className="w-full bg-slate-800 text-white rounded p-2 border border-slate-700"
              value={step.startTime}
              onChange={(e) => onUpdate({ ...step, startTime: parseFloat(e.target.value) })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">End Time (s)</label>
            <input
              type="number"
              step="0.1"
              className="w-full bg-slate-800 text-white rounded p-2 border border-slate-700"
              value={step.endTime}
              onChange={(e) => onUpdate({ ...step, endTime: parseFloat(e.target.value) })}
            />
          </div>
        </div>

        {/* Screenshots */}
        <div>
          <div className="flex justify-between items-center mb-2">
            <label className="block text-xs font-semibold text-slate-400 uppercase">Screenshots</label>
            <button 
              onClick={handleCaptureScreenshot}
              className="flex items-center gap-1 text-xs bg-brand-600 hover:bg-brand-500 text-white px-2 py-1 rounded transition-colors"
            >
              <Camera size={14} /> Capture Frame
            </button>
          </div>
          
          <div className="grid grid-cols-2 gap-2">
            {step.screenshots.map(sc => (
              <div key={sc.id} className="relative group bg-slate-950 rounded border border-slate-800 overflow-hidden">
                <img src={sc.dataUrl} alt="Step screenshot" className="w-full h-24 object-cover" />
                <button 
                  onClick={() => removeScreenshot(sc.id)}
                  className="absolute top-1 right-1 bg-red-600/80 text-white p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 size={12} />
                </button>
                <input 
                  type="text"
                  className="w-full bg-slate-950 text-xs text-slate-300 p-1 border-t border-slate-800 focus:outline-none"
                  value={sc.caption}
                  onChange={(e) => {
                    const updated = step.screenshots.map(s => s.id === sc.id ? { ...s, caption: e.target.value } : s);
                    onUpdate({ ...step, screenshots: updated });
                  }}
                  placeholder="Caption..."
                />
              </div>
            ))}
            {step.screenshots.length === 0 && (
              <div className="col-span-2 border border-dashed border-slate-700 rounded h-24 flex items-center justify-center text-slate-500 text-sm">
                No screenshots
              </div>
            )}
          </div>
        </div>

        {/* Warnings & UI Labels */}
        <div>
           <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">Warnings / Common Mistakes</label>
           <div className="space-y-2">
              {step.warnings.map((w, i) => (
                <div key={i} className="flex gap-2">
                   <AlertTriangle size={16} className="text-yellow-500 flex-shrink-0 mt-1" />
                   <input 
                    className="flex-1 bg-transparent border-b border-slate-700 focus:border-yellow-500 outline-none text-sm py-1"
                    value={w}
                    onChange={(e) => {
                      const newW = [...step.warnings];
                      newW[i] = e.target.value;
                      onUpdate({...step, warnings: newW});
                    }}
                   />
                   <button onClick={() => {
                     const newW = step.warnings.filter((_, idx) => idx !== i);
                     onUpdate({...step, warnings: newW});
                   }} className="text-slate-500 hover:text-red-400"><Trash2 size={14}/></button>
                </div>
              ))}
              <button 
                onClick={() => onUpdate({...step, warnings: [...step.warnings, ""]})}
                className="text-xs text-brand-400 hover:text-brand-300 flex items-center gap-1 mt-1"
              >
                <Plus size={14} /> Add Warning
              </button>
           </div>
        </div>

      </div>
    </div>
  );
};

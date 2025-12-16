import React, { useEffect, useMemo, useRef, useState } from "react";
import { Maximize, Minimize, Play, Settings, Upload } from "lucide-react";
import { AiUsageEvent, SopDocument, SopStep, VideoAnalysisSettings } from "../types";
import { AnalysisConfigModal } from "./AnalysisConfigModal";
import { AppHeader } from "./AppHeader";
import { ProcessingTerminal } from "./ProcessingTerminal";
import { SopSidebar } from "./SopSidebar";
import { StepEditor } from "./StepEditor";
import { Timeline } from "./Timeline";
import { UsageCostModal } from "./UsageCostModal";

interface EditorWorkspaceProps {
  videoFile: File | null;
  onVideoSelected: (file: File | null) => void | Promise<void>;

  sop: SopDocument;
  setSop: React.Dispatch<React.SetStateAction<SopDocument>>;
  selectedStepId: string | null;
  setSelectedStepId: (id: string | null) => void;

  isProcessing: boolean;
  processLogs: string[];

  analysisSettings: VideoAnalysisSettings;
  setAnalysisSettings: (next: VideoAnalysisSettings) => void;

  isKeyReady: boolean;
  useUserKey: boolean;
  setShowKeyModal: (show: boolean) => void;

  usageEvents: AiUsageEvent[];
  projectName?: string;

  onGenerateSop: () => void;
  onBackToList: () => void;
}

/**
 * EditorWorkspace 只負責「編輯器 UI + 影片播放狀態」：
 * - 影片 objectURL 生命週期（避免 refresh/切換時留殘）
 * - 全螢幕/播放狀態同步（避免 icon 不更新）
 * - Timeline / Sidebar 的 seek 行為
 */
export const EditorWorkspace: React.FC<EditorWorkspaceProps> = ({
  videoFile,
  onVideoSelected,
  sop,
  setSop,
  selectedStepId,
  setSelectedStepId,
  isProcessing,
  processLogs,
  analysisSettings,
  setAnalysisSettings,
  isKeyReady,
  useUserKey,
  setShowKeyModal,
  usageEvents,
  projectName,
  onGenerateSop,
  onBackToList,
}) => {
  // Analysis settings modal lives here because it needs current video duration.
  const [showAnalysisModal, setShowAnalysisModal] = useState(false);
  const [showUsageModal, setShowUsageModal] = useState(false);

  // Video source URL is derived from the selected file and must be revoked to avoid leaks.
  const [videoUrl, setVideoUrl] = useState<string | null>(null);

  // Video Player Refs/State
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    if (!videoFile) {
      setVideoUrl(null);
      setIsPlaying(false);
      setDuration(0);
      setCurrentTime(0);
      return;
    }

    const url = URL.createObjectURL(videoFile);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);

  // Keep fullscreen icon correct (requestFullscreen/exitFullscreen doesn't automatically update React state).
  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    sync();
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play();
    else video.pause();
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await playerContainerRef.current?.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      // Some browsers/devices can reject fullscreen (ignore silently).
    }
  };

  const handleSeek = (t: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = t;
    setCurrentTime(t);
  };

  const activeStep = useMemo(
    () => sop.steps.find((s) => s.id === selectedStepId),
    [sop.steps, selectedStepId]
  );

  const updateStep = (updated: SopStep) => {
    setSop((prev) => ({
      ...prev,
      steps: prev.steps.map((s) => (s.id === updated.id ? updated : s)),
    }));
  };

  const deleteStep = (stepId: string) => {
    setSop((prev) => ({
      ...prev,
      steps: prev.steps.filter((s) => s.id !== stepId),
    }));
  };

  return (
    <div className="flex flex-col h-screen bg-slate-950 text-slate-100 font-sans">
      <AppHeader
        onBack={onBackToList}
        videoFile={videoFile}
        isProcessing={isProcessing}
        sop={sop}
        isKeyReady={isKeyReady}
        useUserKey={useUserKey}
        setShowKeyModal={setShowKeyModal}
        onOpenAnalysisSettings={() => setShowAnalysisModal(true)}
        onOpenUsage={() => setShowUsageModal(true)}
        usageCount={usageEvents.length}
        onGenerateSop={onGenerateSop}
      />

      <div className="flex-1 flex overflow-hidden">
        <SopSidebar
          sop={sop}
          setSop={setSop}
          selectedStepId={selectedStepId}
          setSelectedStepId={setSelectedStepId}
          handleSeek={handleSeek}
          isProcessing={isProcessing}
        />

        <div className="flex-1 flex flex-col min-w-0 bg-slate-950 relative">
          <div className="flex-1 flex items-center justify-center p-6 bg-black/40 relative">
            {videoUrl ? (
              <div ref={playerContainerRef} className="relative w-full h-full flex items-center justify-center group bg-black">
                <video
                  ref={videoRef}
                  src={videoUrl}
                  className="w-full h-full object-contain shadow-2xl rounded-lg"
                  onTimeUpdate={(e) => setCurrentTime((e.target as HTMLVideoElement).currentTime)}
                  onDurationChange={(e) => setDuration((e.target as HTMLVideoElement).duration || 0)}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                  onClick={togglePlay}
                />

                {!isPlaying && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                    <Play fill="white" size={32} />
                  </div>
                )}

                <button
                  onClick={toggleFullscreen}
                  className="absolute bottom-4 right-4 bg-black/60 hover:bg-black/80 text-white p-2 rounded-lg opacity-0 group-hover:opacity-100 z-20"
                  title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                >
                  {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
                </button>
              </div>
            ) : (
              <div className="text-center border-2 border-dashed border-slate-800 rounded-xl p-12 hover:border-brand-500 transition-colors bg-slate-900/50">
                <Upload className="mx-auto text-slate-600 mb-4" size={48} />
                <label className="cursor-pointer bg-brand-600 hover:bg-brand-500 text-white font-medium py-2 px-6 rounded-lg transition-all shadow-lg">
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    className="hidden"
                    onChange={(e) => void onVideoSelected(e.target.files?.[0] || null)}
                  />
                  Select Video
                </label>
              </div>
            )}

            <ProcessingTerminal logs={processLogs} isProcessing={isProcessing} modelId={analysisSettings.modelId} />
          </div>

          {videoUrl && (
            <Timeline
              steps={sop.steps}
              duration={duration}
              currentTime={currentTime}
              selectedStepId={selectedStepId}
              onSelectStep={setSelectedStepId}
              onSeek={handleSeek}
            />
          )}
        </div>

        <div className="w-96 bg-slate-900 border-l border-slate-800 shrink-0 flex flex-col">
          {activeStep ? (
            <StepEditor
              step={activeStep}
              videoRef={videoRef}
              currentTime={currentTime}
              onUpdate={updateStep}
              onDelete={() => deleteStep(activeStep.id)}
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-600 p-8 text-center">
              <Settings size={48} className="mb-4 opacity-20" />
              <p>Select a step to edit.</p>
            </div>
          )}
        </div>
      </div>

      <AnalysisConfigModal
        show={showAnalysisModal}
        setShow={setShowAnalysisModal}
        settings={analysisSettings}
        setSettings={setAnalysisSettings}
        videoDurationSeconds={duration}
        isProcessing={isProcessing}
      />

      <UsageCostModal
        show={showUsageModal}
        setShow={setShowUsageModal}
        usageEvents={usageEvents}
        projectName={projectName}
      />
    </div>
  );
};

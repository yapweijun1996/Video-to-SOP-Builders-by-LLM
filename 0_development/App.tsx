import React, { useEffect, useState } from "react";
import { DEFAULT_VIDEO_ANALYSIS_SETTINGS, INITIAL_SOP, SopDocument, SopProject } from "./types";
import { saveProject, getAllProjects, deleteProject, getProject } from "./services/dbService";
import { runSopPipeline } from "./services/sopPipelineService";
import { KeyConfigModal } from "./components/KeyConfigModal";
import { ProjectList } from "./components/ProjectList";
import { EditorWorkspace } from "./components/EditorWorkspace";
import { STORAGE_KEYS } from "./constants/storageKeys";
import { useApiKeyState } from "./hooks/useApiKeyState";
import { usePersistedAnalysisSettings } from "./hooks/usePersistedAnalysisSettings";

function App() {
  const envApiKey = process.env.API_KEY;
  const {
    userApiKey,
    setUserApiKey,
    preferUserKey,
    setPreferUserKey,
    rememberUserKey,
    setRememberUserKey,
    showKeyModal,
    setShowKeyModal,
    useUserKey,
    effectiveApiKey,
    isKeyReady,
  } = useApiKeyState(envApiKey);

  // --- Analysis Settings (frame sampling + Gemini batching) ---
  const [analysisSettings, setAnalysisSettings] = usePersistedAnalysisSettings(DEFAULT_VIDEO_ANALYSIS_SETTINGS);

  // --- Project State ---
  const [view, setView] = useState<"list" | "editor">("list");
  const [projects, setProjects] = useState<SopProject[]>([]);
  const [currentProject, setCurrentProject] = useState<SopProject | null>(null);

  // --- Editor State ---
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processLogs, setProcessLogs] = useState<string[]>([]);
  const [sop, setSop] = useState<SopDocument>(INITIAL_SOP);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);

  // --- Effects ---
  useEffect(() => {
    loadProjects();
    resumeLastProject();
  }, []);

  // Auto-save Project when SOP changes
  useEffect(() => {
    if (currentProject && sop !== INITIAL_SOP) {
       const updatedProject = { ...currentProject, sop, updated: Date.now() };
       setCurrentProject(updatedProject);
       saveProject(updatedProject); // Async save
    }
  }, [sop]);

  // --- Project Handlers ---
  const loadProjects = async () => {
    const list = await getAllProjects();
    setProjects(list.sort((a, b) => b.updated - a.updated));
  };

  const resumeLastProject = async () => {
    try {
      const lastId = localStorage.getItem(STORAGE_KEYS.lastProjectId);
      if (!lastId) return;
      const project = await getProject(lastId);
      if (project) handleSelectProject(project);
    } catch {
      // Ignore missing/invalid persisted state.
    }
  };

  const handleSelectProject = (project: SopProject) => {
    setCurrentProject(project);
    setSop(project.sop);
    setSelectedStepId(project.sop.steps[0]?.id || null);
    if (project.videoBlob) {
      const mimeType = project.videoMimeType || project.videoBlob.type || "video/mp4";
      const fileName = project.videoFileName || "video";
      setVideoFile(new File([project.videoBlob], fileName, { type: mimeType }));
    } else {
      setVideoFile(null);
    }
    setView("editor");
    try {
      localStorage.setItem(STORAGE_KEYS.lastProjectId, project.id);
    } catch {
      // Ignore storage errors.
    }
  };

  const handleNewProject = () => {
    setCurrentProject(null);
    setSop(INITIAL_SOP);
    setVideoFile(null);
    setSelectedStepId(null);
    setView("editor");
    try {
      localStorage.removeItem(STORAGE_KEYS.lastProjectId);
    } catch {
      // Ignore storage errors.
    }
  };

  const handleDeleteProject = async (id: string) => {
    await deleteProject(id);
    if (currentProject?.id === id) handleNewProject();
    try {
      if (localStorage.getItem(STORAGE_KEYS.lastProjectId) === id) localStorage.removeItem(STORAGE_KEYS.lastProjectId);
    } catch {
      // Ignore storage errors.
    }
    loadProjects();
  };

  const handleBackToList = () => {
    loadProjects();
    setView("list");
  };

  // --- Editor Handlers ---
  const addLog = (msg: string) => {
    const time = new Date().toLocaleTimeString().split(" ")[0];
    setProcessLogs((prev) => [...prev, `[${time}] ${msg}`]);
  };

  // Save the uploaded video to IndexedDB immediately so refresh won't lose it.
  const handleVideoSelected = async (file: File | null) => {
    if (!file) {
      setVideoFile(null);
      return;
    }

    const now = Date.now();
    const shouldReuseDraft = currentProject && sop.steps.length === 0;
    const draftId = shouldReuseDraft ? currentProject!.id : `proj-${now}`;
    const created = shouldReuseDraft ? currentProject!.created : now;

	    const draftProject: SopProject = {
	      id: draftId,
	      name: file.name ? `Draft - ${file.name}` : "Draft Project",
	      created,
	      updated: now,
	      sop: INITIAL_SOP,
	      videoBlob: file,
	      videoFileName: file.name,
	      videoMimeType: file.type,
	      usageEvents: shouldReuseDraft ? currentProject!.usageEvents || [] : [],
	    };

    setVideoFile(file);
    setSop(INITIAL_SOP);
    setSelectedStepId(null);
    setCurrentProject(draftProject);

    try {
      await saveProject(draftProject);
      localStorage.setItem(STORAGE_KEYS.lastProjectId, draftProject.id);
      loadProjects();
    } catch (error: any) {
      alert(`Failed to save video locally: ${error.message}`);
    }
  };

	  const handleProcessVideo = async () => {
	    if (!videoFile || !effectiveApiKey) return;
	    setIsProcessing(true);
	    setProcessLogs(["Starting video analysis sequence..."]);

	    try {
	      const result = await runSopPipeline({
	        apiKey: effectiveApiKey,
	        videoFile,
	        analysisSettings,
	        onProgress: addLog,
	      });

	      const generatedSop = result.sop;
	      const previousUsage = currentProject?.usageEvents || [];
	      const mergedUsage = [...previousUsage, ...result.usageEvents];

	      setSop(generatedSop);
	      
	      // Save New Project
	      const now = Date.now();
	      const newProject: SopProject = {
	        id: currentProject?.id || `proj-${now}`,
	        name: generatedSop.title || "New Project",
	        created: currentProject?.created || now,
	        updated: now,
	        sop: generatedSop,
	        videoBlob: videoFile, // Store video in DB
	        videoFileName: currentProject?.videoFileName || videoFile.name,
	        videoMimeType: currentProject?.videoMimeType || videoFile.type,
	        usageEvents: mergedUsage,
	      };
	      await saveProject(newProject);
	      setCurrentProject(newProject);
	      try {
	        localStorage.setItem(STORAGE_KEYS.lastProjectId, newProject.id);
      } catch {
        // Ignore storage errors.
      }
      
      if (generatedSop.steps.length > 0) setSelectedStepId(generatedSop.steps[0].id);
    } catch (error: any) {
      alert(`Error: ${error.message}`);
    } finally {
      setTimeout(() => {
        setIsProcessing(false);
        setProcessLogs([]);
      }, 1500);
    }
  };

  return (
    <>
      {view === "list" ? (
        <ProjectList
          projects={projects}
          onSelectProject={handleSelectProject}
          onDeleteProject={handleDeleteProject}
          onNewProject={handleNewProject}
        />
      ) : (
	        <EditorWorkspace
	          videoFile={videoFile}
	          onVideoSelected={handleVideoSelected}
	          sop={sop}
	          setSop={setSop}
	          selectedStepId={selectedStepId}
	          setSelectedStepId={setSelectedStepId}
	          isProcessing={isProcessing}
	          processLogs={processLogs}
	          analysisSettings={analysisSettings}
	          setAnalysisSettings={setAnalysisSettings}
	          isKeyReady={isKeyReady}
	          useUserKey={useUserKey}
	          setShowKeyModal={setShowKeyModal}
	          usageEvents={currentProject?.usageEvents || []}
	          projectName={currentProject?.name}
	          onGenerateSop={handleProcessVideo}
	          onBackToList={handleBackToList}
	        />
	      )}

      <KeyConfigModal
        showKeyModal={showKeyModal}
        setShowKeyModal={setShowKeyModal}
        isKeyReady={isKeyReady}
        useUserKey={useUserKey}
        envApiKey={envApiKey}
        setPreferUserKey={setPreferUserKey}
        userApiKey={userApiKey}
        setUserApiKey={setUserApiKey}
        rememberUserKey={rememberUserKey}
        setRememberUserKey={setRememberUserKey}
      />
    </>
  );
}

export default App;

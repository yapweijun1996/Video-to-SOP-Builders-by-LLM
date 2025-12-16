import React from 'react';
import { SopProject } from '../types';
import { FolderOpen, Trash2, Plus, Clock } from 'lucide-react';
import clsx from 'clsx';

interface ProjectListProps {
  projects: SopProject[];
  onSelectProject: (project: SopProject) => void;
  onDeleteProject: (id: string) => void;
  onNewProject: () => void;
}

export const ProjectList: React.FC<ProjectListProps> = ({
  projects,
  onSelectProject,
  onDeleteProject,
  onNewProject,
}) => {
  return (
    <div className="flex-1 flex flex-col bg-slate-900 overflow-hidden">
      <div className="p-6 border-b border-slate-800 flex justify-between items-center">
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          <FolderOpen className="text-brand-500" /> My Projects
        </h2>
        <button
          onClick={onNewProject}
          className="bg-brand-600 hover:bg-brand-500 text-white px-4 py-2 rounded-lg flex items-center gap-2 text-sm font-medium transition-colors"
        >
          <Plus size={16} /> New Project
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        {projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-slate-500 border-2 border-dashed border-slate-800 rounded-xl">
            <FolderOpen size={48} className="mb-4 opacity-50" />
            <p>No projects found. Create one to get started!</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map((project) => (
              <div
                key={project.id}
                className="bg-slate-800 border border-slate-700 hover:border-brand-500 rounded-lg p-4 transition-all group relative cursor-pointer"
                onClick={() => onSelectProject(project)}
              >
                <div className="flex justify-between items-start mb-2">
                  <h3 className="font-semibold text-white truncate pr-8" title={project.name}>
                    {project.name || 'Untitled Project'}
                  </h3>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm('Are you sure you want to delete this project?')) {
                        onDeleteProject(project.id);
                      }
                    }}
                    className="text-slate-500 hover:text-red-400 p-1 rounded hover:bg-slate-700/50 absolute top-3 right-3"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                
                <p className="text-xs text-slate-400 mb-4 line-clamp-2 min-h-[2.5em]">
                   {project.sop.steps.length} steps • {project.sop.title || "No Title"}
                </p>

                <div className="flex items-center gap-4 text-xs text-slate-500 border-t border-slate-700/50 pt-3">
                   <div className="flex items-center gap-1">
                      <Clock size={12} />
                      {new Date(project.updated).toLocaleDateString()}
                   </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
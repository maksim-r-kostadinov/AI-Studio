import { useState } from 'react';
import { AvatarEditor } from '../components/features/AvatarEditor';

export interface ProjectsProps {
  title: string;
}

interface Project {
  id: number;
  name: string;
  progress: number;
  status: 'In Progress' | 'Planned' | 'Completed';
  uploadedAt?: Date;
  previewUrl?: string;
}

export const Projects = ({ title }: ProjectsProps) => {
  const [projects] = useState<Project[]>([
    { id: 1, name: 'Summer Collection', progress: 75, status: 'In Progress', uploadedAt: new Date('2024-07-15') },
    { id: 2, name: 'Winter Fashion Week', progress: 45, status: 'In Progress', uploadedAt: new Date('2024-10-20') },
    { id: 3, name: 'Spring Preview', progress: 10, status: 'Planned', uploadedAt: new Date('2025-02-01') },
  ]);

  return (
    <>
      {/* Page Title */}
      <div className="mb-8">
        <h1 className="text-2xl font-semibold logo-font-bebas text-primary-darkest">{title}</h1>
        <p className="text-sm text-gray-500 mt-2 font-regular-montserrat">Manage your projects and uploads</p>
      </div>

      {/* Main Content Grid */}
      <div className="page-grid">

        {/* Left Column - Recent Projects */}
        <div className="space-y-6">

          {/* Projects List */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
            {projects.map((project) => (
              <div
                key={project.id}
                className="card p-6 shadow-sm border border-purple-light bg-white/50 hover:border-primary-500 transition-all cursor-pointer"
                onClick={() => document.getElementById(`project-${project.id}`)?.scrollIntoView({ behavior: 'smooth' })}
              >
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-semibold text-lg text-primary-darkest logo-font-bebas">{project.name}</h4>
                  <span className={`px-2 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 ${
                    project.status === 'In Progress' ? 'bg-purple-100 text-purple-700' :
                    project.status === 'Completed' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                  }`}>
                    {project.status}
                  </span>
                </div>

                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="text-gray-500 font-regular-montserrat">Progress</span>
                  <span className="font-medium text-primary-darkest">{project.progress}%</span>
                </div>

                <div className="w-full bg-purple-100 rounded-full h-2.5 mb-3">
                  <div
                    className="bg-primary-darkest h-2.5 rounded-full transition-all"
                    style={{ width: `${project.progress}%` }}
                  />
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col gap-2">
                  <button
                    className="flex-1 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white text-xs rounded-lg transition-colors whitespace-nowrap"
                    onClick={(e) => { e.stopPropagation(); alert(`Edit ${project.name}`); }}
                  >
                    Edit
                  </button>
                  <button
                    className="flex-1 px-3 py-1.5 border border-purple-200 hover:border-primary-500 text-primary-700 text-xs rounded-lg transition-all whitespace-nowrap"
                    onClick={(e) => { e.stopPropagation(); document.getElementById(`project-${project.id}`)?.scrollIntoView({ behavior: 'smooth' }); }}
                  >
                    View Details
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Upload Zone */}
          <div className="card p-6 shadow-sm border border-purple-light bg-white/50 h-full">
            <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas mb-4">New Project</h3>

            <div className="border-2 border-dashed border-purple-200 rounded-lg p-8 text-center hover:border-primary-500 transition-colors cursor-pointer bg-purple-light/30 group"
                 onClick={() => alert('File selection dialog would open here')}>
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-primary-100 flex items-center justify-center group-hover:bg-primary-200 transition-colors">
                <svg className="w-8 h-8 text-primary-darkest" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.093m-2 2.121a5 5 0 00-3.871-3.871" />
                </svg>
              </div>

              <p className="text-sm font-medium text-primary-darkest mb-2 font-regular-montserrat">Drag and drop project files</p>
              <p className="text-xs text-gray-400 mb-4 font-regular-montserrat">or click to browse</p>

              <button
                className="px-6 py-2 bg-primary-darkest hover:bg-primary-700 text-white text-sm rounded-lg transition-colors"
                onClick={(e) => { e.stopPropagation(); alert('File selection dialog would open'); }}
              >
                Select Files
              </button>
            </div>

            <div className="mt-4 pt-4 border-t border-purple-100 text-center">
              <p className="text-xs text-gray-400 font-regular-montserrat">Supported formats: JPG, PNG, PDF, ZIP</p>
            </div>
          </div>

        </div>

        {/* Right Column - Avatar Editor & Templates */}
        <div className="space-y-6">

          {/* Avatar Editor Component */}
          <AvatarEditor />

          {/* Template Gallery */}
          <div className="card p-6 shadow-sm border border-purple-light bg-white/50">
            <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas mb-4">Template Gallery</h3>

            <div className="grid grid-cols-2 gap-3">
              {[
                { name: 'Social Media', icon: '📱' },
                { name: 'E-commerce', icon: '🛒' },
                { name: 'Portfolio', icon: '👤' },
                { name: 'Blog', icon: '✍️' },
              ].map((template, idx) => (
                <button
                  key={idx}
                  className="p-3 border border-purple-200 rounded-lg hover:border-primary-500 hover:bg-primary-50 transition-all text-center group"
                >
                  <span className="text-2xl mb-2 block">{template.icon}</span>
                  <p className="text-xs font-medium text-primary-darkest group-hover:text-primary-700 truncate">
                    {template.name}
                  </p>
                </button>
              ))}
            </div>

            <a href="#templates" className="block mt-4 text-center px-4 py-2 border border-purple-200 hover:border-primary-500 hover:text-primary-700 rounded-lg text-xs transition-all">
              View All Templates
            </a>
          </div>

          {/* Quick Actions */}
          <div className="card p-6 shadow-sm border border-purple-light bg-white/50">
            <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas mb-4">Quick Actions</h3>

            <div className="space-y-2">
              <button
                className="w-full px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-sm rounded-lg transition-colors font-medium shadow-sm"
                onClick={() => alert('New project creation dialog would open')}
              >
                Create New Project
              </button>
              <button
                className="w-full px-4 py-2 border border-purple-200 hover:border-primary-500 hover:bg-primary-50 text-primary-700 text-sm rounded-lg transition-all font-medium"
                onClick={() => alert('Template import functionality')}
              >
                Import Template
              </button>
              <button
                className="w-full px-4 py-2 border border-purple-200 hover:border-primary-500 hover:bg-primary-50 text-primary-700 text-sm rounded-lg transition-all font-medium"
                onClick={() => alert('AI analysis would be generated')}
              >
                Generate AI Analysis
              </button>
            </div>
          </div>

        </div>
      </div>
    </>
  );
};

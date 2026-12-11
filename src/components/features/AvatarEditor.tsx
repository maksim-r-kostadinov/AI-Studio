import { useState, useRef, useEffect } from 'react';

interface AvatarEditorProps {
  className?: string;
  onImageUpload?: (file: File) => void;
}

const AvatarEditor = ({ className = '', onImageUpload }: AvatarEditorProps) => {
  const [activeMode, setActiveMode] = useState<'3d' | 'camera' | 'measurements'>('3d');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [avatarScale, setAvatarScale] = useState(100);

  // Initialize placeholder 3D viewer (Three.js can be added later)
  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    // Placeholder canvas for future Three.js implementation
    canvas.style.backgroundColor = '#ffffff';

    return () => {
      // Cleanup not needed for simple canvas
    };
  }, []);

  return (
    <div className={`card p-6 shadow-sm border border-purple-light bg-white/50 ${className}`}>
      <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas mb-4">Avatar Editor</h3>

      {/* Mode Tabs */}
      <div className="flex gap-2 mb-4 p-1 bg-purple-50 rounded-lg">
        {[
          { id: '3d', label: '3D Viewer' },
          { id: 'camera', label: 'Camera Upload' },
          { id: 'measurements', label: 'Measurements' },
        ].map((mode) => (
          <button
            key={mode.id}
            onClick={() => setActiveMode(mode.id as any)}
            className={`flex-1 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
              activeMode === mode.id
                ? 'bg-white text-primary-darkest shadow-sm'
                : 'text-gray-500 hover:text-primary-600'
            }`}
          >
            {mode.label}
          </button>
        ))}
      </div>

      {/* 3D Viewer Canvas */}
      {activeMode === '3d' && (
        <div className="relative mb-4">
          <canvas
            ref={canvasRef}
            width={600}
            height={400}
            className="w-full rounded-lg border border-purple-200"
          />
          <div className="absolute top-3 left-3 flex gap-2">
            <span className="text-xs bg-black/50 text-white px-2 py-1 rounded">Scale: {avatarScale}%</span>
            <input
              type="range"
              min="50"
              max="200"
              value={avatarScale}
              onChange={(e) => setAvatarScale(Number(e.target.value))}
              className="w-32"
            />
          </div>
        </div>
      )}

      {/* Camera Upload (placeholder for real camera functionality) */}
      {activeMode === 'camera' && (
        <div className="border-2 border-dashed border-purple-200 rounded-lg p-8 text-center hover:border-primary-500 transition-colors cursor-pointer bg-purple-light/30">
          <svg className="w-12 h-12 mx-auto mb-4 text-primary-darkest" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <p className="text-sm font-medium text-primary-darkest mb-2">Click to take a photo</p>
          <p className="text-xs text-gray-400">Or drag and drop an image</p>
        </div>
      )}

      {/* Measurements Form */}
      {activeMode === 'measurements' && (
        <form className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Height (cm)</label>
              <input
                type="number"
                defaultValue={170}
                className="w-full px-3 py-2 border border-purple-200 rounded-lg text-sm focus:outline-none focus:border-primary-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Weight (kg)</label>
              <input
                type="number"
                defaultValue={65}
                className="w-full px-3 py-2 border border-purple-200 rounded-lg text-sm focus:outline-none focus:border-primary-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Chest (cm)</label>
            <input
              type="number"
              defaultValue={92}
              className="w-full px-3 py-2 border border-purple-200 rounded-lg text-sm focus:outline-none focus:border-primary-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Waist (cm)</label>
            <input
              type="number"
              defaultValue={74}
              className="w-full px-3 py-2 border border-purple-200 rounded-lg text-sm focus:outline-none focus:border-primary-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Hip (cm)</label>
            <input
              type="number"
              defaultValue={98}
              className="w-full px-3 py-2 border border-purple-200 rounded-lg text-sm focus:outline-none focus:border-primary-500"
            />
          </div>

          <button
            type="button"
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-sm rounded-lg transition-colors w-full"
          >
            Save Measurements
          </button>
        </form>
      )}

      {/* File Upload Button */}
      <div className="mt-4 pt-4 border-t border-purple-100">
        <button
          onClick={() => onImageUpload?.(new File([], '', { type: 'image/jpeg' }))}
          disabled={!onImageUpload}
          className="px-4 py-2 bg-primary-darkest hover:bg-primary-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white text-sm rounded-lg transition-colors w-full"
        >
          Upload Avatar Image
        </button>
      </div>

      {/* Tips */}
      <div className="mt-4 p-3 bg-purple-light/50 rounded-lg">
        <p className="text-xs text-gray-600 font-regular-montserrat">
          <strong>Tips:</strong> For best results, use well-lit photos against a plain background.
          Ensure the entire body is visible in 3D mode for accurate clothing fit simulation.
        </p>
      </div>
    </div>
  );
};

export { AvatarEditor };

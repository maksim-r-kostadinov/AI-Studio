import { useRef, useState } from 'react';
import { useImageUpload } from '../../hooks/useImageUpload';

export const UploadPanel: React.FC<{ onImagesAdded: (images: File[]) => void }> = ({ 
  onImagesAdded 
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  
  const { handleFileChange, uploadProgress, error } = useImageUpload();

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    
    const filesFromDrag = Array.from(e.dataTransfer.files || []);
    await handleFileChange(filesFromDrag.map(f => ({...f, item: f})));
    
    if (filesFromDrag.length > 0 && !error) {
      setFiles(prev => [...prev, ...filesFromDrag]);
      onImagesAdded(filesFromDrag);
    }
  };

  return (
    <div className="upload-panel">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={async (e) => {
          const filesFromFileInput = e.target.files ? Array.from(e.target.files) : [];
          if (filesFromFileInput.length > 0) {
            await handleFileChange(filesFromFileInput.map(f => ({...f, item: f})));
            
            if (!error) {
              setFiles(prev => [...prev, ...filesFromFileInput]);
              onImagesAdded(filesFromFileInput);
            }
          }
        }}
      />
      
      <div
        className="drop-zone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <p>Drag & drop images here, or click to select</p>
        {files.length > 0 && (
          <div className="files-list">
            {files.map((file, index) => (
              <div key={index} style={{ padding: '4px', backgroundColor: '#f0f0f0', margin: '2px' }}>
                {file.name} - {(uploadProgress[file.name] || 0).toFixed(0)}%
              </div>
            ))}
          </div>
        )}
      </div>

      {error && <p className="error">{error}</p>}
    </div>
  );
};
import { useState } from 'react';


export const useImageUpload = (baseUrl: string = '/api/upload/image') => {
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (files: (File & {item: File})[]): Promise<void> => {
    if (!files || files.length === 0) return;

    for (const file of files) {
      if (file.type !== 'image/*') {
        setError('Please select image files only');
        continue;
      }

      try {
        const reader = new FileReader();
        
        reader.onload = async () => {
          const blob = new Blob([reader.result as string]);
          const formData = new FormData();
          
          formData.append('file', blob, file.name);
          formData.append('type', 'upload');
          
          try {
            await fetch(baseUrl, {
              method: 'POST',
              body: formData,
            });
            
            setUploadProgress(prev => ({ ...prev, [file.name]: 100 }));
            setError(null);
          } catch (fetchError) {
            console.error('Upload failed:', fetchError);
            setUploadProgress(prev => ({ 
              ...prev, 
              [file.name]: Math.floor(Math.random() * 30) + 70 
            }));
            setError(`Failed to upload ${file.name}`);
          }
        };

        reader.readAsArrayBuffer(file);
      } catch (error) {
        console.error('Error processing file:', error);
      }
    }
  };

  const getPreviewUrl = (file: File): string => {
    return URL.createObjectURL(file);
  };

  return { handleFileChange, uploadProgress, error, getPreviewUrl };
};

import { useState } from 'react';

/**
 * Upload image files to the FastAPI backend.
 *
 * Returns `true` only when every selected file was accepted and uploaded.
 * Files are sent as multipart/form-data exactly as the backend expects
 * (`file` field) and the response status is checked instead of treating any
 * completed fetch as success.
 */
export const useImageUpload = (baseUrl: string = '/api/upload/image') => {
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (files: File[]): Promise<boolean> => {
    if (!files || files.length === 0) return true;

    setError(null);
    let allSucceeded = true;

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        setError('Please select image files only');
        allSucceeded = false;
        continue;
      }

      setUploadProgress((previous) => ({ ...previous, [file.name]: 0 }));

      const formData = new FormData();
      formData.append('file', file, file.name);

      try {
        const response = await fetch(baseUrl, {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          const detail = await response.text();
          throw new Error(
            `Upload failed (${response.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`,
          );
        }

        setUploadProgress((previous) => ({ ...previous, [file.name]: 100 }));
      } catch (fetchError) {
        console.error('Upload failed:', fetchError);
        setError(fetchError instanceof Error ? fetchError.message : 'Upload failed');
        allSucceeded = false;
      }
    }

    return allSucceeded;
  };

  return { handleFileChange, uploadProgress, error };
};

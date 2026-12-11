interface ImagePreviewProps {
  url: string;
  name: string;
  size?: number;
}

export const ImagePreview: React.FC<ImagePreviewProps> = ({ url, name, size }) => {
  return (
    <div className="image-preview" style={{ position: 'relative', display: 'inline-block' }}>
      <img src={url} alt={name} style={{ maxWidth: '200px', maxHeight: '200px', objectFit: 'cover', borderRadius: '4px' }} />
      <div className="file-info" style={{ position: 'absolute', bottom: '0', left: '0', right: '0', background: 'linear-gradient(transparent, rgba(0,0,0,0.7))', color: 'white', padding: '4px 8px', fontSize: '12px' }}>
        {name} - {(size || 0).toFixed(0)} KB
      </div>
    </div>
  );
};

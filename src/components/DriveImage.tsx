import { useEffect, useRef, useState } from 'react';
import { getCachedGoogleAccessToken } from '../services/googleAuth';
import { loadAuthenticatedDriveImage } from '../services/googleDrivePhotos';

interface DriveImageProps {
  src: string;
  alt: string;
  className?: string;
  onError?: () => void;
}

/**
 * Renders normal HTTP/local image URLs directly, and resolves `gdrive://<fileId>`
 * references via authenticated Google Drive v3 media fetch (works for private company folders).
 */
export function DriveImage({ src, alt, className = '', onError }: DriveImageProps) {
  const isDriveRef = src.startsWith('gdrive://');
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(isDriveRef ? null : src);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    if (!isDriveRef) {
      setResolvedSrc(src);
      return;
    }

    let active = true;
    setResolvedSrc(null);
    const fileId = src.slice('gdrive://'.length);
    const token = getCachedGoogleAccessToken();

    loadAuthenticatedDriveImage(fileId, token).then((url) => {
      if (!active) return;
      if (url) {
        setResolvedSrc(url);
      } else {
        onErrorRef.current?.();
      }
    });

    return () => {
      active = false;
    };
  }, [src, isDriveRef]);

  if (!resolvedSrc) {
    return (
      <div
        className={`w-full h-full bg-slate-200 dark:bg-slate-800 animate-pulse ${className}`}
        aria-label={alt}
      />
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={onError}
      className={className}
    />
  );
}

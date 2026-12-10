import { useEffect, useRef, useState } from 'react';
import { getCachedGoogleAccessToken } from '../services/googleAuth';
import { loadAuthenticatedDriveImage } from '../services/googleDrivePhotos';

interface DriveImageProps {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
  onError?: () => void;
}

/**
 * Renders normal HTTP/local image URLs directly with async decoding & priority hints,
 * and resolves `gdrive://<fileId>` references via authenticated Google Drive v3 media fetch.
 */
export function DriveImage({
  src,
  alt,
  className = '',
  priority = false,
  onError,
}: DriveImageProps) {
  const isDriveRef = src.startsWith('gdrive://');
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(isDriveRef ? null : src);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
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

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [resolvedSrc]);

  if (!resolvedSrc) {
    return (
      <div
        className={`w-full h-full bg-slate-800/80 animate-pulse ${className}`}
        aria-label={alt}
      />
    );
  }

  return (
    <img
      ref={imgRef}
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      onLoad={() => setLoaded(true)}
      onError={() => onErrorRef.current?.()}
      className={`${className} transition-opacity duration-150 ${loaded ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}

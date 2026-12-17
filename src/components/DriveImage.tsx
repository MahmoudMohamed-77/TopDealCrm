import { useEffect, useMemo, useRef, useState } from 'react';
import { getCachedGoogleAccessToken } from '../services/googleAuth';
import { loadAuthenticatedDriveImage } from '../services/googleDrivePhotos';

interface DriveImageProps {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
  onError?: () => void;
}

function extractDriveFileIdFromUrl(url: string): string | null {
  if (!url) return null;
  const idParam = url.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idParam) return idParam[1];
  const dMatch = url.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (dMatch) return dMatch[1];
  return null;
}

function buildDriveUrlCandidates(primarySrc: string): string[] {
  if (!primarySrc) return [];
  const fileId = extractDriveFileIdFromUrl(primarySrc);
  if (!fileId) return [primarySrc];

  const isSmall = primarySrc.includes('sz=w480') || primarySrc.includes('=w480');
  const width = isSmall ? 'w640' : 'w1400';

  const candidates = [
    primarySrc,
    `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=${width}`,
    `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=${width}`,
    `https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`,
  ];

  return Array.from(new Set(candidates));
}

/**
 * Renders Google Drive & normal image URLs with automatic multi-CDN fallback
 * (`drive.google.com/thumbnail` -> `lh3.googleusercontent.com` -> `uc?export=view`)
 * and resolves `gdrive://<fileId>` references via authenticated Drive API fetch.
 */
export function DriveImage({
  src,
  alt,
  className = '',
  priority = false,
  onError,
}: DriveImageProps) {
  const isDriveRef = src.startsWith('gdrive://');
  const candidates = useMemo(
    () => (isDriveRef ? [] : buildDriveUrlCandidates(src)),
    [src, isDriveRef]
  );

  const [candidateIdx, setCandidateIdx] = useState(0);
  const [resolvedAuthSrc, setResolvedAuthSrc] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    setCandidateIdx(0);
    setLoaded(false);
  }, [src]);

  useEffect(() => {
    if (!isDriveRef) {
      setResolvedAuthSrc(null);
      return;
    }

    let active = true;
    setResolvedAuthSrc(null);
    const fileId = src.slice('gdrive://'.length);
    const token = getCachedGoogleAccessToken();

    loadAuthenticatedDriveImage(fileId, token).then((url) => {
      if (!active) return;
      if (url) {
        setResolvedAuthSrc(url);
      } else {
        onErrorRef.current?.();
      }
    });

    return () => {
      active = false;
    };
  }, [src, isDriveRef]);

  const effectiveSrc = isDriveRef ? resolvedAuthSrc : candidates[candidateIdx] || null;

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [effectiveSrc]);

  const handleImgError = () => {
    if (!isDriveRef && candidateIdx + 1 < candidates.length) {
      setCandidateIdx((prev) => prev + 1);
      return;
    }
    onErrorRef.current?.();
  };

  if (!effectiveSrc) {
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
      src={effectiveSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      onLoad={() => setLoaded(true)}
      onError={handleImgError}
      className={`${className} transition-opacity duration-150 ${loaded ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}

import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { ImageOff } from 'lucide-react';
import {
  fetchProtectedImageObjectUrl,
  isProtectedUploadPath,
  resolveApiUrl,
} from '../services/api';
import { auth } from '../services/firebase';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = 'w-full h-48 object-cover',
  fallbackLabel = 'Evidence photo unavailable',
}) => {
  const [failed, setFailed] = useState(false);
  const [resolvedSrc, setResolvedSrc] = useState<string | undefined>(src);
  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid ?? null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setAuthUid(u?.uid ?? null);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setResolvedSrc(undefined);
      return;
    }
    if (!isProtectedUploadPath(src)) {
      setResolvedSrc(src);
      return;
    }
    if (src.includes('sig=')) {
      setResolvedSrc(resolveApiUrl(src));
      return;
    }

    let cancelled = false;
    let createdObjectUrl: string | null = null;
    void fetchProtectedImageObjectUrl(src).then((objUrl) => {
      if (cancelled) {
        if (objUrl && objUrl.startsWith('blob:')) URL.revokeObjectURL(objUrl);
        return;
      }
      if (objUrl) {
        if (objUrl.startsWith('blob:')) createdObjectUrl = objUrl;
        setResolvedSrc(objUrl);
      } else {
        setFailed(true);
      }
    });

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [src, authUid]);

  if (!resolvedSrc || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-2 bg-[#EEF1F8] text-[#5A627A] border border-[#E2E6F0] ${className}`}
      >
        <ImageOff className="w-5 h-5 text-[#747B91]" aria-hidden="true" />
        <span className="text-xs font-medium px-3 text-center">{fallbackLabel}</span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

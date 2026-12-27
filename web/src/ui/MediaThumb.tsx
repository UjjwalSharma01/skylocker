import { useEffect, useState } from "react";
import { FileIcon } from "./FileIcon.tsx";
import { captureCanvasThumb, getCachedThumb, setCachedThumb } from "./thumbCache.ts";

interface ProgressiveImageThumbProps {
  cacheKey: string;
  src: string;
  alt: string;
  variant: "grid" | "list";
  onError?: () => void;
}

/**
 * Shows cached low-weight thumbnail instantly (0ms), then smoothly upgrades
 * to the sharper full image with a blur-up transition.
 */
export function ProgressiveImageThumb({
  cacheKey,
  src,
  alt,
  variant,
  onError,
}: ProgressiveImageThumbProps) {
  const [cached, setCached] = useState<string | null>(() => getCachedThumb(cacheKey));
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setCached(getCachedThumb(cacheKey));
    setLoaded(false);
    setFailed(false);
  }, [cacheKey, src]);

  if (failed) {
    return <FileIcon name={alt} size={variant === "grid" ? "lg" : "sm"} showExt={variant === "list"} />;
  }

  return (
    <div
      className={`relative overflow-hidden bg-[#121212] ${
        variant === "grid"
          ? "w-full h-40"
          : "h-10 w-10 shrink-0 rounded-[10px] border border-[var(--color-border-subtle)]"
      }`}
    >
      {/* Fast cached preview shown immediately while full quality loads */}
      {cached ? (
        <img
          src={cached}
          alt=""
          aria-hidden="true"
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
            loaded ? "opacity-0" : "opacity-100 blur-[1.5px] scale-[1.03]"
          }`}
        />
      ) : !loaded ? (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[#1B1B1B] animate-pulse"
        />
      ) : null}

      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        onLoad={(e) => {
          setLoaded(true);
          if (!cached) {
            const img = e.currentTarget;
            const thumb = captureCanvasThumb(img, img.naturalWidth, img.naturalHeight, 320);
            if (thumb) {
              setCachedThumb(cacheKey, thumb);
              setCached(thumb);
            }
          }
        }}
        onError={() => {
          setFailed(true);
          onError?.();
        }}
        className={`relative w-full h-full object-cover transition-all duration-300 ${
          loaded ? "opacity-100 scale-100 blur-0" : "opacity-0 scale-105 blur-[4px]"
        } ${variant === "grid" ? "group-hover:scale-105" : ""}`}
      />
    </div>
  );
}

interface VideoPosterThumbProps {
  cacheKey: string;
  src: string;
  name: string;
  mimeType?: string | null;
  variant: "grid" | "list";
  /** For small inline list rows we only mount a live <video> decoder once in view / cached. */
  allowCapture?: boolean;
}

/**
 * Generates a real video poster frame right in the browser (0 server CPU/disk),
 * caches it locally for instant future renders, and unmounts the <video> element
 * right after capturing the frame to keep memory low.
 */
export function VideoPosterThumb({
  cacheKey,
  src,
  name,
  mimeType,
  variant,
  allowCapture = true,
}: VideoPosterThumbProps) {
  const [poster, setPoster] = useState<string | null>(() => getCachedThumb(cacheKey));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setPoster(getCachedThumb(cacheKey));
    setFailed(false);
  }, [cacheKey, src]);

  const showFallback = failed || (!poster && !allowCapture);

  return (
    <div
      className={`relative overflow-hidden bg-[#0F0F14] flex items-center justify-center ${
        variant === "grid"
          ? "w-full h-40"
          : "h-10 w-10 shrink-0 rounded-[10px] border border-[var(--color-border-subtle)]"
      }`}
    >
      {poster ? (
        <>
          <img
            src={poster}
            alt={name}
            decoding="async"
            className={`w-full h-full object-cover transition-transform duration-300 ${
              variant === "grid" ? "group-hover:scale-105" : ""
            }`}
          />
          <span
            aria-hidden="true"
            className={`absolute flex items-center justify-center rounded-full bg-[#0B0B0B]/70 border border-white/25 text-white backdrop-blur-[2px] ${
              variant === "grid" ? "h-10 w-10" : "h-5 w-5"
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className={variant === "grid" ? "h-4 w-4 ml-0.5" : "h-2.5 w-2.5 ml-0.5"}
            >
              <path d="M8 5.14v14l11-7-11-7Z" />
            </svg>
          </span>
        </>
      ) : showFallback ? (
        <FileIcon name={name} mimeType={mimeType} size={variant === "grid" ? "lg" : "sm"} showExt={false} />
      ) : (
        <>
          <FileIcon name={name} mimeType={mimeType} size={variant === "grid" ? "lg" : "sm"} showExt={false} />
          <video
            src={`${src}#t=0.5`}
            muted
            playsInline
            preload="metadata"
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-0 pointer-events-none"
            onLoadedData={(e) => {
              const v = e.currentTarget;
              const thumb = captureCanvasThumb(v, v.videoWidth, v.videoHeight, 320);
              if (thumb) {
                setCachedThumb(cacheKey, thumb);
                setPoster(thumb);
              } else {
                setFailed(true);
              }
            }}
            onSeeked={(e) => {
              if (poster) return;
              const v = e.currentTarget;
              const thumb = captureCanvasThumb(v, v.videoWidth, v.videoHeight, 320);
              if (thumb) {
                setCachedThumb(cacheKey, thumb);
                setPoster(thumb);
              }
            }}
            onError={() => setFailed(true)}
          />
        </>
      )}
    </div>
  );
}

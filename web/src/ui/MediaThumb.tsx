import { useEffect, useRef, useState } from "react";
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
          ? "w-full h-full"
          : "h-10 w-10 shrink-0 rounded-[10px] border border-[var(--color-border-subtle)]"
      }`}
    >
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

// Global 1-at-a-time queue so visible video cards never stampede the Telegram bot connection.
const pendingPosterCaptures = new Set<string>();

function captureVideoPosterFromUrl(src: string, cacheKey: string): Promise<string | null> {
  return new Promise((resolve) => {
    const existing = getCachedThumb(cacheKey);
    if (existing) return resolve(existing);

    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";

    let done = false;
    let firstFrame: string | null = null;
    let seekTimer: number | null = null;

    const finish = (result: string | null) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      if (seekTimer !== null) window.clearTimeout(seekTimer);
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
      video.pause();
      video.removeAttribute("src");
      video.load();
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(firstFrame), 30_000);

    const grab = (): string | null => {
      const thumb = captureCanvasThumb(video, video.videoWidth, video.videoHeight, 320);
      if (thumb) setCachedThumb(cacheKey, thumb);
      return thumb;
    };

    video.onloadeddata = () => {
      // Save frame 0 immediately so posters never get stuck waiting on a slow Range seek.
      firstFrame = grab();
      if (video.duration && video.duration > 1) {
        video.onseeked = () => {
          const better = grab();
          finish(better ?? firstFrame);
        };
        seekTimer = window.setTimeout(() => finish(firstFrame), 3_000);
        try {
          video.currentTime = Math.min(0.5, video.duration * 0.1);
        } catch {
          finish(firstFrame);
        }
      } else {
        finish(firstFrame);
      }
    };
    video.onerror = () => finish(firstFrame);
    video.src = src;
  });
}

let queueTail: Promise<void> = Promise.resolve();
function enqueuePosterCapture(src: string, cacheKey: string): Promise<string | null> {
  if (pendingPosterCaptures.has(cacheKey)) {
    return new Promise((resolve) => {
      const check = window.setInterval(() => {
        if (!pendingPosterCaptures.has(cacheKey)) {
          window.clearInterval(check);
          resolve(getCachedThumb(cacheKey));
        }
      }, 300);
    });
  }
  pendingPosterCaptures.add(cacheKey);
  return new Promise((resolve) => {
    queueTail = queueTail.then(async () => {
      try {
        let thumb = await captureVideoPosterFromUrl(src, cacheKey);
        if (!thumb) {
          await new Promise((r) => window.setTimeout(r, 1500));
          thumb = await captureVideoPosterFromUrl(src, cacheKey);
        }
        resolve(thumb ?? getCachedThumb(cacheKey));
      } finally {
        pendingPosterCaptures.delete(cacheKey);
      }
    });
  });
}

interface VideoPosterThumbProps {
  cacheKey: string;
  src: string;
  name: string;
  mimeType?: string | null;
  variant: "grid" | "list";
  allowCapture?: boolean;
}

export function VideoPosterThumb({
  cacheKey,
  src,
  name,
  mimeType,
  variant,
  allowCapture = true,
}: VideoPosterThumbProps) {
  const [poster, setPoster] = useState<string | null>(() => getCachedThumb(cacheKey));
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const hit = getCachedThumb(cacheKey);
    setPoster(hit);
    if (hit || !allowCapture) {
      return () => {
        mountedRef.current = false;
      };
    }

    // Small delay so interactive clicks / downloads take priority over thumbnail capture.
    const delay = window.setTimeout(() => {
      void enqueuePosterCapture(src, cacheKey).then((captured) => {
        if (mountedRef.current && captured) {
          setPoster(captured);
        }
      });
    }, 350);

    return () => {
      mountedRef.current = false;
      window.clearTimeout(delay);
    };
  }, [cacheKey, src, allowCapture]);

  return (
    <div
      className={`relative overflow-hidden bg-[#0F0F14] flex items-center justify-center ${
        variant === "grid"
          ? "w-full h-full"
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
      ) : (
        <FileIcon name={name} mimeType={mimeType} size={variant === "grid" ? "lg" : "sm"} showExt={false} />
      )}
    </div>
  );
}

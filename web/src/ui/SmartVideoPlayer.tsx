import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { captureCanvasThumb, getCachedThumb, setCachedThumb } from "./thumbCache.ts";

interface SmartVideoPlayerProps {
  src: string;
  name: string;
  /** Optional cache key to save a poster frame when the user plays the video. */
  posterCacheKey?: string;
  /** Real HTTP stream URL (Cloud mode) for external players like VLC. Omit for blob: URLs. */
  externalUrl?: string;
  onDownload?: () => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

export function srtToVtt(srt: string): string {
  const normalized = srt.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const converted = normalized.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  return `WEBVTT\n\n${converted}`;
}

export function SmartVideoPlayer({
  src,
  name,
  posterCacheKey,
  externalUrl,
  onDownload,
}: SmartVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [speed, setSpeed] = useState<number>(1);
  const [subtitleUrl, setSubtitleUrl] = useState<string | null>(null);
  const [subtitleName, setSubtitleName] = useState<string | null>(null);
  const [codecIssue, setCodecIssue] = useState<"error" | "audio-only" | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [buffering, setBuffering] = useState(true);

  const canPip =
    typeof document !== "undefined" && Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled);

  useEffect(() => {
    setCodecIssue(null);
    setSpeed(1);
    setBuffering(true);
  }, [src]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  }, [speed]);

  useEffect(() => {
    return () => {
      if (subtitleUrl) URL.revokeObjectURL(subtitleUrl);
    };
  }, [subtitleUrl]);

  async function handleSubtitlePick(event: ChangeEvent<HTMLInputElement>) {
    const sub = event.target.files?.[0];
    event.target.value = "";
    if (!sub) return;
    const raw = await sub.text();
    const vttText = sub.name.toLowerCase().endsWith(".srt") ? srtToVtt(raw) : raw;
    if (subtitleUrl) URL.revokeObjectURL(subtitleUrl);
    const blob = new Blob([vttText], { type: "text/vtt" });
    setSubtitleUrl(URL.createObjectURL(blob));
    setSubtitleName(sub.name);
  }

  function clearSubtitle() {
    if (subtitleUrl) URL.revokeObjectURL(subtitleUrl);
    setSubtitleUrl(null);
    setSubtitleName(null);
  }

  async function togglePip() {
    const v = videoRef.current;
    if (!v) return;
    try {
      const doc = document as Document & {
        pictureInPictureElement?: Element | null;
        exitPictureInPicture?: () => Promise<void>;
      };
      if (doc.pictureInPictureElement) {
        await doc.exitPictureInPicture?.();
      } else {
        await (v as HTMLVideoElement & { requestPictureInPicture?: () => Promise<void> }).requestPictureInPicture?.();
      }
    } catch {
      // ignore PiP errors
    }
  }

  async function handleCopyUrl() {
    if (!externalUrl) return;
    try {
      await navigator.clipboard.writeText(externalUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore
    }
  }

  return (
    <div className="w-full space-y-3 flex flex-col items-center">
      {codecIssue === "error" ? (
        <div className="w-full rounded-[16px] border border-[#FFB020]/35 bg-[#FFB020]/10 p-6 text-center space-y-3">
          <p className="font-display font-semibold text-base text-[#FFD59A]">
            Your browser can&rsquo;t decode this video directly
          </p>
          <p className="text-xs text-[#E5E5E5]/85 max-w-md mx-auto leading-relaxed">
            <strong>{name}</strong> likely uses H.265/HEVC or a codec/audio track not built into this browser. No server transcoding is used so your VPS stays light &mdash; download or open it in VLC to play immediately.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onDownload ? (
              <button
                type="button"
                onClick={onDownload}
                className="rounded-[10px] bg-[#F2F2F2] text-[#0B0B0B] px-4 py-2 text-xs font-semibold hover:bg-[#CFC6FF] cursor-pointer"
              >
                Download video
              </button>
            ) : null}
            {externalUrl ? (
              <>
                <a
                  href={`vlc://${externalUrl}`}
                  className="rounded-[10px] border border-[#FFB020]/45 bg-[#0B0B0B]/70 px-4 py-2 text-xs font-medium text-[#FFD59A] hover:bg-[#0B0B0B]"
                >
                  Open in VLC
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="rounded-[10px] border border-[var(--color-border-subtle)] bg-[#0B0B0B]/70 px-4 py-2 text-xs font-medium text-[#F2F2F2] hover:bg-[#222222] cursor-pointer"
                >
                  {copiedUrl ? "Copied ✓" : "Copy stream URL"}
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="relative w-full rounded-[14px] overflow-hidden bg-black">
          {buffering ? (
            <div
              aria-live="polite"
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#0B0B0B]/55 text-xs text-[#E5E5E5]"
            >
              <span className="rounded-full border border-white/15 bg-[#161616]/90 px-3.5 py-1.5 backdrop-blur-xs">
                Loading video from Telegram...
              </span>
            </div>
          ) : null}
          <video
            ref={videoRef}
            src={src}
            controls
            playsInline
            preload="auto"
            onWaiting={() => setBuffering(true)}
            onCanPlay={() => setBuffering(false)}
            onPlaying={() => setBuffering(false)}
            onLoadedData={(e) => {
              setBuffering(false);
              if (posterCacheKey && !getCachedThumb(posterCacheKey)) {
                const v = e.currentTarget;
                const thumb = captureCanvasThumb(v, v.videoWidth, v.videoHeight, 320);
                if (thumb) setCachedThumb(posterCacheKey, thumb);
              }
            }}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.duration > 0 && v.videoWidth === 0) {
                setCodecIssue("audio-only");
                setBuffering(false);
              } else {
                setCodecIssue(null);
              }
            }}
            onError={() => {
              setBuffering(false);
              setCodecIssue("error");
            }}
            className="w-full max-h-[65vh] rounded-[14px] bg-black"
          >
            {subtitleUrl ? (
              <track
                kind="subtitles"
                src={subtitleUrl}
                srcLang="en"
                label={subtitleName || "Subtitles"}
                default
              />
            ) : null}
          </video>
        </div>
      )}

      {codecIssue === "audio-only" ? (
        <div className="w-full rounded-[12px] border border-[#FFB020]/35 bg-[#FFB020]/10 px-3.5 py-2 text-xs text-[#FFD59A] flex flex-wrap items-center justify-between gap-2">
          <span>Audio is playing, but this browser can&rsquo;t decode the video track (often HEVC/H.265).</span>
          {externalUrl ? (
            <a href={`vlc://${externalUrl}`} className="underline font-medium text-[#F2F2F2]">
              Open in VLC
            </a>
          ) : null}
        </div>
      ) : null}

      {/* Browser-side player bar (0 server CPU / 0 server disk) */}
      <div className="w-full flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--color-border-subtle)] bg-[#161616] px-3 py-2 text-xs">
        <div className="flex items-center gap-1 flex-wrap" role="group" aria-label="Playback speed">
          <span className="text-[11px] text-[#9A9A9A] mr-1">Speed</span>
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={speed === s}
              onClick={() => setSpeed(s)}
              className={`rounded-[7px] px-2 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                speed === s
                  ? "bg-[#0A66F5] text-white"
                  : "text-[#9A9A9A] hover:text-[#F2F2F2] hover:bg-[#222222]"
              }`}
            >
              {s}&times;
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="rounded-[8px] border border-[var(--color-border-subtle)] bg-[#0B0B0B] px-2.5 py-1 text-[11px] text-[#D4D4D4] hover:text-[#F2F2F2] hover:border-[#3A3A3A] cursor-pointer transition-colors">
            {subtitleName ? `Sub: ${subtitleName.slice(0, 16)}` : "+ Subtitles (.srt/.vtt)"}
            <input
              type="file"
              accept=".srt,.vtt"
              className="sr-only"
              onChange={(e) => void handleSubtitlePick(e)}
            />
          </label>
          {subtitleUrl ? (
            <button
              type="button"
              onClick={clearSubtitle}
              className="text-[11px] text-[#9A9A9A] hover:text-[#FF9B9B] cursor-pointer"
              aria-label="Remove subtitles"
            >
              &times;
            </button>
          ) : null}
          {canPip && codecIssue !== "error" ? (
            <button
              type="button"
              onClick={() => void togglePip()}
              className="rounded-[8px] border border-[var(--color-border-subtle)] bg-[#0B0B0B] px-2.5 py-1 text-[11px] text-[#D4D4D4] hover:text-[#F2F2F2] hover:border-[#3A3A3A] cursor-pointer transition-colors"
            >
              PiP
            </button>
          ) : null}
          {externalUrl ? (
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="rounded-[8px] border border-[var(--color-border-subtle)] bg-[#0B0B0B] px-2.5 py-1 text-[11px] text-[#D4D4D4] hover:text-[#F2F2F2] hover:border-[#3A3A3A] cursor-pointer transition-colors"
            >
              {copiedUrl ? "Copied ✓" : "Stream URL"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Expand, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { cn } from "../../lib/utils";
import { Spinner } from "../../components/States";

export function ClipPlayer({
  clip,
  phase,
  resumeKey = 0,
  onSetupEnd,
  onOutcomeEnd,
  className,
}) {
  const videoRef = useRef(null);
  const shellRef = useRef(null);
  const setupFired = useRef(false);
  const endFired = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [error, setError] = useState(null);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(clip?.start_timestamp || 0);
  const [duration, setDuration] = useState(0);
  const [attempt, setAttempt] = useState(0);

  const endTime = Math.min(
    clip?.end_timestamp ?? 0,
    duration ? Math.max(clip?.start_timestamp ?? 0, duration - 0.08) : clip?.end_timestamp ?? 0,
  );

  const attemptPlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = 1;
    try {
      await video.play();
      setNeedsGesture(false);
    } catch {
      setNeedsGesture(true);
    }
  }, []);

  const toggleMute = () => {
    setMuted((current) => {
      const next = !current;
      if (videoRef.current) videoRef.current.muted = next;
      return next;
    });
  };

  useEffect(() => {
    setupFired.current = false;
    endFired.current = false;
    setPlaying(false);
    setReady(false);
    setBuffering(true);
    setError(null);
    setNeedsGesture(false);
    setElapsed(clip?.start_timestamp || 0);
    setDuration(0);
  }, [clip?.id, attempt]);

  const handleMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = 1;
    video.defaultPlaybackRate = 1;
    setDuration(video.duration || 0);
    try {
      video.currentTime = clip.start_timestamp;
    } catch {
      // Some browsers reject seeking before the media is fully ready; canplay retries.
    }
    setReady(true);
    setBuffering(false);
    attemptPlay();
  };

  const handleCanPlay = () => {
    const video = videoRef.current;
    if (!video) return;
    setBuffering(false);
    if (!ready) {
      try {
        video.currentTime = clip.start_timestamp;
      } catch {
        /* noop */
      }
      setReady(true);
      attemptPlay();
    }
  };

  const stopAtPrediction = useCallback(() => {
    const video = videoRef.current;
    if (!video || setupFired.current) return;
    video.pause();
    try {
      video.currentTime = clip.prediction_timestamp;
    } catch {
      /* noop */
    }
    setElapsed(clip.prediction_timestamp);
    setupFired.current = true;
    onSetupEnd?.();
  }, [clip?.prediction_timestamp, onSetupEnd]);

  // Precise setup pause using animation frames, backed up by timeupdate.
  useEffect(() => {
    if (phase !== "setup") return undefined;
    let frame;
    const tick = () => {
      const video = videoRef.current;
      if (video) {
        setElapsed(video.currentTime);
        if (
          !video.paused &&
          video.currentTime >= (clip.prediction_timestamp || 0) - 0.025
        ) {
          stopAtPrediction();
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase, clip?.prediction_timestamp, stopAtPrediction]);

  // Resume exactly at the prediction point once the countdown finishes.
  useEffect(() => {
    if (phase !== "reveal") return;
    const video = videoRef.current;
    if (!video) return;
    try {
      video.currentTime = clip.prediction_timestamp;
    } catch {
      /* noop */
    }
    attemptPlay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, resumeKey]);

  useEffect(() => {
    if (phase === "predicting" || phase === "locked" || phase === "result") {
      videoRef.current?.pause();
    }
  }, [phase]);

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    setElapsed(video.currentTime);
    if (
      phase === "reveal" &&
      !endFired.current &&
      video.currentTime >= endTime - 0.03
    ) {
      video.pause();
      endFired.current = true;
      onOutcomeEnd?.();
    }
  };

  const handleEnded = () => {
    setPlaying(false);
    if (phase === "reveal" && !endFired.current) {
      endFired.current = true;
      onOutcomeEnd?.();
    }
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) attemptPlay();
    else video.pause();
  };

  const replaySetup = () => {
    const video = videoRef.current;
    if (!video) return;
    setupFired.current = false;
    try {
      video.currentTime = clip.start_timestamp;
    } catch {
      /* noop */
    }
    setElapsed(clip.start_timestamp);
    attemptPlay();
  };

  const enterFullscreen = async () => {
    const element = shellRef.current;
    if (!element) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await element.requestFullscreen();
    } catch {
      /* fullscreen may be blocked */
    }
  };

  const retry = () => {
    setError(null);
    setBuffering(true);
    setReady(false);
    setupFired.current = false;
    endFired.current = false;
    setAttempt((value) => value + 1);
  };

  const progress = clip
    ? Math.max(
        0,
        Math.min(
          100,
          ((elapsed - clip.start_timestamp) /
            Math.max(0.1, clip.end_timestamp - clip.start_timestamp)) *
            100,
        ),
      )
    : 0;
  const predictionMark = clip
    ? ((clip.prediction_timestamp - clip.start_timestamp) /
        Math.max(0.1, clip.end_timestamp - clip.start_timestamp)) *
      100
    : 70;
  const showControls = phase === "setup" || phase === "reveal";

  return (
    <div
      ref={shellRef}
      className={cn("group relative h-full w-full overflow-hidden bg-black", className)}
    >
      {!error ? (
        <video
          key={attempt}
          ref={videoRef}
          src={clip?.video_url}
          poster={clip?.poster_url}
          className="h-full w-full object-contain"
          playsInline
          muted={muted}
          preload="auto"
          disablePictureInPicture
          onLoadedMetadata={handleMetadata}
          onCanPlay={handleCanPlay}
          onPlaying={() => {
            const video = videoRef.current;
            if (video) video.playbackRate = 1;
            setPlaying(true);
            setBuffering(false);
            setNeedsGesture(false);
          }}
          onPause={() => setPlaying(false)}
          onWaiting={() => setBuffering(true)}
          onTimeUpdate={handleTimeUpdate}
          onEnded={handleEnded}
          onError={() =>
            setError("This clip could not be played. The file may be missing or unsupported.")
          }
        />
      ) : null}

      <div className="pointer-events-none absolute inset-0 video-shade" />

      {!showControls && !error && (phase === "predicting" || phase === "locked") ? (
        <button
          type="button"
          onClick={toggleMute}
          className="absolute bottom-3 right-3 z-20 flex items-center gap-2 border border-white/15 bg-black/65 px-2.5 py-2 font-mono text-[8px] uppercase tracking-[0.13em] text-white/65 backdrop-blur transition-colors hover:border-white/30 hover:text-chalk sm:bottom-4 sm:right-4"
          aria-label={muted ? "Unmute clip audio" : "Mute clip audio"}
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          {muted ? "Sound off" : "Sound on"}
        </button>
      ) : null}

      {buffering && !error ? (
        <div className="absolute right-3 top-3 flex items-center gap-2 border border-white/10 bg-black/60 px-2.5 py-1.5 text-white/70 sm:right-4 sm:top-4">
          <Spinner className="h-3.5 w-3.5" />
          <span className="font-mono text-[8px] uppercase tracking-[0.14em]">Buffering</span>
        </div>
      ) : null}

      {needsGesture && !error ? (
        <button
          type="button"
          onClick={attemptPlay}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/55 backdrop-blur-[2px]"
        >
          <span className="flex h-16 w-16 items-center justify-center border border-white/25 bg-black/40 text-chalk">
            <Play className="ml-1 h-6 w-6 fill-current" />
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-chalk">
            Tap to play the setup
          </span>
          <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-white/40">
            Autoplay was blocked by your browser
          </span>
        </button>
      ) : null}

      {error ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-ink-950/95 px-6 text-center">
          <AlertTriangle className="h-7 w-7 text-choke" />
          <div>
            <p className="font-display text-2xl uppercase text-chalk">Clip playback failed</p>
            <p className="mt-2 max-w-sm text-sm text-mute">{error}</p>
          </div>
          <button type="button" onClick={retry} className="btn-outline btn-sm">
            <RotateCcw className="h-3.5 w-3.5" /> Retry clip
          </button>
        </div>
      ) : null}

      {showControls && !error ? (
        <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3 pb-3 pt-10 opacity-100 transition-opacity sm:px-4 sm:pb-4">
          <div className="relative mb-3 h-1 w-full bg-white/15">
            <div className="absolute inset-y-0 left-0 bg-clutch" style={{ width: `${progress}%` }} />
            <div
              className="absolute -top-1 h-3 w-0.5 bg-signal"
              style={{ left: `${predictionMark}%` }}
              title="Prediction pause"
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={togglePlay}
                className="flex h-8 w-8 items-center justify-center text-chalk transition-colors hover:bg-white/10"
                aria-label={playing ? "Pause clip" : "Play clip"}
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
              </button>
              <button
                type="button"
                onClick={replaySetup}
                className="flex h-8 w-8 items-center justify-center text-white/70 transition-colors hover:bg-white/10 hover:text-chalk"
                aria-label="Replay setup from the start"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-8 w-8 items-center justify-center text-white/70 transition-colors hover:bg-white/10 hover:text-chalk"
                aria-label={muted ? "Unmute clip audio" : "Mute clip audio"}
                title={muted ? "Unmute audio" : "Mute audio"}
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
              <span className="ml-1 border border-white/10 px-1.5 py-0.5 font-mono text-[8px] text-white/45">
                1×
              </span>
              <span className="ml-1 font-mono text-[9px] tabular-nums tracking-[0.1em] text-white/50">
                0:{String(Math.max(0, Math.floor(elapsed))).padStart(2, "0")} / 0:
                {String(Math.max(0, Math.floor(clip?.end_timestamp || 0))).padStart(2, "0")}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden font-mono text-[8px] uppercase tracking-[0.14em] text-signal/70 sm:inline">
                {muted ? "Sound off · tap speaker" : "Sound on"}
              </span>
              <button
                type="button"
                onClick={enterFullscreen}
                className="flex h-8 w-8 items-center justify-center text-white/70 transition-colors hover:bg-white/10 hover:text-chalk"
                aria-label="Toggle fullscreen"
              >
                <Expand className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

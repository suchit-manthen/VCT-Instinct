import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Expand, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { cn } from "../../lib/utils";
import { Spinner } from "../../components/States";

function formatClock(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

// Fixed visual anchor for the prediction pause mark on the unified timeline.
// Keeping this constant pre-lock prevents reveal length from hinting at the outcome,
// while letting the progress bar glide smoothly from 0% -> PAUSE_MARK_PCT -> 100%.
const PAUSE_MARK_PCT = 60;

export function ClipPlayer({
  clip,
  reveal = null,
  phase,
  resumeKey = 0,
  onSetupEnd,
  onOutcomeEnd,
  className,
}) {
  const setupRef = useRef(null);
  const revealRef = useRef(null);
  const shellRef = useRef(null);
  const setupFired = useRef(false);
  const endFired = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [error, setError] = useState(null);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [setupDuration, setSetupDuration] = useState(clip?.setup_duration || 0);
  const [revealDuration, setRevealDuration] = useState(reveal?.reveal_duration || 0);
  const [attempt, setAttempt] = useState(0);

  const isRevealActive = phase === "reveal" || phase === "result";
  const activeRef = isRevealActive ? revealRef : setupRef;

  const attemptPlay = useCallback(
    async (targetRef) => {
      const video = targetRef?.current;
      if (!video) return;
      video.playbackRate = 1;
      video.muted = muted;
      try {
        await video.play();
        setNeedsGesture(false);
      } catch {
        setNeedsGesture(true);
      }
    },
    [muted],
  );

  const toggleMute = () => {
    setMuted((current) => {
      const next = !current;
      if (setupRef.current) setupRef.current.muted = next;
      if (revealRef.current) revealRef.current.muted = next;
      return next;
    });
  };

  useEffect(() => {
    setupFired.current = false;
    endFired.current = false;
    setPlaying(false);
    setBuffering(true);
    setError(null);
    setNeedsGesture(false);
    setElapsed(0);
    setSetupDuration(clip?.setup_duration || 0);
    setRevealDuration(0);
  }, [clip?.id, attempt, clip?.setup_duration]);

  useEffect(() => {
    if (reveal?.reveal_duration) {
      setRevealDuration(reveal.reveal_duration);
    }
  }, [reveal?.reveal_duration]);

  // Smooth 60fps progress updates via requestAnimationFrame while playing.
  useEffect(() => {
    if (phase !== "setup" && phase !== "reveal") return undefined;
    let rafId;
    const tick = () => {
      const video = (phase === "reveal" ? revealRef : setupRef).current;
      if (video && !video.paused) {
        setElapsed(video.currentTime);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phase]);

  // Pause active video during predicting/locked/result.
  useEffect(() => {
    if (phase === "predicting" || phase === "locked") {
      setupRef.current?.pause();
      setPlaying(false);
    } else if (phase === "result") {
      revealRef.current?.pause();
      setPlaying(false);
    }
  }, [phase]);

  // Start pre-buffered reveal clip seamlessly when countdown finishes.
  useEffect(() => {
    if (phase !== "reveal" || !reveal?.reveal_url) return;
    setupRef.current?.pause();
    const video = revealRef.current;
    if (!video) return;
    endFired.current = false;
    setElapsed(0);
    setBuffering(video.readyState < 3);
    try {
      video.currentTime = 0;
    } catch {
      /* noop */
    }
    attemptPlay(revealRef);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, resumeKey, reveal?.reveal_url]);

  const handleSetupMetadata = () => {
    const video = setupRef.current;
    if (!video) return;
    video.playbackRate = 1;
    video.defaultPlaybackRate = 1;
    if (video.duration && Number.isFinite(video.duration)) {
      setSetupDuration(video.duration);
    }
    setBuffering(false);
    if (phase === "setup") {
      attemptPlay(setupRef);
    }
  };

  const handleSetupEnded = () => {
    setPlaying(false);
    if (setupDuration) setElapsed(setupDuration);
    if (phase === "setup" && !setupFired.current) {
      setupFired.current = true;
      onSetupEnd?.();
    }
  };

  const handleRevealMetadata = () => {
    const video = revealRef.current;
    if (!video) return;
    video.playbackRate = 1;
    video.defaultPlaybackRate = 1;
    if (video.duration && Number.isFinite(video.duration)) {
      setRevealDuration(video.duration);
    }
    if (phase === "reveal") {
      setBuffering(false);
      attemptPlay(revealRef);
    }
  };

  const handleRevealEnded = () => {
    setPlaying(false);
    if (revealDuration) setElapsed(revealDuration);
    if (phase === "reveal" && !endFired.current) {
      endFired.current = true;
      onOutcomeEnd?.();
    }
  };

  const togglePlay = () => {
    const video = activeRef.current;
    if (!video) return;
    if (video.paused) attemptPlay(activeRef);
    else video.pause();
  };

  const replayCurrent = () => {
    const video = activeRef.current;
    if (!video) return;
    if (!isRevealActive) {
      setupFired.current = false;
    } else {
      endFired.current = false;
    }
    try {
      video.currentTime = 0;
    } catch {
      /* noop */
    }
    setElapsed(0);
    attemptPlay(activeRef);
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
    setupFired.current = false;
    endFired.current = false;
    setAttempt((value) => value + 1);
  };

  // Single unified continuous timeline math:
  // - Setup fills 0% -> PAUSE_MARK_PCT
  // - Predicting / Locked holds cleanly at PAUSE_MARK_PCT
  // - Reveal smoothly fills PAUSE_MARK_PCT -> 100%
  // - Result holds at 100%
  const safeSetupDur = Math.max(0.1, setupDuration || clip?.setup_duration || 1);
  const safeRevealDur = Math.max(0.1, revealDuration || reveal?.reveal_duration || 1);

  let setupFillPct = 0;
  let revealFillPct = 0;
  if (phase === "setup") {
    setupFillPct = Math.min(PAUSE_MARK_PCT, (elapsed / safeSetupDur) * PAUSE_MARK_PCT);
  } else if (phase === "predicting" || phase === "locked") {
    setupFillPct = PAUSE_MARK_PCT;
  } else if (phase === "reveal") {
    setupFillPct = PAUSE_MARK_PCT;
    revealFillPct = Math.min(
      100 - PAUSE_MARK_PCT,
      (elapsed / safeRevealDur) * (100 - PAUSE_MARK_PCT),
    );
  } else if (phase === "result") {
    setupFillPct = PAUSE_MARK_PCT;
    revealFillPct = 100 - PAUSE_MARK_PCT;
  }

  // Continuous clock: 0:00 -> setupDur during setup, then setupDur -> (setupDur + revealDur) during reveal
  const displayElapsed = isRevealActive
    ? safeSetupDur + Math.min(elapsed, safeRevealDur)
    : Math.min(elapsed, safeSetupDur);
  const displayTotal = isRevealActive ? safeSetupDur + safeRevealDur : null;

  const showControls = phase === "setup" || phase === "reveal";

  return (
    <div
      ref={shellRef}
      className={cn("group relative h-full w-full overflow-hidden bg-black", className)}
    >
      {!error ? (
        <>
          <video
            key={`setup-${attempt}`}
            ref={setupRef}
            src={clip?.setup_url}
            poster={clip?.poster_url}
            className={cn(
              "absolute inset-0 h-full w-full object-contain transition-opacity duration-150",
              isRevealActive ? "pointer-events-none opacity-0" : "opacity-100",
            )}
            playsInline
            muted={muted}
            preload="auto"
            disablePictureInPicture
            onLoadedMetadata={handleSetupMetadata}
            onCanPlay={() => {
              if (!isRevealActive) setBuffering(false);
            }}
            onPlaying={() => {
              if (isRevealActive) return;
              if (setupRef.current) setupRef.current.playbackRate = 1;
              setPlaying(true);
              setBuffering(false);
              setNeedsGesture(false);
            }}
            onPause={() => {
              if (!isRevealActive) setPlaying(false);
            }}
            onWaiting={() => {
              if (!isRevealActive) setBuffering(true);
            }}
            onTimeUpdate={() => {
              if (!isRevealActive && setupRef.current) {
                setElapsed(setupRef.current.currentTime);
              }
            }}
            onEnded={handleSetupEnded}
            onError={() =>
              setError("This clip could not be played. The file may be missing or unsupported.")
            }
          />

          {reveal?.reveal_url ? (
            <video
              key={`reveal-${attempt}-${reveal.reveal_url}`}
              ref={revealRef}
              src={reveal.reveal_url}
              className={cn(
                "absolute inset-0 h-full w-full object-contain transition-opacity duration-150",
                isRevealActive ? "opacity-100" : "pointer-events-none opacity-0",
              )}
              playsInline
              muted={muted}
              preload="auto"
              disablePictureInPicture
              onLoadedMetadata={handleRevealMetadata}
              onCanPlay={() => {
                if (isRevealActive) setBuffering(false);
              }}
              onPlaying={() => {
                if (!isRevealActive) return;
                if (revealRef.current) revealRef.current.playbackRate = 1;
                setPlaying(true);
                setBuffering(false);
                setNeedsGesture(false);
              }}
              onPause={() => {
                if (isRevealActive) setPlaying(false);
              }}
              onWaiting={() => {
                if (isRevealActive) setBuffering(true);
              }}
              onTimeUpdate={() => {
                if (isRevealActive && revealRef.current) {
                  setElapsed(revealRef.current.currentTime);
                }
              }}
              onEnded={handleRevealEnded}
              onError={() => {
                if (isRevealActive) {
                  setError("The reveal clip could not be loaded.");
                }
              }}
            />
          ) : null}
        </>
      ) : null}

      <div className="pointer-events-none absolute inset-0 video-shade" />

      {!showControls && !error && (phase === "predicting" || phase === "locked") ? (
        <button
          type="button"
          onClick={toggleMute}
          className="absolute right-3 top-3 z-30 flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/75 px-2.5 py-1.5 text-xs font-medium text-chalk backdrop-blur transition-colors hover:border-white/40 sm:right-4 sm:top-4"
          aria-label={muted ? "Unmute clip audio" : "Mute clip audio"}
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" aria-hidden="true" /> : <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />}
          {muted ? "Muted" : "Sound"}
        </button>
      ) : null}

      {buffering && !error ? (
        <div className="absolute right-3 top-3 flex items-center gap-2 rounded-md border border-white/15 bg-black/70 px-2.5 py-1.5 text-chalk sm:right-4 sm:top-4">
          <Spinner className="h-3.5 w-3.5" />
          <span className="text-xs font-medium">Buffering</span>
        </div>
      ) : null}

      {needsGesture && !error ? (
        <button
          type="button"
          onClick={() => attemptPlay(activeRef)}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/60 backdrop-blur-[2px]"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full border border-white/30 bg-black/60 text-chalk">
            <Play className="ml-1 h-6 w-6 fill-current" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold text-chalk">
            {isRevealActive ? "Tap to play reveal" : "Tap to play clip"}
          </span>
        </button>
      ) : null}

      {error ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-ink-950/95 px-6 text-center">
          <AlertTriangle className="h-7 w-7 text-choke" aria-hidden="true" />
          <div>
            <p className="font-display text-2xl uppercase text-chalk">Clip playback failed</p>
            <p className="mt-2 max-w-sm text-sm text-mute">{error}</p>
          </div>
          <button type="button" onClick={retry} className="btn-outline btn-sm">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Retry clip
          </button>
        </div>
      ) : null}

      {showControls && !error ? (
        <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3 pb-3 pt-10 sm:px-4 sm:pb-4">
          {/* Unified single timeline with clear prediction pause marker */}
          <div className="relative mb-3 h-1.5 w-full rounded-full bg-white/20">
            <div
              className="absolute inset-y-0 left-0 rounded-l-full bg-clutch"
              style={{ width: `${setupFillPct}%` }}
            />
            {revealFillPct > 0 ? (
              <div
                className="absolute inset-y-0 rounded-r-full bg-choke"
                style={{ left: `${PAUSE_MARK_PCT}%`, width: `${revealFillPct}%` }}
              />
            ) : null}
            <div
              className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-signal shadow-sm"
              style={{ left: `${PAUSE_MARK_PCT}%` }}
              title="Prediction pause"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={togglePlay}
                className="flex h-8 w-8 items-center justify-center rounded-md text-chalk transition-colors hover:bg-white/10"
                aria-label={playing ? "Pause clip" : "Play clip"}
              >
                {playing ? (
                  <Pause className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={replayCurrent}
                className="flex h-8 w-8 items-center justify-center rounded-md text-white/80 transition-colors hover:bg-white/10 hover:text-chalk"
                aria-label={isRevealActive ? "Replay reveal" : "Replay setup from start"}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-8 w-8 items-center justify-center rounded-md text-white/80 transition-colors hover:bg-white/10 hover:text-chalk"
                aria-label={muted ? "Unmute clip audio" : "Mute clip audio"}
              >
                {muted ? (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <span className="ml-2 font-mono text-xs tabular-nums text-white/80">
                {formatClock(displayElapsed)}
                {displayTotal != null ? ` / ${formatClock(displayTotal)}` : ""}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={enterFullscreen}
                className="flex h-8 w-8 items-center justify-center rounded-md text-white/80 transition-colors hover:bg-white/10 hover:text-chalk"
                aria-label="Toggle fullscreen"
              >
                <Expand className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

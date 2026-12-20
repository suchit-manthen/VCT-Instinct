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
  replaySetupKey = 0,
  stageRef = null,
  onSetupEnd,
  onOutcomeEnd,
  onReplaySetup,
  shortcutsDisabled = false,
  className,
}) {
  const setupRef = useRef(null);
  const revealRef = useRef(null);
  const shellRef = useRef(null);
  const timelineBarRef = useRef(null);
  const setupBarRef = useRef(null);
  const revealBarRef = useRef(null);
  const setupFired = useRef(false);
  const endFired = useRef(false);
  const lastWholeSecRef = useRef(-1);

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [error, setError] = useState(null);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [muted, setMuted] = useState(false);
  const [clockSec, setClockSec] = useState(0);
  const [setupDuration, setSetupDuration] = useState(clip?.setup_duration || 0);
  const [revealDuration, setRevealDuration] = useState(reveal?.reveal_duration || 0);
  const [attempt, setAttempt] = useState(0);

  const isRevealActive = phase === "reveal" || phase === "result";
  const activeRef = isRevealActive ? revealRef : setupRef;

  const safeSetupDur = Math.max(0.1, setupDuration || clip?.setup_duration || 1);
  const safeRevealDur = Math.max(0.1, revealDuration || reveal?.reveal_duration || 1);

  const paintTimeline = useCallback(
    (curElapsed) => {
      let setupPct = 0;
      let revealPct = 0;
      if (phase === "setup") {
        setupPct = Math.min(PAUSE_MARK_PCT, (curElapsed / safeSetupDur) * PAUSE_MARK_PCT);
      } else if (phase === "predicting" || phase === "locked") {
        setupPct = PAUSE_MARK_PCT;
      } else if (phase === "reveal") {
        setupPct = PAUSE_MARK_PCT;
        revealPct = Math.min(
          100 - PAUSE_MARK_PCT,
          (curElapsed / safeRevealDur) * (100 - PAUSE_MARK_PCT),
        );
      } else if (phase === "result") {
        setupPct = PAUSE_MARK_PCT;
        revealPct = 100 - PAUSE_MARK_PCT;
      }
      if (setupBarRef.current) {
        setupBarRef.current.style.width = `${setupPct}%`;
      }
      if (revealBarRef.current) {
        revealBarRef.current.style.width = `${revealPct}%`;
      }
      const totalPct = String(Math.round(setupPct + revealPct));
      if (timelineBarRef.current && timelineBarRef.current.getAttribute("aria-valuenow") !== totalPct) {
        timelineBarRef.current.setAttribute("aria-valuenow", totalPct);
      }
      const displaySec = Math.floor(
        isRevealActive
          ? safeSetupDur + Math.min(curElapsed, safeRevealDur)
          : Math.min(curElapsed, safeSetupDur),
      );
      const valueText = isRevealActive
        ? `${formatClock(displaySec)} of ${formatClock(safeSetupDur + safeRevealDur)}`
        : `${formatClock(displaySec)} elapsed`;
      if (
        timelineBarRef.current &&
        timelineBarRef.current.getAttribute("aria-valuetext") !== valueText
      ) {
        timelineBarRef.current.setAttribute("aria-valuetext", valueText);
      }
      if (displaySec !== lastWholeSecRef.current) {
        lastWholeSecRef.current = displaySec;
        setClockSec(displaySec);
      }
    },
    [phase, isRevealActive, safeSetupDur, safeRevealDur],
  );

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

  const toggleMute = useCallback(() => {
    setMuted((current) => {
      const next = !current;
      if (setupRef.current) setupRef.current.muted = next;
      if (revealRef.current) revealRef.current.muted = next;
      return next;
    });
  }, []);

  const togglePlay = useCallback(() => {
    if (phase !== "setup" && phase !== "reveal") return;
    const video = activeRef.current;
    if (!video) return;
    if (video.paused) attemptPlay(activeRef);
    else video.pause();
  }, [phase, activeRef, attemptPlay]);

  const replayCurrent = useCallback(() => {
    const video = activeRef.current;
    if (!video) return;
    if (isRevealActive) {
      endFired.current = false;
    } else {
      setupFired.current = false;
    }
    try {
      video.currentTime = 0;
    } catch {
      /* noop */
    }
    paintTimeline(0);
    attemptPlay(activeRef);
  }, [activeRef, isRevealActive, paintTimeline, attemptPlay]);

  useEffect(() => {
    setupFired.current = false;
    endFired.current = false;
    lastWholeSecRef.current = -1;
    setPlaying(false);
    setBuffering(true);
    setError(null);
    setNeedsGesture(false);
    setClockSec(0);
    setSetupDuration(clip?.setup_duration || 0);
    setRevealDuration(0);
  }, [clip?.id, attempt, clip?.setup_duration]);

  useEffect(() => {
    if (reveal?.reveal_duration) {
      setRevealDuration(reveal.reveal_duration);
    }
  }, [reveal?.reveal_duration]);

  // Replay setup from start when user clicks "Replay setup" during predicting
  useEffect(() => {
    if (!replaySetupKey) return;
    const video = setupRef.current;
    if (!video) return;
    setupFired.current = false;
    try {
      video.currentTime = 0;
    } catch {
      /* noop */
    }
    paintTimeline(0);
    attemptPlay(setupRef);
  }, [replaySetupKey, paintTimeline, attemptPlay]);

  // Direct DOM timeline painting inside rAF (0 React re-renders per frame; clock state only at 1 Hz).
  useEffect(() => {
    if (phase !== "setup" && phase !== "reveal") {
      paintTimeline(phase === "result" ? safeRevealDur : safeSetupDur);
      return undefined;
    }
    let rafId;
    const tick = () => {
      const video = (phase === "reveal" ? revealRef : setupRef).current;
      if (video && !video.paused) {
        paintTimeline(video.currentTime);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phase, paintTimeline, safeSetupDur, safeRevealDur]);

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
    try {
      video.currentTime = 0;
    } catch {
      /* noop */
    }
    paintTimeline(0);
    attemptPlay(revealRef);
  }, [phase, resumeKey, reveal?.reveal_url, attemptPlay, paintTimeline]);

  // Keyboard shortcuts during playback & predicting: Space (play/pause), M (mute), R (replay)
  useEffect(() => {
    if (shortcutsDisabled) return undefined;
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = event.target;
      if (
        target?.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(target?.tagName)
      ) {
        return;
      }
      const k = event.key.toLowerCase();
      if (k === "m") {
        event.preventDefault();
        toggleMute();
      } else if (event.key === " " && (phase === "setup" || phase === "reveal")) {
        event.preventDefault();
        togglePlay();
      } else if (k === "r") {
        if (phase === "predicting" && onReplaySetup) {
          event.preventDefault();
          onReplaySetup();
        } else if (phase === "setup" || phase === "reveal") {
          event.preventDefault();
          replayCurrent();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, toggleMute, togglePlay, replayCurrent, onReplaySetup, shortcutsDisabled]);

  const handleSetupMetadata = () => {
    const video = setupRef.current;
    if (!video) return;
    if (Number.isFinite(video.duration) && video.duration > 0) {
      setSetupDuration(video.duration);
    }
    setBuffering(false);
    if (phase === "setup") {
      attemptPlay(setupRef);
    }
  };

  const handleSetupEnded = () => {
    if (setupFired.current) return;
    setupFired.current = true;
    setPlaying(false);
    paintTimeline(safeSetupDur);
    onSetupEnd?.();
  };

  const handleRevealMetadata = () => {
    const video = revealRef.current;
    if (!video) return;
    if (Number.isFinite(video.duration) && video.duration > 0) {
      setRevealDuration(video.duration);
    }
    if (phase === "reveal") {
      setBuffering(false);
      attemptPlay(revealRef);
    }
  };

  const handleRevealEnded = () => {
    if (endFired.current) return;
    endFired.current = true;
    setPlaying(false);
    paintTimeline(safeRevealDur);
    onOutcomeEnd?.();
  };

  const enterFullscreen = async () => {
    const element = stageRef?.current || shellRef.current;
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
            onClick={showControls ? togglePlay : undefined}
            className={cn(
              "absolute inset-0 h-full w-full object-contain transition-opacity duration-150",
              showControls && "cursor-pointer",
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
                paintTimeline(setupRef.current.currentTime);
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
              onClick={showControls ? togglePlay : undefined}
              className={cn(
                "absolute inset-0 h-full w-full object-contain transition-opacity duration-150",
                showControls && "cursor-pointer",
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
                  paintTimeline(revealRef.current.currentTime);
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
        <div className="absolute right-3 top-3 z-30 flex items-center gap-2 sm:right-4 sm:top-4">
          {phase === "predicting" && onReplaySetup ? (
            <button
              type="button"
              onClick={onReplaySetup}
              className="hidden min-h-[40px] items-center gap-1.5 rounded-[3px] border border-chalk/25 bg-ink-950/85 px-3 py-1.5 text-xs font-semibold text-chalk backdrop-blur transition-colors hover:border-chalk/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand md:flex"
              aria-label="Replay setup clip"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Replay setup</span>
              <kbd className="hidden rounded-[2px] border border-line px-1 font-mono text-xs text-mute sm:inline">
                R
              </kbd>
            </button>
          ) : null}
          <button
            type="button"
            onClick={toggleMute}
            className="flex min-h-[40px] items-center gap-1.5 rounded-[3px] border border-chalk/25 bg-ink-950/85 px-3 py-1.5 text-xs font-semibold text-chalk backdrop-blur transition-colors hover:border-chalk/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            aria-label={muted ? "Unmute clip audio" : "Mute clip audio"}
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {muted ? "Muted" : "Sound"}
          </button>
        </div>
      ) : null}

      {buffering && !error ? (
        <div className="absolute left-3 top-3 z-30 flex items-center gap-2 rounded-[3px] border border-line bg-ink-950/85 px-3 py-1.5 text-chalk sm:left-4 sm:top-4">
          <Spinner className="h-3.5 w-3.5 text-brand" />
          <span className="text-xs font-semibold">Buffering</span>
        </div>
      ) : null}

      {needsGesture && !error ? (
        <button
          type="button"
          onClick={() => attemptPlay(activeRef)}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-ink-950/65 backdrop-blur-[2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-[4px] border border-chalk/35 bg-ink-950/85 text-chalk">
            <Play className="ml-1 h-6 w-6 fill-current" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold text-chalk">
            {isRevealActive ? "Tap to play reveal" : "Tap to play clip"}
          </span>
        </button>
      ) : null}

      {error ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-ink-950/95 px-6 text-center">
          <AlertTriangle className="h-7 w-7 text-brand" aria-hidden="true" />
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
        <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-ink-950/95 via-ink-950/50 to-transparent px-3 pb-3 pt-10 sm:px-4 sm:pb-4">
          {/* Unified single timeline with neutral Warm Chalk fill and Signal Gold pause marker */}
          <div
            ref={timelineBarRef}
            role="progressbar"
            aria-label={isRevealActive ? "Reveal playback progress" : "Setup playback progress"}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={0}
            className="relative mb-3 h-1.5 w-full rounded-[2px] bg-chalk/20"
          >
            <div
              ref={setupBarRef}
              className="absolute inset-y-0 left-0 rounded-l-[2px] bg-chalk"
              style={{ width: "0%" }}
            />
            <div
              ref={revealBarRef}
              className="absolute inset-y-0 rounded-r-[2px] bg-chalk/75"
              style={{ left: `${PAUSE_MARK_PCT}%`, width: "0%" }}
            />
            <div
              className="absolute -top-1 h-3.5 w-0.5 bg-signal shadow-sm"
              style={{ left: `${PAUSE_MARK_PCT}%` }}
              title="Prediction pause"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={togglePlay}
                className="flex h-11 w-11 items-center justify-center rounded-[3px] text-chalk transition-colors hover:bg-chalk/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:h-10 sm:w-10"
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
                className="flex h-11 w-11 items-center justify-center rounded-[3px] text-chalk/85 transition-colors hover:bg-chalk/10 hover:text-chalk focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:h-10 sm:w-10"
                aria-label={isRevealActive ? "Replay reveal" : "Replay setup from start"}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-11 w-11 items-center justify-center rounded-[3px] text-chalk/85 transition-colors hover:bg-chalk/10 hover:text-chalk focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:h-10 sm:w-10"
                aria-label={muted ? "Unmute clip audio" : "Mute clip audio"}
              >
                {muted ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <span className="ml-2 font-mono text-xs tabular-nums text-chalk/85">
                {formatClock(clockSec)}
                {displayTotal != null ? ` / ${formatClock(displayTotal)}` : ""}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={enterFullscreen}
                className="flex h-11 w-11 items-center justify-center rounded-[3px] text-chalk/85 transition-colors hover:bg-chalk/10 hover:text-chalk focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:h-10 sm:w-10"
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

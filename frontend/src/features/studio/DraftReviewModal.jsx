import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Flag,
  Play,
  RotateCcw,
  Volume2,
} from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../providers/ToastProvider";
import { cn } from "../../lib/utils";
import { Modal } from "../../components/Modal";
import { Spinner } from "../../components/States";

export function DraftReviewModal({ open, drafts = [], onClose }) {
  const queryClient = useQueryClient();
  const { push } = useToast();
  const videoRef = useRef(null);
  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState("setup"); // setup | hold | reveal
  const [pauseOffset, setPauseOffset] = useState(0);
  const [cacheBust, setCacheBust] = useState(0);

  const clip = drafts[index] || null;

  useEffect(() => {
    setIndex(0);
  }, [open]);

  useEffect(() => {
    setStage("setup");
    setPauseOffset(0);
  }, [clip?.id]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "clips"] });
    queryClient.invalidateQueries({ queryKey: ["admin", "analytics"] });
    queryClient.invalidateQueries({ queryKey: ["home"] });
    queryClient.invalidateQueries({ queryKey: ["games"] });
  };

  const approveMutation = useMutation({
    mutationFn: ({ target, nudge, publish }) => {
      const nextPause = Number((target.prediction_timestamp + nudge).toFixed(2));
      const body = { publish };
      if (Math.abs(nudge) >= 0.01) {
        body.prediction_timestamp = nextPause;
      }
      return api(`/api/admin/clips/${target.id}/review-approve/`, {
        method: "POST",
        body,
      });
    },
    onSuccess: (updated) => {
      invalidate();
      push({
        title: updated.is_published ? "Approved & published" : "Approved draft",
        description: updated.title,
        tone: "success",
      });
      if (index >= drafts.length - 1) onClose();
    },
    onError: (err) =>
      push({ title: "Could not approve clip", description: err.message, tone: "error" }),
  });

  const audioMutation = useMutation({
    mutationFn: ({ target, offsetMs, flagged }) =>
      api(`/api/admin/clips/${target.id}/audio-sync/`, {
        method: "POST",
        body: {
          ...(offsetMs !== undefined ? { audio_offset_ms: offsetMs } : {}),
          ...(flagged !== undefined ? { audio_desync_flagged: flagged } : {}),
        },
      }),
    onSuccess: () => {
      invalidate();
      setCacheBust((n) => n + 1);
      setStage("setup");
      push({ title: "Audio sync updated", tone: "success" });
    },
    onError: (err) =>
      push({ title: "Audio sync failed", description: err.message, tone: "error" }),
  });

  // Brief hold between setup and reveal so reviewer feels the exact pause moment
  useEffect(() => {
    if (stage !== "hold") return undefined;
    const timer = setTimeout(() => setStage("reveal"), 900);
    return () => clearTimeout(timer);
  }, [stage]);

  // Keyboard shortcuts for rapid review
  useEffect(() => {
    if (!open || !clip) return undefined;
    const onKey = (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      if (e.key === " ") {
        e.preventDefault();
        const v = videoRef.current;
        if (v) v.paused ? v.play().catch(() => {}) : v.pause();
      } else if (e.key === "r" || e.key === "R") {
        setStage("setup");
        if (videoRef.current) {
          videoRef.current.currentTime = 0;
          videoRef.current.play().catch(() => {});
        }
      } else if (e.key === "[") {
        setPauseOffset((v) => Number((v - 0.5).toFixed(2)));
      } else if (e.key === "]") {
        setPauseOffset((v) => Number((v + 0.5).toFixed(2)));
      } else if (e.key === "Enter" && !approveMutation.isPending) {
        e.preventDefault();
        approveMutation.mutate({ target: clip, nudge: pauseOffset, publish: true });
      } else if (e.key === "ArrowRight" || e.key === "n" || e.key === "N") {
        if (index < drafts.length - 1) setIndex((i) => i + 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, clip, index, drafts.length, pauseOffset, approveMutation]);

  if (!open) return null;
  if (!clip) {
    return (
      <Modal open onClose={onClose} title="Draft review queue" subtitle="All caught up." width="max-w-lg">
        <p className="text-sm text-mute">There are no draft clips waiting for review.</p>
      </Modal>
    );
  }

  const effectivePause = Number((clip.prediction_timestamp + pauseOffset).toFixed(2));
  const setupSecs = Number((effectivePause - clip.start_timestamp).toFixed(2));
  const revealSecs = Number((clip.end_timestamp - effectivePause).toFixed(2));
  const tooShort = setupSecs < 5.0;
  const activeUrl =
    stage === "reveal" && clip.reveal_url
      ? `${clip.reveal_url}?v=${cacheBust}`
      : clip.setup_url
        ? `${clip.setup_url}?v=${cacheBust}`
        : clip.video_url;

  return (
    <Modal
      open
      onClose={onClose}
      title={`Draft review (${index + 1} / ${drafts.length})`}
      subtitle={`${clip.title} · ${clip.correct_answer === "positive" ? "CLUTCH" : "CHOKE"}`}
      width="max-w-3xl"
    >
      <div className="relative aspect-video overflow-hidden border border-line bg-black">
        <video
          key={`${clip.id}-${stage}-${cacheBust}`}
          ref={videoRef}
          src={activeUrl}
          poster={stage === "setup" ? clip.poster_url : undefined}
          className="h-full w-full object-contain"
          controls
          autoPlay
          playsInline
          onEnded={() => {
            if (stage === "setup" && clip.reveal_url) setStage("hold");
          }}
        />
        <span
          className={cn(
            "pointer-events-none absolute left-3 top-3 border bg-black/75 px-2.5 py-1 font-mono text-xs uppercase",
            stage === "setup"
              ? "border-clutch/40 text-clutch"
              : stage === "hold"
                ? "border-signal/50 text-signal"
                : "border-choke/40 text-choke",
          )}
        >
          {stage === "setup" ? "Setup playing" : stage === "hold" ? "PAUSE POINT" : "Reveal playing"}
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="border border-line bg-ink-950/50 p-3">
          <p className="font-mono text-xs uppercase text-mute">Setup</p>
          <p className={cn("mt-1 font-display text-2xl", tooShort ? "text-choke" : "text-chalk")}>
            {setupSecs.toFixed(1)}s
          </p>
          <p className="font-mono text-xs text-mute">
            {clip.start_timestamp}s → {effectivePause}s
          </p>
        </div>
        <div className="border border-line bg-ink-950/50 p-3">
          <p className="font-mono text-xs uppercase text-mute">Reveal</p>
          <p className="mt-1 font-display text-2xl text-chalk">{revealSecs.toFixed(1)}s</p>
          <p className="font-mono text-xs text-mute">
            {effectivePause}s → {clip.end_timestamp}s
          </p>
        </div>
        <div className="border border-line bg-ink-950/50 p-3">
          <p className="font-mono text-xs uppercase text-mute">Confidence</p>
          <p
            className={cn(
              "mt-1 font-display text-2xl",
              clip.needs_review ? "text-signal" : "text-clutch",
            )}
          >
            {clip.analysis_confidence != null ? `${Math.round(clip.analysis_confidence * 100)}%` : "Manual"}
          </p>
          <p className="font-mono text-xs text-mute">
            {clip.needs_review ? "Needs check" : "High confidence"}
          </p>
        </div>
      </div>

      {clip.analysis_reasoning ? (
        <p className="mt-3 border border-line/60 bg-ink-950/40 px-3 py-2 text-xs text-mute">
          {clip.analysis_reasoning}
        </p>
      ) : null}

      {tooShort ? (
        <p className="mt-3 flex items-center gap-2 border border-choke/40 bg-choke/10 px-3 py-2 text-xs text-choke">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Setup must be at least 5.0 seconds before publishing. Nudge pause forward with ].
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className="btn-outline btn-sm"
            onClick={() => setPauseOffset((v) => Number((v - 0.5).toFixed(2)))}
          >
            Pause -0.5s [
          </button>
          <button
            type="button"
            className="btn-outline btn-sm"
            onClick={() => setPauseOffset((v) => Number((v + 0.5).toFixed(2)))}
          >
            Pause +0.5s ]
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={() => setStage("setup")}
          >
            <RotateCcw className="h-3.5 w-3.5" /> Replay (R)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="flex items-center gap-1 font-mono text-xs text-mute">
            <Volume2 className="h-3.5 w-3.5" /> Audio {clip.audio_offset_ms || 0}ms:
          </span>
          <button
            type="button"
            className="btn-ghost btn-sm"
            disabled={audioMutation.isPending}
            onClick={() =>
              audioMutation.mutate({ target: clip, offsetMs: (clip.audio_offset_ms || 0) - 250 })
            }
          >
            -250ms
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            disabled={audioMutation.isPending}
            onClick={() =>
              audioMutation.mutate({ target: clip, offsetMs: (clip.audio_offset_ms || 0) + 250 })
            }
          >
            +250ms
          </button>
          <button
            type="button"
            className={cn(
              "btn-ghost btn-sm",
              clip.audio_desync_flagged && "text-choke",
            )}
            disabled={audioMutation.isPending}
            onClick={() =>
              audioMutation.mutate({ target: clip, flagged: !clip.audio_desync_flagged })
            }
          >
            <Flag className="h-3.5 w-3.5" />
            {clip.audio_desync_flagged ? "Flagged" : "Flag desync"}
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <p className="text-xs text-mute">
          Shortcuts: Space play/pause · R replay · [ / ] nudge pause · Enter approve & publish · → skip
        </p>
        <div className="flex items-center gap-2">
          {index < drafts.length - 1 ? (
            <button
              type="button"
              className="btn-outline btn-sm"
              onClick={() => setIndex((i) => i + 1)}
            >
              Skip <ChevronRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            className="btn-primary btn-sm"
            disabled={tooShort || approveMutation.isPending}
            onClick={() =>
              approveMutation.mutate({ target: clip, nudge: pauseOffset, publish: true })
            }
          >
            {approveMutation.isPending ? (
              <Spinner className="h-3.5 w-3.5" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            Approve & publish
          </button>
        </div>
      </div>
    </Modal>
  );
}

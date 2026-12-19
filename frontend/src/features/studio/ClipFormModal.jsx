import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Eye, FileVideo, ImagePlus, Info, Save, Sparkles } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../providers/ToastProvider";
import { cn } from "../../lib/utils";
import { Modal } from "../../components/Modal";
import { Spinner } from "../../components/States";

const defaultContext = {
  agent: "",
  map: "",
  site: "",
  round: "",
  score: "",
  players: "",
  situation: "",
};

function toForm(clip, games, rounds) {
  if (clip) {
    return {
      title: clip.title || "",
      description: clip.description || "",
      game_mode: clip.game_mode || games[0]?.slug || "",
      difficulty: clip.difficulty || "medium",
      correct_answer: clip.correct_answer || "positive",
      start_timestamp: clip.start_timestamp ?? 0,
      prediction_timestamp: clip.prediction_timestamp ?? 9,
      end_timestamp: clip.end_timestamp ?? 16,
      is_published: Boolean(clip.is_published),
      is_featured: Boolean(clip.is_featured),
      context: { ...defaultContext, ...(clip.context || {}) },
    };
  }
  return {
    title: "",
    description: "",
    game_mode: games[0]?.slug || "",
    difficulty: "medium",
    correct_answer: "positive",
    start_timestamp: 1,
    prediction_timestamp: 9.2,
    end_timestamp: 16,
    is_published: false,
    is_featured: false,
    context: { ...defaultContext },
  };
}

export function ClipFormModal({ open, onClose, clip, games }) {
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [form, setForm] = useState(() => toForm(clip, games));
  const [videoFile, setVideoFile] = useState(null);
  const [posterFile, setPosterFile] = useState(null);
  const [videoPreview, setVideoPreview] = useState(null);
  const [previewTime, setPreviewTime] = useState(0);
  const previewRef = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setForm(toForm(clip, games));
    setVideoFile(null);
    setPosterFile(null);
    setPreviewTime(0);
    setError("");
  }, [clip, games, open]);

  useEffect(() => {
    if (!videoFile) {
      setVideoPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(videoFile);
    setVideoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);

  const selectedMode = useMemo(
    () => games.find((game) => game.slug === form.game_mode),
    [games, form.game_mode],
  );

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = new FormData();
      payload.append("title", form.title);
      payload.append("description", form.description);
      payload.append("game_mode", form.game_mode);
      payload.append("difficulty", form.difficulty);
      payload.append("correct_answer", form.correct_answer);
      payload.append("start_timestamp", String(form.start_timestamp));
      payload.append("prediction_timestamp", String(form.prediction_timestamp));
      payload.append("end_timestamp", String(form.end_timestamp));
      payload.append("is_published", String(form.is_published));
      payload.append("is_featured", String(form.is_featured));
      const cleanContext = Object.fromEntries(
        Object.entries(form.context).filter(([, value]) => String(value).trim() !== ""),
      );
      payload.append("context", JSON.stringify(cleanContext));
      if (videoFile) payload.append("video_asset", videoFile);
      if (posterFile) payload.append("poster", posterFile);
      return api(clip ? `/api/admin/clips/${clip.id}/` : "/api/admin/clips/", {
        method: clip ? "PATCH" : "POST",
        body: payload,
        form: true,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "clips"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "analytics"] });
      queryClient.invalidateQueries({ queryKey: ["home"] });
      queryClient.invalidateQueries({ queryKey: ["games"] });
      queryClient.invalidateQueries({ queryKey: ["challenges"] });
      push({
        title: clip ? "Clip updated" : "Clip created",
        description: form.is_published ? "Published and available for sessions." : "Saved as a draft.",
        tone: "success",
      });
      onClose();
    },
    onError: (err) => setError(err.message || "The clip could not be saved."),
  });

  const set = (field) => (event) => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
  };

  const setContext = (field) => (event) =>
    setForm((current) => ({
      ...current,
      context: { ...current.context, [field]: event.target.value },
    }));

  const submit = (event) => {
    event.preventDefault();
    setError("");
    if (!clip && !videoFile) {
      setError("Upload an MP4 or WebM file before saving a new clip.");
      return;
    }
    if (Number(form.start_timestamp) >= Number(form.prediction_timestamp)) {
      setError("Start timestamp must be before the prediction timestamp.");
      return;
    }
    if (Number(form.end_timestamp) <= Number(form.prediction_timestamp)) {
      setError("End timestamp must be after the prediction timestamp.");
      return;
    }
    mutation.mutate();
  };

  const positiveLabel = selectedMode?.positive_label || "CLUTCH";
  const negativeLabel = selectedMode?.negative_label || "CHOKE";
  const previewSource = videoPreview || clip?.video_url;
  const previewPoster = clip?.poster_url;
  const duration = Number(form.end_timestamp) - Number(form.start_timestamp);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={clip ? "Edit clip" : "Add clip"}
      subtitle="Configure the setup, prediction pause, and reveal window."
      width="max-w-5xl"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            form="clip-form"
            className="btn-primary"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? <Spinner className="h-4 w-4" /> : <Save className="h-3.5 w-3.5" />}
            {clip ? "Save changes" : "Create clip"}
          </button>
        </>
      }
    >
      <form id="clip-form" onSubmit={submit} className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4">
          {error ? (
            <div className="border border-choke/30 bg-choke/[0.06] px-3 py-2.5 text-xs text-choke">{error}</div>
          ) : null}

          <div>
            <label className="label" htmlFor="clip-title">Clip title *</label>
            <input id="clip-title" className="input" value={form.title} onChange={set("title")} maxLength={120} required />
          </div>
          <div>
            <label className="label" htmlFor="clip-description">Description</label>
            <textarea
              id="clip-description"
              className="input min-h-[74px] resize-y"
              value={form.description}
              onChange={set("description")}
              placeholder="No spoilers in public copy."
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="clip-mode">Game mode *</label>
              <select id="clip-mode" className="select" value={form.game_mode} onChange={set("game_mode")} required>
                {games.map((game) => (
                  <option key={game.slug} value={game.slug}>{game.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="clip-difficulty">Difficulty *</label>
              <select id="clip-difficulty" className="select" value={form.difficulty} onChange={set("difficulty")}>
                {["easy", "medium", "hard", "insane"].map((difficulty) => (
                  <option key={difficulty} value={difficulty}>{difficulty}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="label">Correct answer *</span>
            <div className="grid grid-cols-2 gap-2">
              {[
                { value: "positive", label: positiveLabel, tone: "border-clutch/40 bg-clutch/[0.08] text-clutch" },
                { value: "negative", label: negativeLabel, tone: "border-choke/40 bg-choke/[0.08] text-choke" },
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setForm((current) => ({ ...current, correct_answer: option.value }))}
                  className={cn(
                    "border px-3 py-2.5 font-mono text-[9px] font-bold uppercase tracking-[0.13em] transition-colors",
                    form.correct_answer === option.value ? option.tone : "border-line text-mute hover:border-white/20",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 flex items-start gap-1 font-mono text-[8px] uppercase tracking-[0.1em] text-mute/60">
              <Info className="mt-0.5 h-2.5 w-2.5 shrink-0" /> Never exposed by the public API before a prediction locks.
            </p>
          </div>

          <div>
            <span className="label">Timestamps (seconds)</span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: "start_timestamp", label: "Start", step: "0.1" },
                { key: "prediction_timestamp", label: "Question pause", step: "0.1" },
                { key: "end_timestamp", label: "End", step: "0.1" },
              ].map((field) => (
                <div key={field.key}>
                  <input
                    className="input font-mono"
                    type="number"
                    step={field.step}
                    min="0"
                    value={form[field.key]}
                    onChange={set(field.key)}
                    required
                  />
                  <p className="mt-1 text-center font-mono text-[7px] uppercase tracking-[0.1em] text-mute">
                    {field.label}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between border border-line/60 bg-ink-950/40 px-3 py-2">
              <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-mute">
                Setup {(Number(form.prediction_timestamp) - Number(form.start_timestamp)).toFixed(1)}s
              </span>
              <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-signal">
                Reveal {(Number(form.end_timestamp) - Number(form.prediction_timestamp)).toFixed(1)}s
              </span>
              <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-mute">
                Total {Math.max(0, duration).toFixed(1)}s
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="clip-video">
                <FileVideo className="mr-1 inline h-3 w-3" /> Video file {clip ? "(optional)" : "*"}
              </label>
              <input
                id="clip-video"
                type="file"
                accept="video/mp4,video/webm"
                onChange={(event) => setVideoFile(event.target.files?.[0] || null)}
                className="block w-full cursor-pointer border border-line bg-ink-950/60 px-2 py-2 text-[10px] text-mute file:mr-2 file:border-0 file:bg-ink-800 file:px-2 file:py-1 file:font-mono file:text-[8px] file:uppercase file:text-chalk"
              />
              <p className="mt-1 font-mono text-[7px] uppercase tracking-[0.1em] text-mute">MP4 or WebM · max 200 MB</p>
            </div>
            <div>
              <label className="label" htmlFor="clip-poster">
                <ImagePlus className="mr-1 inline h-3 w-3" /> Poster image
              </label>
              <input
                id="clip-poster"
                type="file"
                accept="image/*"
                onChange={(event) => setPosterFile(event.target.files?.[0] || null)}
                className="block w-full cursor-pointer border border-line bg-ink-950/60 px-2 py-2 text-[10px] text-mute file:mr-2 file:border-0 file:bg-ink-800 file:px-2 file:py-1 file:font-mono file:text-[8px] file:uppercase file:text-chalk"
              />
              <p className="mt-1 font-mono text-[7px] uppercase tracking-[0.1em] text-mute">Must show setup only, never the outcome.</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex cursor-pointer items-center gap-2 border border-line px-3 py-2 text-[10px] text-mute">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={set("is_published")}
                className="accent-[#37f3a1]"
              />
              Published
            </label>
            <label className="flex cursor-pointer items-center gap-2 border border-line px-3 py-2 text-[10px] text-mute">
              <input
                type="checkbox"
                checked={form.is_featured}
                onChange={set("is_featured")}
                className="accent-[#ffd84d]"
              />
              Featured
            </label>
          </div>
        </div>

        <div className="space-y-4">
          <div className="border border-line bg-ink-950/60">
            <div className="flex items-center justify-between border-b border-line/60 px-3 py-2">
              <span className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.12em] text-mute">
                <Eye className="h-3 w-3" /> Preview
              </span>
              <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-signal">
                Admin view
              </span>
            </div>
            <div className="aspect-video bg-black">
              {previewSource ? (
                <video
                  key={previewSource}
                  ref={previewRef}
                  src={previewSource}
                  poster={previewPoster}
                  controls
                  preload="metadata"
                  className="h-full w-full"
                  onTimeUpdate={(event) => setPreviewTime(event.currentTarget.currentTime)}
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-mute">
                  <FileVideo className="h-6 w-6" />
                  <p className="font-mono text-[8px] uppercase tracking-[0.12em]">No video selected</p>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line/60 bg-ink-900/60 px-2 py-2">
              <span className="mr-auto font-mono text-[8px] uppercase tracking-[0.12em] text-mute">
                Preview {previewTime.toFixed(2)}s · scrub, then place the question pause
              </span>
              <button
                type="button"
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    start_timestamp: Number(previewTime.toFixed(2)),
                  }))
                }
                className="border border-line px-1.5 py-1 font-mono text-[7px] uppercase tracking-[0.08em] text-mute hover:border-white/25 hover:text-chalk"
              >
                Set start
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    prediction_timestamp: Number(previewTime.toFixed(2)),
                  }))
                }
                className="border border-signal/35 bg-signal/[0.06] px-1.5 py-1 font-mono text-[7px] uppercase tracking-[0.08em] text-signal hover:bg-signal/[0.12]"
              >
                Set pause
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    end_timestamp: Number(previewTime.toFixed(2)),
                  }))
                }
                className="border border-line px-1.5 py-1 font-mono text-[7px] uppercase tracking-[0.08em] text-mute hover:border-white/25 hover:text-chalk"
              >
                Set end
              </button>
            </div>
            <div className="grid grid-cols-3 divide-x divide-line/50 border-t border-line/60">
              <div className="p-2 text-center">
                <p className="font-mono text-[7px] uppercase tracking-[0.1em] text-mute">Start</p>
                <p className="font-mono text-[10px] text-chalk">{Number(form.start_timestamp).toFixed(1)}s</p>
              </div>
              <div className="p-2 text-center">
                <p className="font-mono text-[7px] uppercase tracking-[0.1em] text-signal">Pause</p>
                <p className="font-mono text-[10px] text-signal">{Number(form.prediction_timestamp).toFixed(1)}s</p>
              </div>
              <div className="p-2 text-center">
                <p className="font-mono text-[7px] uppercase tracking-[0.1em] text-mute">End</p>
                <p className="font-mono text-[10px] text-chalk">{Number(form.end_timestamp).toFixed(1)}s</p>
              </div>
            </div>
          </div>

          <div className="border border-line bg-ink-950/40 p-3">
            <p className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.12em] text-mute">
              <Sparkles className="h-3 w-3 text-signal" /> Correct outcome (admin only)
            </p>
            <p className={cn("mt-2 font-display text-3xl uppercase", form.correct_answer === "positive" ? "text-clutch" : "text-choke")}>
              {form.correct_answer === "positive" ? positiveLabel : negativeLabel}
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-mute">
              The clip is paused at <span className="text-chalk">{Number(form.prediction_timestamp).toFixed(1)}s</span>.
              Outcome footage begins after the prediction lock and countdown.
            </p>
          </div>

          <div className="space-y-3">
            <p className="label mb-0">Context metadata</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                ["agent", "Agent"],
                ["map", "Map"],
                ["site", "Site"],
                ["round", "Round"],
                ["score", "Score"],
                ["players", "Players"],
              ].map(([key, label]) => (
                <div key={key}>
                  <label className="mb-1 block font-mono text-[7px] uppercase tracking-[0.1em] text-mute" htmlFor={`context-${key}`}>
                    {label}
                  </label>
                  <input
                    id={`context-${key}`}
                    className="input py-1.5 text-xs"
                    value={form.context[key] || ""}
                    onChange={setContext(key)}
                    placeholder={key === "score" ? "7 — 5" : key === "players" ? "1v3" : ""}
                  />
                </div>
              ))}
            </div>
            <div>
              <label className="mb-1 block font-mono text-[7px] uppercase tracking-[0.1em] text-mute" htmlFor="context-situation">
                Situation
              </label>
              <input
                id="context-situation"
                className="input py-1.5 text-xs"
                value={form.context.situation || ""}
                onChange={setContext("situation")}
                placeholder="POST-PLANT · 0:38 LEFT"
              />
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}

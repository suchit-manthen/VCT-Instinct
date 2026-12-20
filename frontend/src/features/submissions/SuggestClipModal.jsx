import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Send, XCircle } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useToast } from "../../providers/ToastProvider";
import { Modal } from "../../components/Modal";
import { Spinner } from "../../components/States";
import { cn } from "../../lib/utils";

const INITIAL = {
  event: "",
  match_label: "",
  map_name: "",
  round_number: "",
  player: "",
  scenario: "",
  outcome: "positive",
  clip_url: "",
  notes: "",
};

export function SuggestClipModal({ open, onClose }) {
  const { push } = useToast();
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (open) {
      setForm(INITIAL);
      setErrors({});
    }
  }, [open]);

  const mutation = useMutation({
    mutationFn: (payload) =>
      api("/api/submissions/", {
        method: "POST",
        body: payload,
      }),
    onSuccess: () => {
      push({
        title: "Suggestion received",
        description: "We'll review and trim it for a future daily run.",
        tone: "success",
        duration: 5000,
      });
      onClose?.();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.data?.errors) {
        const mapped = {};
        for (const [key, val] of Object.entries(err.data.errors)) {
          mapped[key] = Array.isArray(val) ? val[0] : String(val);
        }
        setErrors(mapped);
      }
      push({
        title: "Could not send suggestion",
        description: err instanceof ApiError ? err.message : "Please try again in a moment.",
        tone: "error",
      });
    },
  });

  const update = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
    setErrors((prev) => (prev[field] ? { ...prev, [field]: "" } : prev));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const local = {};
    if (!form.event.trim()) local.event = "Enter the event and year (e.g. Champions 2024).";
    if (!form.match_label.trim()) local.match_label = "Enter the match (e.g. FNC vs SEN).";
    if (!form.player.trim()) local.player = "Enter the clutching player's name.";
    const url = form.clip_url.trim();
    if (url && !/^https?:\/\/\S+$/i.test(url)) {
      local.clip_url = "Enter a valid http:// or https:// link.";
    }
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    setErrors({});
    mutation.mutate({
      event: form.event.trim(),
      match_label: form.match_label.trim(),
      map_name: form.map_name.trim(),
      round_number: form.round_number.trim(),
      player: form.player.trim(),
      scenario: form.scenario.trim(),
      outcome: form.outcome,
      clip_url: url,
      notes: form.notes.trim(),
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Suggest a VCT round"
      subtitle="Drop a clutch or choke you remember. We verify every round and trim it before adding."
      width="max-w-xl"
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button
            type="submit"
            form="suggest-clip-form"
            disabled={mutation.isPending}
            className="btn-primary"
          >
            {mutation.isPending ? (
              <Spinner className="h-4 w-4" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            Send suggestion
          </button>
        </>
      }
    >
      <form id="suggest-clip-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <span className="label">Outcome</span>
          <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Round outcome">
            <button
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, outcome: "positive" }))}
              aria-pressed={form.outcome === "positive"}
              className={cn(
                "flex min-h-[42px] items-center justify-center gap-2 rounded-[3px] border px-3 text-xs font-bold transition-colors",
                form.outcome === "positive"
                  ? "border-clutch bg-clutch/15 text-clutch"
                  : "border-line bg-ink-950 text-mute hover:text-chalk",
              )}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Clutch (won)
            </button>
            <button
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, outcome: "negative" }))}
              aria-pressed={form.outcome === "negative"}
              className={cn(
                "flex min-h-[42px] items-center justify-center gap-2 rounded-[3px] border px-3 text-xs font-bold transition-colors",
                form.outcome === "negative"
                  ? "border-brand bg-brand/15 text-brand"
                  : "border-line bg-ink-950 text-mute hover:text-chalk",
              )}
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              Choke (failed)
            </button>
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="sub-event">
              Event &amp; year *
            </label>
            <input
              id="sub-event"
              className="input"
              placeholder="Champions 2024"
              maxLength={120}
              value={form.event}
              onChange={update("event")}
              aria-invalid={Boolean(errors.event)}
              aria-describedby={errors.event ? "sub-event-error" : undefined}
              required
            />
            {errors.event ? (
              <p id="sub-event-error" role="alert" className="mt-1 text-xs text-brand">
                {errors.event}
              </p>
            ) : null}
          </div>
          <div>
            <label className="label" htmlFor="sub-match">
              Match *
            </label>
            <input
              id="sub-match"
              className="input"
              placeholder="FNC vs SEN"
              maxLength={120}
              value={form.match_label}
              onChange={update("match_label")}
              aria-invalid={Boolean(errors.match_label)}
              aria-describedby={errors.match_label ? "sub-match-error" : undefined}
              required
            />
            {errors.match_label ? (
              <p id="sub-match-error" role="alert" className="mt-1 text-xs text-brand">
                {errors.match_label}
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="sub-player">
              Player *
            </label>
            <input
              id="sub-player"
              className="input"
              placeholder="TenZ"
              maxLength={80}
              value={form.player}
              onChange={update("player")}
              aria-invalid={Boolean(errors.player)}
              aria-describedby={errors.player ? "sub-player-error" : undefined}
              required
            />
            {errors.player ? (
              <p id="sub-player-error" role="alert" className="mt-1 text-xs text-brand">
                {errors.player}
              </p>
            ) : null}
          </div>
          <div>
            <label className="label" htmlFor="sub-map">
              Map
            </label>
            <input
              id="sub-map"
              className="input"
              placeholder="Sunset"
              maxLength={60}
              value={form.map_name}
              onChange={update("map_name")}
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="label" htmlFor="sub-round">
                Round
              </label>
              <input
                id="sub-round"
                className="input"
                placeholder="12"
                maxLength={20}
                value={form.round_number}
                onChange={update("round_number")}
              />
            </div>
            <div>
              <label className="label" htmlFor="sub-scenario">
                1vN
              </label>
              <input
                id="sub-scenario"
                className="input"
                placeholder="1v4"
                maxLength={20}
                value={form.scenario}
                onChange={update("scenario")}
              />
            </div>
          </div>
        </div>

        <div>
          <label className="label" htmlFor="sub-url">
            YouTube / VOD / clip link (optional)
          </label>
          <input
            id="sub-url"
            type="url"
            className="input"
            placeholder="https://youtube.com/watch?v=..."
            maxLength={500}
            value={form.clip_url}
            onChange={update("clip_url")}
            aria-invalid={Boolean(errors.clip_url)}
            aria-describedby={errors.clip_url ? "sub-url-error" : undefined}
          />
          {errors.clip_url ? (
            <p id="sub-url-error" role="alert" className="mt-1 text-xs text-brand">
              {errors.clip_url}
            </p>
          ) : null}
        </div>

        <div>
          <label className="label" htmlFor="sub-notes">
            Notes (optional)
          </label>
          <textarea
            id="sub-notes"
            className="input min-h-[76px] resize-y"
            placeholder="Timestamp hint or why this round deserves a spot."
            maxLength={600}
            value={form.notes}
            onChange={update("notes")}
          />
        </div>
      </form>
    </Modal>
  );
}

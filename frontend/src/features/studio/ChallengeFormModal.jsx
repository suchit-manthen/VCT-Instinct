import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Check,
  Film,
  Save,
  Trash2,
} from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../providers/ToastProvider";
import { cn } from "../../lib/utils";
import { Modal } from "../../components/Modal";
import { DifficultyBadge } from "../../components/Badges";
import { Spinner } from "../../components/States";

const defaultScoring = {
  easy: 100,
  medium: 125,
  hard: 150,
  insane: 200,
  streak3: 25,
  streak5: 75,
  perfect: 250,
};

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function toLocalInput(value) {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

function toIso(value) {
  return value ? new Date(value).toISOString() : null;
}

function stateFrom(challenge, games) {
  const scoring = challenge?.scoring_config || {};
  const difficulty = scoring.difficulty_points || {};
  const streak = scoring.streak_bonus || {};
  return {
    name: challenge?.name || "",
    slug: challenge?.slug || "",
    description: challenge?.description || "",
    game_mode: challenge?.game_mode || games[0]?.slug || "",
    rounds: challenge?.rounds || 10,
    starts_at: toLocalInput(challenge?.starts_at),
    ends_at: toLocalInput(challenge?.ends_at),
    is_featured: Boolean(challenge?.is_featured),
    is_active: challenge?.is_active ?? true,
    scoring: {
      ...defaultScoring,
      ...Object.fromEntries(Object.entries(difficulty).map(([key, value]) => [key, value])),
      streak3: streak["3"] ?? streak[3] ?? defaultScoring.streak3,
      streak5: streak["5"] ?? streak[5] ?? defaultScoring.streak5,
      perfect: scoring.perfect_bonus ?? defaultScoring.perfect,
    },
  };
}

export function ChallengeFormModal({ open, onClose, challenge, games, clips }) {
  const queryClient = useQueryClient();
  const { push } = useToast();
  const [form, setForm] = useState(() => stateFrom(challenge, games));
  const [selectedIds, setSelectedIds] = useState(
    () => challenge?.clips?.map((clip) => clip.id) || [],
  );
  const [error, setError] = useState("");

  useEffect(() => {
    setForm(stateFrom(challenge, games));
    setSelectedIds(challenge?.clips?.map((clip) => clip.id) || []);
    setError("");
  }, [challenge, games, open]);

  const clipsById = useMemo(() => new Map(clips.map((clip) => [clip.id, clip])), [clips]);

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: form.name,
        slug: form.slug || slugify(form.name),
        description: form.description,
        game_mode: form.game_mode,
        rounds: Number(form.rounds),
        is_featured: form.is_featured,
        is_active: form.is_active,
        starts_at: toIso(form.starts_at),
        ends_at: toIso(form.ends_at),
        clip_ids: selectedIds,
        scoring_config: {
          difficulty_points: {
            easy: Number(form.scoring.easy),
            medium: Number(form.scoring.medium),
            hard: Number(form.scoring.hard),
            insane: Number(form.scoring.insane),
          },
          streak_bonus: {
            "3": Number(form.scoring.streak3),
            "5": Number(form.scoring.streak5),
          },
          perfect_bonus: Number(form.scoring.perfect),
        },
      };
      return api(challenge ? `/api/admin/challenges/${challenge.id}/` : "/api/admin/challenges/", {
        method: challenge ? "PATCH" : "POST",
        body: payload,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "challenges"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "analytics"] });
      queryClient.invalidateQueries({ queryKey: ["challenges"] });
      queryClient.invalidateQueries({ queryKey: ["home"] });
      push({ title: challenge ? "Challenge updated" : "Challenge created", tone: "success" });
      onClose();
    },
    onError: (err) => setError(err.message || "The challenge could not be saved."),
  });

  const set = (field) => (event) => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setForm((current) => ({
      ...current,
      [field]: value,
      ...(field === "name" && !challenge ? { slug: slugify(value) } : {}),
    }));
  };

  const setScore = (field) => (event) =>
    setForm((current) => ({ ...current, scoring: { ...current.scoring, [field]: event.target.value } }));

  const toggleClip = (clipId) => {
    setSelectedIds((current) =>
      current.includes(clipId) ? current.filter((id) => id !== clipId) : [...current, clipId],
    );
  };

  const move = (index, direction) => {
    setSelectedIds((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const submit = (event) => {
    event.preventDefault();
    setError("");
    if (selectedIds.length < Number(form.rounds)) {
      setError(`Select at least ${form.rounds} clips for a ${form.rounds}-round challenge.`);
      return;
    }
    mutation.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={challenge ? "Edit challenge" : "Create challenge"}
      subtitle="Curated playlist, schedule, and scoring snapshot."
      width="max-w-5xl"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="challenge-form" className="btn-primary" disabled={mutation.isPending}>
            {mutation.isPending ? <Spinner className="h-4 w-4" /> : <Save className="h-3.5 w-3.5" />}
            {challenge ? "Save challenge" : "Create challenge"}
          </button>
        </>
      }
    >
      <form id="challenge-form" onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-4">
          {error ? (
            <div className="border border-choke/30 bg-choke/[0.06] px-3 py-2.5 text-xs text-choke">{error}</div>
          ) : null}
          <div>
            <label className="label" htmlFor="challenge-name">Name *</label>
            <input id="challenge-name" className="input" value={form.name} onChange={set("name")} required maxLength={100} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="challenge-slug">Slug *</label>
              <input id="challenge-slug" className="input font-mono text-xs" value={form.slug} onChange={set("slug")} required />
            </div>
            <div>
              <label className="label" htmlFor="challenge-game">Game mode *</label>
              <select id="challenge-game" className="select" value={form.game_mode} onChange={set("game_mode")}>
                {games.map((game) => (
                  <option key={game.slug} value={game.slug}>{game.title}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="challenge-description">Description</label>
            <textarea id="challenge-description" className="input min-h-[80px] resize-y" value={form.description} onChange={set("description")} />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label" htmlFor="challenge-rounds">Rounds *</label>
              <input id="challenge-rounds" type="number" min="1" max="20" className="input font-mono" value={form.rounds} onChange={set("rounds")} />
            </div>
            <div>
              <label className="label" htmlFor="challenge-start">Starts</label>
              <input id="challenge-start" type="datetime-local" className="input text-[10px]" value={form.starts_at} onChange={set("starts_at")} />
            </div>
            <div>
              <label className="label" htmlFor="challenge-end">Ends</label>
              <input id="challenge-end" type="datetime-local" className="input text-[10px]" value={form.ends_at} onChange={set("ends_at")} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex cursor-pointer items-center gap-2 border border-line px-3 py-2.5 text-[10px] text-mute">
              <input type="checkbox" checked={form.is_featured} onChange={set("is_featured")} className="accent-[#ffd84d]" />
              Featured on homepage
            </label>
            <label className="flex cursor-pointer items-center gap-2 border border-line px-3 py-2.5 text-[10px] text-mute">
              <input type="checkbox" checked={form.is_active} onChange={set("is_active")} className="accent-[#37f3a1]" />
              Active / available
            </label>
          </div>

          <div>
            <p className="label mb-2">Scoring configuration</p>
            <div className="grid grid-cols-4 gap-2">
              {[
                ["easy", "Easy"],
                ["medium", "Medium"],
                ["hard", "Hard"],
                ["insane", "Insane"],
              ].map(([key, label]) => (
                <div key={key}>
                  <label className="mb-1 block font-mono text-[7px] uppercase tracking-[0.1em] text-mute" htmlFor={`score-${key}`}>{label}</label>
                  <input id={`score-${key}`} type="number" min="0" className="input py-1.5 font-mono text-xs" value={form.scoring[key]} onChange={setScore(key)} />
                </div>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {[
                ["streak3", "3-streak"],
                ["streak5", "5-streak"],
                ["perfect", "Perfect"],
              ].map(([key, label]) => (
                <div key={key}>
                  <label className="mb-1 block font-mono text-[7px] uppercase tracking-[0.1em] text-mute" htmlFor={`score-${key}`}>{label}</label>
                  <input id={`score-${key}`} type="number" min="0" className="input py-1.5 font-mono text-xs" value={form.scoring[key]} onChange={setScore(key)} />
                </div>
              ))}
            </div>
          </div>

          <div className="border border-line bg-ink-950/40 p-3">
            <p className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.12em] text-mute">
              <CalendarClock className="h-3 w-3 text-signal" /> Session behavior
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-mute">
              Starting this challenge snapshots the scoring configuration into each new session.
              Changing these values does not rewrite historical scores.
            </p>
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="font-mono text-[9px] font-bold uppercase tracking-[0.13em] text-chalk">
              Selected order ({selectedIds.length})
            </p>
            <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-mute">
              {form.rounds} will be used
            </span>
          </div>
          <div className="mb-4 max-h-48 space-y-1.5 overflow-y-auto border border-line bg-ink-950/40 p-2">
            {selectedIds.length ? (
              selectedIds.map((id, index) => {
                const clip = clipsById.get(id);
                return (
                  <div key={id} className="flex items-center gap-2 border border-line/50 bg-ink-900/60 px-2 py-1.5">
                    <span className="w-4 shrink-0 font-mono text-[9px] text-mute">{String(index + 1).padStart(2, "0")}</span>
                    <span className="min-w-0 flex-1 truncate text-[11px] text-chalk">{clip?.title || id}</span>
                    {clip ? <DifficultyBadge difficulty={clip.difficulty} /> : null}
                    <button type="button" className="p-1 text-mute hover:text-chalk" onClick={() => move(index, -1)} aria-label="Move up">
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button type="button" className="p-1 text-mute hover:text-chalk" onClick={() => move(index, 1)} aria-label="Move down">
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button type="button" className="p-1 text-mute hover:text-choke" onClick={() => toggleClip(id)} aria-label="Remove">
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })
            ) : (
              <p className="py-6 text-center text-[11px] text-mute">No clips selected yet.</p>
            )}
          </div>

          <p className="mb-2 font-mono text-[9px] font-bold uppercase tracking-[0.13em] text-chalk">Clip library</p>
          <div className="max-h-[360px] space-y-1.5 overflow-y-auto border border-line bg-ink-950/40 p-2">
            {clips.map((clip) => {
              const selected = selectedIds.includes(clip.id);
              return (
                <button
                  key={clip.id}
                  type="button"
                  onClick={() => toggleClip(clip.id)}
                  className={cn(
                    "flex w-full items-center gap-2 border px-2 py-1.5 text-left transition-colors",
                    selected ? "border-clutch/35 bg-clutch/[0.05]" : "border-line/40 hover:border-white/15",
                  )}
                >
                  <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center border", selected ? "border-clutch bg-clutch text-ink-950" : "border-line text-transparent")}>
                    <Check className="h-3 w-3" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] text-chalk">{clip.title}</span>
                    <span className="font-mono text-[7px] uppercase tracking-[0.08em] text-mute">
                      {clip.game_mode_title} · {clip.is_published ? "published" : "draft"}
                    </span>
                  </span>
                  <DifficultyBadge difficulty={clip.difficulty} />
                </button>
              );
            })}
            {!clips.length ? (
              <p className="flex items-center justify-center gap-2 py-6 text-[11px] text-mute">
                <Film className="h-4 w-4" /> Add clips first.
              </p>
            ) : null}
          </div>
        </div>
      </form>
    </Modal>
  );
}

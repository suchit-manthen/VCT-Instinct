# AGENTS.md: VCT Instinct (agent-readable spec)

Audience: coding agents. Human guide: `docs/PROJECT_GUIDE.md`. Snapshot date: 2026-12-19.
Status: PLANNING. No refactor tasks below have been started.

## 0. Hard rules (read first, never violate)

1. **Never modify human-annotated clip timestamps.** Until an `annotation_status` field exists, treat every existing `clips_clip` row's `start_timestamp`, `prediction_timestamp` and `end_timestamp` as read-only unless the user names that specific clip.
2. **Never delete, move, overwrite or re-encode files in `/Clutches/` or `/Failed_Clutches/`** (project root). They are the only copy. `backend/media/Clutches` and `backend/media/Failed_Clutches` are Windows **junctions** to them, so deleting via media storage deletes the originals.
3. **Do not run** `python manage.py seed_vct_clips` (it overwrites title/description/difficulty/context/is_published on every clip). Do not run `.\start.ps1` (it calls the seed). Never pass `--refresh-timestamps`.
4. **Do not use** the Django-admin bulk actions `approve_selected`, `revert_selected` or `analyze_selected` on clips you were not asked to touch.
5. **Do not edit `db.sqlite3` with raw SQL.** Read-only access is OK: open it with `file:...?mode=ro`. Writes go through the Django ORM, a management command or the admin UI.
6. There is **no git repo**. Before any multi-file change, ask the user to approve `git init`, or copy `backend/db.sqlite3` to a timestamped backup.
7. The OS is Windows with PowerShell 5.1: no `&&`, no POSIX tools. Write Python helpers to files instead of using `python -c` with nested quotes.
8. Never put outcome information (positive/negative, clutch/choke, "failed") in any URL, filename, poster name, HTML attribute or pre-lock API field.

## 1. Product

Binary prediction game. One mode, slug `clutch-or-choke`. A run is `default_rounds=5` clips. Each clip has `start_timestamp < prediction_timestamp < end_timestamp` (seconds within the source video). The player watches start→prediction, chooses `positive` (CLUTCH) or `negative` (CHOKE), and the server scores it. The client then plays prediction→end.
Scoring (`apps/games/models.py: DEFAULT_SCORING`): difficulty points easy 100 / medium 125 / hard 150 / insane 200; streak bonus {"3":25,"5":75}; perfect bonus 250.

## 2. Stack and run

- Backend: Django ≥5.2, DRF, TokenAuthentication, django-cors-headers, whitenoise, django-storages (R2). SQLite default; Postgres via `DATABASE_URL`.
- Frontend: React 19, Vite 6, Tailwind 3.4, @tanstack/react-query 5, react-router-dom 7, lucide-react. No ESLint installed, no tests.
- Run backend: in `backend/`, run `python manage.py runserver 127.0.0.1:8000`. Run frontend: in `frontend/`, run `npm run dev` (port 5173, proxies or uses `VITE_API_URL`).
- Backend tests: `python manage.py test` in `backend/` (`apps/clips/tests.py`, `apps/sessions/tests.py`, `apps/leaderboard/tests.py`).
- Staff user: configured via `createsuperuser` or `DJANGO_ADMIN_PASSWORD` env var (never hardcode credentials in repo).
- External binaries: `ffmpeg`, `ffprobe`, `yt-dlp` (YouTube needs network; the default sandbox may block it).

## 3. Directory map (key files only)

```
backend/
  config/settings.py        env-driven settings; ANALYSIS_*, VLM_*, COMMANDCODE_* blocks
  config/urls.py            /api/*, /django-admin/, /media/* (range-aware serve_media in DEBUG)
  config/r2_storage.py      presigned R2 storage backend
  apps/clips/models.py      Clip (+ AI analysis fields); clean() validates timestamp order
  apps/clips/serializers.py ClipPublicSerializer, ClipGameplaySerializer (pre-lock), ClipAdminSerializer
  apps/clips/views.py       AdminClipViewSet (/api/admin/clips/); destroy() hard-deletes media when unused  <-- B1
  apps/clips/admin.py       Django admin + trim review views + bulk actions                                 <-- B3
  apps/clips/admin_preview.py  admin preview/scrub UI
  apps/clips/analysis/      base.py, frames.py, local.py, vlm.py, commandcode_cli.py, services.py, validation.py
  apps/clips/management/commands/seed_vct_clips.py   DESTRUCTIVE re-seed                                    <-- B2
  apps/clips/management/commands/analyze_clips.py
  apps/sessions/            app label "sessions", tables "gameplay_*": Challenge, ChallengeClip, GameSession, SessionClip
  apps/sessions/services.py _select_clips(): random.sample, no outcome balancing                           <-- A4
  apps/predictions/services.py submit_prediction(): scoring, timing guard, profile/progress update
  apps/accounts/            UserProfile, UserProgress, auth views, ensure_admin command
  apps/games/               GameMode, HomeView (/api/home/), bootstrap_live_site, seed_demo
  apps/leaderboard/, apps/achievements/, apps/analytics/
  apps/common/media.py      Range-aware local media serving
  db.sqlite3                LIVE DATA incl. human annotations (gitignored, no backup)
  clip_durations.json       ffprobe cache keyed by absolute path
frontend/src/
  pages/GameplayPage.jsx    phase machine: setup -> predicting -> locked(3s countdown) -> reveal -> result
  features/gameplay/ClipPlayer.jsx  single <video> with full src; rAF pause at prediction_timestamp       <-- A2
  features/gameplay/{PredictionPanel,ResultPanel,CountdownOverlay,GameHeader}.jsx
  features/studio/{ClipsPanel,ClipFormModal,ChallengesPanel,ChallengeFormModal,ModesPanel,AnalyticsPanel}.jsx
  pages/{HomePage,GamesPage,StartGamePage,ResultsPage,LeaderboardPage,ProfilePage,AuthPages,StudioPage}.jsx
  lib/api.js                fetch wrapper; auth token in localStorage "cc_token"; guest token in sessionStorage "cc_guest_<id>"
  lib/shareCard.js          share image generation (exists, underused)
  index.css, tailwind.config.js  design tokens (ink/line/chalk/mute/clutch/choke/signal)
Clutches/ (41 mp4, ~34 s avg, fan/POV highlight edits)   Failed_Clutches/ (28 mp4, ~116 s avg, broadcast rounds)
_vod/, *.csv, yt_dlp_*.txt, download_commands.txt, vct_failed_clutch_research.md   research artifacts / exclusion lists
```

## 4. API surface

Public (AllowAny unless noted): `GET /api/health/`, `GET /api/home/`, `GET /api/games/`, `GET /api/games/<slug>/`, `GET /api/challenges/`, `POST /api/sessions/start/` {game_mode, challenge?} → returns `guest_token` for guests, `GET /api/sessions/<uuid>/` (needs owner or `X-Guest-Token`), `POST /api/sessions/<uuid>/predictions/` {clip_id, selected_answer}, `GET /api/sessions/<uuid>/results/`, `POST /api/sessions/<uuid>/abandon/`, `GET /api/sessions/history/` (auth), `GET /api/leaderboard/?period=&sort=`, auth: `/api/auth/{register,login,logout,me}/`, `GET /api/profiles/<username>/`.
Admin (IsAdminUser): `/api/admin/clips/` (ModelViewSet, multipart), `/api/admin/games/`, `/api/admin/challenges/`, `GET /api/admin/analytics/`.

## 5. Data snapshot (2026-12-19, read-only query)

clips_clip: 64 rows; active 58 = 37 positive / 21 negative; 6 soft-deleted (2 pos, 4 neg). Difficulty is derived from N only. 9 active clips have start=0. Setup 2.0–33.2 s (avg 8.7); reveal 3.0–15 s (avg 6.9). analysis_status: none 47, needs_review 16, processing 1 (stuck). recommendation_status pending 16. GameMode: 1. Users 1, sessions 4, predictions 9, challenges 0.
`video_asset` values look like `Clutches/<file>.mp4` and `Failed_Clutches/<file>.mp4`. Posters look like `posters/cl-*.jpg` and `posters/fa-*.jpg`.

## 6. Known defects (ID → location → required fix → acceptance)

| ID | Sev | Location | Fix | Acceptance |
|---|---|---|---|---|
| A1 | P0 | media paths, poster names | Serve derived assets at `clips/<uuid4>/setup.mp4`, `reveal.mp4`, `poster.jpg` | No pre-lock response or DOM contains "Clutch", "Failed", "cl-", "fa-" or the outcome |
| A2 | P0 | `ClipGameplaySerializer`, `ClipPlayer.jsx` | Pre-lock payload exposes `setup_url`, `poster_url`, `setup_duration`, safe context only. `reveal_url` returned only by the prediction POST response | Pre-lock JSON has no `video_url`, `prediction_timestamp`, `end_timestamp`. Seeking past the setup is impossible |
| A3 | P1 | content | Normalize (720p, H.264, fixed fps, loudness), same source type for both outcomes | Per-outcome mean setup/reveal length and bitrate within ±20% |
| A4 | P0 | `sessions/services.py::_select_clips` | Per round outcome ~Bernoulli(0.5), max 4 same-outcome in a row, prefer unseen clips for the user | Simulated 10k runs: always-CLUTCH strategy accuracy 50%±2% |
| A5 | P2 | content | Audio review / caster ducking near the pause | Checklist item in Studio |
| B1 | P0 | `clips/views.py::destroy`, `_delete_unused_media` | Only delete files under `MEDIA_ROOT/clips/`. Never follow junctions or touch archive dirs | Unit test: deleting a seeded clip leaves `Clutches/*.mp4` intact |
| B2 | P0 | `start.ps1`, `seed_vct_clips.py` | Remove the seed from `start.ps1`. The seed creates missing rows only and never updates existing rows (or only where `annotation_status=seeded`) | Running the seed twice changes 0 existing rows |
| B3 | P0 | `clips/admin.py` actions | Bulk approve skips clips with `annotation_status in {human_reviewed, locked}` | Test |
| B4 | P0 | repo | `git init`, `.gitignore` media/db/logs, `dumpdata clips.Clip` export command | Fixture file exists |
| B5 | P1 | junctions | Ingest copies normalized assets into `media/clips/`, R2 in prod | Works on Linux/Docker |
| D1 | P3 | external poller | Health check at `/api/health/` (poller hits `/health`) | No 404 spam |
| D4 | P3 | `frontend/package.json` | Add eslint config or remove the script; add a Playwright smoke test | CI green |
| D6 | P3 | `GameSession.rating` | Scale thresholds by `total_rounds` | |
| D7 | P3 | `lib/api.js` | Guest token in localStorage with TTL | Survives tab close |
| D8 | P1 | settings/README/start.ps1 | No default secret in prod, credentials removed from docs | |

## 7. Target data model changes (planned)

Add to `Clip` (with migrations; keep `context` for backward compatibility and mirror fields into it):
`annotation_status` enum {seeded, ai_suggested, human_reviewed, locked} (default seeded; **backfill: mark every currently active clip whose timestamps differ from the seed defaults as `locked`**; ask the user to confirm the list), `reviewed_by` FK, `reviewed_at`, `source_type` {broadcast, pov, highlight}, `source_url`, `source_vod_seconds`, `event`, `year`, `stage`, `match_label`, `map`, `round_number`, `score_before`, `clutcher`, `agent`, `enemy_count`, `outcome_detail` {elimination, defused, exploded, time}, `setup_asset`, `reveal_asset`, `original_asset` (private), `asset_version`.
Seed-default detection: positive clips have start=0 and prediction≈0.55×duration; negative clips have start=0 and end≈duration−0.08.

## 8. Clip ingestion spec (for an import command or Studio flow)

Input: source URL, VOD section (≤3 min), outcome, metadata. Steps:
1. Download the section only (yt-dlp `--download-sections`, ≤720p, merge to mp4). Don't use `--force-keyframes-at-cuts` on long sections (slow). Do the precise cut locally.
2. A human (or a VLM, as a suggestion only) marks `start`, `pause`, `end` per §9.
3. Encode `setup` = [start, pause) and `reveal` = [pause, end] separately: H.264 yuv420p, 1280×720, CRF ~22, AAC 128k, `+faststart`, loudness-normalized. Poster = setup frame at +1.0 s.
4. Store under `clips/<uuid4>/`. Keep the original in a private, non-served archive.
5. Create the Clip as a **draft** (`is_published=False`, `annotation_status=human_reviewed` only after preview confirmation).
6. Studio shows a balance meter and blocks publishing if the setup is under 5 s.

## 9. Timestamp rules

- start: 4–10 s before the decisive action. The 1vN must be visible as it forms (last teammate death or just before). No buy phase or long rotations.
- pause: immediately before the first decisive engagement/commit. setup ≥ 6 s preferred, ≥ 5 s required. Kill feed, HP, timer, banners and caster audio must not reveal the outcome at or before the pause.
- end: 1–2 s after the outcome is unambiguous (round banner or death + defuse/explode). Before the replay or next round.
- reveal 4–12 s typical. Never truncate the final kill.
- Traps: broadcast replay cuts, player-cam cuts, score increments, caster exclamations, spike timer, time-out endings.

## 10. Content backlog

- Balance target: 50/50 ±5% of active clips. Current gap: +16 negative.
- 18 candidate negative clips (2022–2026, varied events, 1v2–1v5) are cut with posters at `C:\Users\suchi\.gemini\antigravity\brain\aa0471ee-8b13-40e5-90e6-bc3376a953a9\scratch\final_clips\` (`NN_<Event><Year>_<map>_R<round>_<player>_1vN.mp4` + `.jpg`). **Not uploaded. The cut points are unverified frame-by-frame**: preview every file before upload. Filenames contain outcome-free metadata, but the Control Room upload keeps the filename, so rename to neutral names before upload (A1).
- Exclusion lists (never reuse those rounds): `vct_masters_champions_failed_clutches.csv`, `vct_masters_champions_top30.csv`, `vct_clutch_candidates.csv`, `download_commands.txt`, `yt_dlp_failed_clutch_clips.txt`, existing DB rows.
- Long-term: replace `Clutches/` highlight edits with broadcast footage, so the source type no longer predicts the outcome.

## 11. UI plan (constraints for frontend work)

- Minimum UI label size 12 px. Remove the `[class*="text-[8px]"]` `!important` override in `index.css` once the labels are fixed. Monospace only for numerals.
- Remove the decorative layers: `.grid-bg`, `body::before` noise, `.scanlines`, `.notch*`, glow shadows, pulsing dots, radial body gradients (keep at most one).
- GameplayPage: one status element. Decision buttons overlaid on the paused video with keyboard shortcuts (C / X or ← / →). Remove the duplicate setup/locked/reveal strips and footer badges. No scroll-jumps.
- Copy: plain, human ("Called it." / "Not this time."). No jargon like "read confirmed", "league server".
- Home: muted looping setup preview with a single CTA. Results: share grid (reuse `lib/shareCard.js`), per-outcome accuracy.

## 12. Feature backlog (after P0/P1)

Daily challenge (use `GameSession.SessionType.DAILY`, deterministic clip set per UTC date), crowd split % after reveal (aggregate `Prediction`), post-reveal pro context card (event/match/VOD link), confidence wager (1–3×, scoring change in `predictions/services.py`), survival mode, difficulty from community accuracy, seen-clip avoidance, seasons.

## 13. Conventions

- Backend: services hold the logic (`*/services.py`), views stay thin, serializers control exposure. Any field shown before the lock must go through `ClipGameplaySerializer` and be outcome-safe.
- Validation: `Clip.clean()` and `ClipAdminSerializer` both enforce `0 ≤ start < prediction < end`. Keep them in sync.
- Upload limits: video ≤200 MB (mp4/webm), poster ≤8 MB.
- Frontend: React Query for server state. `api()` in `lib/api.js`. Tailwind tokens from `tailwind.config.js`. Icons from lucide-react.
- Always add or adjust tests in `apps/*/tests.py` for backend changes. Run `python manage.py test` before reporting done.
- Report honestly: never claim a clip was visually verified unless frames were actually inspected.

# VCT Instinct — Clutch or Choke?

A single-game web app built on real VALORANT Champions Tour footage. Watch a
round unfold, call **CLUTCH** or **CHOKE** before the decisive moment, then watch
the reveal and see your score.

- **Frontend:** React 19 + Vite + Tailwind (`frontend/`)
- **Backend:** Django 6 + DRF (`backend/`)
- **Database:** SQLite out of the box (`backend/db.sqlite3`)
- **Media:** the 47 MP4s in `Clutches/` and `Failed_Clutches/`, streamed with
  HTTP range support so seeking works in the browser

## Quick start

From the project root:

```powershell
.\start.ps1
```

The script installs dependencies, applies migrations, seeds the game mode,
achievements, and clip archive, then opens two terminals:

| Service  | URL |
| -------- | --- |
| Site     | http://localhost:5173 |
| API      | http://127.0.0.1:8000/api/ |
| Django admin | http://127.0.0.1:8000/admin/ |
| Control Room | http://localhost:5173/studio |

### Manual start

```powershell
# Backend
cd backend
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py bootstrap_live_site
python manage.py ensure_admin
python manage.py seed_vct_clips --posters
python manage.py runserver 127.0.0.1:8000

# Frontend (second terminal)
cd frontend
npm install
npm run dev
```

## Accounts

| Account | Password | Access |
| ------- | -------- | ------ |
| `instinct_admin` | `InstinctAdmin!2026` | Staff: Control Room + Django admin |

Regular players can register at `/register`. Guest runs are allowed but only
signed-in players appear on the leaderboard.

To reset the admin password at any time:

```powershell
cd backend
python manage.py ensure_admin
```

## Clip library

`seed_vct_clips` imports every `.mp4` in `Clutches/` as a **CLUTCH** clip and
every `.mp4` in `Failed_Clutches/` as a **CHOKE** clip. It reads durations with
`ffprobe`, builds titles from the filenames and
`vct_masters_champions_failed_clutches.csv`, and assigns a default stop point.

`backend/media/Clutches` and `backend/media/Failed_Clutches` are directory
junctions to the two folders next to the project, so the ~1 GB of footage is
never duplicated. If you move the project, recreate them:

```powershell
cd backend
New-Item -ItemType Junction -Path media\Clutches -Target ..\Clutches
New-Item -ItemType Junction -Path media\Failed_Clutches -Target ..\Failed_Clutches
```

Re-import after adding or renaming videos:

```powershell
python manage.py seed_vct_clips
```

Generate missing poster frames (requires `ffmpeg`; existing posters are kept):

```powershell
python manage.py seed_vct_clips --posters
```

Recompute default stop points for existing clips (this overwrites any manual
timing edits):

```powershell
python manage.py seed_vct_clips --refresh-timestamps
```

## AI trim recommendations (vision analysis)

Clips imported from the failed-clutch archive often start at the top of the
round. The Control Room can analyze a clip's **actual gameplay video** with a
vision-language model and recommend a tighter start and end that keeps the full
1vN clutch and its outcome.

1. Sign in as `instinct_admin` and open **Django admin → Clips**
   (`/django-admin/clips/clip/`).
2. Select one or more clips and run **"Analyze selected clips for a better trim
   window"**. Up to `ANALYSIS_INLINE_LIMIT` clips run inline; larger batches are
   queued for the worker:
   ```powershell
   cd backend
   python manage.py analyze_clips --limit 25
   ```
3. Open **"Open review"** to see the original player, the proposed window,
   boundary frames, the detected clutch details, key-event timeline, visual
   evidence and the extracted frame gallery. Approve, reject, reanalyze, or
   revert at any time.

The vision engine samples a coarse timeline, asks the model to locate the clutch
window, then samples a denser timeline around it and asks for a refined result
with per-kill timestamps and visual evidence. Timestamps are validated against
the real duration before anything is proposed; contradictions or low confidence
are flagged **Needs review**, never auto-applied.

### Configuration (required for vision)

Vision analysis needs an API key; without one, analysis fails with a clear
message and **never falls back to the audio heuristic**. The default provider is
**DeepSeek** (`deepseek-flash`, served by DeepSeek-V4.1-Flash-1017) over its
OpenAI-compatible Chat Completions API. Set in `backend/.env`:

```ini
ANALYSIS_PROVIDER=vlm
VLM_PROVIDER=deepseek
VLM_BASE_URL=https://api.deepseek.com
VLM_API_KEY=<your-deepseek-key>
VLM_MODEL=deepseek-flash
VLM_THINKING=disabled
```

OpenAI and Anthropic keep working by changing only the provider block:

```ini
# OpenAI
VLM_PROVIDER=openai
VLM_MODEL=gpt-4o
# (leave VLM_BASE_URL empty)

# Anthropic
VLM_PROVIDER=anthropic
VLM_MODEL=claude-sonnet-4
# (leave VLM_BASE_URL empty)
```

Any other OpenAI-compatible host can be used with `VLM_PROVIDER=openai` plus a
`VLM_BASE_URL` (for example `https://host/v1`); the adapter posts to
`{VLM_BASE_URL}/chat/completions`. `VLM_THINKING` (`enabled`/`disabled`) is sent
only for DeepSeek.

**Command Code CLI option (no API key).** If you already use Command Code, you
can run the same two-pass analysis through the local authenticated CLI instead of
a provider key:

```ini
ANALYSIS_PROVIDER=commandcode
COMMANDCODE_CLI_MODEL=deepseek/deepseek-v4.1-flash
```

The analyzer extracts a small frame set, then runs `cmdc -p` headlessly (prompt
via stdin) at `COMMANDCODE_CLI_MODEL`, reads the images with the CLI's `read_file`
tool, and parses the NDJSON result for `finalText` (the JSON answer) and `usage`
(input, output and cache tokens). It never passes `--yolo`, so writes/shell stay
blocked, and it reuses `cmdc login` (no `VLM_API_KEY`).

Cost/time controls (all configurable): `COMMANDCODE_CLI_EFFORT` (default `low`),
`COMMANDCODE_CLI_MAX_TURNS` (default `6`), `COMMANDCODE_CLI_NO_SKILLS` /
`COMMANDCODE_CLI_SAFE_MODE` (trim the CLI prompt), `COMMANDCODE_CLI_COARSE_FRAMES`
(6) / `_FINE_FRAMES` (8) / `_SINGLE_FRAMES` (10), and `COMMANDCODE_CLI_MONTAGE`
(tile frames into contact sheets to cut image count). The prompt forces batched
`read_file` calls and JSON-only output to keep agent turns down. Set
`COMMANDCODE_CLI_SINGLE_PASS=True` for one pass over a window chosen by the free
local heuristic (lower cost, slightly higher accuracy risk). Cost uses
`COMMANDCODE_CLI_INPUT_COST_PER_M`, `_OUTPUT_COST_PER_M` and
`_CACHE_READ_COST_PER_M`.

Tuning (optional): `VLM_COARSE_MAX_FRAMES`, `VLM_FINE_MAX_FRAMES`,
`VLM_FINE_INTERVAL`, `VLM_IMAGE_WIDTH`, `VLM_IMAGE_QUALITY`,
`VLM_IMAGE_DETAIL`, `VLM_HUD_CROPS`, `VLM_MAX_RETRIES`, `VLM_PAUSE_TOLERANCE`,
and the cost rates `VLM_INPUT_COST_PER_M` / `VLM_OUTPUT_COST_PER_M`.

### Cost

Two model calls per clip (~14 coarse + ~18 fine frames). With DeepSeek
`deepseek-flash` the recorded cost is roughly **$0.006–$0.011/clip at peak**
(half off-peak), based on ≤1024 tokens per image and the published input/output
rates. With `gpt-4o` it is roughly **$0.04–$0.07/clip**. Actual cost is recorded
per clip from real token usage. Estimate before a bulk run — this makes no API
calls:

```powershell
python manage.py analyze_clips --estimate --limit 102
```

The off-line ffmpeg heuristic remains available explicitly with
`ANALYSIS_PROVIDER=local`; it is labelled *heuristic* and is not visual
understanding. Recommendations are never applied automatically: approving
updates `start_timestamp`/`end_timestamp` (which the site already plays) and
snapshots the originals for revert. Media is never modified or deleted.

## Setting the stop point

1. Sign in as `instinct_admin`.
2. Open **Studio → Clips** (`/studio`).
3. Edit a clip and scrub the preview.
4. Press **Set pause** where the player is about to make the decisive play, or
   type the timestamps directly.

The clip pauses at `prediction_timestamp`; the reveal plays from there to
`end_timestamp`. The backend enforces `start < prediction < end` and a short
minimum watch time before a prediction can be locked.

## Useful commands

```powershell
cd backend
python manage.py check             # sanity-check the Django project
python manage.py seed_vct_clips    # import / refresh clip metadata
python manage.py bootstrap_live_site
python manage.py ensure_admin
```

## Configuration

Settings come from `backend/.env` (see `backend/.env.example`). The important
local values:

```ini
DJANGO_DEBUG=True
MEDIA_STORAGE=local
# Leave DATABASE_URL empty to use SQLite.
```

Set `DATABASE_URL` to a Postgres URL to use Postgres instead. Set
`MEDIA_STORAGE=s3` plus the `R2_*` variables for object storage in production.

## Project layout

```
VCT Instinct/
├── backend/            Django API, Studio endpoints, seed commands
│   ├── apps/           accounts, clips, games, sessions, predictions, …
│   └── media/          junctions to the two video folders
├── frontend/           React app (home, play, results, leaderboard, studio)
├── Clutches/           positive clips (CLUTCH)
├── Failed_Clutches/    negative clips (CHOKE)
└── start.ps1
```

This is an unofficial fan project. VALORANT and related marks belong to Riot
Games.

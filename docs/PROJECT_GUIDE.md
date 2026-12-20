# VCT Instinct: Project Guide

*The human-readable version. The agent version is [AGENTS.md](../AGENTS.md).*
*Audit date: 19 Dec 2026. Every number below comes from the live `db.sqlite3` and the files on disk on that date.*

---

## 1. What this project is

**VCT Instinct** is a prediction game for VALORANT esports fans. The one playable mode is called **"Clutch or Choke?"**

**How a round plays:**

1. You get a clip from a real VCT match. In it, one player is left alone against several enemies (a 1v2, 1v3, 1v4 or 1v5).
2. The clip plays the **setup**: the moment the clutch situation forms.
3. The video **pauses at the prediction point**, just before the decisive fight.
4. You choose **CLUTCH** (the player wins the round) or **CHOKE** (the player loses it).
5. After a 3-second countdown, the video plays the **reveal** and the server scores your answer.
6. A run is **5 clips**. Points depend on clip difficulty (easy 100 / medium 125 / hard 150 / insane 200). There are bonuses for streaks (+25 at 3 in a row, +75 at 5) and +250 for a perfect run. Totals feed the leaderboards, profiles, XP and achievements.

**What the game is really testing:** whether a fan can read a round the way a pro does, from economy, positioning, utility, HP and time. If players can find any other way to tell which answer is right, the game stops working. Most of the "what's wrong" section below comes back to this.

---

## 2. How it is built

| Layer | Technology | Where |
|---|---|---|
| Frontend | React 19, Vite 6, Tailwind 3, React Query, React Router 7 | `frontend/` |
| Backend API | Django 5 + Django REST Framework, token auth, guest tokens | `backend/` |
| Database | SQLite locally (`backend/db.sqlite3`), Postgres in production via `DATABASE_URL` | |
| Media | Local disk (`backend/media/`), or Cloudflare R2/S3 in production | |
| Admin | **Control Room** (React, `/studio`) and **Django Admin** (`/django-admin/`) | |
| AI trim helper | Optional vision-model analysis that *suggests* trims (DeepSeek/OpenAI/Anthropic, Command Code CLI, or an offline heuristic) | `backend/apps/clips/analysis/` |

**Backend apps:** `accounts` (users, profiles, progress) · `games` (game modes, home page) · `clips` (clip library + AI analysis) · `sessions` (runs, challenges; its tables are named `gameplay_*`) · `predictions` (scoring) · `leaderboard` · `achievements` · `analytics`.

```mermaid
flowchart LR
  A["Browser (React)"] -->|"POST /api/sessions/start/"| B["Django API"]
  B -->|"picks 5 random published clips"| DB[("SQLite / Postgres")]
  B -->|"clip JSON incl. full video URL + timestamps"| A
  A -->|"streams whole MP4"| M["/media/Clutches or /media/Failed_Clutches"]
  A -->|"POST prediction"| B
  B -->|"score, correct answer"| A
```

**Where the videos actually live:** `backend/media/Clutches` and `backend/media/Failed_Clutches` are **Windows directory junctions** that point at the root folders `Clutches/` (41 files, 416 MB) and `Failed_Clutches/` (28 files, 944 MB). Nothing gets copied, and the database stores paths such as `Clutches/01 - mindfreak crazy 1v4 clutch [...].mp4`.

---

## 3. How to run it

**Requirements:** Python 3.12+, Node 20+, and `ffmpeg`/`ffprobe` on your PATH (used for posters and durations).

**The quick way:** from the project root in PowerShell, run `.\start.ps1`. It installs dependencies, runs migrations, creates the admin, seeds clips, and opens two windows (backend on port 8000, frontend on port 5173).

**The manual way (safer, see problem D2):**
1. Backend: go to `backend`, run `python manage.py migrate`, then `python manage.py runserver 127.0.0.1:8000`.
2. Frontend: go to `frontend`, run `npm install` once, then `npm run dev`.

| URL | What it is |
|---|---|
| http://localhost:5173 | The game |
| http://localhost:5173/studio | Control Room (clips, challenges, modes, analytics) |
| http://127.0.0.1:8000/django-admin/ | Django Admin (includes the AI trim review screens) |
| http://127.0.0.1:8000/api/health/ | Health check |

Staff login: create via `python manage.py createsuperuser` or `DJANGO_ADMIN_USERNAME`/`DJANGO_ADMIN_PASSWORD` env vars (never commit passwords).

---

## 4. Current state (snapshot)

| Metric | Value |
|---|---|
| Clip rows in the database | 64 |
| Active (published, not deleted) | **58: 37 Clutch / 21 Choke** |
| Soft-deleted | 6 (2 Clutch, 4 Choke) |
| Clips per run | 5 |
| Active clips that still start at 0 s (seed default) | 9 |
| Setup length (start→pause) | min 2.0 s · avg 8.7 s · max 33.2 s |
| Reveal length (pause→end) | min 3.0 s · avg 6.9 s · max 15 s |
| Context filled in | only `players` on most Clutch clips; map/agent/score/event on just 20 clips |
| AI analysis | 16 clips "needs review" with pending suggestions, 1 stuck in "processing" |
| Users / sessions / predictions | 1 / 4 / 9 (essentially untested by real players) |
| Version control | **None.** There is no `.git` folder. |

**Choke clips in progress (not uploaded yet):** 18 candidate failed-clutch clips from 2022–2026 have been cut, with posters, into the agent scratch folder `…/brain/aa0471ee-…/scratch/final_clips/`. They cover Champions 2022–2026, LOCK//IN 2023, Masters Madrid 2024, EMEA 2024, Ascension 2024, Masters Toronto 2025, Masters Santiago 2026 and Masters London 2026. Uploading 16 of them would bring the library to 37/37.

> [!WARNING]
> Most of these 18 cut points were chosen from match data and estimated VOD offsets. They were **not confirmed by watching every final cut frame by frame**: the agent's video viewer could not decode most of the files in the last session. Watch each clip in the Control Room preview before you publish it.

---

## 5. What's wrong, ordered by how much it hurts

### A. The game can be beaten without watching (critical)

| # | Problem | Why it matters |
|---|---|---|
| A1 | **The video URL gives the answer away.** Every clip is served from `/media/Clutches/…` or `/media/Failed_Clutches/…`, and posters are named `cl-…` or `fa-…`. | Opening DevTools or hovering the video source shows the answer. The serializer carefully hides the title, but the file path undoes that. |
| A2 | **The whole MP4 is sent to the browser.** The pause is just JavaScript stopping playback at `prediction_timestamp`. | Anyone can download or seek past the pause, or simply read the timestamps in the JSON. |
| A3 | **The two outcomes look different.** Clutch clips are short highlight edits (avg 34 s, about 9 MB, titles like "INSANE 1v4 ACE", fan/streamer clip IDs). Choke clips are full official broadcast rounds (avg 116 s, 30–55 MB). | Within a few runs players learn "broadcast look = choke, POV highlight = clutch". Video quality, overlays, music, observer style and length all give it away. |
| A4 | **The outcomes aren't balanced, and clips are picked purely at random.** 37 vs 21 means always pressing CLUTCH wins about 64% of the time. | A lazy strategy beats honest reading. |
| A5 | **Caster audio spoils the result.** Broadcast casters often shout the outcome a beat early, or their tone before the pause gives it away. | Audio needs to be checked as carefully as video around the pause point. |

### B. Data safety (critical, because this is where your manual work lives)

| # | Problem |
|---|---|
| B1 | **Hard-deleting an unused clip deletes the original MP4.** `AdminClipViewSet.destroy()` removes the media file through the junction, which deletes the file inside `Clutches/` or `Failed_Clutches/`. These folders are your only copy. |
| B2 | **`start.ps1` re-runs `seed_vct_clips` on every launch.** For every file it **overwrites** title, description, difficulty, context and `is_published` from the filename, wiping your Studio edits. Timestamps survive only because `--refresh-timestamps` isn't passed. It also brings back clips whose rows were hard-deleted. |
| B3 | **"Approve selected" in Django Admin** applies the AI trim suggestions to all 16 pending clips at once. If any of them are clips you annotated by hand, one click overwrites your timestamps. The originals are snapshotted, but this is still risky. |
| B4 | **There is no git and no backup.** All your manual timestamp work exists only inside `db.sqlite3`. |
| B5 | **The junctions only work on Windows.** They break on Linux, Docker, Render and R2 uploads, so the project can't be deployed as it stands. |

### C. Clip quality

- Seeded clips got arbitrary defaults: Clutch pauses at 55% of the length, Choke pauses come from a CSV "time remaining" guess, and the start is always 0. 9 active clips still use these defaults.
- Some setups are 2 seconds long, which isn't enough time to read the situation. A good setup is about 6–15 s.
- Difficulty is just "number of enemies" (1v4 = insane). It ignores HP, economy, spike state and time.
- Most Clutch clips have no map, agent, score or event, so the pre-prediction info chips are empty.

### D. Engineering debt

- D1. `/health` gets polled every 30 s but the real route is `/api/health/`, which floods `server.err.log` with 404s.
- D2. `start.ps1` hides destructive behaviour (B2) behind a "quick start".
- D3. The root folder is cluttered with 3 CSVs, 3 yt-dlp text files, research markdown, `_vod/` scripts, `.commandcode/`, `.freebuff/`, and committed logs (`vite.log` 148 KB, `server.err.log`).
- D4. `npm run lint` is defined, but ESLint isn't installed. There are no frontend tests.
- D5. Three interchangeable AI analyzer backends (`vlm.py`, `commandcode_cli.py` at 26 KB, `local.py`) are a lot of code for a "suggest a trim" helper.
- D6. The rank titles ("Absolute Prediction Machine" at 900+) were tuned for 10-round runs, but runs are 5 rounds.
- D7. Guest runs live in `sessionStorage`, so closing the tab loses the run.
- D8. `DEBUG` defaults to True, there's a fallback `SECRET_KEY`, and the admin password sits in the README and `start.ps1`.
- D9. The app is named `sessions` while its tables are `gameplay_*`, next to Django's own `django.contrib.sessions`. That's confusing.

### E. UI: why it reads as "AI slop"

- **Micro-typography everywhere.** Hundreds of 8–9 px uppercase monospace labels with wide letter-spacing. They were so unreadable that a global `!important` CSS override was added to bump them to 10–11 px.
- **Too many decoration layers at once:** grid background, film-grain noise, radial glows, scanlines, notched corners, glow shadows, pulsing "live" dots, outline text. Each one is a stock "esports template" move, and together they read as generated.
- **The same message three times.** While the reveal plays, the overlay chip, the bar under the video and the footer all say "Outcome playing / watch to the end".
- **Robotic copy:** "Read confirmed / Read denied", "Server-scored · answers hidden until lock", "The league server is unreachable", "Prediction window opens automatically".
- **A generic hero** ("Clutch *or* Choke?" + two buttons + stat grid) that shows none of the actual product, which is a frozen frame of a pro in a 1v4.

---

## 6. How to fix the architecture

### 6.1 Make the answer impossible to see before locking (fixes A1, A2)

1. **Build two files per clip at upload time:** a `setup` video (start → pause) and a `reveal` video (pause → end). Keep the original in a private archive folder that is never served.
2. **Use random file names** such as `media/clips/<random-id>/setup.mp4` and `reveal.mp4`. Folder or file names must never mention the outcome.
3. **Only the setup URL goes out before the lock.** The reveal URL comes back only in the response to `POST /predictions/`, once the prediction is saved.
4. Don't send `end_timestamp` or `prediction_timestamp` to the browser before the lock. They aren't needed once the files are pre-cut.
5. In production, use **signed, short-lived URLs** (R2 already supports this in `config/r2_storage.py`).
6. Give posters the same random names and take them from the setup's first second.

### 6.2 Make Clutch and Choke clips look the same (fixes A3, A5)

- **Get both outcomes from the same source type**: official VCT broadcast VODs, observer view. Gradually replace the fan/streamer highlight edits (they have music, zooms and captions) with broadcast footage of the same rounds.
- **Normalize every clip at upload:** 1280×720, 30 or 60 fps, H.264, the same audio loudness (around -16 LUFS), no letterboxing.
- **Keep the setup similar in length on both sides** (about 8–15 s), and keep reveals similar too (about 5–10 s).
- **Audio policy:** for each clip, decide whether casters stay in. A good default is to keep game audio and duck the casters in the last 1–2 s before the pause.
- Every month, check the average setup and reveal lengths, file sizes and source types for each outcome. If they drift apart, fix it.

### 6.3 Balanced, fair clip selection (fixes A4)

- Keep the **library** close to 50/50 (target: ±5%).
- **Per run:** don't force exactly 50/50, because players would count and deduce the last answer. Draw each round's outcome with probability 0.5, then pick a random clip of that outcome. Cap runs of the same outcome at 4 in a row.
- **Avoid repeats:** for logged-in players, prefer clips they haven't seen recently.
- Show admins a **balance meter** in the Control Room ("Clutch 37 · Choke 21: add 16 chokes").

### 6.4 A better clip record

Add structured fields instead of loose `context` JSON. Suggested fields: event, year, stage, match/teams, map, round number, score before the round, clutcher, agent, enemy count, outcome detail (elimination / defuse / spike exploded / time ran out), source URL + VOD timestamp, source type (broadcast / POV / highlight), **annotation status (seeded / AI-suggested / human-reviewed / locked)**, reviewed by and reviewed at.

A **"locked" flag** protects clips you annotated by hand: no seed command, AI approval or bulk action may touch a locked clip.

### 6.5 Safe operations (fixes B1–B5)

- Run `git init` first, then commit the code (not the media or the database).
- Export the clip table to a versioned file (for example `fixtures/clips.json`) after every editing session, and treat that file as the source of truth.
- Change `start.ps1` so it **never** seeds automatically. Seeding becomes a one-time, opt-in command that only creates missing clips and never overwrites fields a human has edited.
- Deleting clips only removes files inside `media/clips/`. Originals stay read-only.
- Replace the junctions: copy normalized clips into `media/clips/` (and R2 in production). The two root folders become an offline archive.
- Disable the bulk "Approve selected" action, or make it skip locked or human-reviewed clips.

### 6.6 Cleanup

- Move research files (CSVs, yt-dlp lists, `vct_failed_clutch_research.md`, `_vod/`) into a `research/` folder. Delete the logs and add them to `.gitignore`.
- Fix the health-check URL. Install ESLint or drop the lint script. Add a small Playwright smoke test (start run → predict → result).
- Cut the AI analyzer down to one provider plus the offline heuristic, and keep it advisory only.
- Move secrets out of `start.ps1` and the README. Default to `DEBUG=False` in production.

---

## 7. How to add clips (and reach a 50/50 balance)

### 7.1 Where to find good rounds

1. **Match data first, video second.** Round-by-round data from vlr.gg or other public VCT stat sites shows who was last alive, how many enemies remained and how the round ended. Filter for **1vN with N ≥ 2**, then split by outcome (won = clutch, lost = choke).
2. **Video:** the official VALORANT Champions Tour YouTube channels (global, EMEA, Americas, Pacific, China) host the full map VODs.
3. **Exclusion lists:** don't reuse rounds already in `vct_masters_champions_failed_clutches.csv`, `vct_masters_champions_top30.csv`, `vct_clutch_candidates.csv`, `download_commands.txt` or `yt_dlp_failed_clutch_clips.txt`, or already in the database.
4. **Variety targets:** spread clips across 2022–2026, Masters, Champions, LOCK//IN and regional leagues, all four enemy counts (1v2 → 1v5), many maps and agents, and all four ending types for chokes (killed, defused, exploded, time).

### 7.2 Extraction workflow (one clip at a time)

| Step | What to do | Tool |
|---|---|---|
| 1 | Find the round's rough position in the VOD (round start time from match data + VOD offset). | stat site + YouTube |
| 2 | Download **only a 2–3 minute section** around it at 720p. Don't download the whole VOD. | yt-dlp with `--download-sections` |
| 3 | Watch the section and note four moments: **clutch forms**, **decisive fight begins**, **round-end banner**, **replay starts**. | any player that can step frame by frame |
| 4 | Pick the timestamps (rules below). | |
| 5 | Cut a 20–40 s file from about 2 s before the start to about 1 s after the end, re-encoded to the standard format. | ffmpeg |
| 6 | Take a poster frame from the first second of the setup (never near the pause). | ffmpeg |
| 7 | Upload in **Control Room → + Add clip**: video, poster, outcome = CHOKE or CLUTCH, the three timestamps, difficulty, and context (map, agent, round, score, players). Save it as a **draft**. | `/studio` |
| 8 | Play it once in the Control Room preview. Check that nothing gives the outcome away before the pause, including the kill feed, HUD, audio and replay cuts. Then publish. | `/studio` |
| 9 | Mark it "human reviewed" and export the clip table for backup. | |

### 7.3 Timestamp rules (the most important part)

| Marker | Rule |
|---|---|
| **Start** | 4–10 s before the decisive part. Usually right when the last teammate dies or just before, so the viewer sees the 1vN form. Never start in buy phase or during long rotations. |
| **Prediction (pause)** | Just *before* the first decisive shot or commitment (peek, retake, spike plant, defuse tap). The setup should be **at least 6 s**. Check that the kill feed, HP bars, round timer and casters don't reveal anything yet. |
| **End** | 1–2 s after the outcome is unambiguous: the "ROUND WIN/LOSS" banner, the clutcher's death plus the defuse/explode confirmation. Cut **before** the instant replay or the next round. |
| Reveal length | Usually 4–12 s. Long fights can run longer. Never cut off the final kill. |

**Common traps:** broadcast cuts to the replay or a player cam mid-fight, the scoreboard ticking up, the casters' "HE DOES IT!", the round timer hitting 0 (time-out chokes), and the spike timer making the result obvious.

### 7.4 Getting to 50/50

- Today: 37 Clutch, 21 Choke, so **16 Choke clips are needed**.
- Review the 18 prepared candidates (section 4), pick the best 16 and upload them as drafts. Check each in the preview, then publish.
- Then work on **A3**: as you replace Clutch highlight edits with broadcast footage, add a matching Choke clip for every new Clutch clip, so the balance holds.

---

## 8. Making the game more interesting

**Quick wins (use code that already exists):**
- **Daily Challenge:** the `DAILY` session type exists but nothing uses it. Give everyone the same 5 clips per day, with a spoiler-free share grid like Wordle (🟩🟥🟩🟩🟥). `shareCard.js` is already in the codebase.
- **Crowd split after the reveal:** "62% of players called CLUTCH". This is cheap, social and fun.
- **Pro context card after the reveal:** event, teams, the VLR match link, and "watch the full round" (VOD timestamp).

**Gameplay depth:**
- **Confidence wager:** bet 1×, 2× or 3× on your call. A wrong 3× costs points.
- **Survival mode:** keep going until your first miss. Good for leaderboards.
- **Second question on some clips:** "How many kills does the clutcher get?" or "How does the round end: elimination, defuse, or explode?"
- **Difficulty from real data:** a clip's difficulty becomes the share of players who get it wrong, not just the 1vN number.
- **Speed bonus:** a small bonus for locking within 3 s of the pause.

**Retention:**
- Weekly ranked seasons, badges for event-themed packs ("Champions 2025 pack"), and a personal stats page ("You over-call clutches by 18%").
- Head-to-head: two friends, same clips, live score.

---

## 9. UI direction (less generic, more "broadcast")

**Principles:** the video is the product, so everything else should step back. Use one accent colour per meaning (green = clutch, red = choke), one display font, readable body text and **fewer effects**.

| Change | Detail |
|---|---|
| Typography | At least 12 px for all UI labels. Keep monospace only for numbers (score, timer). Use sentence case for anything longer than 2 words. Remove the global `!important` font-size hack once the labels are fixed. |
| Remove decoration | Drop the grid backgrounds, noise, scanlines, notches, glow shadows and pulsing dots. Keep at most one subtle background texture. |
| One status line | During play, show exactly one status element above the video (e.g. "Setup · 0:07", "Your call", "Reveal"). Remove the duplicate strips. |
| Big decision buttons | When paused, CLUTCH and CHOKE should be two large buttons over the lower third of the frozen video, with keyboard shortcuts (← / →, or C / X). No scroll-jump to a separate panel. |
| Situation HUD | Before the call, show a compact broadcast-style lower third: map · round · score · "1v3" · agent. Only use facts that don't give the result away. |
| Human copy | "Read confirmed" → "Called it." · "Read denied" → "Not this time." · "League server unreachable" → "Can't reach the server. Try again." |
| Home page | Lead with a looping, muted 5-second setup clip of a real 1v4 and one button: "Make your call". Put the leaderboard and stats further down the page. |
| Results | A shareable grid, accuracy split by Clutch vs Choke, and the best call of the run. |
| Motion | Keep one signature animation: the freeze-frame "punch-in" at the pause and the reveal stamp. Drop the rest. |

---

## 10. Suggested roadmap

| Phase | Goal | Contents |
|---|---|---|
| **0: Protect** (½ day) | Don't lose work | `git init`, back up `db.sqlite3`, export clips, remove auto-seed from `start.ps1`, disable bulk approve, block media deletion outside `media/clips/` |
| **1: Integrity** (2–3 days) | Make the game fair | Setup/reveal split with random names, reveal URL only after lock, hide timestamps, balanced selection, add the 16 chokes |
| **2: Content pipeline** (2–4 days) | Make adding clips repeatable | Structured clip fields, annotation status + lock, a normalizing import command, a Studio upload checklist, balance meter |
| **3: UI pass** (3–5 days) | Less generic | Typography, remove effects, in-video decision buttons, new home and results pages |
| **4: Engagement** (ongoing) | Bring players back | Daily challenge + share grid, crowd split, confidence wager, survival mode, seasons |
| **5: Deploy** | Go public | Postgres + R2, signed URLs, secrets in env vars, health check fixed, smoke tests |

---

## 11. Glossary

- **1vN:** one player alive against N enemies.
- **Clutch / positive:** the lone player wins the round. **Choke / negative:** they lose it.
- **Setup:** footage before the pause. **Reveal:** footage after the pause.
- **Start / prediction / end timestamp:** the three markers, in seconds, inside the source video.
- **Control Room / Studio:** the React admin at `/studio`.
- **Soft delete / archive:** the clip is hidden (`deleted_at` is set), but past sessions keep it.

# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary users:** VCT esports viewers watching tournaments (between maps, during match days, and in watch parties) and Valorant players competing with friend groups on Discord.
- **Job to be done:** Test and prove real Valorant game sense in 2–3 minutes by reading authentic pro clutch situations (`1v2`–`1v5`) and comparing scores with friends.
- **Secondary users:** Staff curators who ingest, trim, review, and publish VCT clips in the Studio control room.

## Product Purpose

VCT Instinct is a binary prediction game (**Clutch or Choke?**) built around real VALORANT Champions Tour rounds. A player watches the setup of a pro `1vN` scenario up to the decisive duel, locks a prediction (`CLUTCH` or `CHOKE`), and then watches the reveal play out live to earn points, streaks, and leaderboard rank.

Success means becoming a daily habit and shareable challenge (like Wordle or Valdle for VCT) that spreads organically through spoiler-free result cards on Discord and social feeds.

## Positioning

Unlike generic Valorant highlight compilations or trivia quizzes, every round in VCT Instinct is physically split into separate setup and reveal video assets with zero outcome leakage before lock, balanced around near-clutch scenarios where failed clutches always show the clutcher earning at least one setup kill before the decisive moment so players cannot guess the ending from clip length, URLs, or passive downtime.

## Operating Context

- **Primary viewing context:** Desktop-first widescreen experience (side-by-side with streams, between tournament maps, or in Discord watch parties), with clean mobile support when friends open shared result links.
- **Core player flow:** Land on home → start a 5-round run immediately as a guest (no sign-up barrier) or signed in → watch setup → lock call via buttons or keyboard (`C`/`←` for Clutch, `X`/`→` for Choke) → watch reveal → view score & shareable result card → optionally sign in to save history and compete on daily/weekly/all-time leaderboards.
- **Staff workflow:** Authenticated staff access `/studio` to review draft clips, verify trim points, check Clutch/Choke balance, manage challenges/modes, and inspect private analytics.

## Capabilities and Constraints

- **Implemented core capabilities:** 5-round `clutch-or-choke` runs, guest and authenticated play, split anti-spoiler video playback (`setup.mp4` pre-lock, `reveal.mp4` post-lock), unified continuous timeline bar, instant in-video result overlay, keyboard shortcuts, difficulty/streak/perfect-run scoring, daily/weekly/all-time leaderboards, player profiles, shareable PNG/text result cards, and a staff Studio with clock-anchored VOD ingestion and draft review.
- **Planned / undecided product additions:** Daily deterministic 5-clip VCT challenge, post-reveal crowd split percentage, post-reveal pro match context card with VOD link, survival/streak mode, and production cloud deployment (deferred while refining the UI and experience).
- **Hard content & integrity constraints:**
  - Never expose outcome hints (positive/negative, clutch/choke, "failed") in URLs, filenames, poster names, HTML attributes, or pre-lock API payloads.
  - Never expose internal/backend metrics publicly (exact clip pool counts, total DB predictions, community DB totals, or server/token implementation jargon).
  - Never modify existing human-annotated (`locked`) clip timestamps or touch original files in `/Clutches/` or `/Failed_Clutches/`.
  - Keep full, un-faded broadcast commentary audio on clips.
  - Every newly ingested Failed Clutch must show at least one clutcher kill visibly inside the setup window before the pause.

## Brand Commitments

- **Name:** VCT Instinct (core mode: *Clutch or Choke?*).
- **Voice:** Grounded, concise, broadcast-authentic human esports language ("Called it.", "Not this time."). Zero corporate marketing fluff, zero fake esports/AI jargon ("read confirmed", "league server"), and zero backend leaks.
- **Legal/attribution commitment:** Explicitly positioned as an unofficial fan project built around VALORANT Champions Tour clips, not affiliated with or endorsed by Riot Games.

## Evidence on Hand

- **Live clip library:** Active 1v2–1v5 VCT clip pool in `backend/db.sqlite3` spanning 2022–2026 Masters, Champions, and Regional Leagues (including 58 locked original clips plus verified 720p broadcast clips), with split setup/reveal assets stored under `backend/media/clips/<uuid>/`.
- **Working full-stack app:** Django + DRF backend (`backend/`) and React + Vite + Tailwind frontend (`frontend/`), backed by 113 automated backend tests and existing share-card generator (`frontend/src/lib/shareCard.js`).
- **Absences not to fabricate:** No public user testimonials, press quotes, sponsorship claims, or fabricated player/prediction totals.

## Product Principles

1. **Zero spoilers, zero tells:** Nothing in the interface, media delivery, or clip pacing may hint at the outcome before the player locks their call.
2. **Play in one click:** Guests must be able to jump into a live 5-round run immediately without signing up; accounts reward returning players with stats, streaks, and leaderboards.
3. **Broadcast-first focus:** The live VCT footage is the hero—every screen stays uncluttered so gameplay, call buttons, and reveals fit cleanly without awkward scrolling or cramped margins.
4. **Built to share:** Runs culminate in crisp, spoiler-free scores and cards that spark debates among Valorant friends and watch parties.
5. **Private internals:** Keep database counts, admin tooling, and server mechanics completely invisible to public players.

## Accessibility & Inclusion

- Minimum 12 px readable UI text everywhere (monospace reserved strictly for numbers, scores, and timestamps).
- Full keyboard support during gameplay (`C`/`←` and `X`/`→` to call, Escape to close dialogs), visible focus indicators, WCAG AA contrast on controls, and `prefers-reduced-motion` support.

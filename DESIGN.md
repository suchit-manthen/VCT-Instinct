---
name: VCT Instinct
description: Sharp, broadcast-authentic Valorant Champions Tour clutch prediction interface where live footage commands the stage.
colors:
  vct-crimson: "#FF4655"
  vct-crimson-solid: "#D93644"
  vct-crimson-bright: "#FF6370"
  clutch-teal: "#10D9A0"
  clutch-teal-bright: "#3CE8B8"
  clutch-ink: "#071A14"
  signal-gold: "#F2C94C"
  stage-void: "#0B131B"
  broadcast-navy: "#0F1923"
  desk-slate: "#152230"
  control-slate: "#1C2C3D"
  hairline-slate: "#2A3B4C"
  warm-chalk: "#ECE8E1"
  slate-mute: "#9BA8B5"
  pure-white: "#FFFFFF"
typography:
  display:
    fontFamily: "Anton, Impact, Haettenschweiler, sans-serif"
    fontSize: "4.5rem"
    fontWeight: 400
    lineHeight: 0.9
    letterSpacing: "0.01em"
  headline:
    fontFamily: "Anton, Impact, Haettenschweiler, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 400
    lineHeight: 0.94
    letterSpacing: "0.01em"
  title:
    fontFamily: "Manrope, Inter, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Manrope, Inter, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Manrope, Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.14em"
  numeral:
    fontFamily: "'JetBrains Mono', Consolas, monospace"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.2
    fontFeature: "'tnum' 1"
rounded:
  xs: "2px"
  sm: "3px"
  md: "4px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  2xl: "48px"
  3xl: "64px"
components:
  button-primary:
    backgroundColor: "{colors.vct-crimson-solid}"
    textColor: "{colors.pure-white}"
    rounded: "{rounded.sm}"
    padding: "10px 22px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.vct-crimson}"
  button-outline:
    backgroundColor: "{colors.desk-slate}"
    textColor: "{colors.warm-chalk}"
    rounded: "{rounded.sm}"
    padding: "10px 22px"
    height: "44px"
  button-outline-hover:
    backgroundColor: "{colors.control-slate}"
  button-clutch:
    backgroundColor: "{colors.clutch-teal}"
    textColor: "{colors.clutch-ink}"
    rounded: "{rounded.sm}"
    padding: "10px 22px"
    height: "44px"
  button-clutch-hover:
    backgroundColor: "{colors.clutch-teal-bright}"
  chip:
    backgroundColor: "{colors.desk-slate}"
    textColor: "{colors.slate-mute}"
    rounded: "{rounded.sm}"
    padding: "4px 10px"
  card:
    backgroundColor: "{colors.desk-slate}"
    textColor: "{colors.warm-chalk}"
    rounded: "{rounded.md}"
    padding: "20px"
  input:
    backgroundColor: "{colors.stage-void}"
    textColor: "{colors.warm-chalk}"
    rounded: "{rounded.sm}"
    padding: "10px 14px"
    height: "44px"
  nav-bar:
    backgroundColor: "{colors.stage-void}"
    textColor: "{colors.warm-chalk}"
    height: "64px"
    padding: "8px 48px"
---

# Design System: VCT Instinct

## Overview

**Creative North Star: "The Broadcast Desk"**

VCT Instinct is styled like a live VALORANT Champions Tour production desk: disciplined, sharp-edged, and built to get out of the way of the footage. Deep navy-slate surfaces recede behind crisp 16:9 gameplay, warm chalk typography cuts cleanly through dark chrome without sterile glare, and VCT Crimson marks decisive actions with zero decorative clutter.

Every layout rejects generic dark-mode SaaS tropes—no pitch-black voids, no blurry neon background blobs, no bubbly pill cards, and no monospace-everywhere pseudo-terminal copy. Surfaces communicate hierarchy through tight tonal layering, 1px architectural hairlines, and unambiguous verdict colors that echo an official esports broadcast HUD.

**Key Characteristics:**
- **Broadcast-first widescreen hierarchy:** A generous desktop stage (1480px max width with comfortable edge breathing room) gives live VCT footage clear visual dominance over surrounding controls.
- **Tonal navy-slate layering:** Surfaces step cleanly across Stage Void (`#0B131B`), Broadcast Navy (`#0F1923`), Desk Slate (`#152230`), and Control Slate (`#1C2C3D`) separated by crisp 1px hairlines (`#2A3B4C`).
- **Sharp architectural geometry:** Consistent 2px–4px radii replace soft rounded SaaS cards across buttons, badges, inputs, modals, and video frames.
- **Strict color semantics:** VCT Crimson drives primary brand CTAs and Choke outcomes, while Clutch Teal is reserved exclusively for Clutch calls and correct-call confirmations.
- **Disciplined typography:** Condensed Anton display headlines paired with Manrope UI copy and tabular JetBrains Mono reserved strictly for numerals, scores, ranks, and clocks.

## Colors

A dark Valorant-native navy-slate foundation anchored by warm chalk ink, high-contrast VCT Crimson actions, and semantic verdict accents.

### Primary
- **VCT Crimson** (`#FF4655`): Signature brand accent for display emphasis, eyebrow accents, active navigation underlines, focus rings, and Choke verdict highlights.
- **VCT Crimson Solid** (`#D93644`): Accessible solid fill for primary buttons and solid Choke hover/active states, maintaining WCAG AA 4.6:1 contrast against pure white text (`#FFFFFF`).
- **VCT Crimson Bright** (`#FF6370`): Highlight accent for active Choke indicators on dark video overlays.

### Secondary
- **Clutch Teal** (`#10D9A0`): Reserved strictly for in-game CLUTCH calls, "Called it." confirmations, live availability indicators, and completed round progress segments.
- **Clutch Teal Bright** (`#3CE8B8`): Hover state for solid Clutch call buttons.
- **Clutch Ink** (`#071A14`): Deep forest-black label color paired on top of Clutch Teal buttons for 9.8:1 AAA contrast.

### Tertiary
- **Signal Gold** (`#F2C94C`): Reserved for #1 leaderboard rank accents, trophy highlights, perfect-run bonuses, and staff Studio badges.

### Neutral
- **Stage Void** (`#0B131B`): Deepest chrome surface for sticky headers, footers, video frame shells, and text input wells.
- **Broadcast Navy** (`#0F1923`): Primary page canvas background across all public and gameplay routes.
- **Desk Slate** (`#152230`): Default surface for cards, panels, modals, leaderboard rows, and secondary buttons.
- **Control Slate** (`#1C2C3D`): Raised surface and hover fill for interactive controls, active Studio tabs, and secondary button hover states.
- **Hairline Slate** (`#2A3B4C`): Crisp 1px structural border separating panels, table rows, inputs, and section dividers.
- **Warm Chalk** (`#ECE8E1`): Primary ink for headings, body emphasis, and active controls (14.3:1 contrast on Broadcast Navy).
- **Slate Mute** (`#9BA8B5`): Secondary ink for supporting descriptions, metadata labels, and inactive navigation links (6.9:1 contrast on Broadcast Navy).
- **Pure White** (`#FFFFFF`): Button label ink on VCT Crimson Solid fills.

### Named Rules

**The Crimson-for-Action, Teal-for-Clutch Rule.** Primary navigation and start-run CTAs always use VCT Crimson Solid (`#D93644` → `#FF4655` on hover). Never use Clutch Teal (`#10D9A0`) on generic marketing CTAs; reserve it strictly for Clutch predictions, correct-answer confirmations, and live status signals so players build an instant reflex during gameplay.

**The AA Button Floor Rule.** Use VCT Crimson (`#FF4655`) for large display text, hairlines, and icons, but always fill standard-size solid red buttons with VCT Crimson Solid (`#D93644`) and `#FFFFFF` text so every 14px button passes WCAG AA contrast.

## Typography

**Display Font:** Anton (fallback: Impact, Haettenschweiler, sans-serif). Tall, condensed uppercase lettering that brings instant esports broadcast authority to hero titles, page headers, and in-game call buttons.

**Body Font:** Manrope (fallback: Inter, system-ui, sans-serif). Clean geometric humanist sans-serif engineered for crisp UI legibility at 12px–16px across dark slate surfaces.

**Numeral Font:** JetBrains Mono (fallback: Consolas, monospace) with `tabular-nums`. Strictly limited to numeric telemetry—scores, timers, round counters, ranks, accuracy percentages, and keyboard shortcut badges.

### Hierarchy
- **Display** (400 regular, `clamp(3.25rem, 5.5vw, 5.75rem)` / `4.5rem` default, line-height 0.88–0.94, uppercase, +0.01em tracking): Hero headlines (`CLUTCH OR CHOKE?`) and primary page titles only.
- **Headline** (400 regular, `2.25rem`–`3rem`, line-height 0.94, uppercase, +0.01em tracking): Major section headers (`Top reads this week`, `Called it.`, `Not this time.`).
- **Title** (700 bold, `1rem`–`1.125rem`, line-height 1.3, -0.01em tracking): Card titles, modal headers, and in-video prompt questions.
- **Body** (400–600, `0.875rem`–`1rem`, line-height 1.5, `text-wrap: pretty`): Descriptions, rules lists, leaderboard names, and modal copy.
- **Label** (700 bold, `0.75rem` / 12px minimum, line-height 1.2, uppercase +0.14em tracking for eyebrows): Section eyebrows, form labels, chips, and status badges. Never drop below 12px.
- **Numeral** (700 bold, `0.75rem`–`1.875rem`, line-height 1.2, tabular figures): Round progress (`1/5`), scores (`+125`), leaderboard ranks (`#1`), and keyboard shortcut hints (`C / ←`).

### Named Rules

**The Numbers-Only Mono Rule.** Monospace typography (`JetBrains Mono`) is strictly for numbers, scores, clocks, and keycaps. Prose labels, eyebrows, form captions, and subtitles always use Manrope (`font-sans`). Audit test: no multi-word prose sentence should carry `font-mono`.

## Layout

- **Widescreen broadcast container:** `.site-container` spans up to `1480px` (`px-5` mobile, `px-8` tablet, `px-12` desktop, `px-14` xl), eliminating dead tunnel margins on 1920px+ monitors while preserving intentional breathing room at viewport edges.
- **Gameplay stage width:** Live runs (`GameplayPage` and `GameHeader`) center at `1320px` max width with tight vertical chrome (`min-h-14` header, compact single-row metadata bar) so the 16:9 video player, unified timeline, and overlaid call/result panels fit inside a single desktop viewport with zero scrolling.
- **Asymmetric media-first grids:** The homepage hero uses a `0.82fr / 1.35fr` desktop split (gap `48px`–`56px`) so the live looping 16:9 setup preview leads the composition; the leaderboard section below pairs a `0.75fr` context column with a `1.45fr` ranked table.
- **Spacing rhythm:** Built on a 4px/8px scale (`4px`, `8px`, `16px`, `24px`, `32px`, `48px`, `64px`), using `16px`–`20px` internal card padding and `40px`–`64px` vertical section rhythm separated by full-width 1px `Hairline Slate` dividers.
- **Responsive breakpoints:** Standard Tailwind breakpoints (`sm: 640px`, `md: 768px`, `lg: 1024px`, `xl: 1280px`), collapsing multi-column desktop grids cleanly to single-column stacked layouts below `1024px`.

## Elevation & Depth

VCT Instinct uses **tonal layering with hairline borders** rather than drop-shadow stacks. Flat, disciplined surfaces establish hierarchy through value contrast (`#0B131B` → `#0F1923` → `#152230` → `#1C2C3D`) and crisp 1px `Hairline Slate` borders (`#2A3B4C`). Shadows are reserved strictly for focal media frames, floating overlays, and modals.

### Shadow Vocabulary
- **Soft Panel (`shadow-soft`)**: `0 1px 2px rgba(4, 9, 14, 0.45), 0 8px 24px -14px rgba(4, 9, 14, 0.7)` — subtle grounding for summary blocks and secondary stat bars.
- **Broadcast Stage (`shadow-card`)**: `0 14px 40px -18px rgba(4, 9, 14, 0.85)` — anchors the 16:9 video stage, auth card, and modal dialogs.
- **Overlay Verdict (`shadow-lift`)**: `0 22px 54px -20px rgba(4, 9, 14, 0.85)` — separates in-video result cards and modal surfaces over paused footage.

### Named Rules

**The Zero-Glow Rule.** Depth comes from navy-slate tonal shifts and crisp 1px borders—never from colored neon box-shadows, ambient background blur orbs (`blur-[100px]`), or glassmorphic gradients behind static sections.

## Shapes

- **Architectural corners:** Sharp, utilitarian geometry echoing official Valorant HUD framing—`2px` for micro tags and keycaps (`xs`), `3px` for buttons, inputs, chips, badges, and scrollbars (`sm`), and `4px` for cards, panels, modals, and the 16:9 video stage (`md`).
- **Hairline framing:** Every interactive card, input, dropdown, and video player sits inside a crisp 1px `#2A3B4C` border that brightens to `rgba(236, 232, 225, 0.3)` (or `#FF4655` on primary feature cards) on hover.
- **Motion discipline:** Fast, purposeful transitions (`150ms`–`280ms`, `cubic-bezier(0.22, 1, 0.36, 1)`) for fades, countdown ticks, and score updates, with a global `prefers-reduced-motion: reduce` override.

## Components

### Primary Button
Authoritative VCT Crimson call-to-action for starting runs and submitting primary forms.
- **Shape & Spacing:** Sharp 3px radius, `44px` minimum height (`36px` small variant), `10px 22px` horizontal padding.
- **Colors:** VCT Crimson Solid (`#D93644`) background with Pure White (`#FFFFFF`) bold Manrope text.
- **States:** Hover brightens to VCT Crimson (`#FF4655`); keyboard focus renders a 2px offset VCT Crimson outline; disabled drops to `50%` opacity with `not-allowed` cursor.

### Outline & Ghost Buttons
Restrained secondary navigation actions (`Leaderboard`, `Keep playing`, `Sign in`) that never compete with the primary CTA.
- **Shape & Spacing:** Sharp 3px radius, `44px` minimum height (`36px` small), `10px 22px` padding.
- **Colors:** Outline uses Desk Slate (`#152230`) fill, 1px Hairline Slate (`#2A3B4C`) border, and Warm Chalk (`#ECE8E1`) text; Ghost uses transparent fill with Slate Mute (`#9BA8B5`) text.
- **States:** Outline hover shifts to Control Slate (`#1C2C3D`) with a brighter Warm Chalk border; Ghost hover adds a subtle 6% chalk wash and switches text to Warm Chalk.

### Clutch & Choke Call Buttons (Signature Component)
High-stakes binary prediction buttons overlaid directly onto the bottom gradient of the paused 16:9 gameplay video (`PredictionPanel`).
- **Shape & Spacing:** Sharp 4px radius, `56px` minimum height, asymmetric split layout pairing Anton display label + icon on the left with a 2px-radius monospace keycap hint (`C / ←` or `X / →`) on the right.
- **Colors:** Dark Stage Void (`#0B131B` at 92% opacity) resting surface with a 1px semantic border (`#10D9A0` for Clutch, `#FF4655` for Choke) and Warm Chalk text.
- **States:** Hover and active lock flood the button with its full semantic color—Clutch Teal (`#10D9A0`) with Clutch Ink (`#071A14`) text, or VCT Crimson Solid (`#D93644`) with Pure White (`#FFFFFF`) text.

### Status Chips & Badges
Compact 12px metadata indicators for maps, `1vN` player counts, difficulty tiers, and live mode status.
- **Shape & Spacing:** Sharp 3px radius, `4px 10px` padding, 1px border.
- **Colors:** Default chips use Desk Slate (`#152230`) with Slate Mute text; `1vN` chips accent in VCT Crimson (`#FF4655`); `Live` badges use Clutch Teal (`#10D9A0`) tint and border—never appending internal clip counts.

### Cards & Broadcast Stage Panels
Container geometry for leaderboard lists, run briefings, feature blocks, and the 16:9 video stage.
- **Shape & Spacing:** Sharp 4px radius, 1px Hairline Slate border (`#2A3B4C`), Desk Slate (`#152230`) fill (`20px` internal padding), or pure black inside a Stage Void header strip for video containers.
- **States:** Interactive cards brighten their border to 30% Warm Chalk (or VCT Crimson on hero mode links) without bouncy scale lifts.

### Text Inputs & Selects
High-contrast dark form controls for sign-in, profile editing, and Studio tools.
- **Shape & Spacing:** Sharp 3px radius, `44px` height, `10px 14px` padding, paired with a 12px semibold Manrope label above.
- **Colors:** Stage Void (`#0B131B`) background, 1px Hairline Slate border, Warm Chalk input text, and 60% Slate Mute placeholder.
- **States:** Focus switches border and 2px focus ring to VCT Crimson (`#FF4655`); validation errors render in a 4px VCT Crimson tinted banner.

### Navigation Bar & Game Header
Sticky broadcast chrome anchoring brand identity and live run telemetry without crowding vertical space.
- **Shape & Spacing:** Full-width sticky bar (`64px` height on site pages, `56px` height during live runs) over Stage Void (`#0B131B` at 92%–95% opacity with subtle backdrop blur) and a 1px bottom Hairline Slate divider.
- **States:** Active nav items illuminate in Warm Chalk with a crisp 2px VCT Crimson bottom bar; live runs display tabular round progress segments (`Clutch Teal` completed, `Warm Chalk` current, `Hairline Slate` upcoming) and animated score pops.

### Modal Dialogs
Focused confirmation and share-card sheets (`Leave this run?`, `Share your result`, clip replay).
- **Shape & Spacing:** Sharp 4px radius, Desk Slate (`#152230`) panel over an 85% Stage Void blurred backdrop, optional eyebrow only when contextually needed (omitted on public dialogs).

## Do's and Don'ts

### Do:
- **Do** use Broadcast Navy (`#0F1923`) as the page canvas and step up to Desk Slate (`#152230`) and Control Slate (`#1C2C3D`) for nested panels.
- **Do** fill primary solid red buttons with VCT Crimson Solid (`#D93644`) and Pure White (`#FFFFFF`) text so every CTA clears WCAG AA contrast.
- **Do** keep corners sharp and consistent (`2px`, `3px`, or `4px`) across cards, buttons, inputs, badges, and video frames.
- **Do** use the `1480px` `.site-container` (and `1320px` gameplay stage) with `px-5 sm:px-8 lg:px-12 xl:px-14` padding so desktop layouts feel widescreen with balanced side breathing room.
- **Do** reserve `JetBrains Mono` strictly for numerals, timers, scores, ranks, and keyboard shortcut keycaps with `tabular-nums`.
- **Do** keep gameplay call and result panels overlaid inside the 16:9 video frame so a full round plays without vertical scrolling.

### Don't:
- **Don't** add ambient neon blur blobs (`blur-[100px]`), decorative grid textures, scanlines, or colored glow drop-shadows behind sections.
- **Don't** use Clutch Teal (`#10D9A0`) on generic non-verdict buttons or primary navigation CTAs; keep it exclusive to Clutch calls, correct verdicts, and live status.
- **Don't** use rounded SaaS pill containers (`rounded-xl`, `rounded-2xl`) on public cards, modals, or buttons.
- **Don't** drop any visible UI text below `12px` (`text-xs`) or apply `font-mono` uppercase tracking to regular prose labels.
- **Don't** display internal database totals, clip pool counts, prediction counters, or server/token implementation jargon anywhere in public components.

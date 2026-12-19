# VCT Failed 1vN Clutch â€” Candidate Research List

**Purpose:** candidates for the "CHOKE" (failed clutch) side of Clutch or Choke.
**Definition used:** the last player alive loses a 1vN (Nâ‰¥2) after getting **â‰¥1 kill** (so it isn't a 0-kill whiff and isn't an ordinary ace/multikill with teammates alive).

**Provenance / evidence:** every row below comes from the chiro.gg + VLR.gg match data you already used
(`vct_masters_champions_failed_clutches.csv`). Rounds and VOD windows are the same ones in
`yt_dlp_failed_clutch_clips.txt`. Nothing here is guessed.

**Verification status** = whether chiro had a per-round VOD sync for that map:
- `EXACT` = chiro round-level VOD offset existed (cut is the actual round).
- `ESTIMATE` = chiro had no round sync; window computed from map pacing (scrub to confirm).

**Count:** 29 verified failed-clutch situations (28 eligible with â‰¥1 kill; row 27 had 0 kills). One per match.
Regions are covered by team (Americas, EMEA, Pacific, China). Years span 2021â€“2026; the 2022â€“2025 subset is 18.

> Note on scope: a genuinely *new* 2022â€“2025 regional-league set of 30+ would need per-round clutch events,
> which VLR/rib.gg do not publish and chiro only exposes inside a proprietary binary corpus. I did not pad the
> list with unverified guesses.

---

## Candidate table

Legend: `Sit` = clutch situation. `Lib` = already in `Failed_Clutches/`? `DL` = enough evidence to download.
VOD link uses the exact window start from the download sheet.

| # | Year | Event / Stage | Match | Player | Map | Rnd | Sit | Kills / opponents involved | Evidence | VOD (start) | Status | Lib | DL |
|---|------|---------------|-------|--------|-----|-----|-----|----------------------------|----------|-------------|--------|-----|----|
| 1 | 2022 | Masters Reykjavik GF | LOUD vs OpTic Gaming | crashies | Breeze | 10 | 1v5 | 4: aspas, saadhak, Sacy, pANcada (died to Less 0:45) | chiro 85530 / vlr 85530 | youtube.com/watch?v=zC6tKlkqRFc&t=1499s (24:59) | ESTIMATE | no | **YES** |
| 2 | 2021 | Masters Berlin GF | ENVY vs Gambit | d3ffo | Split | 10 | 1v5 | 3: yay, FiNESSE, Victor (died to crashies 1:41) | chiro 34979 / vlr 34979 | youtube.com/watch?v=2Gmbc1wdTzM&t=1860s (31:00) | ESTIMATE | no | YES* |
| 3 | 2023 | Champions UF | Paper Rex vs Evil Geniuses | Ethan | Bind | 22 | 1v5 | 3: something, Jinggg, mindfreak (died to f0rsakeN 1:23) | chiro 248276 / vlr 248276 | youtube.com/watch?v=nvSU17GAMNA&t=3065s (51:05) | ESTIMATE | yes | - |
| 4 | 2022 | Champions GF | LOUD vs OpTic Gaming | FiNESSE | Ascent | 1 | 1v4 | 2: Less, saadhak (died to Sacy 0:47) | chiro 130685 / vlr 130685 | youtube.com/watch?v=AxUmh9UJ8ZQ&t=496s (08:16) | EXACT | yes | - |
| 5 | 2025 | Masters Toronto GF | Paper Rex vs FNATIC | crashies | Lotus | 4 | 1v4 | 3: f0rsakeN, something, d4v41 (died to PatMen 1:24) | chiro 498628 / vlr 498628 | youtube.com/watch?v=ZbBXOHsSpR8&t=563s (09:23) | EXACT | yes | - |
| 6 | 2022 | Masters Copenhagen GF | Paper Rex vs FPX | ardiis | Breeze | 13 | 1v4 | 3: mindfreak, Jinggg, Benkai (died to d4v41 1:40) | chiro 112327 / vlr 112327 | youtube.com/watch?v=6DxmphaaVwM&t=1982s (33:02) | ESTIMATE | yes | - |
| 7 | 2025 | Champions LF | FNATIC vs DRX | MaKo | Haven | 19 | 1v4 | 2: Chronicle, kaajak (died to crashies 1:14) | chiro 542279 / vlr 542279 | youtube.com/watch?v=ATXoP-Hxffk&t=2604s (43:24) | EXACT | yes | - |
| 8 | 2023 | Champions LF | Evil Geniuses vs LOUD | cauanzin | Split | 15 | 1v4 | 3: Boostio, Demon1, Ethan (died to jawgemo 1:49) | chiro 248283 / vlr 248283 | youtube.com/watch?v=Rokt3bi5Kpw&t=2169s (36:09) | ESTIMATE | no | **YES** |
| 9 | 2026 | Champions GF | LOUD vs Team Vitality | Darker | Lotus | 9 | 1v3 | 2: Jamppi, PROFEK (died to Chronicle 1:44) | chiro 754737 / vlr 754737 | youtube.com/watch?v=QnBTE-UVpX4&t=4453s (74:13) | EXACT | yes | - |
| 10 | 2025 | Champions GF | NRG vs FNATIC | s0m | Sunset | 13 | 1v3 | 2: Boaster, kaajak (died to Alfajer 1:08) | chiro 542272 / vlr 542272 | youtube.com/watch?v=ax9WdIO7wtg&t=1877s (31:17) | EXACT | yes | - |
| 11 | 2024 | Champions GF | EDward Gaming vs Team Heretics | Smoggy | Sunset | 14 | 1v3 | 2: benjyfishy, RieNs (died to Boo 1:12) | chiro 378829 / vlr 378829 | youtube.com/watch?v=zyXm4WVowic&t=1976s (32:56) | ESTIMATE | yes | - |
| 12 | 2023 | Champions GF | Paper Rex vs Evil Geniuses | d4v41 | Ascent | 16 | 1v3 | 2: jawgemo, C0M (died to Demon1 2:08) | chiro 248277 / vlr 248277 | youtube.com/watch?v=9rky71Y29Lo&t=2356s (39:16) | ESTIMATE | yes | - |
| 13 | 2025 | Masters Bangkok GF | G2 vs T1 | valyn | Split | 26 | 1v3 | 2: stax, Sylvan (died to Meteor 1:29) | chiro 449011 / vlr 449011 | youtube.com/watch?v=fg1OJJQMtHg&t=3767s (62:47) | EXACT | yes | - |
| 14 | 2021 | Masters Reykjavik GF | Sentinels vs FNATIC | doma | Split | 24 | 1v3 | 2 (TenZ listed twice); died to zombs 1:17 | chiro 19089 / vlr 19089 | youtube.com/watch?v=Mdqiyg7ilA4&t=2621s (43:41) | ESTIMATE | no | YES* |
| 15 | 2022 | Champions LF | OpTic Gaming vs DRX | Victor | Haven | 21 | 1v3 | 2: stax, Rb (died to MaKo 0:33) | chiro 130691 / vlr 130691 | youtube.com/watch?v=QwivBbafCG8&t=3130s (52:10) | ESTIMATE | yes | - |
| 16 | 2026 | Masters London UF | EDward Gaming vs Paper Rex | d4v41 | Fracture | 19 | 1v3 | 2: ZmjjKK, nobody (died to CHICHOO 1:00) | chiro 670470 / vlr 670470 | youtube.com/watch?v=-nfe8xeT-ao&t=5754s (95:54) | EXACT | yes | - |
| 17 | 2026 | Masters Santiago GF | Nongshim RedForce vs Paper Rex | Ivy | Corrode | 10 | 1v2 | 1: invy (died to Jinggg 1:46) | chiro 626544 / vlr 626544 | youtube.com/watch?v=NR1AEXusjac&t=1484s (24:44) | EXACT | yes | - |
| 18 | 2026 | Masters London GF | Paper Rex vs LEVIATÃN | Jinggg | Ascent | 17 | 1v2 | 1: kiNgg (died to Neon 1:24) | chiro 670471 / vlr 670471 | youtube.com/watch?v=yWqPVOvSJPg&t=9789s (163:09) | EXACT | yes | - |
| 19 | 2024 | Masters Madrid GF | Gen.G vs Sentinels | johnqt | Split | 18 | 1v2 | 1: Lakia (died to Meteor 1:55) | chiro 312779 / vlr 312779 | youtube.com/watch?v=jT1b923majk&t=2359s (39:19) | EXACT | yes | - |
| 20 | 2023 | Masters Tokyo GF | FNATIC vs Evil Geniuses | Leo | Bind | 19 | 1v2 | 1: C0M (died to Ethan 1:33) | chiro 220448 / vlr 220448 | youtube.com/watch?v=B10HLHpY1os&t=2842s (47:22) | ESTIMATE | no | **YES** |
| 21 | 2026 | Champions UF | Team Vitality vs LOUD | Darker | Lotus | 21 | 1v2 | 1: Chronicle (died to Jamppi 1:24) | chiro 754736 / vlr 754736 | youtube.com/watch?v=lXdvR5iMU3Y&t=2736s (45:36) | EXACT | yes | - |
| 22 | 2026 | Champions LF | Team Vitality vs 100 Thieves | vora | Summit | 20 | 1v2 | 1: Jamppi (died to Sayonara 1:17) | chiro 754743 / vlr 754743 | twitch.tv/videos/2902985578 (no YT VOD) | ESTIMATE | no | no (YT) |
| 23 | 2025 | Champions UF | FNATIC vs NRG | crashies | Ascent | 15 | 1v2 | 1: s0m (died to skuba 1:54) | chiro 542270 / vlr 542270 | youtube.com/watch?v=FOatagUO-Z0&t=2250s (37:30) | EXACT | yes | - |
| 24 | 2024 | Champions UF | EDward Gaming vs LEVIATÃN | kiNgg | Icebox | 16 | 1v2 | 1: Smoggy (died to CHICHOO 1:41) | chiro 378828 / vlr 378828 | youtube.com/watch?v=wiNYqa2fZEM&t=4641s (77:21) | ESTIMATE | yes | - |
| 25 | 2024 | Champions LF | LEVIATÃN vs Team Heretics | aspas | Abyss | 18 | 1v2 | 1: Wo0t (died to RieNs 1:10) | chiro 378836 / vlr 378836 | youtube.com/watch?v=MiCB5-CjUng&t=2212s (36:52) | ESTIMATE | yes | - |
| 26 | 2022 | Champions UF | LOUD vs OpTic Gaming | Victor | Ascent | 15 | 1v2 | 1: aspas (died to Less 1:35) | chiro 130684 / vlr 130684 | youtube.com/watch?v=NrtTkUR54uk&t=2263s (37:43) | ESTIMATE | yes | - |
| 27 | 2026 | Masters Santiago UF | Nongshim RedForce vs NRG | skuba | Abyss | 19 | 1v2 | **0 kills** (died to Francis 1:28) | chiro 626543 / vlr 626543 | youtube.com/watch?v=zSks_VrlpCE&t=5125s (85:25) | EXACT | yes | - (fails â‰¥1 kill) |
| 28 | 2026 | Masters Santiago LF | NRG vs Paper Rex | Ethan | Pearl | 15 | 1v2 | 1: d4v41 (died to something 1:53) | chiro 626550 / vlr 626550 | youtube.com/watch?v=khErde2Dhbg&t=1888s (31:28) | EXACT | yes | - |
| 29 | 2026 | Masters London LF | EDward Gaming vs LEVIATÃN | Smoggy | Pearl | 17 | 1v2 | 1: spike (died to kiNgg 1:19) | chiro 670477 / vlr 670477 | youtube.com/watch?v=n4jX567C_hw&t=4180s (69:40) | EXACT | yes | - |

`YES*` = fully evidenced but in 2021 (outside the 2022â€“2025 window).

---

## What has enough evidence to download (right now)

Exact-round (EXACT) or properly-windowed (ESTIMATE) and **not yet in `Failed_Clutches/`**:

| # | Clip | Status | Note |
|---|------|--------|------|
| 1 | Masters Reykjavik 2022 Â· Breeze R10 Â· crashies 1v5 | ESTIMATE | YouTube, 2022 |
| 8 | Champions 2023 Â· Split R15 Â· cauanzin 1v4 | ESTIMATE | YouTube, 2023 |
| 20 | Masters Tokyo 2023 Â· Bind R19 Â· Leo 1v2 | ESTIMATE | YouTube, 2023 |
| 2 | Masters Berlin 2021 Â· Split R10 Â· d3ffo 1v5 | ESTIMATE | YouTube, 2021 (outside 2022â€“25) |
| 14 | Masters Reykjavik 2021 Â· Split R24 Â· doma 1v3 | ESTIMATE | YouTube, 2021 (outside 2022â€“25) |
| 22 | Champions 2026 Â· Summit R20 Â· vora 1v2 | ESTIMATE | Twitch only â€” no YouTube VOD |

So **5 YouTube-downloadable new clips** (3 inside 2022â€“2025), taking the failed library from 23 â†’ 28.

## Honest gap

To reach **50** (27 new) with the 2022â€“2025 + regional variety you want, I need ~22 more *genuine, per-round*
failed clutches that aren't in this verified set. That data is not published by VLR or rib.gg, and chiro stores
it only in a proprietary binary corpus (no per-round clutch API). I did not invent entries to hit 30.

**Two ways to close the gap:**
1. I can do a **match-page sweep on chiro** for candidate matches (per-player `clutch_lost_N` is visible there),
   producing a larger list of *player+map+situation* candidates with `Round = UNVERIFIED` â€” accuracy of the
   clutch is supported, but you'd still need the round for an exact cut.
2. Accept that the fully-verified per-round set is ~29 and use it as the CHOKE pool (currently 23 downloaded;
   +5 ready now).

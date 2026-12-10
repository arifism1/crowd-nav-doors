![Shutter Siege trailer: the scripted defender holding the line while the crowd re-routes around slammed shutters and barricades](media/trailer.gif)

# Shutter Siege · crowd-nav-doors

[![ci](https://github.com/arifism1/crowd-nav-doors/actions/workflows/ci.yml/badge.svg)](https://github.com/arifism1/crowd-nav-doors/actions/workflows/ci.yml)

**A real-time gate-defense game about bending a crowd.** Hordes pour toward your reactor core through shuttered doorways. Slam a shutter or drop a barricade and the whole crowd re-routes live, straight into your turrets. The crowd is steered by an incrementally repaired flow field, chosen by seeded benchmarks against per-agent A*, a full-rebuild flow field and a time-sliced hybrid.

**[Play it in the browser](https://gamedev-portfolio-eight.vercel.app/play/crowd-nav-doors/)** · [study page](https://gamedev-portfolio-eight.vercel.app/studies/crowd-nav-doors/)

> **Key findings** (from [`results/summary.json`](results/summary.json): mean [95% CI] over 6 seeds, Apple M2)
> - **Worst nav frame at a shutter change:** 0.233 [0.217, 0.261] ms (B), vs 4.234 [3.921, 4.542] ms for per-agent A*. Budget 1 ms.
> - **Incremental field repair:** 22% of rebuild work. Tiles relaxed per 60 s run: B 27016 [26521, 27480] vs B0 121024 [116285, 123950]; same field as a full rebuild (property test).
> - **Avoidance (B):** 94% fewer overlaps: 46.9 [45.1, 48.6] → 2.6 [2.2, 3.0] overlapping pairs/frame; throughput 4.86 [4.80, 4.94] → 4.49 [4.41, 4.55] agents/s.

![Shutter Siege: the scripted defender holding Crossfire, with three turret types, a slammed shutter, barricades, runner trails and scorch decals](docs/screenshot.png)

## Overview

**The game.** You guard a reactor core. Each wave, enemies spawn on the far side of the map and stream toward the core through doorways in a dividing wall. You win a sector by surviving every wave; stars depend on how much core integrity is left.

**The engineering.** Every enemy is steered by a navigation strategy behind one small interface. The game ships the strategy that won the benchmarks: **B**, an incremental Dijkstra flow field, plus local avoidance. The benchmark harness, the four strategies and the measured decisions are all in this repo and still run headless (`npm run bench`).

The benchmark question, on a fixed 64×40 level with two timed shutters, seeded barricade drops and 60 respawning enemies: which way of routing the crowd stays within a **1 ms per-frame nav budget** *in the frame a door moves*, while no enemy pushes against a closed shutter for more than **2 s** and all 60 reach the arena within **20 s**?

| Approach | What it does |
|---|---|
| **A** · per-agent A* | Octile costs, binary heap, no corner cutting. Only agents whose remaining path crosses a changed tile re-plan. |
| **B0** · flow field, full rebuild | Multi-source Dijkstra from every goal tile, rebuilt from scratch on any change. |
| **B** · flow field, incremental repair | Invalidates only the tiles whose distance could have come through a newly blocked tile (including diagonals that now cut a corner), re-seeds them from valid neighbours and lets opened tiles propagate shorter routes. |
| **C** · hybrid | B's repair is time-sliced to a per-frame tile budget; agents still inside the dirty region run a short local A* to the cheapest clean tile. |

## The game

**Verbs**
- **Build turrets** that auto-fire and drop scrap on kills: **Gatling** (fast single target), **Mortar** (arcing shells, splash, minimum range) and **Tesla** (chains between nearby enemies and slows them). Each upgrades twice and sells for 70% of what you put in.
- **Drop barricades** (3 tiles). Turrets and barricades are solid, so every build re-routes the crowd. While you aim, green dashes preview the *new* routes against today's routes in white. That preview runs a "what if" flow field on a copy of the grid. A build that would seal the path completely is refused.
- **Slam shutters.** Closing a doorway costs energy and builds heat while it stays shut; overheating forces it open, and a freshly opened door needs a moment before it can slam again. The horde instantly re-routes to the open doors.
- **Scan.** Hold Shift to see the flow field and the routes the crowd will take.

**Enemies**: Runners (fast, leave trails), Grunts (tough), Swarmers (tiny, in clouds) and Brutes (big; their own flow field ignores barricades, so they walk into them and smash them).

**Sectors**: *Twin Gates* (a tutorial that teaches the Gatling, then barricades, then shutters, before Mortar and Tesla unlock), *The Gauntlet* (two walls deep), *Crossfire* (three doors) and *Endless* (generated waves that keep growing, with a local top-10 and initials, plus a **daily seed** with its own board). Sectors unlock with stars.

**Replay**: 12 local achievements (for example "Crowd Bender": re-route 40 enemies with a single barricade), stars and personal bests per sector, and Endless leaderboards.

**Feel**: drop-in barricades with a thunk, heavy shutter slams, assembling turrets with recoil, muzzle flash and casings, scrap that flies to the counter, wave intro cards, hit-stop on Brute kills, a red vignette when the core is hit, slow motion on the final kill, and adaptive music that crossfades from the title and adds layers as waves and Brutes arrive.

## Play

**[Play in the browser](https://gamedev-portfolio-eight.vercel.app/play/crowd-nav-doors/)** · [Study page with every result, the run metadata and the playable game](https://gamedev-portfolio-eight.vercel.app/studies/crowd-nav-doors/)

| Input | Action |
|---|---|
| `1` `2` `3` | Gatling · Mortar · Tesla (click to place) |
| `4` | Barricade (`R` or right-click rotates) |
| `Q` `W` `E` / click a doorway | Slam or open that shutter |
| Click a turret | Select it: `U` upgrade, `X` sell |
| `Shift` (hold) | Tactical scan: flow field and predicted routes |
| `Space` | Call the next wave early (bonus scrap) |
| `T` | 1x / 2x speed |
| `Esc` / `P` | Cancel build / pause (the game also pauses when the tab loses focus) |
| `F1` or `` ` `` | Engineering overlay: flow-field arrows, nav ms sparkline against the 1 ms budget, tiles relaxed |
| `M` | Mute |

On touch screens the first tap shows the build preview and a second tap builds; the sidebar has buttons for speed, scan and rotate. URL parameters: `?play=<sector>` jumps into a run, `?attract=1` lets the scripted defender play (trailer mode), `?unlock` unlocks every sector.

## Tech

```mermaid
flowchart LR
  subgraph sim["src/sim: engine-free, seeded, fixed dt 1/60"]
    G["Grid<br/>walls, shutters, barricades<br/>dirty-tile change events"] --> N{{"NavStrategy"}}
    N --> NA["A: per-agent A*"]
    N --> NB0["B0: field, full rebuild"]
    N --> NB["B: field, incremental repair"]
    N --> NC["C: sliced repair + local A*"]
    NA & NB0 & NB & NC --> AV["Avoidance<br/>separation + VO-lite"]
    AV --> W["World (benchmark)<br/>metrics, state hash"]
    NB --> GS["GameSim<br/>waves, turrets, scrap,<br/>shutter heat, brutes"]
    GS --> DEF["Scripted defender<br/>scatter / guard / fortify"]
  end
  GS --> R["Phaser 3 scenes<br/>SimView renderer, HUD, F1 overlay"]
  W --> BE["bench/*.ts<br/>seeds x reps to results/"]
  DEF --> BE
  BE --> S["tools/summarize.mjs<br/>summary.json, tables.md, SVG"]
  S --> SITE["portfolio site"]
```

- **`src/sim/`** has no Phaser import; the renderer only reads the sim.
  - `grid.ts`, `nav/*` (the four strategies behind `NavStrategy`), `avoidance.ts`, `world.ts` (the benchmark world).
  - `game/GameSim.ts`: the game rules, using strategy B plus avoidance; Brutes get a second B field on a grid without barricades.
  - `game/defender.ts`: a headless scripted defender with three strategies (scatter, guard, fortify) used by the difficulty benchmark, the attract mode and the title backdrop.
  - `game/routes.ts`: the "what if" re-route preview. `game/achievements.ts`: achievement rules.
- **`src/game/`**: Phaser scenes (boot with progress, title, sector select, game, pause, settings, how to play, achievements, credits, end) and `SimView`, which renders a `GameSim`.
- **Integer costs.** Octile costs are integers (10/14), so "incremental repair == full rebuild" can be asserted exactly. Vitest checks it over 40 seeds × 30 random change batches, through the sliced variant, and on the real level's shutter and barricade sequence.
- **Determinism** is proven by state hashes. B and B0 produce *identical* crowds, which shows the repair is exact end to end.
- **Other tests:** A* optimality against a Bellman-Ford oracle, shutter timing, avoidance, the hybrid's local paths, and the game rules (upgrades and selling, Brutes smashing barricades, Tesla chains and Mortar splash, the re-route preview, and every sector ending for every defender strategy).
- **Playwright:** a smoke test (title → sector select → game, input, pause; `window.__game.frame` advances; no page errors) and a QA pass (`npm run qa`): every sector played to the end screen, attract mode at 2x, blur auto-pause, viewports, a frame-rate log.
- **CI:** `tsc` + Vitest on Node 22.
- **Stack:** Phaser 3.90, Vite 8, TypeScript, Vitest 5, Playwright 1.65.

### Credits

All original work for this project:
- **Art:** procedural Canvas2D sprites, tiles and effects drawn at 2x during the loading screen. No external images.
- **Audio:** sound effects and the adaptive music are synthesized at runtime with the Web Audio API. No samples.
- **Fonts:** system font stacks.
- **Engine:** [Phaser](https://phaser.io) 3.90 (MIT).

## Experiments

- **Main matrix.** Approaches {A, B0, B, C} × avoidance {off, on}, 6 seeds each, 60 s of sim per seed (`bench/bench.ts`).
  - Seeds 1, 2, 3 are for tuning. Seeds 101, 102, 103 are held out and were only used in the final run.
  - Every decision below says whether the held-out seeds agree.
- **Timing method.**
  - *Nav ms* is `performance.now()` around exactly the nav work in a frame: `onGridChanged` + `tick` + every agent's `desiredDirection`. Avoidance is timed separately.
  - The sim is deterministic, so each seed runs 5 times and the per-frame time is the median across those repetitions. The bench asserts that all 5 end in the same state hash.
  - A warm-up seed (999) runs first and is never reported.
- **Deterministic counters** (A* nodes expanded, field tiles relaxed, re-plans, local searches) are identical on any machine. They sit next to the ms numbers.
- **Metrics per run:**
  - nav ms mean / p99 / max;
  - the **worst nav frame within ±0.5 s of a shutter change**;
  - the longest continuous time any enemy pushes into a closed shutter (touching it while heading into it);
  - time until all 60 enemies have reached the arena once;
  - doorway throughput and overlapping pairs per frame (pairs closer than one body width).
- **Hybrid knob sweep** (`bench/tuneHybrid.ts`). Varies C's tile budget per frame and its local searches per frame, on the tuning seeds only.
- **Map-size scaling** (`bench/scaling.ts`). Field update only, no agents. The level is upscaled 1x/2x/4x/8x per side and replays 24 s of shutter cycles plus seeded barricades on all 6 seeds. It measures the worst frame of B0, B and C's sliced repair.
- **Game-scale crowds** (`bench/crowdScale.ts`). The shipped nav (B + avoidance) with 60, 120 and 200 live agents on the benchmark level, 6 seeds, 5 reps per seed.
- **Difficulty curve** (`bench/difficulty.ts`). Every campaign sector played to the end by the headless scripted defender with three strategies of increasing sophistication: *scatter* (gatlings placed at random), *guard* (turrets at the doors, slams, a few barricades) and *fortify* (mixed turrets, upgrades, barricade chicanes, funnelling, early calls). 6 seeds per cell; deterministic, so no timing noise.
  - Wave tuning used seeds 1–6, never the held-out 101–103.
  - The tuning rule: every guard and fortify run must win the tutorial sector, and scatter most of them.


## Decisions

### 1. Navigation approach (avoidance on): **B · Field, incremental**
- **Options:** per-agent A* (A), flow field rebuilt on every change (B0), incrementally repaired flow field (B), sliced hybrid (C), all with avoidance on.
- **Rule:** lowest worst nav frame within ±0.5 s of a shutter change, among configs that keep every enemy under the 2 s push limit and get all 60 enemies into the arena within 20 s.
- **Tuning seeds:**
  - A 4.258 [3.675, 4.748] ms (misses a limit)
  - B0 0.335 [0.333, 0.337] ms
  - B 0.220 [0.216, 0.224] ms
  - C 0.253 [0.237, 0.270] ms
- **Held-out seeds agree.** Over all 6 seeds, A with avoidance on takes 22.75 [20.44, 26.94] s to get everyone into the arena and is within 20 s on only 1/6 seeds.
- **Why:** B is the cheapest at the moment that matters, and it meets both limits.
  - A only re-plans when a change crosses an agent's remaining path, so a door *opening* never triggers a re-plan.
  - When avoidance shoves an A agent off its path, it fights its way back to its waypoints, whereas a field gives every tile a direction.
  - These are our reading of the mechanism; they were not measured separately.
- **What a less experienced developer would get wrong:** judging A* by its average.
  - Per-agent A* looks cheap on the mean: 0.021 [0.021, 0.021] ms/frame with avoidance on.
  - Its re-plans all land in the frame a door moves: 4.234 [3.921, 4.542] ms worst frame, far over the 1 ms budget.

### 2. Flow-field update: **B · incremental repair** over B0 · full rebuild
- **Work:** B relaxes 27016 [26521, 27480] tiles per run vs 121024 [116285, 123950] for B0 (22% of the work, deterministic).
- **Worst shutter frame:** B 0.233 [0.217, 0.261] ms vs B0 0.334 [0.333, 0.335] ms.
- **Mean nav ms/frame:** B 0.009 [0.009, 0.009] ms vs B0 0.013 [0.012, 0.013] ms.
- **Held-out seeds agree.**
- **Why:** B does less work and produces exactly the same field. B0 also fits the budget at this map size, but not at 2x scale: B0 1.318 [1.314, 1.325] ms vs B 0.805 [0.777, 0.851] ms.
- **What a less experienced developer would get wrong:** two things.
  - Rebuilding the whole field on every shutter tick, which stops scaling as soon as the map grows.
  - Expecting the time saving to match the work saving. B does 22% of B0's tile work, but its worst frame is not 22% of B0's. Invalidation and re-seeding cost more per tile than a tight full Dijkstra, and the scaling table shows the same gap at every size.

### 3. Time-slice the repair (C) or repair in one frame (B): **B**. The hybrid lost at this map size.
- **Worst shutter frame (tuning seeds):** C 0.253 [0.237, 0.270] ms vs B 0.220 [0.216, 0.224] ms.
- **p99:** C 0.032 [0.032, 0.032] ms vs B 0.019 [0.018, 0.021] ms.
- **C's extra work per run:** 19 [18, 21] local A* searches and 0 [0, 0] forced flushes.
- **Max shutter push:** C 0.06 [0.04, 0.08] s vs B 0.06 [0.04, 0.08] s.
- **Held-out seeds agree.**
- **Why:** on a 64×40 map the whole incremental repair already fits in one frame. Slicing only adds local A* searches for agents caught in the dirty region.
  - The knob sweep shows how much C depended on its settings. With unlimited local searches per frame, the worst shutter frame was:
    - 1.651 [1.465, 1.897] ms at a 64-tile budget;
    - 0.944 [0.836, 1.112] ms at 256 tiles.
  - The best cell, 512 tiles and 2 searches per frame, reached 0.248 [0.237, 0.261] ms. At this size a 512-tile budget barely slices at all, so the tuning pushed C towards B.
- **What a less experienced developer would get wrong:**
  - Adding time-slicing before it pays off.
  - Letting every agent in the dirty region start its local search in the same frame, which moves the spike instead of removing it (the "unlimited" rows of the sweep).

### 4. Local avoidance for B: **on**
- **Overlapping pairs per frame:** 46.9 [45.1, 48.6] off → 2.6 [2.2, 3.0] on (94% fewer).
- **Doorway throughput:** 4.86 [4.80, 4.94] → 4.49 [4.41, 4.55] agents/s.
- **Time to arena:** 13.61 [13.42, 13.76] s → 17.14 [15.55, 18.74] s, with 6/6 seeds within 20 s with avoidance on.
- **Steering cost:** 0.019 [0.019, 0.019] ms per frame.
- **Rule:** keep avoidance if it removes at least half the overlaps and every seed still meets both limits.
- **What a less experienced developer would get wrong:**
  - Leaving avoidance off because it costs throughput. Without it, enemies visibly stack inside each other in the doorways, while the cost stays within the arena limit.
  - Choosing the nav approach and avoidance separately. Avoidance is what pushes per-agent A* over the 20 s limit.

### 5. When does time-slicing the repair pay off? Recorded choice: **slice from 4x map scale**
Field update only (no agents), worst frame per seed:

| Scale | B0 | B | C |
|---|---|---|---|
| 1x | 0.320 [0.317, 0.325] ms | 0.237 [0.202, 0.279] ms | 0.200 [0.175, 0.235] ms |
| 2x | 1.318 [1.314, 1.325] ms | 0.805 [0.777, 0.851] ms | 0.525 [0.498, 0.551] ms |
| 4x | 4.930 [4.925, 4.935] ms | 3.227 [3.115, 3.407] ms | 1.782 [1.705, 1.898] ms |
| 8x | 20.392 [20.370, 20.407] ms | 13.070 [12.644, 13.806] ms | 7.587 [7.016, 8.283] ms |

- **When B breaks the budget:** B's one-frame repair first goes over 1 ms at **4x**.
- **C goes over too:** C's first frame also passes 1 ms at **4x**. C slices the Dijkstra propagation but **not** the invalidation and re-seeding, and at 4x that phase alone overruns the budget. As implemented, slicing lowers the spike but does not rescue 4x; slicing the invalidation too would be the next step (not done).
- **With and without agents:** without agents, slicing lowers the worst field frame at every scale. With the crowd at 1x, the local A* it needs makes C lose to B (decision 3).
- **What a less experienced developer would get wrong:** assuming a sliced repair is bounded by its slice size. The unsliced setup phase grows with the dirty region.

### 6. How large a crowd fits the 1 ms nav budget? **Up to 200 agents** (the largest size measured)

| Agents | Worst frame ±0.5 s of shutter | Nav ms p99 | Avoidance ms/frame | Overlapping pairs/frame |
|---|---|---|---|---|
| 60 | 0.241 [0.218, 0.265] ms | 0.020 [0.018, 0.021] ms | 0.019 [0.019, 0.019] ms | 2.6 [2.2, 3.0] |
| 120 | 0.249 [0.230, 0.283] ms | 0.028 [0.026, 0.029] ms | 0.076 [0.076, 0.077] ms | 18.6 [17.7, 19.5] |
| 200 | 0.254 [0.241, 0.280] ms | 0.039 [0.037, 0.040] ms | 0.220 [0.218, 0.222] ms | 69.0 [66.7, 70.9] |

- **Options:** 60, 120 and 200 live agents with B + avoidance, on the benchmark level.
- **Rule:** the upper CI bound of the worst frame around shutter changes must stay within 1 ms.
- **Choice:** every size up to 200 meets it.
- **Why:** the field is shared, so its repair cost does not depend on crowd size. Each agent only looks up a direction.
- **What a less experienced developer would get wrong:** worrying about pathfinding cost when the crowd grows, and missing the parts that actually grow.
  - Nav barely moves.
  - The O(n²) avoidance pass grows from 0.019 [0.019, 0.019] ms to 0.220 [0.218, 0.222] ms per frame.
  - Avoidance also stops keeping bodies apart in the same space: overlapping pairs rise from 2.6 [2.2, 3.0] to 69.0 [66.7, 70.9] per frame.
  - A bigger crowd needs a bigger level or a spatial hash, not a faster pathfinder.

### 7. Sector order from the measured difficulty curve: **keep the shipped order** Twin Gates → The Gauntlet → Crossfire
- **Options:**
  - the shipped order;
  - the measured order, Twin Gates → Crossfire → The Gauntlet (total win rate across defender strategies, then mean core HP).
- **Numbers (6 seeds per cell, deterministic):**
  - Twin Gates: scatter 4/6 wins, core 35 [12, 57]; guard 6/6, core 100 [100, 100]; fortify 6/6, core 96 [91, 100]; pooled core 77 [60, 91].
  - The Gauntlet: scatter 1/6, core 7 [0, 22]; guard 4/6, core 36 [4, 69]; fortify 6/6, core 63 [44, 83]; pooled core 36 [19, 53].
  - Crossfire: scatter 6/6, core 55 [29, 77]; guard 4/6, core 38 [10, 69]; fortify 3/6, core 27 [4, 58]; pooled core 40 [24, 56].
- **Tie rule:** keep the shipped order when the core-HP CIs of the swapped pair overlap, both for the deciding strategy (guard, the doors-first play the tutorial teaches) and pooled over all strategies.
  - The Gauntlet vs Crossfire: guard 36 [4, 69] vs 38 [10, 69]; pooled 36 [19, 53] vs 40 [24, 56].
  - The CIs overlap, so this is a tie.
- **Why:**
  - The two later sectors cannot be told apart, so the shipped order stays.
  - The tutorial comes first and is the most forgiving: even the least sophisticated defender (scatter) wins it 4/6 times.
- **What a less experienced developer would get wrong:** ordering levels by one aggregate when the strategies disagree.
  - On Crossfire, scatter wins 6/6 but fortify only 3/6.
  - On The Gauntlet it is the reverse: scatter 1/6, fortify 6/6.
  - A single "total wins" number hides the fact that the two maps punish different play styles.
  - Scripted defenders are also not players; the next check is a human playtest.

## Results

All numbers are generated by `tools/summarize.mjs` from `results/raw/*.json`, `results/tuning/`, `results/scaling/`, `results/crowd/` and `results/difficulty/` (full copy in [`results/tables.md`](results/tables.md)).

_Generated 2026-12-10T09:26:07.784Z from 8 raw files · Apple M2 · Node v24.22.3 · git 44cfdb1._

### Nav cost and limits per run (mean [95% CI] over seeds; nav budget 1 ms, push limit 2 s, arena limit 20 s)

| Approach | Avoidance | Seeds | Nav ms/frame mean | Nav ms p99 | Nav ms max | Worst frame ±0.5 s of shutter | Max shutter push | Time to arena | Seeds within 20 s |
|---|---|---|---|---|---|---|---|---|---|
| A · A* per agent | off | 6 | 0.023 [0.023, 0.023] ms | 0.214 [0.207, 0.222] ms | 5.028 [4.851, 5.199] ms | 4.387 [4.140, 4.647] ms | 0.05 [0.04, 0.06] s | 13.67 [13.60, 13.76] s | 6/6 |
| A · A* per agent | on | 6 | 0.021 [0.021, 0.021] ms | 0.205 [0.197, 0.213] ms | 5.042 [4.874, 5.210] ms | 4.234 [3.921, 4.542] ms | 0.07 [0.05, 0.08] s | 22.75 [20.44, 26.94] s | 1/6 |
| B0 · Field, full rebuild | off | 6 | 0.013 [0.012, 0.013] ms | 0.310 [0.309, 0.311] ms | 0.326 [0.324, 0.328] ms | 0.326 [0.324, 0.328] ms | 0.05 [0.04, 0.05] s | 13.61 [13.42, 13.76] s | 6/6 |
| B0 · Field, full rebuild | on | 6 | 0.013 [0.012, 0.013] ms | 0.320 [0.319, 0.320] ms | 0.336 [0.333, 0.339] ms | 0.334 [0.333, 0.335] ms | 0.06 [0.04, 0.08] s | 17.14 [15.55, 18.74] s | 6/6 |
| B · Field, incremental | off | 6 | 0.009 [0.009, 0.009] ms | 0.019 [0.017, 0.021] ms | 0.244 [0.215, 0.277] ms | 0.244 [0.215, 0.277] ms | 0.05 [0.04, 0.05] s | 13.61 [13.42, 13.76] s | 6/6 |
| B · Field, incremental | on | 6 | 0.009 [0.009, 0.009] ms | 0.019 [0.018, 0.021] ms | 0.238 [0.217, 0.266] ms | 0.233 [0.217, 0.261] ms | 0.06 [0.04, 0.08] s | 17.14 [15.55, 18.74] s | 6/6 |
| C · Hybrid (sliced + local A*) | off | 6 | 0.010 [0.010, 0.010] ms | 0.032 [0.032, 0.032] ms | 0.252 [0.243, 0.262] ms | 0.252 [0.243, 0.262] ms | 0.04 [0.03, 0.05] s | 13.61 [13.42, 13.76] s | 6/6 |
| C · Hybrid (sliced + local A*) | on | 6 | 0.010 [0.010, 0.010] ms | 0.032 [0.032, 0.032] ms | 0.255 [0.247, 0.264] ms | 0.255 [0.247, 0.264] ms | 0.06 [0.04, 0.08] s | 15.70 [14.87, 17.27] s | 6/6 |

### Deterministic work counters per run (mean [95% CI]; identical on any machine)

| Approach | Avoidance | A* searches | Re-plans (path crossed a change) | Nodes expanded | Field tiles relaxed | Local A* searches | Forced flushes | Grid changes |
|---|---|---|---|---|---|---|---|---|
| A | off | 812 [799, 826] | 464 [451, 477] | 302703 [298106, 307099] | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] | 55 [53, 57] |
| A | on | 777 [768, 786] | 483 [476, 491] | 274652 [272627, 276163] | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] | 55 [53, 57] |
| B0 | off | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] | 121024 [116285, 123950] | 0 [0, 0] | 0 [0, 0] | 55 [53, 57] |
| B0 | on | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] | 121024 [116285, 123950] | 0 [0, 0] | 0 [0, 0] | 55 [53, 57] |
| B | off | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] | 27016 [26521, 27480] | 0 [0, 0] | 0 [0, 0] | 55 [53, 57] |
| B | on | 0 [0, 0] | 0 [0, 0] | 0 [0, 0] | 27016 [26521, 27480] | 0 [0, 0] | 0 [0, 0] | 55 [53, 57] |
| C | off | 0 [0, 0] | 0 [0, 0] | 2092 [2005, 2179] | 16776 [16371, 17139] | 20 [19, 21] | 0 [0, 0] | 55 [53, 57] |
| C | on | 0 [0, 0] | 0 [0, 0] | 2130 [1952, 2329] | 16776 [16371, 17139] | 19 [18, 21] | 0 [0, 0] | 55 [53, 57] |

### Local avoidance: benefit (overlapping pairs per frame) vs cost (doorway throughput, time to arena, steering ms)

| Approach | Overlaps off | Overlaps on | Throughput off (agents/s) | Throughput on (agents/s) | Time to arena off | Time to arena on | Avoidance ms/frame |
|---|---|---|---|---|---|---|---|
| A | 50.2 [47.6, 53.1] | 7.9 [7.4, 8.3] | 4.71 [4.64, 4.77] | 3.51 [3.43, 3.58] | 13.67 [13.60, 13.76] s | 22.75 [20.44, 26.94] s | 0.020 [0.020, 0.020] ms |
| B0 | 46.9 [45.1, 48.6] | 2.6 [2.2, 3.0] | 4.86 [4.80, 4.94] | 4.49 [4.41, 4.55] | 13.61 [13.42, 13.76] s | 17.14 [15.55, 18.74] s | 0.019 [0.019, 0.019] ms |
| B | 46.9 [45.1, 48.6] | 2.6 [2.2, 3.0] | 4.86 [4.80, 4.94] | 4.49 [4.41, 4.55] | 13.61 [13.42, 13.76] s | 17.14 [15.55, 18.74] s | 0.019 [0.019, 0.019] ms |
| C | 46.7 [45.0, 48.5] | 2.5 [2.2, 2.9] | 4.85 [4.79, 4.94] | 4.47 [4.40, 4.54] | 13.61 [13.42, 13.76] s | 15.70 [14.87, 17.27] s | 0.019 [0.019, 0.019] ms |

### Tuning seeds (1, 2, 3) vs held-out seeds (101, 102, 103)

| Approach | Avoidance | Worst shutter frame (tuning) | Worst shutter frame (held-out) | p99 (tuning) | p99 (held-out) | Time to arena (tuning) | Time to arena (held-out) |
|---|---|---|---|---|---|---|---|
| A | off | 4.414 [4.095, 4.880] ms | 4.359 [3.967, 4.661] ms | 0.220 [0.211, 0.228] ms | 0.208 [0.201, 0.218] ms | 13.62 [13.58, 13.70] s | 13.72 [13.57, 13.85] s |
| A | on | 4.258 [3.675, 4.748] ms | 4.210 [3.705, 4.480] ms | 0.209 [0.197, 0.222] ms | 0.201 [0.193, 0.211] ms | 20.92 [20.67, 21.10] s | 24.58 [19.95, 33.05] s |
| B0 | off | 0.326 [0.324, 0.330] ms | 0.326 [0.323, 0.330] ms | 0.311 [0.310, 0.312] ms | 0.309 [0.308, 0.309] ms | 13.64 [13.57, 13.75] s | 13.58 [13.18, 13.83] s |
| B0 | on | 0.335 [0.333, 0.337] ms | 0.334 [0.333, 0.334] ms | 0.319 [0.319, 0.320] ms | 0.320 [0.319, 0.320] ms | 16.34 [14.73, 19.45] s | 17.94 [14.87, 19.58] s |
| B | off | 0.245 [0.210, 0.310] ms | 0.244 [0.213, 0.293] ms | 0.021 [0.018, 0.023] ms | 0.018 [0.016, 0.020] ms | 13.64 [13.57, 13.75] s | 13.58 [13.18, 13.83] s |
| B | on | 0.220 [0.216, 0.224] ms | 0.246 [0.215, 0.302] ms | 0.021 [0.019, 0.023] ms | 0.018 [0.016, 0.020] ms | 16.34 [14.73, 19.45] s | 17.94 [14.87, 19.58] s |
| C | off | 0.254 [0.246, 0.261] ms | 0.250 [0.238, 0.272] ms | 0.032 [0.032, 0.032] ms | 0.032 [0.032, 0.032] ms | 13.64 [13.57, 13.75] s | 13.58 [13.18, 13.83] s |
| C | on | 0.253 [0.237, 0.270] ms | 0.257 [0.251, 0.266] ms | 0.032 [0.032, 0.032] ms | 0.032 [0.032, 0.032] ms | 14.92 [14.85, 15.00] s | 16.48 [14.82, 19.58] s |

### Hybrid (C) knob sweep on tuning seeds 1, 2, 3 only, avoidance on (shipped: tile budget 512, 2 local searches/frame; sweep best: 512, 2)

| Tile budget / frame | Local searches / frame | Worst shutter frame | Nav ms p99 | Local A* searches | Forced flushes | Max push |
|---|---|---|---|---|---|---|
| 64 | 2 | 0.253 [0.234, 0.270] ms | 0.086 [0.082, 0.089] ms | 150 [137, 165] | 2.7 [2.0, 4.0] | 0.06 [0.05, 0.08] s |
| 64 | 4 | 0.328 [0.310, 0.363] ms | 0.121 [0.106, 0.147] ms | 196 [186, 203] | 2.7 [2.0, 4.0] | 0.05 [0.03, 0.07] s |
| 64 | 8 | 0.517 [0.495, 0.555] ms | 0.068 [0.059, 0.074] ms | 233 [232, 236] | 2.7 [2.0, 4.0] | 0.06 [0.03, 0.08] s |
| 64 | unlimited | 1.651 [1.465, 1.897] ms | 0.021 [0.021, 0.021] ms | 289 [286, 292] | 2.7 [2.0, 4.0] | 0.07 [0.05, 0.08] s |
| 128 | 2 | 0.263 [0.255, 0.274] ms | 0.065 [0.061, 0.069] ms | 85 [79, 93] | 1.7 [1.0, 2.0] | 0.06 [0.03, 0.10] s |
| 128 | 4 | 0.350 [0.337, 0.364] ms | 0.067 [0.055, 0.082] ms | 130 [116, 150] | 1.7 [1.0, 2.0] | 0.07 [0.05, 0.10] s |
| 128 | 8 | 0.531 [0.518, 0.540] ms | 0.039 [0.030, 0.052] ms | 166 [154, 182] | 1.7 [1.0, 2.0] | 0.06 [0.05, 0.07] s |
| 128 | unlimited | 1.426 [1.267, 1.624] ms | 0.027 [0.027, 0.027] ms | 190 [179, 206] | 1.7 [1.0, 2.0] | 0.06 [0.03, 0.07] s |
| 256 | 2 | 0.260 [0.252, 0.273] ms | 0.047 [0.047, 0.048] ms | 40 [39, 43] | 0.7 [0.0, 1.0] | 0.06 [0.03, 0.08] s |
| 256 | 4 | 0.336 [0.312, 0.357] ms | 0.047 [0.047, 0.048] ms | 70 [62, 78] | 0.7 [0.0, 1.0] | 0.06 [0.03, 0.08] s |
| 256 | 8 | 0.497 [0.483, 0.513] ms | 0.044 [0.042, 0.048] ms | 98 [90, 114] | 0.7 [0.0, 1.0] | 0.05 [0.03, 0.07] s |
| 256 | unlimited | 0.944 [0.836, 1.112] ms | 0.042 [0.042, 0.043] ms | 131 [121, 147] | 0.7 [0.0, 1.0] | 0.06 [0.03, 0.10] s |
| 512 | 2 | 0.248 [0.237, 0.261] ms | 0.032 [0.032, 0.032] ms | 20 [18, 22] | 0.0 [0.0, 0.0] | 0.06 [0.03, 0.10] s |
| 512 | 4 | 0.302 [0.291, 0.321] ms | 0.032 [0.032, 0.032] ms | 36 [32, 41] | 0.0 [0.0, 0.0] | 0.06 [0.03, 0.10] s |
| 512 | 8 | 0.362 [0.326, 0.395] ms | 0.032 [0.032, 0.032] ms | 52 [43, 67] | 0.0 [0.0, 0.0] | 0.06 [0.03, 0.10] s |
| 512 | unlimited | 0.365 [0.325, 0.395] ms | 0.032 [0.032, 0.032] ms | 57 [49, 71] | 0.0 [0.0, 0.0] | 0.06 [0.03, 0.10] s |

### Field update cost vs map size (no agents; worst frame per seed, mean [95% CI] over 6 seeds; C slices 512 tiles/frame)

| Scale | Tiles | B0 full rebuild | B incremental (one frame) | C worst frame (sliced) | C frames to finish (max) | B tiles relaxed / B0 |
|---|---|---|---|---|---|---|
| 1x | 2560 | 0.320 [0.317, 0.325] ms | 0.237 [0.202, 0.279] ms | 0.200 [0.175, 0.235] ms | 2 [2, 2] | 25% |
| 2x | 10240 | 1.318 [1.314, 1.325] ms | 0.805 [0.777, 0.851] ms | 0.525 [0.498, 0.551] ms | 6 [6, 7] | 25% |
| 4x | 40960 | 4.930 [4.925, 4.935] ms | 3.227 [3.115, 3.407] ms | 1.782 [1.705, 1.898] ms | 23 [22, 24] | 25% |
| 8x | 163840 | 20.392 [20.370, 20.407] ms | 13.070 [12.644, 13.806] ms | 7.587 [7.016, 8.283] ms | 90 [87, 95] | 25% |

### Game-scale crowd sizes: B (incremental field) + avoidance, mean [95% CI] over 6 seeds, 5 reps per seed

| Agents | Nav ms/frame mean | Nav ms p99 | Worst frame ±0.5 s of shutter | Avoidance ms/frame | Overlapping pairs/frame |
|---|---|---|---|---|---|
| 60 | 0.009 [0.009, 0.009] ms | 0.020 [0.018, 0.021] ms | 0.241 [0.218, 0.265] ms | 0.019 [0.019, 0.019] ms | 2.6 [2.2, 3.0] |
| 120 | 0.017 [0.017, 0.017] ms | 0.028 [0.026, 0.029] ms | 0.249 [0.230, 0.283] ms | 0.076 [0.076, 0.077] ms | 18.6 [17.7, 19.5] |
| 200 | 0.027 [0.027, 0.027] ms | 0.039 [0.037, 0.040] ms | 0.254 [0.241, 0.280] ms | 0.220 [0.218, 0.222] ms | 69.0 [66.7, 70.9] |

### Difficulty: scripted defender with three strategies (scatter < guard < fortify), 6 seeds per cell (deterministic)

| Map | Defender | Wins | Core HP at end | Waves cleared |
|---|---|---|---|---|
| Twin Gates | scatter | 4/6 | 35 [12, 57] | 6.3 [4.7, 8.0] |
| Twin Gates | guard | 6/6 | 100 [100, 100] | 8.0 [8.0, 8.0] |
| Twin Gates | fortify | 6/6 | 96 [91, 100] | 8.0 [8.0, 8.0] |
| The Gauntlet | scatter | 1/6 | 7 [0, 22] | 3.2 [1.3, 6.2] |
| The Gauntlet | guard | 4/6 | 36 [4, 69] | 7.2 [4.2, 10.0] |
| The Gauntlet | fortify | 6/6 | 63 [44, 83] | 10.0 [10.0, 10.0] |
| Crossfire | scatter | 6/6 | 55 [29, 77] | 9.0 [9.0, 9.0] |
| Crossfire | guard | 4/6 | 38 [10, 69] | 6.8 [4.5, 9.0] |
| Crossfire | fortify | 3/6 | 27 [4, 58] | 5.5 [3.2, 7.8] |

### Charts

![Nav ms per frame (p99) vs 1 ms budget](results/nav-p99.svg)

![Worst nav frame within ±0.5 s of a shutter change](results/shutter-worst.svg)

![Longest continuous push against a closed shutter](results/shutter-push.svg)

![Time until all 60 enemies reached the arena](results/time-to-arena.svg)

![Avoidance benefit: overlapping pairs per frame](results/avoidance-overlaps.svg)

![Avoidance cost: doorway throughput](results/avoidance-throughput.svg)

![Nav ms over time for one seed](results/nav-timeline.svg)

![Worst field-update frame vs map size](results/scaling.svg)

![Nav and avoidance cost vs crowd size](results/crowd-scale.svg)

![Win rate by map and defender strategy](results/difficulty.svg)

## Reproduce

```bash
npm ci
npm run typecheck && npm test            # tsc + Vitest
npm run dev                               # play locally
npm run build && npm run smoke            # Playwright smoke test against vite preview of dist/
npm run qa                                # Playwright QA pass: every sector to the end, attract 2x, viewports, fps log

# Full benchmark. Quick output (npm run bench:quick) is for smoke checks only.
rm -f results/raw/*.json
for a in A B0 B C; do for v in off on; do
  npx tsx bench/bench.ts --approach $a --avoid $v --seeds 1,2,3,101,102,103 --duration 60 --reps 5 --out results/raw
done; done
npx tsx bench/tuneHybrid.ts               # C knob sweep, tuning seeds only
npx tsx bench/scaling.ts                  # field update cost vs map size
npx tsx bench/crowdScale.ts               # game-scale crowds: 60/120/200 agents, B + avoidance
npx tsx bench/difficulty.ts               # scripted defender x 3 strategies x every sector (deterministic)
node tools/summarize.mjs                  # results/summary.json, results/tables.md, results/*.svg
```

## Limitations

- **One machine.**
  - All timings come from a single Apple M2 (Node v24.22.3).
  - The final run was made with no other jobs on the machine. The 1/5/15-minute load averages at the start of each bench command are recorded in every raw file (`env.loadavg`).
  - Absolute ms values will differ on other hardware. The deterministic counters and the difficulty results will not.
- **Median of 5 repetitions.**
  - Per-frame ms is the median over 5 repetitions of an identical deterministic run, after an unreported warm-up seed.
  - This removes one-off OS or GC spikes, but it also hides a GC pause that hits only some repetitions.
  - "Worst frame" is the maximum of those per-frame medians.
- **Browser timer rounding.** Browsers coarsen `performance.now()`, so the in-game F1 overlay shows quantized nav ms. Every benchmark number comes from the headless Node harness, not from the overlay.
- **Scripted defenders are not humans.**
  - The difficulty curve and the sector order come from three scripted strategies, not playtests.
  - They show the maps punish different play styles (decision 7), but they cannot measure how a real first-time player does.
- **Respawn design (benchmark).**
  - Enemies that reach the arena respawn in the spawn zone, so the doors stay contested for 60 s.
  - Throughput and arrivals measure that loop. "Time to arena" is each enemy's first arrival, and it is counted at the run length if not reached.
- **Map size.**
  - The crowd experiments use one 64×40 level.
  - The scaling experiment is field-only, on an upscaled copy of the same layout. It has no agents, so C's local A* cost is not included there.
- **Hybrid (C).**
  - C slices the Dijkstra propagation but not the invalidation and re-seeding, which overrun the budget at 4x.
  - If a new change arrives mid-repair, C finishes the old repair at once (a "forced flush").
- **Per-agent A* (A).** It re-plans only when a change crosses a path, as specified, and does not exploit doors that open.
- **Avoidance.** It is an O(n²) pass. Its cost and the overlaps grow with crowd size (decision 6).
- **Steering.**
  - Agents steer towards the centre of the field's best neighbour tile, which forms single-file lanes.
  - The steering rule was chosen during development and is not benchmarked; the results apply to this rule only.
- **Fixed design parameters.**
  - Agent speed in the benchmark is a constant (`AGENT_SPEED` in `src/sim/world.ts`), picked during development and not benchmarked, so every result holds for that speed only. The 20 s arena limit is sensitive to it.
  - Committed tuning is limited to the hybrid knob sweep in `results/tuning/` (tuning seeds only).
- **Input.** No gamepad support. Keyboard and mouse, and touch, are supported.
- **Demo vs benchmark.** In-browser frame rate was checked separately, with a Playwright frame-rate log in attract mode (`npm run qa`); it is not part of the committed results.

Built with Claude Code assistance.

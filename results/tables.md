# Results

Generated 2026-12-10T09:26:07.784Z from 8 raw files · Apple M2 · Node v24.22.3 · git 44cfdb1

## Nav cost and limits per run (mean [95% CI] over seeds; nav budget 1 ms, push limit 2 s, arena limit 20 s)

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

## Deterministic work counters per run (mean [95% CI]; identical on any machine)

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

## Local avoidance: benefit (overlapping pairs per frame) vs cost (doorway throughput, time to arena, steering ms)

| Approach | Overlaps off | Overlaps on | Throughput off (agents/s) | Throughput on (agents/s) | Time to arena off | Time to arena on | Avoidance ms/frame |
|---|---|---|---|---|---|---|---|
| A | 50.2 [47.6, 53.1] | 7.9 [7.4, 8.3] | 4.71 [4.64, 4.77] | 3.51 [3.43, 3.58] | 13.67 [13.60, 13.76] s | 22.75 [20.44, 26.94] s | 0.020 [0.020, 0.020] ms |
| B0 | 46.9 [45.1, 48.6] | 2.6 [2.2, 3.0] | 4.86 [4.80, 4.94] | 4.49 [4.41, 4.55] | 13.61 [13.42, 13.76] s | 17.14 [15.55, 18.74] s | 0.019 [0.019, 0.019] ms |
| B | 46.9 [45.1, 48.6] | 2.6 [2.2, 3.0] | 4.86 [4.80, 4.94] | 4.49 [4.41, 4.55] | 13.61 [13.42, 13.76] s | 17.14 [15.55, 18.74] s | 0.019 [0.019, 0.019] ms |
| C | 46.7 [45.0, 48.5] | 2.5 [2.2, 2.9] | 4.85 [4.79, 4.94] | 4.47 [4.40, 4.54] | 13.61 [13.42, 13.76] s | 15.70 [14.87, 17.27] s | 0.019 [0.019, 0.019] ms |

## Tuning seeds (1, 2, 3) vs held-out seeds (101, 102, 103)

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

## Hybrid (C) knob sweep on tuning seeds 1, 2, 3 only, avoidance on (shipped: tile budget 512, 2 local searches/frame; sweep best: 512, 2)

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

## Field update cost vs map size (no agents; worst frame per seed, mean [95% CI] over 6 seeds; C slices 512 tiles/frame)

| Scale | Tiles | B0 full rebuild | B incremental (one frame) | C worst frame (sliced) | C frames to finish (max) | B tiles relaxed / B0 |
|---|---|---|---|---|---|---|
| 1x | 2560 | 0.320 [0.317, 0.325] ms | 0.237 [0.202, 0.279] ms | 0.200 [0.175, 0.235] ms | 2 [2, 2] | 25% |
| 2x | 10240 | 1.318 [1.314, 1.325] ms | 0.805 [0.777, 0.851] ms | 0.525 [0.498, 0.551] ms | 6 [6, 7] | 25% |
| 4x | 40960 | 4.930 [4.925, 4.935] ms | 3.227 [3.115, 3.407] ms | 1.782 [1.705, 1.898] ms | 23 [22, 24] | 25% |
| 8x | 163840 | 20.392 [20.370, 20.407] ms | 13.070 [12.644, 13.806] ms | 7.587 [7.016, 8.283] ms | 90 [87, 95] | 25% |

## Game-scale crowd sizes: B (incremental field) + avoidance, mean [95% CI] over 6 seeds, 5 reps per seed

| Agents | Nav ms/frame mean | Nav ms p99 | Worst frame ±0.5 s of shutter | Avoidance ms/frame | Overlapping pairs/frame |
|---|---|---|---|---|---|
| 60 | 0.009 [0.009, 0.009] ms | 0.020 [0.018, 0.021] ms | 0.241 [0.218, 0.265] ms | 0.019 [0.019, 0.019] ms | 2.6 [2.2, 3.0] |
| 120 | 0.017 [0.017, 0.017] ms | 0.028 [0.026, 0.029] ms | 0.249 [0.230, 0.283] ms | 0.076 [0.076, 0.077] ms | 18.6 [17.7, 19.5] |
| 200 | 0.027 [0.027, 0.027] ms | 0.039 [0.037, 0.040] ms | 0.254 [0.241, 0.280] ms | 0.220 [0.218, 0.222] ms | 69.0 [66.7, 70.9] |

## Difficulty: scripted defender with three strategies (scatter < guard < fortify), 6 seeds per cell (deterministic)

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

## Decisions

- **Navigation approach (avoidance on):** B · Field, incremental. Lowest worst nav frame within ±0.5 s of a shutter change among configs that keep every enemy under the 2 s push limit and reach the arena within 20 s, on tuning seeds: A 4.258 [3.675, 4.748] ms (misses a limit); B0 0.335 [0.333, 0.337] ms; B 0.220 [0.216, 0.224] ms; C 0.253 [0.237, 0.270] ms. Held-out seeds agree.
- **Flow-field update: incremental repair (B) vs full rebuild (B0):** B · Field, incremental. B relaxes 27016 [26521, 27480] tiles per run vs 121024 [116285, 123950] for B0 (22% of the work, deterministic). Worst shutter frame: B 0.233 [0.217, 0.261] ms vs B0 0.334 [0.333, 0.335] ms; mean nav ms/frame B 0.009 [0.009, 0.009] ms vs B0 0.013 [0.012, 0.013] ms. Held-out seeds agree.
- **Time-slice the repair with local A* in the dirty region (C) or repair in one frame (B):** B · Field, incremental. Worst shutter frame (tuning seeds): C 0.253 [0.237, 0.270] ms vs B 0.220 [0.216, 0.224] ms; p99 C 0.032 [0.032, 0.032] ms vs B 0.019 [0.018, 0.021] ms. C ran 19 [18, 21] local A* searches and 0 [0, 0] forced flushes per run; max shutter push C 0.06 [0.04, 0.08] s vs B 0.06 [0.04, 0.08] s. Held-out seeds agree.
- **Local avoidance for B:** on. Overlapping pairs per frame 46.9 [45.1, 48.6] off → 2.6 [2.2, 3.0] on (94% fewer). Doorway throughput 4.86 [4.80, 4.94] → 4.49 [4.41, 4.55] agents/s; time to arena 13.61 [13.42, 13.76] s → 17.14 [15.55, 18.74] s (6/6 seeds within 20 s with avoidance on); steering cost 0.019 [0.019, 0.019] ms per frame. Rule: keep avoidance if it removes at least half the overlaps and every seed still meets both limits.
- **When does time-slicing the repair pay off?:** slice from 4x map scale. 1x: B0 0.320 [0.317, 0.325] ms, B 0.237 [0.202, 0.279] ms, C 0.200 [0.175, 0.235] ms; 2x: B0 1.318 [1.314, 1.325] ms, B 0.805 [0.777, 0.851] ms, C 0.525 [0.498, 0.551] ms; 4x: B0 4.930 [4.925, 4.935] ms, B 3.227 [3.115, 3.407] ms, C 1.782 [1.705, 1.898] ms; 8x: B0 20.392 [20.370, 20.407] ms, B 13.070 [12.644, 13.806] ms, C 7.587 [7.016, 8.283] ms. First scale where B's one-frame repair exceeds 1 ms: 4x; where even C's first frame (unsliced invalidation + one slice) exceeds it: 4x.
- **How large a crowd fits the 1 ms nav budget?:** up to 200 agents (every measured size up to it stays within budget). 60 agents: worst shutter frame 0.241 [0.218, 0.265] ms, p99 0.020 [0.018, 0.021] ms, avoidance 0.019 [0.019, 0.019] ms; 120 agents: worst shutter frame 0.249 [0.230, 0.283] ms, p99 0.028 [0.026, 0.029] ms, avoidance 0.076 [0.076, 0.077] ms; 200 agents: worst shutter frame 0.254 [0.241, 0.280] ms, p99 0.039 [0.037, 0.040] ms, avoidance 0.220 [0.218, 0.222] ms. Rule: the upper CI bound of the worst frame around shutter changes must stay within 1 ms.
- **Map order from the measured difficulty curve:** keep the shipped order Twin Gates → The Gauntlet → Crossfire (the measured order Twin Gates → Crossfire → The Gauntlet differs only by a tie). Twin Gates: scatter 4/6 wins, core 35 [12, 57], guard 6/6 wins, core 100 [100, 100], fortify 6/6 wins, core 96 [91, 100]; pooled core 77 [60, 91]. The Gauntlet: scatter 1/6 wins, core 7 [0, 22], guard 4/6 wins, core 36 [4, 69], fortify 6/6 wins, core 63 [44, 83]; pooled core 36 [19, 53]. Crossfire: scatter 6/6 wins, core 55 [29, 77], guard 4/6 wins, core 38 [10, 69], fortify 3/6 wins, core 27 [4, 58]; pooled core 40 [24, 56]. Measured order: total win rate across strategies, then mean core HP. The Gauntlet vs Crossfire: guard core 36 [4, 69] vs 38 [10, 69], pooled 36 [19, 53] vs 40 [24, 56]: CIs overlap, so a tie. Tie rule: keep the shipped order when the core-HP CIs overlap for the deciding strategy (guard, the doors-first play the tutorial teaches) and pooled over all strategies. The first sector, Twin Gates, is won by the least sophisticated defender (scatter) 4/6 times.

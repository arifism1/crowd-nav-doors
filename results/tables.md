# Results

Generated 2026-12-10T06:53:28.818Z from 8 raw files · Apple M2 · Node v24.22.3 · git 8a58d14

## Nav cost and limits per run (mean [95% CI] over seeds; nav budget 1 ms, push limit 2 s, arena limit 20 s)

| Approach | Avoidance | Seeds | Nav ms/frame mean | Nav ms p99 | Nav ms max | Worst frame ±0.5 s of shutter | Max shutter push | Time to arena | Seeds within 20 s |
|---|---|---|---|---|---|---|---|---|---|
| A · A* per agent | off | 6 | 0.023 [0.022, 0.023] ms | 0.213 [0.205, 0.221] ms | 4.934 [4.786, 5.092] ms | 4.337 [4.093, 4.597] ms | 0.05 [0.04, 0.06] s | 13.67 [13.60, 13.76] s | 6/6 |
| A · A* per agent | on | 6 | 0.021 [0.021, 0.021] ms | 0.204 [0.197, 0.213] ms | 5.028 [4.851, 5.205] ms | 4.220 [3.906, 4.526] ms | 0.07 [0.05, 0.08] s | 22.75 [20.44, 26.94] s | 1/6 |
| B0 · Field, full rebuild | off | 6 | 0.012 [0.012, 0.012] ms | 0.278 [0.278, 0.279] ms | 0.296 [0.293, 0.300] ms | 0.296 [0.293, 0.300] ms | 0.05 [0.04, 0.05] s | 13.61 [13.42, 13.76] s | 6/6 |
| B0 · Field, full rebuild | on | 6 | 0.012 [0.012, 0.012] ms | 0.289 [0.289, 0.289] ms | 0.305 [0.304, 0.307] ms | 0.305 [0.303, 0.307] ms | 0.06 [0.04, 0.08] s | 17.14 [15.55, 18.74] s | 6/6 |
| B · Field, incremental | off | 6 | 0.009 [0.009, 0.009] ms | 0.019 [0.018, 0.021] ms | 0.235 [0.209, 0.262] ms | 0.235 [0.209, 0.262] ms | 0.05 [0.04, 0.05] s | 13.61 [13.42, 13.76] s | 6/6 |
| B · Field, incremental | on | 6 | 0.009 [0.009, 0.009] ms | 0.020 [0.018, 0.022] ms | 0.233 [0.214, 0.258] ms | 0.228 [0.214, 0.253] ms | 0.06 [0.04, 0.08] s | 17.14 [15.55, 18.74] s | 6/6 |
| C · Hybrid (sliced + local A*) | off | 6 | 0.009 [0.009, 0.009] ms | 0.032 [0.031, 0.032] ms | 0.247 [0.239, 0.255] ms | 0.247 [0.239, 0.255] ms | 0.04 [0.03, 0.05] s | 13.61 [13.42, 13.76] s | 6/6 |
| C · Hybrid (sliced + local A*) | on | 6 | 0.009 [0.009, 0.009] ms | 0.031 [0.031, 0.032] ms | 0.256 [0.240, 0.280] ms | 0.256 [0.240, 0.280] ms | 0.06 [0.04, 0.08] s | 15.70 [14.87, 17.27] s | 6/6 |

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
| A | 50.2 [47.6, 53.1] | 7.9 [7.4, 8.3] | 4.71 [4.64, 4.77] | 3.51 [3.43, 3.58] | 13.67 [13.60, 13.76] s | 22.75 [20.44, 26.94] s | 0.022 [0.021, 0.022] ms |
| B0 | 46.9 [45.1, 48.6] | 2.6 [2.2, 3.0] | 4.86 [4.80, 4.94] | 4.49 [4.41, 4.55] | 13.61 [13.42, 13.76] s | 17.14 [15.55, 18.74] s | 0.019 [0.019, 0.020] ms |
| B | 46.9 [45.1, 48.6] | 2.6 [2.2, 3.0] | 4.86 [4.80, 4.94] | 4.49 [4.41, 4.55] | 13.61 [13.42, 13.76] s | 17.14 [15.55, 18.74] s | 0.019 [0.019, 0.019] ms |
| C | 46.7 [45.0, 48.5] | 2.5 [2.2, 2.9] | 4.85 [4.79, 4.94] | 4.47 [4.40, 4.54] | 13.61 [13.42, 13.76] s | 15.70 [14.87, 17.27] s | 0.021 [0.020, 0.021] ms |

## Tuning seeds (1, 2, 3) vs held-out seeds (101, 102, 103)

| Approach | Avoidance | Worst shutter frame (tuning) | Worst shutter frame (held-out) | p99 (tuning) | p99 (held-out) | Time to arena (tuning) | Time to arena (held-out) |
|---|---|---|---|---|---|---|---|
| A | off | 4.356 [4.051, 4.820] ms | 4.319 [3.932, 4.631] ms | 0.219 [0.209, 0.229] ms | 0.206 [0.200, 0.217] ms | 13.62 [13.58, 13.70] s | 13.72 [13.57, 13.85] s |
| A | on | 4.245 [3.659, 4.742] ms | 4.195 [3.712, 4.462] ms | 0.209 [0.196, 0.223] ms | 0.200 [0.192, 0.210] ms | 20.92 [20.67, 21.10] s | 24.58 [19.95, 33.05] s |
| B0 | off | 0.295 [0.292, 0.298] ms | 0.297 [0.291, 0.304] ms | 0.278 [0.278, 0.278] ms | 0.279 [0.277, 0.281] ms | 13.64 [13.57, 13.75] s | 13.58 [13.18, 13.83] s |
| B0 | on | 0.306 [0.304, 0.310] ms | 0.304 [0.302, 0.305] ms | 0.289 [0.289, 0.289] ms | 0.289 [0.288, 0.289] ms | 16.34 [14.73, 19.45] s | 17.94 [14.87, 19.58] s |
| B | off | 0.235 [0.209, 0.282] ms | 0.236 [0.208, 0.289] ms | 0.021 [0.019, 0.023] ms | 0.018 [0.016, 0.020] ms | 13.64 [13.57, 13.75] s | 13.58 [13.18, 13.83] s |
| B | on | 0.218 [0.214, 0.221] ms | 0.238 [0.211, 0.289] ms | 0.021 [0.020, 0.023] ms | 0.018 [0.016, 0.021] ms | 16.34 [14.73, 19.45] s | 17.94 [14.87, 19.58] s |
| C | off | 0.250 [0.242, 0.256] ms | 0.244 [0.234, 0.260] ms | 0.032 [0.031, 0.032] ms | 0.032 [0.031, 0.032] ms | 13.64 [13.57, 13.75] s | 13.58 [13.18, 13.83] s |
| C | on | 0.265 [0.236, 0.313] ms | 0.247 [0.240, 0.261] ms | 0.032 [0.031, 0.032] ms | 0.031 [0.031, 0.031] ms | 14.92 [14.85, 15.00] s | 16.48 [14.82, 19.58] s |

## Hybrid (C) knob sweep on tuning seeds 1, 2, 3 only, avoidance on (shipped: tile budget 512, 2 local searches/frame; sweep best: 512, 2)

| Tile budget / frame | Local searches / frame | Worst shutter frame | Nav ms p99 | Local A* searches | Forced flushes | Max push |
|---|---|---|---|---|---|---|
| 64 | 2 | 0.250 [0.230, 0.268] ms | 0.085 [0.079, 0.090] ms | 150 [137, 165] | 2.7 [2.0, 4.0] | 0.06 [0.05, 0.08] s |
| 64 | 4 | 0.326 [0.311, 0.355] ms | 0.121 [0.108, 0.146] ms | 196 [186, 203] | 2.7 [2.0, 4.0] | 0.05 [0.03, 0.07] s |
| 64 | 8 | 0.518 [0.493, 0.563] ms | 0.068 [0.059, 0.075] ms | 233 [232, 236] | 2.7 [2.0, 4.0] | 0.06 [0.03, 0.08] s |
| 64 | unlimited | 1.663 [1.481, 1.904] ms | 0.020 [0.020, 0.020] ms | 289 [286, 292] | 2.7 [2.0, 4.0] | 0.07 [0.05, 0.08] s |
| 128 | 2 | 0.263 [0.253, 0.277] ms | 0.065 [0.062, 0.068] ms | 85 [79, 93] | 1.7 [1.0, 2.0] | 0.06 [0.03, 0.10] s |
| 128 | 4 | 0.351 [0.337, 0.363] ms | 0.067 [0.055, 0.082] ms | 130 [116, 150] | 1.7 [1.0, 2.0] | 0.07 [0.05, 0.10] s |
| 128 | 8 | 0.540 [0.516, 0.553] ms | 0.039 [0.030, 0.052] ms | 166 [154, 182] | 1.7 [1.0, 2.0] | 0.06 [0.05, 0.07] s |
| 128 | unlimited | 1.452 [1.287, 1.654] ms | 0.026 [0.026, 0.027] ms | 190 [179, 206] | 1.7 [1.0, 2.0] | 0.06 [0.03, 0.07] s |
| 256 | 2 | 0.261 [0.248, 0.272] ms | 0.047 [0.047, 0.048] ms | 40 [39, 43] | 0.7 [0.0, 1.0] | 0.06 [0.03, 0.08] s |
| 256 | 4 | 0.339 [0.310, 0.356] ms | 0.047 [0.047, 0.048] ms | 70 [62, 78] | 0.7 [0.0, 1.0] | 0.06 [0.03, 0.08] s |
| 256 | 8 | 0.493 [0.482, 0.508] ms | 0.044 [0.042, 0.048] ms | 98 [90, 114] | 0.7 [0.0, 1.0] | 0.05 [0.03, 0.07] s |
| 256 | unlimited | 0.954 [0.847, 1.123] ms | 0.042 [0.042, 0.042] ms | 131 [121, 147] | 0.7 [0.0, 1.0] | 0.06 [0.03, 0.10] s |
| 512 | 2 | 0.245 [0.230, 0.259] ms | 0.031 [0.031, 0.031] ms | 20 [18, 22] | 0.0 [0.0, 0.0] | 0.06 [0.03, 0.10] s |
| 512 | 4 | 0.296 [0.289, 0.308] ms | 0.031 [0.031, 0.032] ms | 36 [32, 41] | 0.0 [0.0, 0.0] | 0.06 [0.03, 0.10] s |
| 512 | 8 | 0.362 [0.329, 0.396] ms | 0.031 [0.031, 0.032] ms | 52 [43, 67] | 0.0 [0.0, 0.0] | 0.06 [0.03, 0.10] s |
| 512 | unlimited | 0.367 [0.329, 0.396] ms | 0.031 [0.031, 0.031] ms | 57 [49, 71] | 0.0 [0.0, 0.0] | 0.06 [0.03, 0.10] s |

## Field update cost vs map size (no agents; worst frame per seed, mean [95% CI] over 6 seeds; C slices 512 tiles/frame)

| Scale | Tiles | B0 full rebuild | B incremental (one frame) | C worst frame (sliced) | C frames to finish (max) | B tiles relaxed / B0 |
|---|---|---|---|---|---|---|
| 1x | 2560 | 0.284 [0.282, 0.285] ms | 0.257 [0.201, 0.341] ms | 0.198 [0.175, 0.230] ms | 2 [2, 2] | 25% |
| 2x | 10240 | 1.178 [1.175, 1.181] ms | 0.796 [0.770, 0.843] ms | 0.549 [0.520, 0.569] ms | 6 [6, 7] | 25% |
| 4x | 40960 | 4.924 [4.916, 4.930] ms | 3.199 [3.079, 3.413] ms | 1.760 [1.696, 1.842] ms | 23 [22, 24] | 25% |
| 8x | 163840 | 21.308 [20.315, 23.266] ms | 13.392 [12.549, 14.906] ms | 7.836 [7.087, 8.927] ms | 90 [87, 95] | 25% |

## Decisions

- **Navigation approach (avoidance on):** B · Field, incremental. Lowest worst nav frame within ±0.5 s of a shutter change among configs that keep every enemy under the 2 s push limit and reach the arena within 20 s, on tuning seeds: A 4.245 [3.659, 4.742] ms (misses a limit); B0 0.306 [0.304, 0.310] ms; B 0.218 [0.214, 0.221] ms; C 0.265 [0.236, 0.313] ms. Held-out seeds agree.
- **Flow-field update: incremental repair (B) vs full rebuild (B0):** B · Field, incremental. B relaxes 27016 [26521, 27480] tiles per run vs 121024 [116285, 123950] for B0 (22% of the work, deterministic). Worst shutter frame: B 0.228 [0.214, 0.253] ms vs B0 0.305 [0.303, 0.307] ms; mean nav ms/frame B 0.009 [0.009, 0.009] ms vs B0 0.012 [0.012, 0.012] ms. Held-out seeds agree.
- **Time-slice the repair with local A* in the dirty region (C) or repair in one frame (B):** B · Field, incremental. Worst shutter frame (tuning seeds): C 0.265 [0.236, 0.313] ms vs B 0.218 [0.214, 0.221] ms; p99 C 0.031 [0.031, 0.032] ms vs B 0.020 [0.018, 0.022] ms. C ran 19 [18, 21] local A* searches and 0 [0, 0] forced flushes per run; max shutter push C 0.06 [0.04, 0.08] s vs B 0.06 [0.04, 0.08] s. Held-out seeds agree.
- **Local avoidance for B:** on. Overlapping pairs per frame 46.9 [45.1, 48.6] off → 2.6 [2.2, 3.0] on (94% fewer). Doorway throughput 4.86 [4.80, 4.94] → 4.49 [4.41, 4.55] agents/s; time to arena 13.61 [13.42, 13.76] s → 17.14 [15.55, 18.74] s (6/6 seeds within 20 s with avoidance on); steering cost 0.019 [0.019, 0.019] ms per frame. Rule: keep avoidance if it removes at least half the overlaps and every seed still meets both limits.
- **When does time-slicing the repair pay off?:** slice from 4x map scale. 1x: B0 0.284 [0.282, 0.285] ms, B 0.257 [0.201, 0.341] ms, C 0.198 [0.175, 0.230] ms; 2x: B0 1.178 [1.175, 1.181] ms, B 0.796 [0.770, 0.843] ms, C 0.549 [0.520, 0.569] ms; 4x: B0 4.924 [4.916, 4.930] ms, B 3.199 [3.079, 3.413] ms, C 1.760 [1.696, 1.842] ms; 8x: B0 21.308 [20.315, 23.266] ms, B 13.392 [12.549, 14.906] ms, C 7.836 [7.087, 8.927] ms. First scale where B's one-frame repair exceeds 1 ms: 4x; where even C's first frame (unsliced invalidation + one slice) exceeds it: 4x.

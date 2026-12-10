// Reads results/raw/*.json (written by bench/bench.ts) and writes results/summary.json,
// results/tables.md and results/*.svg. Every number in the output comes from the raw files.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fmtCI, mdTable, summarize as stat } from './stats.mjs';
import { barChart, groupedBars, lineChart, PALETTE } from './svgchart.mjs';

const RAW = 'results/raw';
const OUT = 'results';
const NAV_BUDGET_MS = 1;
const PUSH_LIMIT_S = 2;
const ARENA_LIMIT_S = 20;
const APPROACHES = ['A', 'B0', 'B', 'C'];
const NAME = { A: 'A* per agent', B0: 'Field, full rebuild', B: 'Field, incremental', C: 'Hybrid (sliced + local A*)' };
const COLOR = { A: PALETTE[1], B0: PALETTE[4], B: PALETTE[0], C: PALETTE[2] };

const files = readdirSync(RAW).filter((f) => f.endsWith('.json')).sort();
if (!files.length) {
  console.error(`no raw results in ${RAW}`);
  process.exit(1);
}
const docs = files.map((f) => JSON.parse(readFileSync(path.join(RAW, f), 'utf8')));
const anyQuick = docs.some((d) => d.quick);
const seedSets = docs[0].seedSets ?? { tuning: [1, 2, 3], heldOut: [101, 102, 103] };
const cfg = new Map(docs.map((d) => [`${d.approach}-${d.avoidance ? 'on' : 'off'}`, d]));
const get = (a, on) => cfg.get(`${a}-${on ? 'on' : 'off'}`);
const configs = APPROACHES.flatMap((a) => [false, true].map((on) => ({ a, on, doc: get(a, on) }))).filter((c) => c.doc);

const runsOf = (doc, seeds) => (seeds ? doc.runs.filter((r) => seeds.includes(r.seed)) : doc.runs);
/** Time to arena with "not reached" censored at the run length. */
const tta = (r) => (r.timeToArenaS === null ? r.durationS : r.timeToArenaS);
const S = (doc, fn, seeds) => stat(runsOf(doc, seeds).map(fn));
const m = (key) => (r) => r[key];

const ms = (s) => `${fmtCI(s, 3)} ms`;
const sec = (s) => `${fmtCI(s, 2)} s`;
const int = (s) => fmtCI(s, 0);
const pct = (x) => `${(x * 100).toFixed(0)}%`;
const label = (a, on) => `${a} · avoid ${on ? 'on' : 'off'}`;
const nSeeds = (doc) => doc.runs.length;
const reachedAll = (doc, seeds) => runsOf(doc, seeds).filter((r) => r.timeToArenaS !== null && r.timeToArenaS <= ARENA_LIMIT_S).length;
const feasible = (doc, seeds) => {
  const rs = runsOf(doc, seeds);
  return rs.length > 0 && rs.every((r) => r.maxPushS <= PUSH_LIMIT_S && r.timeToArenaS !== null && r.timeToArenaS <= ARENA_LIMIT_S);
};

// ---------------- tables ----------------
const tables = [];
tables.push({
  title: `Nav cost and limits per run (mean [95% CI] over seeds; nav budget ${NAV_BUDGET_MS} ms, push limit ${PUSH_LIMIT_S} s, arena limit ${ARENA_LIMIT_S} s)`,
  columns: ['Approach', 'Avoidance', 'Seeds', 'Nav ms/frame mean', 'Nav ms p99', 'Nav ms max', 'Worst frame ±0.5 s of shutter', 'Max shutter push', 'Time to arena', 'Seeds within 20 s'],
  rows: configs.map(({ a, on, doc }) => [
    `${a} · ${NAME[a]}`,
    on ? 'on' : 'off',
    String(nSeeds(doc)),
    ms(S(doc, m('navMsMean'))),
    ms(S(doc, m('navMsP99'))),
    ms(S(doc, m('navMsMax'))),
    ms(S(doc, m('shutterWorstMs'))),
    sec(S(doc, m('maxPushS'))),
    sec(S(doc, tta)),
    `${reachedAll(doc)}/${nSeeds(doc)}`,
  ]),
});
tables.push({
  title: 'Deterministic work counters per run (mean [95% CI]; identical on any machine)',
  columns: ['Approach', 'Avoidance', 'A* searches', 'Re-plans (path crossed a change)', 'Nodes expanded', 'Field tiles relaxed', 'Local A* searches', 'Forced flushes', 'Grid changes'],
  rows: configs.map(({ a, on, doc }) => [
    a,
    on ? 'on' : 'off',
    int(S(doc, m('plans'))),
    int(S(doc, m('replans'))),
    int(S(doc, m('nodesExpanded'))),
    int(S(doc, m('tilesRelaxed'))),
    int(S(doc, m('localSearches'))),
    int(S(doc, m('forcedFlushes'))),
    int(S(doc, m('gridChanges'))),
  ]),
});
const avoidRows = APPROACHES.filter((a) => get(a, false) && get(a, true)).map((a) => {
  const off = get(a, false), on = get(a, true);
  return [
    a,
    fmtCI(S(off, m('overlapPairsMean')), 1),
    fmtCI(S(on, m('overlapPairsMean')), 1),
    fmtCI(S(off, m('throughputPerS')), 2),
    fmtCI(S(on, m('throughputPerS')), 2),
    sec(S(off, tta)),
    sec(S(on, tta)),
    ms(S(on, m('avoidMsMean'))),
  ];
});
if (avoidRows.length) {
  tables.push({
    title: 'Local avoidance: benefit (overlapping pairs per frame) vs cost (doorway throughput, time to arena, steering ms)',
    columns: ['Approach', 'Overlaps off', 'Overlaps on', 'Throughput off (agents/s)', 'Throughput on (agents/s)', 'Time to arena off', 'Time to arena on', 'Avoidance ms/frame'],
    rows: avoidRows,
  });
}
const splitRows = configs
  .filter(({ doc }) => runsOf(doc, seedSets.tuning).length && runsOf(doc, seedSets.heldOut).length)
  .map(({ a, on, doc }) => [
    a,
    on ? 'on' : 'off',
    ms(S(doc, m('shutterWorstMs'), seedSets.tuning)),
    ms(S(doc, m('shutterWorstMs'), seedSets.heldOut)),
    ms(S(doc, m('navMsP99'), seedSets.tuning)),
    ms(S(doc, m('navMsP99'), seedSets.heldOut)),
    sec(S(doc, tta, seedSets.tuning)),
    sec(S(doc, tta, seedSets.heldOut)),
  ]);
if (splitRows.length) {
  tables.push({
    title: `Tuning seeds (${seedSets.tuning.join(', ')}) vs held-out seeds (${seedSets.heldOut.join(', ')})`,
    columns: ['Approach', 'Avoidance', 'Worst shutter frame (tuning)', 'Worst shutter frame (held-out)', 'p99 (tuning)', 'p99 (held-out)', 'Time to arena (tuning)', 'Time to arena (held-out)'],
    rows: splitRows,
  });
}

// Hybrid knob sweep (tuning seeds only), if present.
const SWEEP = 'results/tuning/hybrid-sweep.json';
let sweep = null;
try {
  sweep = JSON.parse(readFileSync(SWEEP, 'utf8'));
} catch {
  /* optional */
}
if (sweep) {
  const cellStat = (c, k) => stat(c.runs.map((r) => r[k]));
  const ranked = [...sweep.cells].sort((x, y) => cellStat(x, 'shutterWorstMs').mean - cellStat(y, 'shutterWorstMs').mean);
  const best = ranked[0];
  tables.push({
    title: `${sweep.quick ? '[QUICK] ' : ''}Hybrid (C) knob sweep on tuning seeds ${sweep.seeds.join(', ')} only, avoidance on (shipped: tile budget ${sweep.shipped.tileBudget}, ${sweep.shipped.searchesPerFrame} local searches/frame; sweep best: ${best.tileBudget}, ${best.searchesPerFrame})`,
    columns: ['Tile budget / frame', 'Local searches / frame', 'Worst shutter frame', 'Nav ms p99', 'Local A* searches', 'Forced flushes', 'Max push'],
    rows: sweep.cells.map((c) => [
      String(c.tileBudget),
      c.searchesPerFrame >= 1000 ? 'unlimited' : String(c.searchesPerFrame),
      ms(cellStat(c, 'shutterWorstMs')),
      ms(cellStat(c, 'navMsP99')),
      int(cellStat(c, 'localSearches')),
      fmtCI(cellStat(c, 'forcedFlushes'), 1),
      sec(cellStat(c, 'maxPushS')),
    ]),
  });
}

// ---------------- decisions ----------------
const decisions = [];
const headline = [];
const hasSplit = splitRows.length > 0;
const pickSeeds = hasSplit ? seedSets.tuning : undefined;

function choose(cands, seeds) {
  const scored = cands.map(({ a, doc }) => ({ a, doc, feas: feasible(doc, seeds), worst: S(doc, m('shutterWorstMs'), seeds).mean }));
  const pool = scored.some((c) => c.feas) ? scored.filter((c) => c.feas) : scored;
  pool.sort((x, y) => x.worst - y.worst);
  return { winner: pool[0], scored };
}

// 1. Navigation approach (shipping config: avoidance on when available).
const shipOn = APPROACHES.some((a) => get(a, true));
const navCands = APPROACHES.filter((a) => get(a, shipOn)).map((a) => ({ a, doc: get(a, shipOn) }));
let chosen = null;
if (navCands.length >= 2) {
  const { winner, scored } = choose(navCands, pickSeeds);
  chosen = winner.a;
  const held = hasSplit ? choose(navCands, seedSets.heldOut).winner.a : null;
  const parts = scored.map(
    ({ a, doc, feas }) => `${a} ${ms(S(doc, m('shutterWorstMs'), pickSeeds))}${feas ? '' : ' (misses a limit)'}`,
  );
  decisions.push({
    title: `Navigation approach (avoidance ${shipOn ? 'on' : 'off'})`,
    choice: `${chosen} · ${NAME[chosen]}`,
    evidence:
      `Lowest worst nav frame within ±0.5 s of a shutter change among configs that keep every enemy under the ${PUSH_LIMIT_S} s push limit and reach the arena within ${ARENA_LIMIT_S} s, on ${hasSplit ? 'tuning' : 'available'} seeds: ${parts.join('; ')}. ` +
      (hasSplit ? `Held-out seeds ${held === chosen ? 'agree' : `disagree (held-out pick: ${held})`}.` : 'Held-out comparison pending.'),
  });
} else {
  decisions.push({ title: 'Navigation approach', choice: 'pending', evidence: 'pending: needs at least two approaches in results/raw' });
}

// 2. Incremental repair vs full rebuild.
const on2 = get('B', shipOn) && get('B0', shipOn) ? shipOn : !shipOn;
if (get('B', on2) && get('B0', on2)) {
  const b = get('B', on2), b0 = get('B0', on2);
  const tb = S(b, m('tilesRelaxed')), tb0 = S(b0, m('tilesRelaxed'));
  const wb = S(b, m('shutterWorstMs')), wb0 = S(b0, m('shutterWorstMs'));
  const choice = wb.mean <= wb0.mean ? 'B' : 'B0';
  const heldB = hasSplit ? S(b, m('shutterWorstMs'), seedSets.heldOut).mean <= S(b0, m('shutterWorstMs'), seedSets.heldOut).mean : null;
  decisions.push({
    title: 'Flow-field update: incremental repair (B) vs full rebuild (B0)',
    choice: `${choice} · ${NAME[choice]}`,
    evidence:
      `B relaxes ${int(tb)} tiles per run vs ${int(tb0)} for B0 (${pct(tb.mean / tb0.mean)} of the work, deterministic). ` +
      `Worst shutter frame: B ${ms(wb)} vs B0 ${ms(wb0)}; mean nav ms/frame B ${ms(S(b, m('navMsMean')))} vs B0 ${ms(S(b0, m('navMsMean')))}. ` +
      (heldB === null ? '' : `Held-out seeds ${(heldB ? 'B' : 'B0') === choice ? 'agree' : 'disagree'}.`),
  });
  headline.push({
    label: 'Incremental field repair',
    value: `${pct(tb.mean / tb0.mean)} of rebuild work`,
    detail: `tiles relaxed per ${b.durationS} s run: B ${int(tb)} vs B0 ${int(tb0)}; same field as a full rebuild (property test)`,
  });
}

// 3. Time-slicing (C vs B).
const on3 = get('C', shipOn) && get('B', shipOn) ? shipOn : !shipOn;
if (get('C', on3) && get('B', on3)) {
  const c = get('C', on3), b = get('B', on3);
  const wc = S(c, m('shutterWorstMs'), pickSeeds), wb = S(b, m('shutterWorstMs'), pickSeeds);
  const choice = wc.mean < wb.mean ? 'C' : 'B';
  const heldC = hasSplit ? S(c, m('shutterWorstMs'), seedSets.heldOut).mean < S(b, m('shutterWorstMs'), seedSets.heldOut).mean : null;
  decisions.push({
    title: 'Time-slice the repair with local A* in the dirty region (C) or repair in one frame (B)',
    choice: `${choice} · ${NAME[choice]}`,
    evidence:
      `Worst shutter frame${hasSplit ? ' (tuning seeds)' : ''}: C ${ms(wc)} vs B ${ms(wb)}; p99 C ${ms(S(c, m('navMsP99')))} vs B ${ms(S(b, m('navMsP99')))}. ` +
      `C ran ${int(S(c, m('localSearches')))} local A* searches and ${int(S(c, m('forcedFlushes')))} forced flushes per run; max shutter push C ${sec(S(c, m('maxPushS')))} vs B ${sec(S(b, m('maxPushS')))}. ` +
      (heldC === null ? '' : `Held-out seeds ${(heldC ? 'C' : 'B') === choice ? 'agree' : 'disagree'}.`),
  });
}

// 4. Avoidance on/off for the chosen approach.
const ap = chosen ?? APPROACHES.find((a) => get(a, true) && get(a, false));
if (ap && get(ap, true) && get(ap, false)) {
  const on = get(ap, true), off = get(ap, false);
  const oOn = S(on, m('overlapPairsMean')), oOff = S(off, m('overlapPairsMean'));
  const thOn = S(on, m('throughputPerS')), thOff = S(off, m('throughputPerS'));
  const reduction = 1 - oOn.mean / oOff.mean;
  const choice = reduction >= 0.5 && feasible(on) ? 'on' : 'off';
  decisions.push({
    title: `Local avoidance for ${ap}`,
    choice,
    evidence:
      `Overlapping pairs per frame ${fmtCI(oOff, 1)} off → ${fmtCI(oOn, 1)} on (${pct(reduction)} fewer). ` +
      `Doorway throughput ${fmtCI(thOff, 2)} → ${fmtCI(thOn, 2)} agents/s; time to arena ${sec(S(off, tta))} → ${sec(S(on, tta))} ` +
      `(${reachedAll(on)}/${nSeeds(on)} seeds within ${ARENA_LIMIT_S} s with avoidance on); steering cost ${ms(S(on, m('avoidMsMean')))} per frame. ` +
      `Rule: keep avoidance if it removes at least half the overlaps and every seed still meets both limits.`,
  });
  headline.push({
    label: `Avoidance (${ap})`,
    value: `${pct(reduction)} fewer overlaps`,
    detail: `${fmtCI(oOff, 1)} → ${fmtCI(oOn, 1)} overlapping pairs/frame; throughput ${fmtCI(thOff, 2)} → ${fmtCI(thOn, 2)} agents/s`,
  });
}

if (chosen) {
  const dc = get(chosen, shipOn), da = get('A', shipOn);
  headline.unshift({
    label: 'Worst nav frame at a shutter change',
    value: `${fmtCI(S(dc, m('shutterWorstMs')), 3)} ms (${chosen})`,
    detail: da && chosen !== 'A' ? `vs ${ms(S(da, m('shutterWorstMs')))} for per-agent A*; budget ${NAV_BUDGET_MS} ms; mean [95% CI] over ${nSeeds(dc)} seeds` : `budget ${NAV_BUDGET_MS} ms; mean [95% CI] over ${nSeeds(dc)} seeds`,
  });
  headline.push({
    label: `Time to arena (${chosen}, avoid ${shipOn ? 'on' : 'off'})`,
    value: sec(S(dc, tta)),
    detail: `${reachedAll(dc)}/${nSeeds(dc)} seeds within the ${ARENA_LIMIT_S} s limit; 60 enemies`,
  });
}
if (anyQuick) headline.push({ label: 'Data', value: 'QUICK RUN', detail: 'smoke-check data (1 seed, 10 s); not for publication' });

// ---------------- charts ----------------
mkdirSync(OUT, { recursive: true });
const charts = [];
const bars = (fn) =>
  configs.map(({ a, on, doc }) => {
    const s = S(doc, fn);
    return { label: label(a, on), mean: s.mean, lo: s.lo, hi: s.hi, color: COLOR[a] };
  });
const write = (file, title, svg) => {
  writeFileSync(path.join(OUT, file), svg);
  charts.push({ file, title });
};
const sub = `mean and 95% bootstrap CI over ${nSeeds(docs[0])} seed(s) · ${docs[0].env.cpu}`;
write('nav-p99.svg', 'Nav ms per frame (p99) vs 1 ms budget', barChart({ title: 'Nav cost per frame (p99)', subtitle: sub, unit: 'ms', bars: bars(m('navMsP99')), limit: { value: NAV_BUDGET_MS, label: '1 ms budget' }, digits: 3 }));
write('shutter-worst.svg', 'Worst nav frame within ±0.5 s of a shutter change', barChart({ title: 'Worst nav frame around shutter changes', subtitle: sub, unit: 'ms', bars: bars(m('shutterWorstMs')), limit: { value: NAV_BUDGET_MS, label: '1 ms budget' }, digits: 3 }));
write('shutter-push.svg', 'Longest continuous push against a closed shutter', barChart({ title: 'Longest push against a closed shutter', subtitle: sub, unit: 's', bars: bars(m('maxPushS')), limit: { value: PUSH_LIMIT_S, label: '2 s limit' }, digits: 2 }));
write('time-to-arena.svg', 'Time until all 60 enemies reached the arena', barChart({ title: 'Time until all 60 enemies reach the arena', subtitle: `${sub} · not reached = run length`, unit: 's', bars: bars(tta), limit: { value: ARENA_LIMIT_S, label: '20 s limit' }, digits: 2 }));
const both = APPROACHES.filter((a) => get(a, false) && get(a, true));
if (both.length) {
  write('avoidance-overlaps.svg', 'Avoidance benefit: overlapping pairs per frame', groupedBars({ title: 'Avoidance benefit: overlapping pairs per frame', subtitle: 'mean over seeds (lower is better)', categories: both, series: [{ name: 'avoidance off', values: both.map((a) => S(get(a, false), m('overlapPairsMean')).mean) }, { name: 'avoidance on', values: both.map((a) => S(get(a, true), m('overlapPairsMean')).mean) }], yLabel: 'pairs closer than one body width' }));
  write('avoidance-throughput.svg', 'Avoidance cost: doorway throughput', groupedBars({ title: 'Avoidance cost: doorway throughput', subtitle: 'mean over seeds (higher is better)', categories: both, series: [{ name: 'avoidance off', values: both.map((a) => S(get(a, false), m('throughputPerS')).mean) }, { name: 'avoidance on', values: both.map((a) => S(get(a, true), m('throughputPerS')).mean) }], yLabel: 'agents through the doors per second' }));
}
const tlOn = shipOn;
const tlSeed = get(APPROACHES.find((a) => get(a, tlOn)), tlOn)?.runs[0]?.seed;
const series = APPROACHES.filter((a) => get(a, tlOn)).map((a) => {
  const r = get(a, tlOn).runs.find((x) => x.seed === tlSeed);
  return { name: a, color: COLOR[a], points: r.navMsSeries.map((y, i) => ({ x: i * 0.25, y })) };
});
if (series.length) {
  const xMax = Math.max(...series.flatMap((s) => s.points.map((p) => p.x)));
  const xTicks = [];
  for (let t = 0; t <= xMax; t += xMax > 20 ? 6 : 2) xTicks.push(t);
  let svg = lineChart({ title: `Nav ms over time (seed ${tlSeed}, avoidance ${tlOn ? 'on' : 'off'})`, subtitle: 'max per 0.25 s bucket; shutters change at 2, 6, 8, 12 s (mod 12)', xLabel: 'sim time (s)', yLabel: 'nav ms (bucket max)', series, limit: { value: NAV_BUDGET_MS, label: '1 ms budget' }, xTicks, height: 420 });
  svg = svg.replace(/<circle [^>]*\/>/g, ''); // 240 points per series: lines only
  write('nav-timeline.svg', 'Nav ms over time for one seed', svg);
}

// Map-size scaling of the field update (optional file).
let scaling = null;
try {
  scaling = JSON.parse(readFileSync('results/scaling/scaling.json', 'utf8'));
} catch {
  /* optional */
}
if (scaling) {
  const at = (sc, k) => stat(scaling.rows.filter((r) => r.scale === sc).map((r) => r[k]));
  tables.push({
    title: `${scaling.quick ? '[QUICK] ' : ''}Field update cost vs map size (no agents; worst frame per seed, mean [95% CI] over ${scaling.seeds.length} seeds; C slices ${scaling.tileBudget} tiles/frame)`,
    columns: ['Scale', 'Tiles', 'B0 full rebuild', 'B incremental (one frame)', 'C worst frame (sliced)', 'C frames to finish (max)', 'B tiles relaxed / B0'],
    rows: scaling.scales.map((sc) => [
      `${sc}x`,
      String(64 * sc * 40 * sc),
      ms(at(sc, 'b0WorstMs')),
      ms(at(sc, 'bWorstMs')),
      ms(at(sc, 'cWorstFrameMs')),
      fmtCI(at(sc, 'cFramesToFinishMax'), 0),
      pct(at(sc, 'tilesRelaxedB').mean / at(sc, 'tilesRelaxedB0').mean),
    ]),
  });
  const pts = (k) => scaling.scales.map((sc) => {
    const v = at(sc, k);
    return { x: sc, y: v.mean, lo: v.lo, hi: v.hi };
  });
  write(
    'scaling.svg',
    'Worst field-update frame vs map size',
    lineChart({
      title: 'Worst field-update frame vs map size',
      subtitle: `no agents · level scaled per side (1x = 64x40) · mean and 95% CI over ${scaling.seeds.length} seeds`,
      xLabel: 'map scale per side',
      yLabel: 'ms in the worst frame',
      series: [
        { name: 'B0 full rebuild', color: COLOR.B0, points: pts('b0WorstMs') },
        { name: 'B incremental', color: COLOR.B, points: pts('bWorstMs') },
        { name: 'C sliced', color: COLOR.C, points: pts('cWorstFrameMs') },
      ],
      limit: { value: NAV_BUDGET_MS, label: '1 ms budget' },
      xTicks: scaling.scales,
    }),
  );
  const s1 = scaling.scales.find((sc) => at(sc, 'bWorstMs').mean > NAV_BUDGET_MS);
  const sc1 = scaling.scales.find((sc) => at(sc, 'cWorstFrameMs').mean > NAV_BUDGET_MS);
  decisions.push({
    title: 'When does time-slicing the repair pay off?',
    choice: s1 ? `slice from ${s1}x map scale` : 'not needed at the measured sizes',
    evidence:
      scaling.scales.map((sc) => `${sc}x: B0 ${ms(at(sc, 'b0WorstMs'))}, B ${ms(at(sc, 'bWorstMs'))}, C ${ms(at(sc, 'cWorstFrameMs'))}`).join('; ') +
      `. First scale where B's one-frame repair exceeds ${NAV_BUDGET_MS} ms: ${s1 ? `${s1}x` : 'none'}; where even C's first frame (unsliced invalidation + one slice) exceeds it: ${sc1 ? `${sc1}x` : 'none'}.`,
  });
}

// Game-scale crowd sizes (optional file).
let crowd = null;
try {
  crowd = JSON.parse(readFileSync('results/crowd/crowd-scale.json', 'utf8'));
} catch {
  /* optional */
}
if (crowd) {
  const at = (n, k) => stat(crowd.rows.filter((r) => r.agents === n).map((r) => r[k]));
  tables.push({
    title: `${crowd.quick ? '[QUICK] ' : ''}Game-scale crowd sizes: B (incremental field) + avoidance, mean [95% CI] over ${crowd.seeds.length} seeds, ${crowd.reps} reps per seed`,
    columns: ['Agents', 'Nav ms/frame mean', 'Nav ms p99', 'Worst frame ±0.5 s of shutter', 'Avoidance ms/frame', 'Overlapping pairs/frame'],
    rows: crowd.sizes.map((n) => [String(n), ms(at(n, 'navMsMean')), ms(at(n, 'navMsP99')), ms(at(n, 'shutterWorstMs')), ms(at(n, 'avoidMsMean')), fmtCI(at(n, 'overlapPairsMean'), 1)]),
  });
  const pts = (k) => crowd.sizes.map((n) => {
    const v = at(n, k);
    return { x: n, y: v.mean, lo: v.lo, hi: v.hi };
  });
  write(
    'crowd-scale.svg',
    'Nav and avoidance cost vs crowd size',
    lineChart({
      title: 'Cost per frame vs crowd size (B + avoidance)',
      subtitle: `mean and 95% CI over ${crowd.seeds.length} seeds · ${crowd.env.cpu}`,
      xLabel: 'live agents',
      yLabel: 'ms',
      series: [
        { name: 'nav worst frame at shutter', color: COLOR.B, points: pts('shutterWorstMs') },
        { name: 'nav p99', color: COLOR.C, points: pts('navMsP99') },
        { name: 'avoidance mean', color: COLOR.A, points: pts('avoidMsMean') },
      ],
      limit: { value: NAV_BUDGET_MS, label: '1 ms budget' },
      xTicks: crowd.sizes,
    }),
  );
  let maxFit = null;
  for (const n of [...crowd.sizes].sort((a, b) => a - b)) {
    if (at(n, 'shutterWorstMs').hi <= NAV_BUDGET_MS) maxFit = n;
    else break;
  }
  decisions.push({
    title: 'How large a crowd fits the 1 ms nav budget?',
    choice: maxFit ? `up to ${maxFit} agents (every measured size up to it stays within budget)` : 'none of the measured sizes',
    evidence:
      crowd.sizes.map((n) => `${n} agents: worst shutter frame ${ms(at(n, 'shutterWorstMs'))}, p99 ${ms(at(n, 'navMsP99'))}, avoidance ${ms(at(n, 'avoidMsMean'))}`).join('; ') +
      '. Rule: the upper CI bound of the worst frame around shutter changes must stay within 1 ms.',
  });
}

// Difficulty curve from the scripted defender (optional file).
let diff = null;
try {
  diff = JSON.parse(readFileSync('results/difficulty/difficulty.json', 'utf8'));
} catch {
  /* optional */
}
if (diff) {
  const cell = (map, skill) => diff.rows.filter((r) => r.map === map && r.skill === skill);
  const winRate = (rs) => rs.filter((r) => r.won).length / Math.max(1, rs.length);
  const names = Object.fromEntries(diff.rows.map((r) => [r.map, r.mapName]));
  tables.push({
    title: `${diff.quick ? '[QUICK] ' : ''}Difficulty: scripted defender with three strategies (scatter < guard < fortify), ${diff.seeds.length} seeds per cell (deterministic)`,
    columns: ['Map', 'Defender', 'Wins', 'Core HP at end', 'Waves cleared'],
    rows: diff.maps.flatMap((m) =>
      diff.skills.map((k) => {
        const rs = cell(m, k);
        return [names[m], k, `${rs.filter((r) => r.won).length}/${rs.length}`, fmtCI(stat(rs.map((r) => r.coreHp)), 0), fmtCI(stat(rs.map((r) => r.wavesCleared)), 1)];
      }),
    ),
  });
  write(
    'difficulty.svg',
    'Win rate by map and defender strategy',
    groupedBars({
      title: 'Win rate by map and scripted defender strategy',
      subtitle: `${diff.seeds.length} seeds per bar · deterministic headless runs`,
      categories: diff.maps.map((m) => names[m]),
      series: diff.skills.map((k) => ({ name: k, values: diff.maps.map((m) => winRate(cell(m, k))) })),
      yLabel: 'win rate',
      percent: true,
    }),
  );
  const order = [...diff.maps].sort((a, b) => {
    const score = (m) => diff.skills.reduce((acc, k) => acc + winRate(cell(m, k)), 0) * 1000 + stat(diff.rows.filter((r) => r.map === m).map((r) => r.coreHp)).mean;
    return score(b) - score(a);
  });
  // Tie rule: two sectors whose order differs from the shipped order count as a tie (keep the shipped
  // order) when their core-HP 95% CIs overlap both for the deciding strategy and pooled over all
  // strategies. The deciding strategy is 'guard', the doors-first play the tutorial teaches.
  const DECIDER = diff.skills.includes('guard') ? 'guard' : diff.skills[Math.floor(diff.skills.length / 2)];
  const hpCI = (m, k) => stat((k ? cell(m, k) : diff.rows.filter((r) => r.map === m)).map((r) => r.coreHp));
  const overlap = (x, y) => x.lo <= y.hi && y.lo <= x.hi;
  const shipped = diff.maps; // bench order = the order the sector select ships
  const swaps = [];
  for (let i = 0; i < shipped.length; i++)
    for (let j = i + 1; j < shipped.length; j++)
      if (order.indexOf(shipped[i]) > order.indexOf(shipped[j])) {
        const a = shipped[i], b = shipped[j];
        const tie = overlap(hpCI(a, DECIDER), hpCI(b, DECIDER)) && overlap(hpCI(a), hpCI(b));
        swaps.push({ a, b, tie });
      }
  const matches = swaps.length === 0;
  const allTies = swaps.every((w) => w.tie);
  const first = diff.maps[0];
  decisions.push({
    title: 'Map order from the measured difficulty curve',
    choice: matches
      ? `${shipped.map((m) => names[m]).join(' → ')} (shipped order matches the measurement)`
      : allTies
        ? `keep the shipped order ${shipped.map((m) => names[m]).join(' → ')} (the measured order ${order.map((m) => names[m]).join(' → ')} differs only by a tie)`
        : `reorder to ${order.map((m) => names[m]).join(' → ')} (the shipped order does not match)`,
    evidence:
      diff.maps.map((m) => `${names[m]}: ` + diff.skills.map((k) => `${k} ${cell(m, k).filter((r) => r.won).length}/${cell(m, k).length} wins, core ${fmtCI(stat(cell(m, k).map((r) => r.coreHp)), 0)}`).join(', ') + `; pooled core ${fmtCI(hpCI(m), 0)}`).join('. ') +
      `. Measured order: total win rate across strategies, then mean core HP. ` +
      (matches
        ? 'It matches the shipped order. '
        : swaps
            .map((w) => `${names[w.a]} vs ${names[w.b]}: ${DECIDER} core ${fmtCI(hpCI(w.a, DECIDER), 0)} vs ${fmtCI(hpCI(w.b, DECIDER), 0)}, pooled ${fmtCI(hpCI(w.a), 0)} vs ${fmtCI(hpCI(w.b), 0)}: ${w.tie ? 'CIs overlap, so a tie' : 'no overlap'}`)
            .join('; ') + '. ') +
      `Tie rule: keep the shipped order when the core-HP CIs overlap for the deciding strategy (${DECIDER}, the doors-first play the tutorial teaches) and pooled over all strategies. ` +
      `The first sector, ${names[first]}, is won by the least sophisticated defender (${diff.skills[0]}) ${cell(first, diff.skills[0]).filter((r) => r.won).length}/${cell(first, diff.skills[0]).length} times.`,
  });
}

// ---------------- write ----------------
const env = docs[0].env;
const summary = {
  project: 'crowd-nav-doors',
  generatedAt: new Date().toISOString(),
  seeds: { tuning: seedSets.tuning, heldOut: seedSets.heldOut },
  headline,
  tables,
  charts,
  decisions,
};
writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
let md = `# Results\n\nGenerated ${summary.generatedAt} from ${files.length} raw files · ${env.cpu} · Node ${env.node} · git ${env.gitSha}${anyQuick ? ' · **QUICK RUN**' : ''}\n\n`;
for (const t of tables) {
  md += `## ${t.title}\n\n${mdTable(t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]]))), t.columns)}\n\n`;
}
md += `## Decisions\n\n${decisions.map((d) => `- **${d.title}:** ${d.choice}. ${d.evidence}`).join('\n')}\n`;
writeFileSync(path.join(OUT, 'tables.md'), md);
console.log(`summary: ${configs.length} configs, ${charts.length} charts, ${decisions.length} decisions${anyQuick ? ' (QUICK data)' : ''}`);

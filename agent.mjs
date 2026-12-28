// SightLine agent. No DOM, no fixed coordinates: it screenshots the app, works out which grid cells
// contain something from pixels alone, then asks VisionPsy2 about each candidate tile one at a time.
// It clicks only when exactly one tile matches. Zero matches or two matches both mean "stop".
import { chromium } from 'playwright';
import { ask } from './model.mjs';
import { TASKS, VERIFY } from './tasks.mjs';
import { occupiedCells } from './occupancy.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname));
const CW = 160, CH = 160;
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i === -1 ? d : process.argv[i + 1]; };

const variant = arg('variant', 'original');
const taskId = arg('task', 'approve');
const model = arg('model', '850m');
const maxSeconds = Number(arg('max-seconds', '55'));
const runId = arg('run', `${taskId}-${variant}-${model}-${Date.now()}`);
const recordDir = arg('record', '');
const dir = path.join(ROOT, 'runs', runId);
fs.mkdirSync(dir, { recursive: true });
const tracePath = path.join(dir, 'trace.json');
const trace = fs.existsSync(tracePath) ? JSON.parse(fs.readFileSync(tracePath, 'utf8'))
  : { runId, variant, task: taskId, model, grid: { cols: 8, rows: 5, cell: [CW, CH] }, steps: [], finished: null };
const t0 = Date.now();
const save = () => fs.writeFileSync(tracePath, JSON.stringify(trace, null, 2));

const task = TASKS[taskId];
const url = 'file://' + path.join(ROOT, 'app.html') + '?variant=' + variant;
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1280, height: 800 },
  ...(recordDir ? { recordVideo: { dir: recordDir, size: { width: 1280, height: 800 } } } : {}),
});

async function clickCell(cell) {
  const col = cell.charCodeAt(0) - 65, row = Number(cell.slice(1)) - 1;
  await page.mouse.click(col * CW + CW / 2, row * CH + CH / 2);
  await page.waitForTimeout(300);
}
function cropCell(rawPng, cell, out) {
  const col = cell.charCodeAt(0) - 65, row = Number(cell.slice(1)) - 1;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', rawPng,
    '-vf', `crop=${CW}:${CH}:${col * CW}:${row * CH},scale=${CW * 3}:${CH * 3}:flags=lanczos`, out]);
  return out;
}
const yes = s => /^\s*(yes|true|yep|correct)\b/i.test((s || '').replace(/^[^a-z]+/i, ''));

await page.goto(url);
for (const s of trace.steps) if (s.clicked) await clickCell(s.clicked);

while (trace.steps.length < task.phases.length && !trace.finished) {
  const n = trace.steps.length + 1;
  const phase = task.phases[n - 1];
  const raw = path.join(dir, `step-${n}-raw.png`);
  await page.evaluate(() => document.getElementById('sightline-grid')?.remove());
  await page.screenshot({ path: raw });
  const cells = occupiedCells(raw);
  const pending = trace.pending && trace.pending.n === n ? trace.pending : { n, checked: [], hits: [] };
  const step = { n, question: phase.question, candidates: cells, checks: pending.checked.slice() };

  for (const cell of cells) {
    if (step.checks.some(c => c.cell === cell)) continue;
    if ((Date.now() - t0) / 1000 > maxSeconds) { trace.pending = { n, checked: step.checks, hits: pending.hits }; save(); console.log(JSON.stringify({ runId, paused: true, step: n, checked: step.checks.length, of: cells.length })); await browser.close(); process.exit(0); }
    const crop = path.join(dir, `step-${n}-cell-${cell}.png`);
    cropCell(raw, cell, crop);
    const v = await ask(crop, VERIFY(phase.question), { model });
    step.checks.push({ cell, answer: v.text, ok: yes(v.text), ms: v.ms });
  }

  const hits = step.checks.filter(c => c.ok).map(c => c.cell);
  step.hits = hits;
  delete trace.pending;
  if (hits.length === 0) { step.result = 'stop: nothing on screen matches'; trace.steps.push(step); trace.finished = 'stop-not-found'; break; }
  if (hits.length > 1) { step.result = `stop: ${hits.length} tiles match (${hits.join(', ')})`; trace.steps.push(step); trace.finished = 'stop-ambiguous'; break; }
  step.result = 'click ' + hits[0];
  step.clicked = hits[0];
  trace.steps.push(step);
  await clickCell(hits[0]);
}
if (trace.steps.length >= task.phases.length && !trace.finished) trace.finished = 'complete';
trace.totalMs = trace.steps.reduce((a, s) => a + s.checks.reduce((x, y) => x + y.ms, 0), 0);
save();
if (recordDir) {
  const v = page.video();
  await page.close();
  const vp = await v.path();
  trace.video = path.relative(ROOT, vp);
  save();
}
await browser.close();
console.log(JSON.stringify({ runId, steps: trace.steps.length, finished: trace.finished, results: trace.steps.map(s => s.result), totalMs: trace.totalMs }));

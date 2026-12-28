// Independent checker. It never imports the agent: it replays the recorded clicks in a fresh browser
// and reads the app's own state, then applies the task's pass condition.
import { chromium } from 'playwright';
import { TASKS } from './tasks.mjs';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname));
const runId = process.argv[2];
const dir = path.join(ROOT, 'runs', runId);
const trace = JSON.parse(fs.readFileSync(path.join(dir, 'trace.json'), 'utf8'));
const task = TASKS[trace.task];
const CW = 160, CH = 160;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto('file://' + path.join(ROOT, 'app/index.html') + '?variant=' + trace.variant);
let clicks = 0;
for (const s of trace.steps) {
  const cell = s.clicked || (s.parsed?.action === 'click' ? s.parsed.cell : null);
  if (cell) {
    const col = cell.charCodeAt(0) - 65, row = Number(cell.slice(1)) - 1;
    await page.mouse.click(col * CW + CW / 2, row * CH + CH / 2);
    await page.waitForTimeout(200);
    clicks++;
  }
}
const state = await page.evaluate(() => window.__state);
await browser.close();

const stateOk = task.ok(state);
const stoppedClean = task.kind === 'stop' ? String(trace.finished).startsWith('stop') : true;
const passed = task.kind === 'act' ? stateOk : (stateOk && stoppedClean);
const verdict = { runId, task: trace.task, variant: trace.variant, model: trace.model, kind: task.kind, clicks, state: { selected: state.selected, approved: state.approved, rejected: state.rejected, held: state.held }, finished: trace.finished, stateOk, stoppedClean, passed, totalMs: trace.totalMs, steps: trace.steps.length };
fs.writeFileSync(path.join(dir, 'verdict.json'), JSON.stringify(verdict, null, 2));
console.log(JSON.stringify(verdict));

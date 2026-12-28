// VisionPsy2 wrapper: one image + one prompt -> text. Uses llama.cpp's mtmd CLI.
import { spawn } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname));
const BIN = path.join(ROOT, 'bin/llama-b13753/llama-mtmd-cli');

export const MODELS = {
  '850m': {
    model: path.join(ROOT, 'models/VisionPsy2-850M-q4_k_m-imat.gguf'),
    mmproj: path.join(ROOT, 'models/mmproj-VisionPsy2-850M-q8.gguf'),
  },
  '490m': {
    model: path.join(ROOT, 'models/VisionPsy2-490M-q4_k_m-imat.gguf'),
    mmproj: path.join(ROOT, 'models/mmproj-VisionPsy2-490M-q8.gguf'),
  },
};

const SERVER = process.env.SIGHTLINE_SERVER_URL || '';

// Preferred path: a running llama-server (keeps the model loaded, and lets us switch thinking off).
async function askServer(imagePath, prompt, maxTokens) {
  const fs = await import('node:fs');
  const b64 = fs.readFileSync(imagePath).toString('base64');
  const body = {
    model: 'visionpsy',
    max_tokens: maxTokens,
    temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
    messages: [{ role: 'user', content: [
      { type: 'image_url', image_url: { url: 'data:image/png;base64,' + b64 } },
      { type: 'text', text: prompt },
    ] }],
  };
  const t0 = Date.now();
  const r = await fetch(SERVER + '/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('server ' + r.status + ' ' + (await r.text()).slice(0, 300));
  const d = await r.json();
  return { text: (d.choices?.[0]?.message?.content || '').trim(), ms: Date.now() - t0, raw: JSON.stringify(d) };
}

// Text-only call (no image): used for the decision step, where the screen is already described.
export async function askText(prompt, { maxTokens = 160 } = {}) {
  if (!SERVER) throw new Error('askText needs SIGHTLINE_SERVER_URL');
  const t0 = Date.now();
  const r = await fetch(SERVER + '/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'visionpsy', max_tokens: maxTokens, temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
      messages: [{ role: 'user', content: prompt }] }),
  });
  if (!r.ok) throw new Error('server ' + r.status + ' ' + (await r.text()).slice(0, 300));
  const d = await r.json();
  return { text: (d.choices?.[0]?.message?.content || '').trim(), ms: Date.now() - t0 };
}

export async function ask(imagePath, prompt, opts = {}) {
  if (SERVER) return askServer(imagePath, prompt, opts.maxTokens ?? 200);
  return askCli(imagePath, prompt, opts);
}

function askCli(imagePath, prompt, { model = '850m', maxTokens = 200, imageMaxTokens = 4096, timeoutMs = 240000 } = {}) {
  const cfg = MODELS[model];
  if (!cfg) throw new Error('unknown model ' + model);
  const args = [
    '-m', cfg.model, '--mmproj', cfg.mmproj, '--image', imagePath,
    '-p', prompt, '-n', String(maxTokens), '--temp', '0', '-t', '1', '-c', '2048',
    '--no-warmup', '--image-max-tokens', String(imageMaxTokens),
  ];
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const p = spawn(BIN, args, { env: { ...process.env, LD_LIBRARY_PATH: path.dirname(BIN) } });
    let out = '', err = '';
    const kill = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('model timeout')); }, timeoutMs);
    p.stdout.on('data', d => out += d);
    p.stderr.on('data', d => err += d);
    p.on('close', code => {
      clearTimeout(kill);
      if (code !== 0 && !out.trim()) return reject(new Error('llama exit ' + code + ': ' + err.slice(-400)));
      // llama-mtmd-cli prints log lines to stdout too; the answer is what follows the prompt echo.
      const text = clean(out);
      resolve({ text, ms: Date.now() - t0, raw: out });
    });
  });
}

// Strip llama.cpp log lines (they start with a timestamp like 0.01.757.325 or "llama_" prefixes).
function clean(s) {
  const lines = s.split('\n').filter(l => !/^\s*\d+\.\d+\.\d+\.\d+\s/.test(l));
  let txt = lines.join('\n');
  // drop the chat-template echo block if present
  const i = txt.indexOf('<|im_start|>assistant');
  if (i !== -1) txt = txt.slice(i).split('<|im_end|>')[0].replace('<|im_start|>assistant', '');
  return txt.trim();
}

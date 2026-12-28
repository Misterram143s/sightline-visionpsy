# SightLine - a computer-use agent that only sees the screen

SightLine completes a task in a billing web app using QVAC **VisionPsy2** as its only eyes. It never reads the DOM, the accessibility tree, or any page data, and it has no hardcoded coordinates. It screenshots the screen, works out which grid cells contain something from pixels alone, and asks the model one narrow question per tile before it clicks anything.

Built for the **VisionPsy Hackathon: Build Agents That See** (DoraHacks), track **02 Computer use**.

## What it does, in one run

The task: *"Approve the invoice from Kestrel Supplies with an amount over 500 dollars."*

1. Screenshot the app. The app draws a plain geometric grid over the viewport (A-H, 1-5). That grid is the only interface convention.
2. Downscale the screenshot to 80x50 greyscale. A cell counts as occupied when its 10x10 block varies. This finds the tiles without knowing anything about the page.
3. For each candidate tile: crop it, enlarge 3x, and ask VisionPsy2 one yes/no question, e.g. *"Is this the invoice from Kestrel Supplies with an amount over 500 dollars?"*
4. Exactly one yes: click that cell and go to the next phase. Zero: stop, the target is missing. Two or more: stop, the target is ambiguous.
5. `check.mjs` replays the recorded clicks in a fresh browser and reads the app's own state. It shares no code with the agent.

See [RESULTS.md](RESULTS.md) for the measured results and the difficult case.

## Requirements

- Node.js 20+
- `ffmpeg` on PATH (cell cropping and the pixel scan)
- llama.cpp build b13753 or newer (`llama-server` with multimodal support)
- VisionPsy2 weights: `qvac/VisionPsy2-850M-GGUF`, file `VisionPsy2-850M-q4_k_m-imat.gguf` and `mmproj-VisionPsy2-850M-q8.gguf`
- Disk: about 600 MB for the model. RAM: about 1 GB resident. No GPU needed.

The reference run used 1 vCPU and 2 GB RAM, no GPU.

## Setup

```bash
# 1. llama.cpp (prebuilt CPU build)
curl -L -o llama.tar.gz https://github.com/ggml-org/llama.cpp/releases/download/b13753/llama-b13753-bin-ubuntu-x64.tar.gz
mkdir -p bin && tar xzf llama.tar.gz -C bin

# 2. models
mkdir -p models && cd models
curl -L -O https://huggingface.co/qvac/VisionPsy2-850M-GGUF/resolve/main/VisionPsy2-850M-q4_k_m-imat.gguf
curl -L -O https://huggingface.co/qvac/VisionPsy2-850M-GGUF/resolve/main/mmproj-VisionPsy2-850M-q8.gguf
cd ..

# 3. node deps
npm install
```

## Run

```bash
# start the model server (thinking disabled in the chat template)
./serve.sh

# in another shell: run the agent on the original layout
export SIGHTLINE_SERVER_URL=http://127.0.0.1:8099
node agent.mjs --variant original --task approve --max-seconds 90 --run my-run

# repeat until it reports finished, then check the result independently
node check.mjs my-run
```

Layouts: `original`, `mirror`, `relabel`, `missing`, `twins`. Tasks: `approve`, `missing`, `twins`.

A run is chunked on purpose: a full scan of thirteen tiles takes longer than a single shell call on a slow box, so `--max-seconds` stops cleanly, saves the partial scan, and the next invocation resumes where it left off.

## Layout of the repo

| Path | What it is |
|---|---|
| `app.html` | The fictional billing app. Five layouts, fictional data, no accounts. |
| `agent.mjs` | The agent loop: screenshot, pixel scan, per-tile question, click, stop conditions. |
| `occupancy.mjs` | Finds occupied cells from pixels only. |
| `model.mjs` | VisionPsy2 client for `llama-server`. Thinking disabled via `chat_template_kwargs`. |
| `tasks.mjs` | Task and question definitions. |
| `check.mjs` | Independent verifier. Replays clicks, reads app state, no shared code with the agent. |
| `results.mjs` | Generates RESULTS.md from traces and verdicts. |
| `runs/` | Created at run time: per-tile screenshots, the model's answer for each tile, the verdict. |

## The prompt

The vision prompt is one question per tile, from `tasks.mjs`:

```
This image is a single tile from a billing app, enlarged 3x.

Question: <task question>

Answer with one word only: yes or no.
```

The model never sees a task description and a full screen at the same time. That is deliberate: at full-screen scale it cannot read the small grid labels and invents cell names, but it answers a single question about one enlarged tile reliably.

## Known limitations

- The agent assumes the app draws a fixed grid over the viewport. That is the interface convention of this demo, not a general-purpose screen parser.
- Thirteen tiles at about 5 seconds each means roughly a minute of model time per phase on one CPU core.
- The model cannot read the small grid labels at full-screen scale. Every design that asked it to name a cell produced confident wrong answers.
- With thinking enabled the model sometimes answers inside a reasoning block. Thinking is disabled in the chat template.

## Data

Everything on screen is fictional. No accounts, no real transactions, no personal data. No keys or secrets are needed to run this.

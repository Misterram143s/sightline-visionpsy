# DoraHacks submission copy - SightLine

**Track:** 02 Computer use
**Concept line (140 characters):**
> A computer-use agent that only sees the screen: VisionPsy2 judges one enlarged tile at a time, and clicks only when exactly one matches.

## Who it helps

Anyone who wants a local agent to drive a screen without handing it the page source. SightLine is aimed at the case where an app has no API and no usable accessibility tree: the agent gets pixels, decides, and acts. Because every judgement is a single narrow question about one tile, it also runs on a model small enough for an ordinary laptop.

## What I built this week

- The agent loop: screenshot, find candidate tiles from pixels, ask one question per tile, click only on an unambiguous match, otherwise stop.
- A fictional billing app with five layouts (original, mirrored, relabelled, target missing, duplicate target) built for the track's required tests.
- An independent checker that replays the recorded clicks in a fresh browser and reads the app's own state. It shares no code with the agent.
- A results generator that writes RESULTS.md from the run traces, so no number is typed by hand.

## What I reused

- QVAC **VisionPsy2-850M** (GGUF q4_k_m-imat plus the Q8 vision projector) as the only model that sees anything.
- **llama.cpp** b13753 as the runtime, through `llama-server`, thinking disabled in the chat template.
- **Playwright** for the browser, the clicks and the screen recording.
- **ffmpeg** for cropping tiles and for the video.

No other model is used. No cloud calls. No accounts.

## How it works

1. Screenshot the app. No DOM, no accessibility tree, no page data.
2. Downscale to 80x50 greyscale; a grid cell counts as occupied when its block varies. This finds the tiles without knowing anything about the page.
3. For each candidate: crop the tile, enlarge it three times, and ask VisionPsy2 one yes/no question, e.g. *"Is this the invoice from Kestrel Supplies with an amount over 500 dollars?"*
4. Exactly one yes: click it. Zero: stop, the target is missing. Two or more: stop, the target is ambiguous. Guessing is never an option.
5. The checker replays the clicks independently and decides pass or fail.

The prompt the model sees is one question about one tile. It never gets a task description and a full screen at the same time. That is deliberate: at full-screen scale this model cannot read small labels and invents cell names.

## Results

See [RESULTS.md](RESULTS.md). 3 of 3 layouts completed, 2 of 2 correct stops, 0 wrong clicks, about 115 seconds of model time per completed run on one CPU core.

## What I would like Research to improve

- Reading small on-screen labels at full-screen scale. The model confidently invents cell names when asked to describe a whole screen, which is why the agent never asks it to.
- Comparing two numbers that sit in different parts of a screenshot. On the 490M model this failed outright; on the 850M it works when each tile is enlarged, but not at full-screen scale.
- Staying out of a reasoning block when the expected answer is a short JSON line. Thinking has to be disabled in the chat template or the answer sometimes never arrives.

## Reproduce

See [README.md](README.md) for setup and run commands. Device: 1 vCPU, 2 GB RAM, no GPU. Model: VisionPsy2-850M GGUF q4_k_m-imat. Everything on screen is fictional; no accounts, keys or personal data.

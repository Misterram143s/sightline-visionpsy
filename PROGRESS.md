# VisionPsy SightLine - build progress

## Environment proven (the load-bearing part)
- llama.cpp b13753 ubuntu-x64 prebuilt, llama-mtmd-cli, 1 CPU core, ~2 GB RAM.
- VisionPsy2-850M q4_k_m-imat (463 MB) + mmproj q8 (113 MB): runs, ~35 s per screenshot+answer.
- VisionPsy2-490M q4_k_m-imat (244 MB): runs, ~27 s, but misread a table condition (picked #1043 over #1042) and ignored the JSON format. 850M got it right. Decision: 850M primary, 490M as the comparison row in RESULTS.md.
- --image-max-tokens 4096 is required for small on-screen labels; at the 2116 default the model cannot read the grid labels.

## What is built
- app/index.html: fictional invoice app laid out on a 8x5 grid of 160px cells, variants original / mirror / relabel / missing / twins.
- agent.mjs: screenshot -> VisionPsy2 -> one action -> click. Grid is drawn over the screenshot (pure geometry, no DOM reads). State persists in runs/<id>/trace.json so a run can be continued in chunks; each chunk replays the recorded clicks.
- checker/check.mjs: independent verifier, replays the recorded clicks in a fresh browser and reads the app's own state. Never imports the agent.
- model.mjs, tasks.mjs.

## Measured so far (850M)
- "Which invoice is Kestrel Supplies over $500?" -> B2, correct, twice.
- "Click Approve" when told the selection is done -> F4, correct (direct prompt, 4096 tokens).
- Full two-step loop: unreliable. v3/v4 clicked B2 twice, v5 clicked C2 (wrong invoice). The model anchors on the invoice step and does not re-read the screen as the state changes.

## Next fix (decided, not yet built)
Hierarchical grounding: the model first picks a coarse cell, the harness crops that cell, upscales it 3x and draws a local 3x3 sub-grid, then the model picks the sub-cell. That multiplies effective label resolution instead of fighting it, and it keeps the model doing the seeing. Alternative kept in reserve: ask for a short description of the target's position first, then the cell.

## Rules notes
- Track 02 (Computer use). Results file must report completed/3 layouts, correct stops/2, wrong clicks, time per run, with code that checks results kept separate from the agent.
- Every video must meet the new standard: real narration, real footage, title and end cards naming event and entry, slow deliberate motion, 1080p H.264 + AAC, decode-checked and frames inspected at start/middle/end.

## Prompt-instability findings (runs v3-v7, all 850M)
- The same image with the prompt "Approve the invoice from Kestrel Supplies with an amount over 500 dollars." + `Reply with one line of JSON ... {"action":"click","cell":"<cell name>"}` answers F4 correctly when the invoice is already selected (tested twice, 4096 image tokens).
- In the loop the model drifts: it sometimes emits a ` thinking ...` block first and then a wrong cell (B1), sometimes re-selects the invoice, sometimes picks the wrong invoice (C2). Output is not stable enough for a two-step task yet.
- Raising maxTokens to 200 stopped the truncation but the thinking block itself is the problem: the model reasons, then answers the wrong thing.

## Next (do this first)
1. Move from llama-mtmd-cli to `llama-server` with the OpenAI-compatible endpoint and pass chat_template_kwargs {"enable_thinking": false}. The rules themselves say keep enable_thinking false, and the CLI has no flag for it. Keep the model loaded so each step is one HTTP call.
2. If thinking still leaks, wrap the answer: ask for the JSON on a single line, then post-process by taking the LAST {...} block in the output, not the first.
3. Only then re-run the task matrix.

## Milestone: two of three layouts pass end to end (28 Dec, evening)
Switched to llama-server with chat_template_kwargs {"enable_thinking": false}: clean JSON every time, ~31 s per image, model stays loaded.
Agent is now two-stage: locate on the gridded full screen, then verify the chosen tile on a 3x enlarged crop before clicking; a rejected cell is fed back as "already ruled out". After a click the agent compares the screenshot before and after; a click that changes nothing marks that cell dead so the model must move on. That dead-cell feedback is what unstuck the mirrored layout.

- approve / original: PASS. clicks B2 (verified), then F4. Checker: approved ["#1042"]. 2 clicks, 68 s of model time.
- approve / mirror: PASS. G2 (verified), G2 again (no change, marked dead), then C4. 3 clicks, 99 s.
- approve / relabel: FAIL so far. Three locate attempts all landed on button cells or the wrong invoice (G2, C4, C4) and the step ended unverified. Raised the attempt cap to 5; needs a re-run.

Note on runtime: one step with retries can exceed two minutes, which is longer than a single shell call here, so long runs need to be launched in the background and polled through the trace file.

## Relabel layout still failing; diagnosis so far
- Three locate attempts landed on G2 (a button) and C4 twice (an invoice, but the $96 one). The invoices in this layout sit in row 4 while the buttons sit in row 2, and the model keeps looking in the button row.
- A "list every tile you can see" pass does read the screen well (Reject / Approve / Hold and all four amounts, correctly), but it did not attach the pink cell labels, so it cannot yet be used as a locator without a better prompt.
- Next things to try, in order: (1) make the pink cell labels much larger and higher contrast, since they are only 22 px at 1280x800 and the model clearly struggles to read them in this layout; (2) ask the listing pass to start each line with the pink cell name; (3) raise the attempt cap to 8.
- Harness now survives long steps: the trace stores a pending step with its rejected cells and attempts, and the agent stops cleanly at --max-seconds, so a slow step continues in the next invocation.

## Milestone: full test matrix passes (28 Dec, late evening)
Architecture that finally worked, and it is simpler than the retry loop:
1. Screenshot. No DOM, no accessibility tree, no page data.
2. Candidate cells from pixels only: downscale to 80x50 greyscale, a cell counts as occupied when its 10x10 block varies. No coordinates hardcoded.
3. For each candidate, crop the cell, enlarge 3x, ask VisionPsy2 ONE yes/no question about the task.
4. Click only when exactly one tile answers yes. Zero matches = stop, target missing. Two matches = stop, ambiguous.
5. checker/check.mjs replays the recorded clicks in a fresh browser and reads the app state; it shares no code with the agent.

Checker verdicts, all pass: original (B2 then F4), mirror (G2 then C4), relabel (B4 then G2), missing (stop, 0 clicks), twins (stop, 0 clicks). 3 of 3 completed, 2 of 2 correct stops, 0 wrong clicks, about 115 s of model time per completed run, 45 s per stop case.

Why this beat the earlier design: the 850M model cannot name a cell reliably (it invents labels) but answers a single yes/no question about one tile reliably. Asking for coordinates was the mistake; asking for a judgement per tile works.

RESULTS.md is generated by scripts/results.mjs from the traces and verdicts, nothing hand-typed.

## Still to do
- Repo packaging: README with setup and run commands, device, model version, prompt, what each tool did. No secrets.
- Demo video, to the standard: narration, real footage, title and end card naming the event and entry, slow deliberate motion, 1080p H.264/AAC, decode-checked with frames inspected at start, middle and end.
- Project description for DoraHacks, 150 characters or so for the concept plus the longer body.
- Hand over to the hackathon agent for the actual submission (needs his accounts).

## Demo video done (28 Dec)
- Footage is a real recorded run (Playwright video of the live browser while the agent worked), not a slideshow.
- Cut: title card, scan footage, click footage, slow push on the relabelled layout, results card, end card naming the event and the track. 95.7 s, 1920x1080, H.264 CRF 19, AAC 48 kHz. Narration from main's voice tool, -2 dB to keep peaks off full scale.
- Rebuilt once because the first stretch/trim cut the end card off; video/build.sh now sizes each segment to the narration so the end card always lands. Decode-checked with ffmpeg -v error, frames inspected at 2 s, 48 s and 94 s.

# WatAI Adaptive NFE Demo

A standalone static demo of the patch-level NFE research predictor. It presents
ten recorded examples, four policies per example, executed patch decisions and
one original human-reviewed audio diagnostic. No backend, GPU, Python package
installation or model inference runs in the visitor's browser.

**Website:** https://adaptive-compute-for-tts.github.io/watai-adaptive-nfe-demo/

## Preview locally

From this repository, using any Python 3 installation:

```sh
python -m http.server 8000
```

Open http://localhost:8000/. Use HTTP rather than opening `index.html` directly,
because the example picker loads the JSON snapshot with `fetch`.

## Publish with GitHub Pages

The repository is public and belongs to `Adaptive-Compute-For-TTS`. In
**Settings → Pages**, select **Deploy from a branch**, branch **main**, folder
**/(root)**. The `.nojekyll` file makes this a plain static site. Subsequent
pushes to `main` update the website. See [GitHub's publishing-source guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

All asset references are relative, so the website also works at the GitHub
project path `/watai-adaptive-nfe-demo/`.

## Check the snapshot

Node.js 22 or later, with no package installation:

```sh
node --check app.js
node scripts/check-site.mjs
```

The static check verifies audio and report hashes, patch accounting, the
supported score schema, all local asset links, and that exactly one diagnostic
figure is included. Optional DOM interaction checks use an ignored test-only
dependency:

```sh
npm install --prefix .local/qa --ignore-scripts --no-audit --no-fund jsdom
node scripts/check-interactions.mjs http://localhost:8000/
```

These exercise all ten examples, score display, single-player event logic,
patch selection/seeking, reset, deep links and network failures. Media playback
is mocked: this does not verify browser audio decoding or visual/mobile layout.
The packaged audio preserves the original research demo's authenticated WAVs.

## Source and scope

- The source is the recorded November 30, 2026 research snapshot from
  [the training project](https://github.com/Adaptive-Compute-For-TTS/main/tree/rababb/feature/nfe-predictor-training/nfe-predictor-training).
- `data/demo.json` contains the displayed measurements and per-patch model
  scores. `data/provenance.json` records source hashes, checkpoint identity and
  asset checksums. No raw hidden vectors or local workstation paths are included.
- Forty policy recordings use 34 unique WAV files: six adaptive outputs are
  identical to their fixed32 references. The controller still makes each patch
  decision; a repeated budget is allowed.
- Each audio patch is 0.16 seconds of **output audio**, not a promise of 0.16
  seconds of generation time.
- Native default10 and explicit fixed4 use the same pinned SOAR checkpoint.
  The separate distilled four-NFE checkpoint is not tested here.
- Full-policy human quality verdicts are pending. WER, NISQA-TTS and evaluation
  counts are separate diagnostics; they do not establish an overall ranking.
- The model's 0–1 pass estimates are uncalibrated. Only 4/8/16/32 have supported
  training labels. The native10 recording is a comparison control.
- The single diagnostic figure is the original p001/seed43/patch0/NFE8 human
  failure, with review note “Weird sound.” That isolated-patch verdict does not
  label any new full adaptive trajectory.

## Files

- `index.html`, `styles.css`, `app.js`: website and interactions.
- `data/`: sanitized recorded measurements and provenance.
- `assets/audio/`: authenticated generated audio.
- `assets/figures/`: the one paired diagnostic figure.
- `assets/reports/`: comparison PDF and exact results CSV.
- `scripts/import-demo.py`: reproducible packaging from an authenticated local
  export and original figure. This uses the Python standard library only.

To import a new snapshot into a fresh checkout before `data/demo.json` exists:

```sh
python scripts/import-demo.py --source /path/to/export --figure /path/to/original-figure.png
```

The importer validates the original export inventory before copying assets and
keeps original measurements and unreviewed labels intact. It does not retrain
the model or generate new speech. The training repository remains separate.

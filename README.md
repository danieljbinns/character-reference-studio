# Character Reference Studio

Clickable early-pipeline app for building a five-image normalization set from reference photos. Static HTML/CSS/JS. No build step. Stops before LoRA training.

Live (noindex): https://danieljbinns.github.io/character-reference-studio/

Open `index.html` or from this folder:

```bash
python3 -m http.server 8765
```

Then visit `http://localhost:8765`. Version **2.1.0**.

## What works

1. **Upload** — local file picker and drag-and-drop, with a consent note for photos of real people. Each photo is downscaled in the browser to about 1024px JPEG for analysis and generation. Originals stay in memory or IndexedDB, never in localStorage. Work is saved in IndexedDB so a Connect redirect does not wipe the photos.
2. **Sign-in** — Pollinations Connect (BYOP). Use **Connect Pollen** (enter.pollinations.ai redirect) or **Paste key**. The `sk_` key stays in this tab (`sessionStorage` only). A publishable `pk_` App Key can be put in `<meta name="pollinations-app-key">` once one is registered with this page URL as a redirect URI; until then the fragment-flow fallback and paste-key path are used. Secret keys are never embedded in the app. The Pollinations credit badge stays in the footer.
3. **Analyze** — sends the original photos to `openai/gpt-5.4-nano` at `gen.pollinations.ai/v1/chat/completions` (OpenAI-compatible `image_url` content) and fills the seed-shot checklist, identity note, and captions. You can override any tag. Bad JSON is handled without wiping your photos.
4. **Generate** — the **Pollinations** button runs `black-forest-labs/flux.2-klein-4b` at about **0.005 pollen** per image (quest-payable). It posts `multipart/form-data` to `/v1/images/edits` with the **original** refs only (max 5, repeated `image=` fields). **Regenerate** and **Run all remaining** (one at a time) are included. Rate, flag/reject, and accept still work; accepted results count toward 5.
5. **Manual providers** — Grok Imagine, Gemini, and Flux (BFL) show a copyable prompt plus an upload-result-back control. Uploaded results count like generated ones.
6. **Export** — zip of originals + accepted views, matching `.txt` captions (trigger + class + varying details), and `log.json`. Uses JSZip from a CDN.
7. **Log** — a visible log of uploads (sizes before and after downscale), analyze and generate HTTP status/duration, saves, and errors. Copy or download the log. Keys are never logged.

## What is not included

- LoRA training, validation, or promotion to a real approved folder
- Automatic API calls to Grok, Gemini, or the Black Forest Labs API
- A registered `pk_` App Key for this GitHub Pages URL (optional; paste-key and the authorize redirect work without it)

## Tests

```bash
node --check app.js
node test/run-flow.mjs          # headless UI flow with mocked network
python3 test/real_e2e.py        # one real analysis + one Klein run (uses the shell env key, not the app)
```

## Privacy

All data stays in the browser except calls to Pollinations. Do not upload photos of real people without their consent.

## License

Private workflow tool for Daniel Binns, published as a noindex prototype.

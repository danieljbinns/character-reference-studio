# Character Reference Studio

Clickable early-pipeline app for building a five-image normalization set from reference photos. Static HTML/CSS/JS. No build step. Stops before LoRA training.

Live (noindex): https://danieljbinns.github.io/character-reference-studio/

Open `index.html` or from this folder:

```bash
python3 -m http.server 8765
```

Then visit `http://localhost:8765`. Version **2.2.0**.

## What works

1. **Prep images** — local file picker and drag-and-drop, with a consent note for photos of real people. Each file’s type, size in MB, and pixel dimensions are shown. JPEG, PNG, and WebP are accepted. HEIC/HEIF is decoded in the browser when possible (native decode, then a converter); otherwise a clear convert-to-JPEG/PNG/WebP message is shown. Per photo you can drag a crop box, rotate, exclude, or ask for an AI crop suggestion (a vision call). Suggestions appear as an overlay and do nothing until you approve, adjust, or reject them. Originals stay untouched in the browser; only the approved prepped copy is sent to Analyze and Generate. Work is saved in IndexedDB so a Connect redirect does not wipe the photos. A visible log records intake, prep, analyze, generate, and saves. Keys are never logged.
2. **Sign-in** — Pollinations Connect (BYOP). Use **Connect Pollen** (enter.pollinations.ai redirect) or **Paste key**. The `sk_` key stays in this tab (`sessionStorage` only). A publishable `pk_` App Key can be put in `<meta name="pollinations-app-key">` once one is registered with this page URL as a redirect URI; until then the fragment-flow fallback and paste-key path are used. Secret keys are never embedded in the app. The Pollinations credit badge stays in the footer.
3. **Analyze** — sends the **prepped** photos (not the originals) to `openai/gpt-5.4-nano` at `gen.pollinations.ai/v1/chat/completions` (OpenAI-compatible `image_url` content) and fills the seed-shot checklist, identity note, and captions. You can override any tag. Bad JSON is handled without wiping your photos.
4. **Generate** — the **Pollinations** button runs `black-forest-labs/flux.2-klein-4b` at about **0.005 pollen** per image (quest-payable). It posts `multipart/form-data` to `/v1/images/edits` with the **prepped** refs only (max 5, the first 5 included photos, repeated `image=` fields). **Regenerate** and **Run all remaining** (one at a time) are included. Rate, flag/reject, and accept still work; accepted results count toward 5.
5. **Manual providers** — Grok Imagine, Gemini, and Flux (BFL) show a copyable prompt plus an upload-result-back control. Uploaded results count like generated ones.
6. **Export** — zip of untouched originals + prepped working copies used for generation + accepted views, matching `.txt` captions (trigger + class + varying details), and `log.json`. Uses JSZip from a CDN.
7. **Log** — a visible log of intake (type, MB, pixels), prep actions, analyze and generate HTTP status/duration, saves, and errors. Copy or download the log. Keys are never logged.

Working copies sent to the API are downscaled in the browser to about 1024px JPEG (quality 0.85).

## Reference limits (checked 1 December 2026)

Documented in the in-app Help section as well.

- **This app** sends up to **5** refs per Klein generation (the first 5 included, not excluded, prepped photos). You can upload more; analysis can see all included photos, generation truncates to 5.
- **Pollinations, Klein 4B:** the live catalog entry for `black-forest-labs/flux.2-klein-4b` reports `max_reference_images: 10` and describes editing “up to 2.4 megapixels using reference pictures.” Source: [GET https://gen.pollinations.ai/image/models](https://gen.pollinations.ai/image/models) (fetched 1 Dec 2026). Pollinations documents that `max_reference_images` on [gen.pollinations.ai/docs](https://gen.pollinations.ai/docs) is the number of reference/vision images a model will accept, and that discovery responses win over upstream provider docs.
- **Black Forest Labs, Klein 4B and 9B:** up to **4** reference images (`input_image` … `input_image_4`) in both the API and the BFL playground. Sources: [BFL FLUX.2 technical specifications](https://help.bfl.ai/articles/6944273991-what-are-the-flux-2-technical-specifications) and [BFL prompt reference](https://docs.bfl.ai/guides/prompting_unified_reference).
- So “docs say up to 10” is the Pollinations catalog cap, not BFL’s native Klein limit of 4. This app’s cap of 5 sits between those two numbers. If a 5-ref request is rejected upstream, drop to 4 included photos and retry.
- **Media storage images:** up to 32 MiB; larger uploads return 413; unreadable images return 400. **media.pollinations.ai** multipart/raw uploads up to 400 MiB; base64 JSON uploads up to 100 MiB; 100 uploads/minute per account, then 429; 30-day file lifecycle. Sources: [APIDOCS.md](https://github.com/pollinations/pollinations/blob/main/APIDOCS.md) and [gen.pollinations.ai/docs](https://gen.pollinations.ai/docs) (Media Storage).
- **`POST /v1/images/edits`:** JSON image URLs or multipart file uploads, with repeated `image=` fields for multi-ref models including Klein 4B. No separate request-body size cap is documented for this endpoint (unlike the 25 MB cap on transcriptions). Same APIDOCS sources, “Multipart uploads in depth” and the edits endpoint reference.
- **Formats in this app:** JPEG, PNG, WebP; HEIC/HEIF when decodable. Pollinations does not publish a dedicated input-MIME list for edits. Output examples in the docs include JPEG, PNG, WebP, GIF, and SVG depending on the model. HEIC is not listed.
- **Klein output size on Pollinations:** at least 256 px per side and at most 2,359,296 total pixels (~2.4 MP). Default width in the image API is 1024. Source: APIDOCS.md `width` parameter notes for `black-forest-labs/flux.2-klein-4b`.
- **Recommendation:** a sharp, unobstructed face plus at least one full-body frame. Crop out other people, heavy props, and sunglasses that hide the eyes when you can. A long edge around 1024 px is enough.

## What is not included

- LoRA training, validation, or promotion to a real approved folder
- Automatic API calls to Grok, Gemini, or the Black Forest Labs API
- A registered `pk_` App Key for this GitHub Pages URL (optional; paste-key and the authorize redirect work without it)

## Tests

```bash
node --check app.js store.js
node test/run-flow.mjs          # headless UI flow with mocked network
python3 test/real_e2e.py        # one real analysis + one Klein run (uses the shell env key, not the app)
```

## Privacy

All data stays in the browser except calls to Pollinations. Do not upload photos of real people without their consent.

## License

Private workflow tool for Daniel Binns, published as a noindex prototype.

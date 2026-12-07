# Character Reference Studio

Clickable early-pipeline app for building a five-image normalization set from reference photos. Static HTML/CSS/JS. No build step. Stops before LoRA training.

Live (noindex): https://danieljbinns.github.io/character-reference-studio/

Open `index.html` or from this folder:

```bash
python3 -m http.server 8765
```

Then visit `http://localhost:8765`. Version **3.4.1**.

## What works

1. **Upload** — local file picker and drag-and-drop, with a consent note for photos of real people. JPEG, PNG, and WebP are accepted. HEIC/HEIF is decoded in the browser when possible; otherwise a convert message is shown. Each file is cloned into memory immediately so later review and save still have the bytes. Work is saved in IndexedDB as original Blobs (not data URLs). A visible log records intake, review, analyze, generate, and saves. Keys are never logged.
2. **Review (one by one)** — “Image 1 of N”: name, angle/framing chips (front, 3/4 left or right, profile left or right, back, high, low; and framing from extreme close-up to full body), notes, simple rotate and crop. A size frame shows the current crop’s pixels and MB against Klein’s min 256 px/side, ~2.4 MP output, and the 32 MiB upload cap, plus the file type, in green / yellow / red. Save, then Next. Default crop is the full image, so an uncropped photo is not re-encoded.
3. **Full-quality send files** — uncropped photos are sent to Flux as the original bytes with the real MIME type. Cropped or rotated photos are exported in the same format at full resolution (PNG stays PNG; JPEG at quality 0.95). Thumbnails are UI previews only. If a file is over 32 MiB, the app warns and lets you choose “keep full file” or “make a smaller API copy”; nothing is silently downscaled. A reduced copy may be used for the vision analysis call only, and is labeled in the log as “analysis preview only.”
4. **Sign-in** — Pollinations Connect (BYOP). Use **Connect Pollen** (enter.pollinations.ai redirect) or **Paste key**. The `sk_` key stays in this tab (`sessionStorage` only). A publishable `pk_` App Key can be put in `<meta name="pollinations-app-key">` once one is registered with this page URL as a redirect URI; until then the fragment-flow fallback and paste-key path are used. Secret keys are never embedded in the app. The Pollinations credit badge stays in the footer.
5. **Analyze** — submit **one image at a time** to the default vision model (`openai/gpt-5.4-nano` unless you change it). The structured prompt asks for angle, framing, expression, lighting, occlusions, and confidence, with explicit left/right and crop-point definitions. Review the tags, Approve or Edit, then move to the next. If the vision service blocks an image (content safety), you can still tag it yourself and approve. Bad JSON does not wipe your photos. **Decision rule (optional, v3.2.0):** a confidence threshold (default 0.7) below which a photo is marked “Needs your check” instead of auto-filling chips, and an optional second-opinion model that runs on low-confidence results (agreement raises trust; disagreement leaves it for you). Your own chip choices are never overwritten, and your tags are not sent to the model (neutral prompt).
6. **Recognition test** — a separate nav panel, not part of the pipeline. Load one local image (or pick an already uploaded photo), check one or more live Pollinations vision models, and run the same prompt side by side. Each card shows latency, a cost estimate, raw output, and structured tags. Mark which model was correct, and set any model as the Analyze default (saved in `localStorage`). A 422 content-filter on one model does not stop the others. Original bytes are sent unless the file is over the analysis size limit.
7. **Select 5** — if more than five photos are approved, a review screen suggests a coverage set (face close-up, varied angles, full body). You confirm the five refs that will be sent to Flux.
8. **Normalize** — every generated shot uses a standard plain light grey studio seamless background and a chosen outfit so the set is comparable. The default is blue jeans and a plain white t-shirt. v3.3.0 also offers **Basic underwear** (plain opaque full-coverage boxer-briefs/briefs, or a plain bra and briefs), **Yoga briefs + sports bra** (opaque athletic yoga shorts/briefs and a full-coverage sports bra), and **Other** (your own short clothing description). Those three are for body-shape reference and are gated by a confirmation checkbox: “These photos are of me (the account owner), an adult, and I consent to this edit.” Prompts ask for a neutral catalog or fitness-reference photo (standing A-pose or relaxed standing, neutral expression, even soft lighting, opaque full-coverage garments; no lingerie, lace, sheer fabric, or suggestive pose). Other prepends that framing to your text and appends “fully clothed in the described garments, opaque.” A client-side guard refuses descriptions that ask for nude, naked, topless, see-through, or no clothes; there is no nude or “nothing” option. If the provider content filter blocks a request, the app shows a clear message and logs it without retrying or rewording the prompt. Other background and clothing choices stay marked “coming later.” Pollinations runs `black-forest-labs/flux.2-klein-4b` at about **0.005 pollen** per image (quest-payable) with the five selected full-quality refs. Rate, accept, reject, regenerate, and **Run all remaining** (stops once five are accepted) are included.
9. **Manual providers** — Grok Imagine, Gemini, and ChatGPT Images show a copyable prompt plus an upload-result-back control. Uploaded results count like generated ones.
10. **Export** — zip of untouched originals, any full-quality send copies, accepted views, matching `.txt` captions, and `log.json`. Uses JSZip from a CDN.
11. **Log** — intake (type, MB, pixels), review saves, MIME type and byte size sent to Flux, analyze and generate HTTP status/duration, and errors. Copy or download the log. Keys are never logged.
12. **Create with prompt (v3.4.0, selection fix in v3.4.1)** — a separate nav panel, not part of the five-image pipeline. Upload new photos and/or pick any session uploads or normalized/generated shots (thumbnails, multi-select, up to 5, the same cap as Normalize). Write a prompt, choose a model (the same list as Normalize: Klein is the default at about 0.005 pollen; Schnell, FLUX.1.1 Pro, Kontext Pro, and FLUX.2 Flex are also offered), and a size (768×1024 portrait, 1024×1024 square, 1024×768 landscape, or 512×768). Generation uses the same Pollinations sign-in and `POST /v1/images/edits` multipart path as Normalize. Results can be downloaded or added back into the reference picker with **Use as reference**. Whenever a reference image is attached, the same consent checkbox as body-shape outfits is required: “These photos are of me (the account owner), an adult, and I consent to this edit.” The existing nude/clothing guard also runs on the prompt, and is extended to refuse sexual-act terms (for example sex, explicit, porn, doggy style, aroused, lingerie). There is a short refusal message; the prompt is not retried or reworded. v3.4.1 pre-selects normalized/generated shots (or, if there are none, photos already uploaded in this session) when you open the panel and nothing is selected, and shows the reason Generate is off directly under the button.

13. **Benchmark (Recognition test → Benchmark, v3.2.0)** — scores vision models against ground truth to decide which one Analyze should use. Sources: the built-in **synthetic set** (`bench/`, 16 fictional, fully clothed stylized images with `labels.json`; every label was checked by eye, framings are crops at defined cut lines, left/right pairs are mirrors) or **your own Review-labeled photos** (your chips are the truth; those photos are sent to the chosen vision models for the run, but your tags are not). Pick models, set concurrency and run; Stop cancels in flight (retries are 0). Each call records angle, framing, occlusions, confidence, latency, actual pollen from usage and HTTP status. The leaderboard shows angle / framing / both-correct accuracy, pollen per correct answer, median and p90 latency, failure and refusal rate, mean confidence when right vs wrong, and glasses/hat false alarms, plus an angle confusion matrix and confusion highlights (3/4 vs profile, left/right swaps). Recommendation rule: highest both-correct, ties by cost per correct, then latency. **Set as default analysis model** saves it. Export JSON or CSV. The last run is kept in `localStorage`. Left/right convention: “left” means the nose points toward the left edge of the frame. See `bench/RESULTS.md` for the first run.

## Reference limits (checked 1 December 2026)

Documented in the in-app Help section as well.

- **This app** sends up to **5** full-quality refs per Klein generation, chosen in the Select 5 step (or all approved photos if there are five or fewer).
- **Pollinations, Klein 4B:** the live catalog entry for `black-forest-labs/flux.2-klein-4b` reports `max_reference_images: 10` and describes editing “up to 2.4 megapixels using reference pictures.” Source: [GET https://gen.pollinations.ai/image/models](https://gen.pollinations.ai/image/models) (fetched 1 Dec 2026). Pollinations documents that `max_reference_images` on [gen.pollinations.ai/docs](https://gen.pollinations.ai/docs) is the number of reference/vision images a model will accept, and that discovery responses win over upstream provider docs.
- **Black Forest Labs, Klein 4B and 9B:** up to **4** reference images (`input_image` … `input_image_4`) in both the API and the BFL playground. Sources: [BFL FLUX.2 technical specifications](https://help.bfl.ai/articles/6944273991-what-are-the-flux-2-technical-specifications) and [BFL prompt reference](https://docs.bfl.ai/guides/prompting_unified_reference).
- So “docs say up to 10” is the Pollinations catalog cap, not BFL’s native Klein limit of 4. This app’s cap of 5 sits between those two numbers. If a 5-ref request is rejected upstream, drop to 4 included photos and retry.
- **Media storage images:** up to 32 MiB; larger uploads return 413; unreadable images return 400. **media.pollinations.ai** multipart/raw uploads up to 400 MiB; base64 JSON uploads up to 100 MiB; 100 uploads/minute per account, then 429; 30-day file lifecycle. Sources: [APIDOCS.md](https://github.com/pollinations/pollinations/blob/main/APIDOCS.md) and [gen.pollinations.ai/docs](https://gen.pollinations.ai/docs) (Media Storage).
- **`POST /v1/images/edits`:** JSON image URLs or multipart file uploads, with repeated `image=` fields for multi-ref models including Klein 4B. No separate request-body size cap is documented for this endpoint (unlike the 25 MB cap on transcriptions). Same APIDOCS sources, “Multipart uploads in depth” and the edits endpoint reference.
- **Formats in this app:** JPEG, PNG, WebP; HEIC/HEIF when decodable. Pollinations does not publish a dedicated input-MIME list for edits. Output examples in the docs include JPEG, PNG, WebP, GIF, and SVG depending on the model. HEIC is not listed.
- **Klein output size on Pollinations:** at least 256 px per side and at most 2,359,296 total pixels (~2.4 MP). Default width in the image API is 1024. Source: APIDOCS.md `width` parameter notes for `black-forest-labs/flux.2-klein-4b`.
- **Recommendation:** a sharp, unobstructed face close-up plus varied angles plus at least one full-body frame. Crop out other people, heavy props, and sunglasses that hide the eyes when you can. Do not downscale refs for Flux; send the original or a same-format full-quality crop.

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

# Character Reference Studio — wireframe

Private clickable UI prototype for the **early pipeline** of Character Reference Studio. It is a static HTML/CSS/JS sketch so you can walk through the flow in a browser. It is **not** the training app, and it is **not** deployed.

Open `index.html` directly, or from this folder run:

```bash
python3 -m http.server 8765
```

Then visit `http://localhost:8765`. No build step, no dependencies.

## Stages this wireframe covers

1. **Upload reference photos** — local file picker and drag-and-drop, with thumbnails. Photos stay in the browser tab (object URLs only). There is a consent note and checkbox for photos of real people.
2. **Image analysis** — seed-shot checklist (front close-up, front full body, left and right three-quarter close-ups, profile, three-quarter waist-up, back full body). You can tag each upload by hand. **Analyze** fills placeholder tags only; it does not run a model. Covered shots are marked, and the next needed shot is highlighted.
3. **Five-image normalization goal** — progress shows *X of 5* accepted results. Each generation slot has provider buttons: **Grok Imagine**, **Gemini**, **Flux**, and **Pollinations** (with a placeholder cost of `~0.005 pollen/img`). The buttons only highlight a choice. **Generate** shows a “not wired yet” notice and adds a placeholder card so you can rate (1–5 stars), flag/reject with a reason, or accept. Only accepted results count toward the five. An accept/reject log is at the bottom.

The prototype stops here. It does not include LoRA training, captions, a validation phase, or promotion from staging to a real approved folder.

## What is not wired

- No API calls, no `fetch`, no XHR, and no external scripts, fonts, or images.
- Provider buttons do not start a run.
- **Generate** does not create an image. It only adds a placeholder so the review UI can be clicked.
- Manual consumer-app mode (copy a prompt, run it in Grok/Gemini/etc., upload the result back) is noted as later work and is not in this UI.
- Face-lock is mentioned as a reminder only. Originals are listed; they are never sent anywhere.
- Nothing is published. GitHub Pages should stay off.

## Design notes used

Research-based starting points from the parked-app brainstorm (not locked in):

- Keep stages separate, with human approval between them.
- Face-lock from the original references; do not chain generated outputs as new refs.
- Staging and an accept/reject log before anything would be approved for training.
- Seed shot list as above; later builds would expand toward ~25 views.
- Private test builds should use only photos you own, with consent for real people.

## License

Private prototype for Daniel Binns. Not for public release.

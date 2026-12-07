/* Character Reference Studio v3.3.0
   Sequential review, per-image analysis, recognition test + benchmark, select-5, full-quality refs to Flux.
   Never logs secret keys. */
(function () {
  "use strict";

  var VERSION = "3.3.0";
  var MAX_REFS = 5;
  var GOAL = 5;
  var KLEIN_COST = 0.005;
  var GEN_URL = "https://gen.pollinations.ai";
  var ENTER_URL = "https://enter.pollinations.ai";
  var ANALYZE_PATH = "/v1/chat/completions";
  var EDIT_PATH = "/v1/images/edits";
  var ANALYZE_MODEL_DEFAULT = "openai/gpt-5.4-nano";
  var ANALYZE_MODEL_STORE = "crs.analyze.model";
  var TEXT_MODELS_URL = "https://gen.pollinations.ai/text/models";
  var DECISION_STORE = "crs.decision.rule";
  var BENCH_STORE = "crs.bench.last";
  var BENCH_NEUTRAL_TEXT = "Analyze this single reference photo for angle and framing.";
  var GENERATE_MODEL = "black-forest-labs/flux.2-klein-4b";
  var KEY_STORE = "crs.pollinations.sk";
  var STATE_STORE = "crs.pollinations.state";
  var CONNECT_BUDGET = 0.25;
  var CONNECT_EXPIRY_DAYS = 7;
  var CONNECT_MODELS = "openai/gpt-5.4-nano,black-forest-labs/flux.2-klein-4b,flux,kontext";
  var ANALYZE_PREVIEW_BYTES = 4 * 1024 * 1024;
  var ANALYZE_PREVIEW_DIM = 2048;
  var ANGLE_CLASSES = ["front", "3/4 left", "3/4 right", "profile left", "profile right", "back", "high", "low"];
  var FRAMING_CLASSES = ["extreme close-up", "close-up/head", "head-and-shoulders", "half body", "three-quarter body", "full body"];
  var ANGLE_CHIPS = ANGLE_CLASSES.concat(["other"]);
  var FRAMING_CHIPS = FRAMING_CLASSES.concat(["other"]);
  var RECOMMENDED_MODELS = [
    "openai/gpt-5-nano",
    "openai/gpt-6-luna",
    "z-ai/glm-5.3-flash",
    "deepseek/deepseek-v4.1-flash",
    "openai/gpt-5.4-nano"
  ];
  var BG_PROMPT = {
    "grey-seamless": "plain light grey studio seamless background, even soft lighting"
  };
  var CLOTHING_PROMPT = {
    "jeans-white-tee": "wearing blue jeans and a plain white t-shirt"
  };
  var BODY_REF_CLOTHING = {
    "basic-underwear": true,
    "yoga-briefs-sports-bra": true,
    "other": true
  };
  var BODY_REF_STYLE = "This is a neutral catalog or fitness-reference photograph for body-shape and character consistency, not a fashion, glamour, or intimate image. Pose: neutral standing A-pose or relaxed standing. Neutral expression. Even, soft studio lighting. Opaque, full-coverage garments only. No lingerie, no lace, no sheer or see-through fabric, no suggestive or sexualized pose or styling.";
  var CLOTHING_BODY_PROMPT = {
    "basic-underwear": "The person is wearing plain, opaque, full-coverage everyday underwear in a neutral color: fitted boxer-briefs or briefs, or for a woman a plain opaque full-coverage bra and briefs. Not lingerie. No lace, no sheer fabric, no thong.",
    "yoga-briefs-sports-bra": "The person is wearing a plain, opaque, full-coverage athletic sports bra and fitted yoga shorts or yoga briefs in a neutral color. Athletic / fitness-reference clothing only. No lingerie, no lace, no sheer fabric, no revealing cut."
  };
  var NUDE_GUARD_RE = /\b(nude|nudity|nudist|naked|topless|shirtless|bottomless|unclothed|undressed|nude-?edit)\b|see[\s-]?through|\bno\s+clothes\b|\bno\s+clothing\b|without\s+clothes|without\s+clothing|wearing\s+nothing|nothing\s+on\b|in\s+the\s+nude|birthday\s+suit/i;

  var SHOTS = [
    { id: "front-close", label: "Front close-up", framing: "Head and shoulders, facing camera", group: "front" },
    { id: "three-quarter", label: "Three-quarter", framing: "Chest up, 45-degree angle", group: "front" },
    { id: "profile", label: "Profile", framing: "Side view, head and shoulders", group: "side" },
    { id: "full-body", label: "Full body", framing: "Head to toe, standing", group: "full" },
    { id: "back", label: "Back", framing: "From behind, head to waist or full", group: "back" }
  ];

  var PROVIDERS = [
    { id: "pollinations", label: "Pollinations", wired: true, models: "FLUX.2 Klein 4B", note: "About " + KLEIN_COST + " pollen per image, quest-payable." },
    { id: "grok", label: "Grok Imagine", wired: false, models: "Manual", note: "Copy the prompt, then upload the result." },
    { id: "chatgpt", label: "ChatGPT Images", wired: false, models: "Manual", note: "Copy the prompt, then upload the result." },
    { id: "gemini", label: "Gemini", wired: false, models: "Manual", note: "Copy the prompt, then upload the result." }
  ];

  // ... (full file content truncated in this call for brevity - the real push will use the file)

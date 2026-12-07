/* Character Reference Studio v3.4.1
   Sequential review, per-image analysis, recognition test + benchmark, create-with-prompt, select-5, full-quality refs to Flux.
   Never logs secret keys. */
(function () {
  "use strict";

  var VERSION = "3.4.1";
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
  var SEXUAL_GUARD_RE = /\b(sex|sexual|sexually|sexualized|sexualised|explicit|porn(?:ography|ographic)?|porno|nsfw|xxx|doggy[\s-]?style|doggystyle|aroused|arousal|lingerie|intercourse|orgasm|ejaculat\w*|blow[\s-]?job|hand[\s-]?job|fuck(?:ing|ed|s)?|masturbat\w*|erotic|lewd|slutty|anal\b|oral[\s-]?sex|cowgirl|missionary|horny|moan(?:ing|s)?|penetrat\w*|genitals?|vagina|penis|\bcock\b|pussy|whore|hentai|cumshot|creampie|pegging|bdsm|bondage|begging for it)\b/i;
  var CREATE_MODELS = [
    { id: "black-forest-labs/flux.2-klein-4b", label: "FLUX.2 Klein 4B", cost: 0.005 },
    { id: "black-forest-labs/flux.1-schnell", label: "FLUX.1 Schnell", cost: 0.002 },
    { id: "black-forest-labs/flux.1.1-pro", label: "FLUX.1.1 Pro", cost: 0.03 },
    { id: "black-forest-labs/flux.1-kontext-pro", label: "FLUX.1 Kontext Pro", cost: 0.03 },
    { id: "black-forest-labs/flux.2-flex", label: "FLUX.2 Flex", cost: 0.0375 }
  ];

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

  var fileMap = {};
  var objectUrls = {};
  var reviewCrop = { x: 0, y: 0, w: 1, h: 1 };
  var reviewRotation = 0;
  var cropDrag = null;
  var persistTimer = null;
  var auth = { el: null, key: null };
  var lastGenerateRefs = [];

  var els = {};
  function bindEls() {
    var ids = [
      "connect-slot", "fallback-connect", "paste-key-btn", "auth-status", "fallback-disconnect",
      "key-form", "key-input", "key-cancel", "key-err", "toast",
      "consent", "drop", "file-input", "pick-btn", "intake-note", "photo-count", "clear-photos",
      "photo-grid", "to-review", "stage1-hint",
      "review-title", "review-stage", "review-canvas", "crop-box",
      "review-rotate-left", "review-rotate-right", "review-reset-crop", "review-ai-crop", "review-bg-remove",
      "size-frame", "size-frame-type", "size-frame-dims", "size-frame-bytes", "size-frame-limits", "size-frame-status",
      "overlimit-box", "overlimit-actions", "keep-full-btn", "shrink-for-api-btn",
      "review-name", "angle-chips", "framing-chips", "review-notes", "review-hint",
      "review-back", "review-exclude", "review-save", "review-next",
      "analyze-title", "analyze-preview", "analyze-file-meta", "analyze-btn", "analyze-note", "analyze-cost",
      "analyze-result", "analyze-angle", "analyze-framing", "analyze-shot", "analyze-expression", "analyze-lighting",
      "analyze-occ-glasses", "analyze-occ-hat", "analyze-occ-hands", "analyze-confidence", "analyze-caption",
      "identity-line", "analyze-edit", "analyze-approve", "to-recog-from-analyze",
      "nav-test", "recog-preview", "recog-preview-empty", "recog-file-meta", "recog-pick-btn", "recog-file-input",
      "nav-cropcheck", "cc-drop", "cc-file-input", "cc-pick-btn", "cc-intake-note", "cc-review",
      "cc-review-stage", "cc-review-canvas", "cc-crop-box", "cc-size-frame", "cc-size-type", "cc-size-dims", "cc-size-bytes", "cc-size-status",
      "cc-rotate-left", "cc-rotate-right", "cc-reset-crop", "cc-ai-suggest", "cc-download-orig", "cc-download-crop", "cc-prev", "cc-next", "cc-reset", "cc-counter", "cc-log",
      "recog-existing", "recog-refresh", "recog-recommend", "recog-clear", "recog-official", "recog-hide-paid",
      "recog-hide-down", "recog-search", "recog-model-list", "recog-catalog-meta", "recog-default", "recog-default-id",
      "recog-run", "recog-reset-default", "recog-mode-single", "recog-mode-bench", "recog-single-run", "bench-source", "bench-synth-n", "bench-own-n", "bench-source-hint", "bench-concurrency", "bench-estimate", "bench-run", "bench-stop", "bench-progress", "bench-note", "bench-results", "bench-summary", "bench-leaderboard", "bench-set-default", "bench-export-json", "bench-export-csv", "bench-matrix-model", "bench-matrix", "bench-highlights", "rule-threshold", "rule-second", "rule-second-model", "rule-models", "recog-note", "recog-results", "recog-results-summary", "recog-results-grid",
      "select-hint", "select-grid", "confirm-select",
      "norm-background", "norm-clothing", "norm-other-box", "norm-clothing-other", "norm-other-hint", "norm-body-consent-box", "norm-body-consent", "norm-body-consent-hint",
      "goal-fill", "goal-count", "goal-slots", "gen-shot", "custom-outfit", "gen-model", "gen-model-info", "gen-size", "gen-seed", "gen-next-hint", "provider-row",
      "cost-estimate", "manual-box", "manual-prompt", "copy-prompt-btn", "manual-upload",
      "generate-btn", "run-all-btn", "gen-notice", "results-empty", "results",
      "log-list", "done-banner", "export-btn", "export-btn-always", "reset-btn", "global-reset",
      "nav-create", "create-max-refs", "create-pick-btn", "create-file-input", "create-upload-hint",
      "create-upload-grid", "create-norm-grid", "create-ref-count", "create-prompt", "create-model", "create-size",
      "create-consent-box", "create-consent", "create-consent-hint", "create-cost", "create-generate-btn",
      "create-ready-hint", "create-notice", "create-results-empty", "create-results",
      "live-log", "save-status", "copy-log-btn", "download-log-btn"
    ];
    ids.forEach(function (id) {
      var key = id.replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
      els[key] = document.getElementById(id);
    });
    els.connectSlot = document.getElementById("connect-slot");
    els.fbConnect = document.getElementById("fallback-connect");
    els.fbDisconnect = document.getElementById("fallback-disconnect");
    els.pasteKeyBtn = document.getElementById("paste-key-btn");
    els.authStatus = document.getElementById("auth-status");
    els.keyForm = document.getElementById("key-form");
    els.keyInput = document.getElementById("key-input");
    els.keyCancel = document.getElementById("key-cancel");
    els.keyErr = document.getElementById("key-err");
  }

  var state = blankState();

  function nextId(prefix) {
    return prefix + "-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  function blankState() {
    return {
      stage: 1,
      consent: false,
      photos: [],
      reviewIndex: 0,
      analyzeIndex: 0,
      selectedIds: [],
      suggestedIds: [],
      identity: "",
      classWord: "person",
      trigger: "crswxyz",
      genShotId: SHOTS[0].id,
      providerId: "pollinations",
      normBackground: "grey-seamless",
      normClothing: "jeans-white-tee",
      customOutfit: "",
      genModel: "black-forest-labs/flux.2-klein-4b",
      genSize: "768x1024",
      genSeed: "",
      normClothingOther: "",
      normBodyConsent: false,
      results: [],
      log: [],
      liveLog: [],
      createPrompt: "",
      createModel: GENERATE_MODEL,
      createSize: "768x1024",
      createConsent: false,
      createSelected: [],
      createUploads: [],
      createResults: [],
      createBusy: false
    };
  }

  function lg(level, event, detail, extra) {
    var entry = (window.CRSUtil ? CRSUtil.log(level, event, detail, extra) : { t: new Date().toISOString(), level: level, event: event, detail: detail });
    state.liveLog = window.CRSUtil ? CRSUtil.getLog() : state.liveLog.concat([entry]);
    renderLiveLog();
    return entry;
  }

  function renderLiveLog() {
    if (!els.liveLog) return;
    var rows = (window.CRSUtil ? CRSUtil.getLog() : state.liveLog).slice(-80);
    els.liveLog.innerHTML = rows.map(function (e) {
      return "<li class=\"log-" + escapeHtml(e.level) + "\"><time>" + escapeHtml(e.t) + "</time> <strong>" + escapeHtml(e.event) + "</strong> " + escapeHtml(e.detail) + "</li>";
    }).join("") || "<li class=\"muted\">No log yet.</li>";
    els.liveLog.scrollTop = els.liveLog.scrollHeight;
  }

  function setSaveStatus(text) {
    if (els.saveStatus) els.saveStatus.textContent = text || "";
  }

  function persistState() {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(runPersist, 250);
  }

  function metaForSave() {
    return {
      version: VERSION,
      stage: state.stage,
      consent: state.consent,
      reviewIndex: state.reviewIndex,
      analyzeIndex: state.analyzeIndex,
      selectedIds: state.selectedIds.slice(),
      suggestedIds: state.suggestedIds.slice(),
      identity: state.identity,
      classWord: state.classWord,
      trigger: state.trigger,
      genShotId: state.genShotId,
      providerId: state.providerId,
      normBackground: state.normBackground,
      normClothing: state.normClothing,
      normClothingOther: state.normClothingOther,
      normBodyConsent: !!state.normBodyConsent,
      createPrompt: state.createPrompt || "",
      createModel: state.createModel || GENERATE_MODEL,
      createSize: state.createSize || "768x1024",
      createConsent: !!state.createConsent,
      createSelected: (state.createSelected || []).slice(),
      createUploads: (state.createUploads || []).map(function (p) {
        var copy = {};
        Object.keys(p).forEach(function (k) { copy[k] = p[k]; });
        return copy;
      }),
      createResults: (state.createResults || []).map(function (r) {
        var copy = {};
        Object.keys(r).forEach(function (k) {
          if (k !== "dataUrl" && k !== "imageUrl") copy[k] = r[k];
        });
        return copy;
      }),
      photos: state.photos.map(function (p) {
        var copy = {};
        Object.keys(p).forEach(function (k) {
          if (k !== "thumbUrl" && k !== "previewUrl") copy[k] = p[k];
        });
        return copy;
      }),
      results: state.results.map(function (r) {
        var copy = {};
        Object.keys(r).forEach(function (k) {
          if (k !== "dataUrl" && k !== "imageUrl") copy[k] = r[k];
        });
        return copy;
      }),
      log: state.log,
      savedAt: new Date().toISOString()
    };
  }

  function filesForSave() {
    var files = {};
    state.photos.forEach(function (p) {
      if (fileMap["orig:" + p.id]) files["orig:" + p.id] = fileMap["orig:" + p.id];
      if (fileMap["send:" + p.id]) files["send:" + p.id] = fileMap["send:" + p.id];
      if (fileMap["thumb:" + p.id]) files["thumb:" + p.id] = fileMap["thumb:" + p.id];
    });
    state.results.forEach(function (r) {
      if (fileMap["result:" + r.id]) files["result:" + r.id] = fileMap["result:" + r.id];
    });
    (state.createUploads || []).forEach(function (p) {
      if (fileMap["create:" + p.id]) files["create:" + p.id] = fileMap["create:" + p.id];
      if (fileMap["createthumb:" + p.id]) files["createthumb:" + p.id] = fileMap["createthumb:" + p.id];
    });
    (state.createResults || []).forEach(function (r) {
      if (fileMap["create-result:" + r.id]) files["create-result:" + r.id] = fileMap["create-result:" + r.id];
    });
    return files;
  }

  function runPersist() {
    if (!window.CRSUtil) return;
    setSaveStatus("Saving…");
    CRSUtil.saveBundle(metaForSave(), filesForSave()).then(function (res) {
      setSaveStatus(res && res.ok ? "Saved in this browser" : "Save failed");
    });
  }

  function shotById(id) {
    for (var i = 0; i < SHOTS.length; i++) if (SHOTS[i].id === id) return SHOTS[i];
    return null;
  }

  function providerById(id) {
    for (var i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === id) return PROVIDERS[i];
    return PROVIDERS[0];
  }

  function acceptedResults() {
    return state.results.filter(function (r) { return r.status === "accepted" && (r.dataUrl || r.imageUrl || fileMap["result:" + r.id]); });
  }

  function coveredShotIds() {
    var ids = {};
    acceptedResults().forEach(function (r) { ids[r.shotId] = true; });
    return ids;
  }

  function nextNeededShots() {
    var have = coveredShotIds();
    return SHOTS.filter(function (s) { return !have[s.id]; });
  }

  function nextNeededShot() {
    return nextNeededShots()[0] || SHOTS[0];
  }

  function includedPhotos() {
    return state.photos.filter(function (p) { return !p.excluded; });
  }

  function reviewedPhotos() {
    return includedPhotos().filter(function (p) { return p.reviewed; });
  }

  function approvedPhotos() {
    return includedPhotos().filter(function (p) { return p.analysis && p.analysis.approved; });
  }

  function photoById(id) {
    for (var i = 0; i < state.photos.length; i++) if (state.photos[i].id === id) return state.photos[i];
    return null;
  }

  function originalFile(photo) {
    return photo ? fileMap["orig:" + photo.id] : null;
  }

  function sendFile(photo) {
    if (!photo) return null;
    return fileMap["send:" + photo.id] || fileMap["orig:" + photo.id] || null;
  }

  function selectedRefPhotos() {
    var ids = state.selectedIds.length ? state.selectedIds : approvedPhotos().map(function (p) { return p.id; });
    return ids.map(photoById).filter(Boolean).filter(function (p) { return !p.excluded; }).slice(0, MAX_REFS);
  }

  function rememberUrl(key, blob) {
    if (objectUrls[key]) URL.revokeObjectURL(objectUrls[key]);
    if (!blob) { delete objectUrls[key]; return ""; }
    var url = URL.createObjectURL(blob);
    objectUrls[key] = url;
    return url;
  }

  function thumbUrl(photo) {
    if (!photo) return "";
    var blob = fileMap["thumb:" + photo.id];
    if (!blob) return "";
    if (!objectUrls["thumb:" + photo.id]) rememberUrl("thumb:" + photo.id, blob);
    return objectUrls["thumb:" + photo.id];
  }

  function showToast(message) {
    if (!els.toast) return;
    els.toast.hidden = false;
    els.toast.textContent = message;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { els.toast.hidden = true; }, 4200);
  }

  function setNotice(el, text, warn) {
    if (!el) return;
    if (!text) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.textContent = text;
    el.classList.toggle("warn", !!warn);
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function formatTime(d) {
    function pad(n) { return n < 10 ? "0" + n : String(n); }
    return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
  }

  function randomToken() {
    var b = crypto.getRandomValues(new Uint8Array(24)), s = "";
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function randomSeed() {
    var a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] % 2147483647;
  }

  function appKey() {
    var meta = document.querySelector("meta[name=\"pollinations-app-key\"]");
    var v = meta && meta.content ? meta.content.trim() : "";
    return /^pk_[A-Za-z0-9_\-]+$/.test(v) ? v : "";
  }

  function redirectUri() {
    return location.origin + location.pathname;
  }

  function currentKey() {
    if (auth.el && auth.el.apiKey) return auth.el.apiKey;
    return auth.key;
  }

  function setFallbackKey(k) {
    auth.key = k || null;
    if (k) sessionStorage.setItem(KEY_STORE, k);
    else sessionStorage.removeItem(KEY_STORE);
    updateAuthUi();
  }

  function updateAuthUi() {
    var connected = !!currentKey();
    var usingWidget = !!auth.el;
    if (els.fbConnect) els.fbConnect.hidden = usingWidget || connected;
    if (els.pasteKeyBtn) els.pasteKeyBtn.hidden = usingWidget && connected;
    if (els.fbDisconnect) els.fbDisconnect.hidden = usingWidget || !connected;
    if (els.authStatus) {
      els.authStatus.hidden = !connected;
      els.authStatus.textContent = connected ? "Pollen connected" : "";
    }
  }

  function startFragmentConnect() {
    var st = randomToken();
    sessionStorage.setItem(STATE_STORE, st);
    lg("info", "auth", "Redirecting to enter.pollinations.ai to connect Pollen. Saving work first.");
    var models = CONNECT_MODELS.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    var currentModel = getAnalyzeModel();
    if (models.indexOf(currentModel) < 0) models.unshift(currentModel);
    var p = new URLSearchParams({
      redirect_uri: redirectUri(),
      state: st,
      models: models.join(","),
      budget: String(CONNECT_BUDGET),
      expiry: String(CONNECT_EXPIRY_DAYS)
    });
    var client = appKey();
    if (client) p.set("client_id", client);
    var target = ENTER_URL + "/authorize?" + p.toString();
    var went = false;
    function go() { if (went) return; went = true; location.href = target; }
    var saveP = (window.CRSUtil ? CRSUtil.saveBundle(metaForSave(), filesForSave()) : Promise.resolve());
    saveP.then(go, go);
    setTimeout(go, 2000);
  }

  function handleFragmentReturn() {
    var rawHash = location.hash || "";
    var search = location.search || "";
    var h = new URLSearchParams(rawHash.charAt(0) === "#" ? rawHash.slice(1) : rawHash);
    var q = new URLSearchParams(search.charAt(0) === "?" ? search.slice(1) : search);
    if (!h.has("api_key") && !h.has("error") && !q.has("api_key") && !q.has("error")) {
      if (rawHash.length > 1) lg("info", "auth", "Returned with a URL fragment, but it did not contain an API key.");
      return;
    }
    var expected = sessionStorage.getItem(STATE_STORE);
    sessionStorage.removeItem(STATE_STORE);
    history.replaceState(null, "", location.pathname);
    var err = h.get("error") || q.get("error");
    if (err) {
      lg("error", "auth", "Connection was cancelled (" + err + ").");
      showToast("Connection was cancelled (" + err + ").");
      return;
    }
    var st = h.get("state") || q.get("state");
    if (expected && st && st !== expected) {
      lg("error", "auth", "Connection failed a security check (state mismatch).");
      showToast("Connection failed a security check. Try again.");
      return;
    }
    var k = h.get("api_key") || q.get("api_key");
    if (k && k.indexOf("sk_") === 0) {
      setFallbackKey(k);
      lg("info", "auth", "Pollen key received from the redirect and stored in this tab only.");
    }
  }

  function initAuth() {
    var key = appKey();
    if (key && els.connectSlot) {
      var el = document.createElement("polli-connect");
      el.setAttribute("app-key", key);
      el.setAttribute("budget", String(CONNECT_BUDGET));
      el.setAttribute("expiry", String(CONNECT_EXPIRY_DAYS));
      el.setAttribute("models", CONNECT_MODELS);
      el.addEventListener("change", function () {
        auth.key = el.apiKey || auth.key;
        updateAuthUi();
      });
      els.connectSlot.appendChild(el);
      auth.el = el;
      var ready = window.customElements ? customElements.whenDefined("polli-connect") : Promise.reject();
      var timeout = new Promise(function (_, rej) { setTimeout(rej, 10000); });
      Promise.race([ready, timeout]).then(function () {
        if (el.apiKey) auth.key = el.apiKey;
        updateAuthUi();
      }).catch(function () {
        el.remove();
        auth.el = null;
        setFallbackKey(sessionStorage.getItem(KEY_STORE));
      });
    } else {
      setFallbackKey(sessionStorage.getItem(KEY_STORE));
    }
    handleFragmentReturn();
    updateAuthUi();
  }

  function requireKey() {
    if (currentKey()) return true;
    showToast("Connect Pollen or paste your key first.");
    if (els.keyForm) els.keyForm.hidden = false;
    return false;
  }

  function canEnterReview() {
    return !!state.consent && includedPhotos().length > 0;
  }

  function canEnterAnalyze() {
    return canEnterReview() && reviewedPhotos().length > 0 && reviewedPhotos().length === includedPhotos().length;
  }

  function canEnterSelect() {
    return approvedPhotos().length > MAX_REFS;
  }

  function canEnterNormalize() {
    if (approvedPhotos().length === 0) return false;
    if (approvedPhotos().length <= MAX_REFS) return true;
    return state.selectedIds.length === MAX_REFS;
  }

  function isTestStage(n) {
    return n === "test" || n === 6 || n === "6";
  }

  function isCropCheckStage(n) {
    return n === "cropcheck";
  }

  function isCreateStage(n) {
    return n === "create";
  }

  function hideToolPanels() {
    var testPanel = document.getElementById("stage-test");
    if (testPanel) testPanel.hidden = true;
    if (els.navTest) els.navTest.classList.remove("is-active");
    var createPanel = document.getElementById("stage-create");
    if (createPanel) createPanel.hidden = true;
    if (els.navCreate) els.navCreate.classList.remove("is-active");
    var ccPanel = document.getElementById("stage-cropcheck");
    if (ccPanel) ccPanel.hidden = true;
    if (els.navCropcheck) els.navCropcheck.classList.remove("is-active");
  }

  function pipelineEnable(i) {
    return i === 1 || (i === 2 && canEnterReview()) || (i === 3 && canEnterAnalyze()) || (i === 4 && (canEnterSelect() || approvedPhotos().length > MAX_REFS)) || (i === 5 && canEnterNormalize());
  }

  function setStage(n) {
    if (isCropCheckStage(n) || isTestStage(n) || isCreateStage(n)) {
      state.stage = isCropCheckStage(n) ? "cropcheck" : (isCreateStage(n) ? "create" : "test");
      [1, 2, 3, 4, 5].forEach(function (i) {
        var panel = document.getElementById("stage-" + i);
        if (panel) panel.hidden = true;
        var btn = document.getElementById("nav-" + i);
        if (btn) {
          btn.classList.remove("is-active");
          btn.disabled = !pipelineEnable(i);
        }
      });
      hideToolPanels();
      if (state.stage === "cropcheck") {
        var ccPanel = document.getElementById("stage-cropcheck");
        if (ccPanel) ccPanel.hidden = false;
        if (els.navCropcheck) els.navCropcheck.classList.add("is-active");
      } else if (state.stage === "test") {
        var testPanel = document.getElementById("stage-test");
        if (testPanel) testPanel.hidden = false;
        if (els.navTest) els.navTest.classList.add("is-active");
        openRecognitionTest();
      } else {
        var createPanel = document.getElementById("stage-create");
        if (createPanel) createPanel.hidden = false;
        if (els.navCreate) els.navCreate.classList.add("is-active");
        autoSelectCreateRefs();
        renderCreate();
      }
      render();
      persistState();
      return;
    }
    n = Number(n) || 1;
    if (n >= 2 && !canEnterReview()) {
      showToast("Add at least one photo and confirm consent first.");
      n = 1;
    } else if (n >= 3 && !canEnterAnalyze()) {
      showToast("Finish reviewing and saving each photo first.");
      n = 2;
    } else if (n === 4 && !canEnterSelect()) {
      if (canEnterNormalize()) n = 5;
      else { showToast("Approve each analyzed photo first."); n = 3; }
    } else if (n >= 5 && !canEnterNormalize()) {
      if (canEnterSelect()) n = 4;
      else { showToast("Approve photos first, then select five if you have more than five."); n = Math.min(n, 3); }
    }
    if (n === 5 && approvedPhotos().length <= MAX_REFS && !state.selectedIds.length) {
      state.selectedIds = approvedPhotos().map(function (p) { return p.id; });
    }
    state.stage = n;
    hideToolPanels();
    [1, 2, 3, 4, 5].forEach(function (i) {
      var panel = document.getElementById("stage-" + i);
      if (panel) panel.hidden = i !== n;
      var btn = document.getElementById("nav-" + i);
      if (btn) {
        btn.classList.toggle("is-active", i === n);
        btn.disabled = !pipelineEnable(i) && i !== n;
      }
    });
    if (n === 2) openReview(state.reviewIndex || 0);
    if (n === 3) openAnalyze(state.analyzeIndex || 0);
    if (n === 4) renderSelect();
    render();
    persistState();
  }

  function setIntakeNote(msg) {
    setNotice(els.intakeNote, msg, true);
  }

  function defaultCrop() { return { x: 0, y: 0, w: 1, h: 1 }; }

  function clampCrop(c, rotW, rotH) {
    var crop = { x: Number(c && c.x) || 0, y: Number(c && c.y) || 0, w: Number(c && c.w) || 1, h: Number(c && c.h) || 1 };
    var minW = rotW ? Math.min(1, Math.max(8, Math.min(256, rotW)) / rotW) : 0.05;
    var minH = rotH ? Math.min(1, Math.max(8, Math.min(256, rotH)) / rotH) : 0.05;
    crop.w = Math.max(minW, Math.min(1, crop.w));
    crop.h = Math.max(minH, Math.min(1, crop.h));
    crop.x = Math.max(0, Math.min(1 - crop.w, crop.x));
    crop.y = Math.max(0, Math.min(1 - crop.h, crop.y));
    return crop;
  }

  function addFiles(fileList) {
    var list = Array.prototype.slice.call(fileList || []);
    if (!list.length) return;
    setIntakeNote("");
    var jobs = list.map(function (raw) {
      return CRSUtil.cloneFile(raw).then(function (cloned) {
        return CRSUtil.readHeader(cloned, 24).then(function (header) {
          var sniff = CRSUtil.sniffImageType(cloned, header);
          if (!sniff.accepted) {
            lg("error", "intake", raw.name + " was skipped: unsupported type (" + (sniff.label || sniff.mime || "unknown") + ").");
            return { error: "unsupported", name: raw.name };
          }
          var ready = Promise.resolve(cloned);
          if (sniff.heic) {
            ready = CRSUtil.decodeHeic(cloned).then(function (jpg) {
              lg("info", "intake", raw.name + " was HEIC; a JPEG copy was made so it can be sent to the API (HEIC is not a listed input). Original kept in memory.");
              return CRSUtil.cloneFile(jpg);
            });
          }
          return ready.then(function (file) {
            if (sniff.mime && file.type !== sniff.mime && !sniff.heic) {
              return CRSUtil.cloneFile(file, file.name, sniff.mime);
            }
            return file;
          }).then(function (file) {
            return CRSUtil.nativeDimensions(file).then(function (dims) {
              return CRSUtil.makeThumb(file, { maxDim: 512 }).then(function (thumb) {
                var photo = {
                  id: nextId("photo"),
                  name: (file.name || raw.name || "photo").replace(/\.[^.]+$/, ""),
                  origName: file.name || raw.name || "photo",
                  origType: file.type || sniff.mime || "application/octet-stream",
                  origSize: file.size,
                  typeLabel: sniff.heic ? "JPEG (from HEIC)" : sniff.label,
                  width: dims.width,
                  height: dims.height,
                  sendWidth: dims.width,
                  sendHeight: dims.height,
                  sendSize: file.size,
                  sendType: file.type || sniff.mime,
                  rotation: 0,
                  crop: defaultCrop(),
                  angle: "",
                  framing: "",
                  notes: "",
                  excluded: false,
                  reviewed: false,
                  overLimitChoice: null,
                  decodeError: false,
                  analysis: null
                };
                fileMap["orig:" + photo.id] = file;
                fileMap["thumb:" + photo.id] = thumb.blob;
                rememberUrl("thumb:" + photo.id, thumb.blob);
                lg("info", "intake", photo.origName + " cloned (" + photo.typeLabel + ", " + dims.width + "x" + dims.height + ", " + CRSUtil.formatMb(file.size) + "). Original bytes kept; thumbnail is UI preview only.");
                return photo;
              });
            }).catch(function (err) {
              lg("error", "intake", (file.name || raw.name) + " could not be decoded: " + ((err && err.message) || err) + ". The cloned file is kept so you can retry or exclude it.");
              var photo = {
                id: nextId("photo"),
                name: (raw.name || "photo").replace(/\.[^.]+$/, ""),
                origName: raw.name || "photo",
                origType: (file && file.type) || sniff.mime || "",
                origSize: (file && file.size) || raw.size || 0,
                typeLabel: sniff.label || "Unknown",
                width: 0, height: 0, sendWidth: 0, sendHeight: 0,
                sendSize: (file && file.size) || 0,
                sendType: (file && file.type) || "",
                rotation: 0, crop: defaultCrop(), angle: "", framing: "", notes: "",
                excluded: false, reviewed: false, overLimitChoice: null, decodeError: true, analysis: null
              };
              fileMap["orig:" + photo.id] = file || cloned;
              return photo;
            });
          });
        });
      }).catch(function (err) {
        lg("error", "intake", (raw.name || "file") + " could not be copied: " + ((err && err.message) || err));
        return { error: "clone", name: raw.name };
      });
    });
    return Promise.all(jobs).then(function (items) {
      var added = 0, skipped = 0;
      items.forEach(function (item) {
        if (!item || item.error) { skipped += 1; return; }
        state.photos.push(item);
        added += 1;
      });
      if (skipped) setIntakeNote(skipped + " file(s) could not be added. See the log.");
      lg("info", "intake", "Added " + added + " photo(s)" + (skipped ? ", skipped " + skipped : "") + ". Total " + state.photos.length + ".");
      render();
      persistState();
    });
  }

  function removePhoto(id) {
    state.photos = state.photos.filter(function (p) { return p.id !== id; });
    ["orig", "send", "thumb"].forEach(function (k) {
      delete fileMap[k + ":" + id];
      if (objectUrls[k + ":" + id]) { URL.revokeObjectURL(objectUrls[k + ":" + id]); delete objectUrls[k + ":" + id]; }
    });
    state.selectedIds = state.selectedIds.filter(function (x) { return x !== id; });
    render();
    persistState();
  }

  function clearPhotos() {
    state.photos.slice().forEach(function (p) { removePhoto(p.id); });
    state.reviewIndex = 0;
    state.analyzeIndex = 0;
    state.selectedIds = [];
    setIntakeNote("");
    render();
    persistState();
  }

  function reviewList() { return includedPhotos().length ? includedPhotos() : state.photos; }

  function currentReviewPhoto() {
    var list = reviewList();
    if (state.reviewIndex < 0) state.reviewIndex = 0;
    if (state.reviewIndex >= list.length) state.reviewIndex = Math.max(0, list.length - 1);
    return list[state.reviewIndex] || null;
  }

  function placeBox(el, crop) {
    if (!el) return;
    el.style.left = (crop.x * 100) + "%";
    el.style.top = (crop.y * 100) + "%";
    el.style.width = (crop.w * 100) + "%";
    el.style.height = (crop.h * 100) + "%";
    el.hidden = false;
  }

  function paintReviewCanvas(photo, rotation) {
    var file = originalFile(photo);
    var canvas = els.reviewCanvas;
    if (!file || !canvas) return Promise.resolve();
    return CRSUtil.decodeToBitmap(file).then(function (bmp) {
      var sw = bmp.width, sh = bmp.height;
      var rot = CRSUtil.rotatedSize(sw, sh, rotation);
      var stage = els.reviewStage;
      var parent = stage && stage.parentElement;
      var availW = parent ? Math.min(480, parent.clientWidth || 480) : 420;
      var availH = Math.min(640, Math.max(320, window.innerHeight - 260));
      var scale = Math.min(availW / rot.width, availH / rot.height, 1);
      canvas.width = Math.max(1, Math.round(rot.width * scale));
      canvas.height = Math.max(1, Math.round(rot.height * scale));
      var ctx = canvas.getContext("2d");
      ctx.save();
      var r = ((rotation % 360) + 360) % 360;
      if (r === 90) { ctx.translate(canvas.height, 0); ctx.rotate(Math.PI / 2); ctx.scale(scale, scale); }
      else if (r === 180) { ctx.translate(canvas.width, canvas.height); ctx.rotate(Math.PI); ctx.scale(scale, scale); }
      else if (r === 270) { ctx.translate(0, canvas.width); ctx.rotate(-Math.PI / 2); ctx.scale(scale, scale); }
      else { ctx.scale(scale, scale); }
      ctx.drawImage(bmp._img || bmp, 0, 0, sw, sh);
      ctx.restore();
      if (bmp.close) bmp.close();
      if (stage) {
        stage.style.position = "relative";
        stage.style.width = canvas.width + "px";
        stage.style.height = canvas.height + "px";
        stage.style.maxWidth = "100%";
        stage.style.overflow = "hidden";
      }
      photo.width = photo.width || sw;
      photo.height = photo.height || sh;
      placeBox(els.cropBox, reviewCrop);
      updateSizeFrame(photo);
    }).catch(function (err) {
      lg("error", "review", "Could not paint " + photo.origName + ": " + ((err && err.message) || err) + ". The original cloned file is still stored. Try re-adding a JPEG or PNG.");
      showToast("This photo could not be decoded. You can exclude it and continue, or re-add a JPEG/PNG.");
      photo.decodeError = true;
      updateSizeFrame(photo);
    });
  }

  function estimatedBytes(photo, px) {
    if (CRSUtil.isIdentityTransform({ rotation: reviewRotation, crop: reviewCrop }) && photo.origSize) return photo.origSize;
    if (photo.sendSize && photo.reviewed && photo.rotation === reviewRotation) return photo.sendSize;
    var area = px.width * px.height;
    var origArea = Math.max(1, photo.width * photo.height);
    var factor = photo.origType === "image/png" ? 1 : 0.35;
    return Math.max(1024, Math.round((photo.origSize || area) * (area / origArea) * factor));
  }

  function updateSizeFrame(photo) {
    if (!els.sizeFrame || !photo) return;
    var px = CRSUtil.cropPixelSize(photo.width || 0, photo.height || 0, reviewRotation, reviewCrop);
    var bytes = estimatedBytes(photo, px);
    var frame = CRSUtil.sizeFrame({ width: px.width, height: px.height, bytes: bytes });
    var exact = CRSUtil.isIdentityTransform({ rotation: reviewRotation, crop: reviewCrop });
    els.sizeFrame.className = "size-frame is-" + frame.tone;
    els.sizeFrameType.textContent = "Type: " + (photo.typeLabel || photo.origType || "—") + (exact ? " (original file will be sent)" : " (full-quality export in the same format)");
    els.sizeFrameDims.textContent = "Crop: " + px.width + " × " + px.height + " px (" + (px.pixels / 1e6).toFixed(2) + " MP)";
    els.sizeFrameBytes.textContent = "File: " + (exact ? CRSUtil.formatMb(photo.origSize) + " (original)" : "~" + CRSUtil.formatMb(bytes) + " estimated; exact size is measured on Save");
    els.sizeFrameStatus.textContent = frame.reasons.join(" ");
    var over = bytes > CRSUtil.MAX_UPLOAD_BYTES;
    if (els.overlimitBox) {
      if (over) {
        els.overlimitBox.hidden = false;
        els.overlimitBox.textContent = "This file is over the 32 MiB Pollinations upload cap. Choose whether to keep the full file (the API may reject it) or make a smaller API copy. The original is always kept. Nothing is shrunk unless you choose to.";
        els.overlimitActions.hidden = false;
      } else {
        els.overlimitBox.hidden = true;
        els.overlimitActions.hidden = true;
      }
    }
  }

  function renderChips(container, options, selected) {
    if (!container) return;
    container.innerHTML = options.map(function (opt) {
      var on = selected === opt ? " is-on" : "";
      return "<button type=\"button\" class=\"chip" + on + "\" data-chip=\"" + escapeHtml(opt) + "\">" + escapeHtml(opt) + "</button>";
    }).join("");
  }

  function fillReviewForm(photo) {
    if (!photo) return;
    if (els.reviewName) els.reviewName.value = photo.name || "";
    if (els.reviewNotes) els.reviewNotes.value = photo.notes || "";
    renderChips(els.angleChips, ANGLE_CHIPS, photo.angle);
    renderChips(els.framingChips, FRAMING_CHIPS, photo.framing);
  }

  function openReview(index) {
    var list = reviewList();
    if (!list.length) return;
    state.reviewIndex = Math.max(0, Math.min(index, list.length - 1));
    var photo = list[state.reviewIndex];
    reviewRotation = photo.rotation || 0;
    reviewCrop = clampCrop(photo.crop || defaultCrop(), photo.width, photo.height);
    if (els.reviewTitle) els.reviewTitle.textContent = "Review image " + (state.reviewIndex + 1) + " of " + list.length;
    fillReviewForm(photo);
    paintReviewCanvas(photo, reviewRotation);
  }

  function readReviewForm(photo) {
    if (!photo) return;
    if (els.reviewName) photo.name = els.reviewName.value.trim() || photo.name;
    if (els.reviewNotes) photo.notes = els.reviewNotes.value.trim();
    photo.rotation = reviewRotation;
    photo.crop = clampCrop(reviewCrop, photo.width, photo.height);
  }

  function saveReview(photo, opts) {
    opts = opts || {};
    if (!photo) return Promise.resolve(null);
    readReviewForm(photo);
    var file = originalFile(photo);
    if (!file) {
      lg("error", "review", "Save failed for " + photo.origName + ": original file missing from memory.");
      showToast("The original file is missing. Re-add the photo.");
      return Promise.resolve(null);
    }
    var ident = CRSUtil.isIdentityTransform({ rotation: photo.rotation, crop: photo.crop });
    var over = photo.origSize > CRSUtil.MAX_UPLOAD_BYTES;
    if (over && photo.overLimitChoice !== "keep" && photo.overLimitChoice !== "shrink" && !opts.forceShrink && !opts.forceKeep) {
      updateSizeFrame(photo);
      showToast("This file is over 32 MiB. Choose Keep full file or Make a smaller API copy before saving.");
      lg("info", "review", photo.origName + " is over 32 MiB. Waiting for an explicit choice; not shrinking automatically.");
      return Promise.resolve(null);
    }
    var work;
    if (opts.forceShrink || photo.overLimitChoice === "shrink") {
      photo.overLimitChoice = "shrink";
      work = CRSUtil.makeThumb(file, { rotation: photo.rotation, crop: photo.crop, maxDim: 2048 }).then(function (smaller) {
        var shrinkFile = new File([smaller.blob], (photo.origName || "photo").replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
        lg("info", "review", "User chose a smaller API copy for " + photo.origName + ": " + shrinkFile.size + " bytes, " + smaller.width + "x" + smaller.height + " JPEG. Original " + file.size + " bytes retained. This shrink was explicit, not silent.");
        return { file: shrinkFile, width: smaller.width, height: smaller.height, mime: "image/jpeg", identity: false };
      });
    } else if (ident) {
      work = Promise.resolve({ file: file, width: photo.width, height: photo.height, mime: file.type, identity: true });
    } else {
      work = CRSUtil.exportFullQuality(file, {
        rotation: photo.rotation,
        crop: photo.crop,
        mime: file.type || photo.origType,
        quality: 0.95,
        name: photo.origName
      });
    }
    return work.then(function (out) {
      if (!out.identity) fileMap["send:" + photo.id] = out.file;
      else delete fileMap["send:" + photo.id];
      photo.sendWidth = out.width;
      photo.sendHeight = out.height;
      photo.sendSize = out.file.size;
      photo.sendType = out.file.type || out.mime;
      photo.reviewed = true;
      return CRSUtil.makeThumb(file, { rotation: photo.rotation, crop: photo.crop, maxDim: 512 }).then(function (thumb) {
        fileMap["thumb:" + photo.id] = thumb.blob;
        rememberUrl("thumb:" + photo.id, thumb.blob);
        lg("info", "review", "Saved " + photo.origName + " as “" + photo.name + "”. Send file: " + photo.sendType + ", " + photo.sendWidth + "x" + photo.sendHeight + ", " + photo.sendSize + " bytes" + (out.identity ? " (original bytes, no re-encode)" : " (full-quality same-format export, not a 1024px preview)") + ".");
        showToast("Saved " + photo.name + ".");
        persistState();
        render();
        updateSizeFrame(photo);
        return photo;
      });
    }).catch(function (err) {
      var msg = (err && err.message) || String(err);
      lg("error", "review", "Save failed for " + photo.origName + ": " + msg);
      showToast("Save failed: " + msg + ". The original file is still stored.");
      return null;
    });
  }

  function reviewNext() {
    var photo = currentReviewPhoto();
    return saveReview(photo).then(function (saved) {
      if (!saved) return;
      var list = reviewList();
      if (state.reviewIndex < list.length - 1) {
        openReview(state.reviewIndex + 1);
        persistState();
      } else {
        showToast("All photos reviewed. Continue to analysis.");
        setStage(3);
      }
    });
  }

  function reviewBack() {
    var photo = currentReviewPhoto();
    if (photo) readReviewForm(photo);
    if (state.reviewIndex > 0) openReview(state.reviewIndex - 1);
    else setStage(1);
    persistState();
  }

  function reviewExclude() {
    var photo = currentReviewPhoto();
    if (!photo) return;
    photo.excluded = true;
    lg("info", "review", "Excluded " + photo.origName + ".");
    var list = reviewList();
    if (!list.length) { setStage(1); return; }
    if (state.reviewIndex >= list.length) state.reviewIndex = list.length - 1;
    openReview(state.reviewIndex);
    render();
    persistState();
  }

  function rotateReview(dir) {
    reviewRotation = ((reviewRotation + (dir > 0 ? 90 : -90)) % 360 + 360) % 360;
    var photo = currentReviewPhoto();
    if (photo) paintReviewCanvas(photo, reviewRotation);
  }

  function resetCrop() {
    reviewCrop = defaultCrop();
    var photo = currentReviewPhoto();
    if (photo) {
      placeBox(els.cropBox, reviewCrop);
      updateSizeFrame(photo);
    }
  }

  function onCropPointerDown(e) {
    if (!els.cropBox || !els.reviewStage) return;
    var handle = e.target && e.target.getAttribute && e.target.getAttribute("data-handle");
    var stage = els.reviewStage.getBoundingClientRect();
    cropDrag = {
      handle: handle || "move",
      startX: e.clientX,
      startY: e.clientY,
      orig: { x: reviewCrop.x, y: reviewCrop.y, w: reviewCrop.w, h: reviewCrop.h },
      sw: stage.width,
      sh: stage.height
    };
    try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    e.preventDefault();
  }

  function onCropPointerMove(e) {
    if (!cropDrag) return;
    var photo = currentReviewPhoto();
    var dx = (e.clientX - cropDrag.startX) / Math.max(1, cropDrag.sw);
    var dy = (e.clientY - cropDrag.startY) / Math.max(1, cropDrag.sh);
    var c = { x: cropDrag.orig.x, y: cropDrag.orig.y, w: cropDrag.orig.w, h: cropDrag.orig.h };
    var h = cropDrag.handle;
    if (h === "move") { c.x += dx; c.y += dy; }
    if (h.indexOf("w") >= 0) { c.x += dx; c.w -= dx; }
    if (h.indexOf("e") >= 0) { c.w += dx; }
    if (h.indexOf("n") >= 0) { c.y += dy; c.h -= dy; }
    if (h.indexOf("s") >= 0) { c.h += dy; }
    var rot = photo ? CRSUtil.rotatedSize(photo.width, photo.height, reviewRotation) : { width: 0, height: 0 };
    reviewCrop = clampCrop(c, rot.width, rot.height);
    placeBox(els.cropBox, reviewCrop);
    if (photo) updateSizeFrame(photo);
  }

  function onCropPointerUp() { cropDrag = null; }

  function fileToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(new Error("Could not read file")); };
      r.readAsDataURL(file);
    });
  }

  function parseModelJson(text) {
    if (!text) return null;
    var raw = String(text).trim();
    var fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) raw = fence[1].trim();
    try { return JSON.parse(raw); } catch (e) {
      var m = raw.match(/\{[\s\S]*\}/);
      if (m) { try { return JSON.parse(m[0]); } catch (e2) { return null; } }
      return null;
    }
  }

  function normalizeShotId(value) {
    var v = String(value || "").toLowerCase();
    if (/full/.test(v) && /body/.test(v)) return "full-body";
    if (/back|behind/.test(v) && !/3\/4|profile|front/.test(v)) return "back";
    if (/profile|side/.test(v)) return "profile";
    if (/three|3\/4|three-quarter|quarter|half body/.test(v)) return "three-quarter";
    if (/front|close/.test(v) && /close|face|head|shoulder/.test(v)) return "front-close";
    if (/full/.test(v)) return "full-body";
    return "";
  }

  function canonicalLabel(list, value) {
    var v = String(value || "").trim().toLowerCase();
    for (var i = 0; i < list.length; i++) {
      if (list[i].toLowerCase() === v) return list[i];
    }
    return "";
  }

  function normalizeAngle(value) {
    var known = canonicalLabel(ANGLE_CLASSES, value);
    if (known) return known;
    var s = String(value || "").toLowerCase().replace(/three[-\s]?quarter/g, "3/4").replace(/¾/g, "3/4").replace(/front[-\s]?view/g, "front");
    var hasYaw = /front|profile|3\/4|back|behind/.test(s);
    if (/high|bird'?s|overhead|looking down/.test(s) && !hasYaw) return "high";
    if (/(low|worm|upward|looking up|from below)/.test(s) && !hasYaw) return "low";
    var side = /left/.test(s) ? "left" : (/right/.test(s) ? "right" : "");
    if (/profile|side view|side-view/.test(s)) return side ? "profile " + side : "";
    if (/3\/4/.test(s)) return side ? "3/4 " + side : "";
    if (/back|behind|rear/.test(s)) return "back";
    if (/front|facing|head-on|head on/.test(s)) return "front";
    return "";
  }

  function normalizeFraming(value) {
    var known = canonicalLabel(FRAMING_CLASSES, value);
    if (known) return known;
    var s = String(value || "").toLowerCase();
    if (/extreme|ecu|eyes only|tighter than/.test(s)) return "extreme close-up";
    if (/head and shoulders|head-and-shoulders|shoulders/.test(s)) return "head-and-shoulders";
    if (/close-?up|headshot|head only|face/.test(s)) return "close-up/head";
    if (/full body|head to toe|full-body|feet/.test(s)) return "full body";
    if (/three-quarter body|3\/4 body|mid-thigh|thigh|knees/.test(s)) return "three-quarter body";
    if (/half body|waist|belt|waist-up/.test(s)) return "half body";
    return "";
  }

  function shotFromTags(photo) {
    var a = (photo.angle || "").toLowerCase();
    var f = (photo.framing || "").toLowerCase();
    if (/full body/.test(f)) return "full-body";
    if (/profile/.test(a)) return "profile";
    if (a === "back") return "back";
    if (/3\/4/.test(a) || /three-quarter body|half body/.test(f)) return "three-quarter";
    if (/close-up|head-and-shoulders|extreme/.test(f)) return "front-close";
    return normalizeShotId(a + " " + f) || "front-close";
  }

  function analyzePrompt() {
    return [
      "You analyze one reference photograph of a single person for a character sheet.",
      "Return ONLY compact JSON. No markdown, no commentary, no policy talk.",
      "Schema:",
      "{",
      '"angle": one of "front", "3/4 left", "3/4 right", "profile left", "profile right", "back", "high", "low",',
      '"cameraHeight": one of "eye-level", "high", "low",',
      '"framing": one of "extreme close-up", "close-up/head", "head-and-shoulders", "half body", "three-quarter body", "full body",',
      '"expression": short phrase,',
      '"lighting": short phrase (direction and quality),',
      '"occlusions": { "glasses": boolean, "hat": boolean, "hands": boolean, "notes": short string },',
      '"confidence": number from 0 to 1,',
      '"shotId": one of "front-close", "three-quarter", "profile", "full-body", "back",',
      '"qualityNotes": short notes on sharpness, crop, or problems,',
      '"tags": array of short strings,',
      '"identity": short visual description of the person,',
      '"classWord": usually "person"',
      "}",
      "LEFT and RIGHT are decided by where the NOSE points inside the image frame, which equals which side of the subject's face is turned toward the camera:",
      "- nose pointing toward the LEFT edge of the frame = LEFT (the subject's left cheek and left ear are the near side).",
      "- nose pointing toward the RIGHT edge of the frame = RIGHT (the subject's right cheek and right ear are the near side).",
      "ANGLE means the subject's yaw unless pitch is the dominant composition:",
      "- front: face toward camera; both eyes equally visible and equally sized; nose centered on the face; both ears similarly visible or similarly hidden.",
      "- 3/4 left or 3/4 right (about 45 degrees): the head is turned partway; BOTH eyes are still visible but the far eye is smaller and partly hidden by the nose bridge; the far cheek is still visible; only the near ear shows clearly; the nose does not break the cheek outline.",
      "- profile left or profile right (about 90 degrees): a true side view; only ONE eye is visible (or none), the far eye is completely hidden, the nose tip sticks out past the face outline, one ear sits in the middle of the head. If both eyes are visible it is NOT a profile.",
      "- back: the face is not visible; we see the back of the head or body.",
      "- high: use only when the camera is clearly above the head looking down and that is the main trait. Otherwise put height in cameraHeight and use a yaw label for angle.",
      "- low: use only when the camera is clearly below the chin looking up. Otherwise use cameraHeight.",
      "Judge the head angle (not the body angle) when they differ.",
      "FRAMING is where the frame cuts the body:",
      "- extreme close-up: tighter than a face — crops forehead or chin heavily, or isolates eyes/mouth.",
      "- close-up/head: the head fills the frame; the bottom edge is at the neck or collar; shoulders are mostly out.",
      "- head-and-shoulders: head plus shoulders; the bottom edge cuts across the upper chest or armpits.",
      "- half body: the bottom edge cuts around the waist, belt or hips.",
      "- three-quarter body: the bottom edge cuts around mid-thigh or the knees; feet are out.",
      "- full body: head to toe, with the feet in or almost in the frame.",
      "Pick exactly one value from each list. Use confidence below 0.6 when two classes are plausible.",
      "If user tags are provided, use them only when they match what you see; otherwise trust the image.",
      "If the image is a drawing, mannequin, or illustration, still classify angle and framing the same way and say so in qualityNotes."
    ].join(" ");
  }

  function getAnalyzeModel() {
    try {
      var m = localStorage.getItem(ANALYZE_MODEL_STORE);
      if (m && /^[\w./:+-]+$/.test(m) && m.length < 160) return m;
    } catch (e) {}
    return ANALYZE_MODEL_DEFAULT;
  }

  function setAnalyzeModel(id) {
    var model = String(id || "").trim();
    if (!model || !/^[\w./:+-]+$/.test(model)) {
      showToast("That model id is not valid.");
      return false;
    }
    try { localStorage.setItem(ANALYZE_MODEL_STORE, model); } catch (e) {}
    updateAnalyzeCostHint();
    updateRecogDefaultLabel();
    renderRecogModelList();
    renderRecogResults();
    lg("info", "analyze", "Default analysis model set to " + model + ".");
    showToast("Analyze will use " + model + ".");
    return true;
  }

  function resetAnalyzeModel() {
    try { localStorage.removeItem(ANALYZE_MODEL_STORE); } catch (e) {}
    updateAnalyzeCostHint();
    updateRecogDefaultLabel();
    renderRecogModelList();
    renderRecogResults();
    lg("info", "analyze", "Default analysis model reset to " + ANALYZE_MODEL_DEFAULT + ".");
    showToast("Analyze default reset to " + ANALYZE_MODEL_DEFAULT + ".");
  }

  function updateAnalyzeCostHint() {
    if (!els.analyzeCost) return;
    var model = getAnalyzeModel();
    var meta = recogState && recogState.byId ? recogState.byId[model] : null;
    var rate = meta ? modelRateLine(meta) : "token-priced, quest-payable";
    els.analyzeCost.innerHTML = "Uses <code>" + escapeHtml(model) + "</code> (" + escapeHtml(rate) + "). Change the default in Recognition test.";
  }

  function updateRecogDefaultLabel() {
    if (els.recogDefaultId) els.recogDefaultId.textContent = getAnalyzeModel();
  }

  function fillClassSelect(sel, list, extra) {
    if (!sel) return;
    var opts = [""].concat(list).concat(extra || []);
    var cur = sel.value;
    sel.innerHTML = opts.map(function (v) {
      var label = v || "—";
      return "<option value=\"" + escapeHtml(v) + "\">" + escapeHtml(label) + "</option>";
    }).join("");
    if (cur) sel.value = cur;
  }

  function parseOcclusions(raw) {
    var o = raw || {};
    if (typeof raw === "string") o = { notes: raw, glasses: /glass/i.test(raw), hat: /hat|cap|beanie/i.test(raw), hands: /hand/i.test(raw) };
    return {
      glasses: !!(o.glasses || o.sunglasses),
      hat: !!o.hat,
      hands: !!(o.hands || o.hand),
      notes: o.notes ? String(o.notes) : ""
    };
  }

  function applyParsedAnalysis(photo, parsed, opts) {
    opts = opts || {};
    parsed = parsed || {};
    var occ = parseOcclusions(parsed.occlusions);
    var angle = ANGLE_CLASSES.indexOf(parsed.angle) >= 0 ? parsed.angle : (normalizeAngle(parsed.angle) || "");
    var framing = FRAMING_CLASSES.indexOf(parsed.framing) >= 0 ? parsed.framing : (normalizeFraming(parsed.framing) || "");
    photo.analysis = {
      shotId: normalizeShotId(parsed.shotId) || shotFromTags({ angle: angle, framing: framing }),
      angle: angle,
      framing: framing,
      expression: parsed.expression ? String(parsed.expression) : "",
      lighting: parsed.lighting ? String(parsed.lighting) : "",
      occlusions: occ,
      confidence: typeof parsed.confidence === "number" ? parsed.confidence : null,
      cameraHeight: parsed.cameraHeight ? String(parsed.cameraHeight) : "",
      caption: parsed.qualityNotes || parsed.caption || "",
      tags: parsed.tags || [],
      needsCheck: !!opts.needsCheck,
      modelId: opts.modelId || "",
      secondOpinion: opts.secondOpinion || null,
      approved: false,
      rawOk: true
    };
    if (parsed.identity && !state.identity) state.identity = String(parsed.identity);
    if (parsed.classWord) state.classWord = String(parsed.classWord);
    if (!opts.needsCheck) {
      if (angle && !photo.userAngle) photo.angle = angle;
      if (framing && !photo.userFraming) photo.framing = framing;
    }
    return photo.analysis;
  }

  function paintAnalyzeForm(photo) {
    var a = (photo && photo.analysis) || {};
    fillClassSelect(els.analyzeAngle, ANGLE_CLASSES, photo && photo.angle && ANGLE_CLASSES.indexOf(photo.angle) < 0 ? [photo.angle] : []);
    fillClassSelect(els.analyzeFraming, FRAMING_CLASSES, photo && photo.framing && FRAMING_CLASSES.indexOf(photo.framing) < 0 ? [photo.framing] : []);
    var nc = !!a.needsCheck;
    if (els.analyzeAngle) els.analyzeAngle.value = nc ? ((photo && photo.userAngle) || "") : (a.angle || (photo && photo.angle) || "");
    if (els.analyzeFraming) els.analyzeFraming.value = nc ? ((photo && photo.userFraming) || "") : (a.framing || (photo && photo.framing) || "");
    if (els.analyzeResult) els.analyzeResult.classList.toggle("needs-check", nc);
    if (els.analyzeShot) {
      var sel = a.shotId || (photo ? shotFromTags(photo) : SHOTS[0].id);
      els.analyzeShot.innerHTML = SHOTS.map(function (s) {
        return "<option value=\"" + s.id + "\"" + (s.id === sel ? " selected" : "") + ">" + escapeHtml(s.label) + "</option>";
      }).join("");
    }
    if (els.analyzeExpression) els.analyzeExpression.value = a.expression || "";
    if (els.analyzeLighting) els.analyzeLighting.value = a.lighting || "";
    if (els.analyzeOccGlasses) els.analyzeOccGlasses.checked = !!(a.occlusions && a.occlusions.glasses);
    if (els.analyzeOccHat) els.analyzeOccHat.checked = !!(a.occlusions && a.occlusions.hat);
    if (els.analyzeOccHands) els.analyzeOccHands.checked = !!(a.occlusions && a.occlusions.hands);
    if (els.analyzeConfidence) {
      if (typeof a.confidence === "number") {
        els.analyzeConfidence.hidden = false;
        els.analyzeConfidence.textContent = "Model confidence: " + Math.round(a.confidence * 100) + "%" + (a.modelId ? " · " + a.modelId : "") + (a.cameraHeight ? " · camera height: " + a.cameraHeight : "") + (nc ? " · model guessed " + (a.angle || "?") + " / " + (a.framing || "?") : "");
      } else {
        els.analyzeConfidence.hidden = !a.cameraHeight;
        els.analyzeConfidence.textContent = a.cameraHeight ? "Camera height: " + a.cameraHeight : "";
      }
    }
    if (els.analyzeCaption) els.analyzeCaption.value = a.caption || (photo ? [photo.angle, photo.framing, photo.notes].filter(Boolean).join(" · ") : "");
  }

  var recogState = {
    catalog: [],
    byId: {},
    fetchedAt: "",
    file: null,
    fileName: "",
    fileType: "",
    fileSize: 0,
    width: 0,
    height: 0,
    source: "",
    photoId: "",
    objectUrl: "",
    results: [],
    running: false
  };

  function modelRateLine(m) {
    var p = (m && m.pricing) || {};
    var parts = [];
    if (p.promptTextTokens) parts.push("text " + p.promptTextTokens + "/tok");
    if (p.promptImageTokens) parts.push("image " + p.promptImageTokens + "/tok");
    if (p.completionTextTokens) parts.push("out " + p.completionTextTokens + "/tok");
    return parts.join(" · ") || "price not listed";
  }

  function toNum(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  function estimateModelCost(meta, usage) {
    var p = (meta && meta.pricing) || {};
    var pt = toNum(p.promptTextTokens);
    var pi = toNum(p.promptImageTokens || p.promptTextTokens);
    var pc = toNum(p.promptCachedTokens || 0);
    var ct = toNum(p.completionTextTokens);
    var cr = toNum(p.completionReasoningTokens || p.completionTextTokens);
    usage = usage || {};
    var prompt = toNum(usage.prompt_tokens || usage.input_tokens);
    var completion = toNum(usage.completion_tokens || usage.output_tokens);
    var cached = toNum((usage.prompt_tokens_details && (usage.prompt_tokens_details.cached_tokens || usage.prompt_tokens_details.cachedTokens)) || usage.cached_tokens);
    var imageTok = toNum((usage.prompt_tokens_details && (usage.prompt_tokens_details.image_tokens || usage.prompt_tokens_details.imageTokens)) || usage.image_tokens);
    var reasoning = toNum((usage.completion_tokens_details && (usage.completion_tokens_details.reasoning_tokens || usage.completion_tokens_details.reasoningTokens)) || usage.reasoning_tokens);
    if (!prompt && !completion) {
      return { pollen: 800 * pt + 1000 * pi + 300 * ct, estimated: true, usage: null };
    }
    var textTok = Math.max(0, prompt - cached - imageTok);
    var pollen = textTok * pt + imageTok * pi + cached * pc + Math.max(0, completion - reasoning) * ct + reasoning * cr;
    return { pollen: pollen, estimated: false, usage: { prompt: prompt, completion: completion, cached: cached, image: imageTok, reasoning: reasoning } };
  }

  function formatPollen(n) {
    if (n == null || !isFinite(n)) return "—";
    if (n === 0) return "0";
    if (n < 0.000001) return n.toExponential(2);
    if (n < 0.001) return n.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
    return (Math.round(n * 1e6) / 1e6).toString();
  }

  function normalizeCatalogEntry(raw) {
    var id = raw.name || raw.id;
    if (!id) return null;
    var mods = raw.input_modalities || raw.inputModalities || [];
    if (mods.indexOf("image") < 0 && !raw.vision) return null;
    var health = raw.health || {};
    return {
      id: id,
      title: raw.title || id,
      publisher: raw.publisher || raw.owned_by || raw.ownedBy || "",
      description: raw.description || "",
      community: !!raw.community,
      paidOnly: !!raw.paid_only,
      pricing: raw.pricing || {},
      maxRefs: raw.max_reference_images,
      health: health.status || "unknown",
      successRate: health.success_rate,
      context: raw.context_length,
      aliases: raw.aliases || []
    };
  }

  function loadVisionCatalog() {
    if (els.recogCatalogMeta) els.recogCatalogMeta.textContent = "Loading live catalog…";
    return fetch(TEXT_MODELS_URL, { method: "GET" }).then(function (res) {
      return res.text().then(function (text) {
        if (!res.ok) throw new Error("Catalog HTTP " + res.status);
        var json = JSON.parse(text);
        var list = Array.isArray(json) ? json : (json.data || json.models || []);
        var models = [];
        var byId = {};
        list.forEach(function (raw) {
          var m = normalizeCatalogEntry(raw);
          if (!m) return;
          models.push(m);
          byId[m.id] = m;
          (m.aliases || []).forEach(function (a) { if (a && !byId[a]) byId[a] = m; });
        });
        models.sort(function (a, b) {
          if (!!a.paidOnly !== !!b.paidOnly) return a.paidOnly ? 1 : -1;
          var ea = estimateModelCost(a, null).pollen;
          var eb = estimateModelCost(b, null).pollen;
          return ea - eb;
        });
        recogState.catalog = models;
        recogState.byId = byId;
        recogState.fetchedAt = new Date().toISOString();
        var official = models.filter(function (m) { return !m.community; }).length;
        lg("info", "recog", "Loaded " + models.length + " vision models from the live catalog (" + official + " official).");
        if (els.recogCatalogMeta) {
          els.recogCatalogMeta.textContent = models.length + " vision models · " + official + " official · fetched " + recogState.fetchedAt.replace("T", " ").slice(0, 19) + " UTC.";
        }
        renderRecogModelList();
        updateAnalyzeCostHint();
        fillRuleModelList();
        return models;
      });
    }).catch(function (err) {
      var msg = (err && err.message) || "Catalog failed.";
      lg("error", "recog", "Vision catalog failed: " + msg);
      if (els.recogCatalogMeta) els.recogCatalogMeta.textContent = "Could not load the live catalog. " + msg;
      throw err;
    });
  }

  function filteredRecogModels() {
    var official = !els.recogOfficial || els.recogOfficial.checked;
    var hidePaid = !els.recogHidePaid || els.recogHidePaid.checked;
    var hideDown = !els.recogHideDown || els.recogHideDown.checked;
    var q = ((els.recogSearch && els.recogSearch.value) || "").trim().toLowerCase();
    return recogState.catalog.filter(function (m) {
      if (official && m.community) return false;
      if (hidePaid && m.paidOnly) return false;
      if (hideDown && m.health === "down") return false;
      if (q && (m.id + " " + m.title + " " + (m.publisher || "") + " " + (m.aliases || []).join(" ")).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }

  function selectedRecogIds() {
    if (!els.recogModelList) return [];
    return Array.prototype.map.call(els.recogModelList.querySelectorAll('input[type="checkbox"]:checked'), function (el) {
      return el.value;
    });
  }

  function renderRecogModelList() {
    if (!els.recogModelList) return;
    var checked = {};
    selectedRecogIds().forEach(function (id) { checked[id] = true; });
    if (!Object.keys(checked).length && recogState.catalog.length && !recogState._userTouched) {
      RECOMMENDED_MODELS.forEach(function (id) { if (recogState.byId[id]) checked[id] = true; });
    }
    var list = filteredRecogModels();
    var current = getAnalyzeModel();
    if (!list.length) {
      els.recogModelList.innerHTML = "<p class=\"muted small\" style=\"padding:10px 12px\">No models match these filters.</p>";
      return;
    }
    els.recogModelList.innerHTML = list.map(function (m) {
      var badges = "";
      if (m.id === current) badges += "<span class=\"model-badge is-default\">default</span>";
      if (m.paidOnly) badges += "<span class=\"model-badge is-paid\">paid</span>";
      if (m.community) badges += "<span class=\"model-badge is-community\">community</span>";
      if (m.health === "down") badges += "<span class=\"model-badge is-down\">down</span>";
      else if (m.health === "healthy") badges += "<span class=\"model-badge is-ok\">healthy</span>";
      else if (m.health) badges += "<span class=\"model-badge\">" + escapeHtml(m.health) + "</span>";
      var est = estimateModelCost(m, null);
      var succ = (typeof m.successRate === "number") ? " · " + Math.round(m.successRate) + "% ok" : "";
      return "<div class=\"recog-model\"><label><input type=\"checkbox\" value=\"" + escapeHtml(m.id) + "\"" + (checked[m.id] ? " checked" : "") + "> <span><span class=\"model-id\">" + escapeHtml(m.id) + "</span><br><span class=\"model-meta\">" + escapeHtml(m.title) + (m.publisher ? " · " + escapeHtml(m.publisher) : "") + "<br>" + escapeHtml(modelRateLine(m)) + " · ~" + formatPollen(est.pollen) + " pollen / typical call" + succ + "</span></span></label><div class=\"model-badges\">" + badges + "</div></div>";
    }).join("");
  }

  function setRecommendedModels() {
    recogState._userTouched = true;
    var want = {};
    RECOMMENDED_MODELS.forEach(function (id) { want[id] = true; });
    if (els.recogOfficial) els.recogOfficial.checked = true;
    if (els.recogHidePaid) els.recogHidePaid.checked = true;
    if (els.recogHideDown) els.recogHideDown.checked = true;
    renderRecogModelList();
    Array.prototype.forEach.call(els.recogModelList.querySelectorAll('input[type="checkbox"]'), function (el) {
      el.checked = !!want[el.value];
    });
  }

  function clearRecogSelection() {
    recogState._userTouched = true;
    Array.prototype.forEach.call(els.recogModelList.querySelectorAll('input[type="checkbox"]'), function (el) {
      el.checked = false;
    });
  }

  function fillRecogExisting() {
    if (!els.recogExisting) return;
    var cur = els.recogExisting.value;
    var opts = ["<option value=\"\">— none —</option>"];
    state.photos.forEach(function (p) {
      if (p.excluded) return;
      opts.push("<option value=\"" + escapeHtml(p.id) + "\">" + escapeHtml(p.name || p.origName) + "</option>");
    });
    els.recogExisting.innerHTML = opts.join("");
    if (cur) els.recogExisting.value = cur;
  }

  function setRecogPreviewFromFile(file, meta) {
    if (recogState.objectUrl) {
      try { URL.revokeObjectURL(recogState.objectUrl); } catch (e) {}
      recogState.objectUrl = "";
    }
    recogState.file = file;
    recogState.fileName = (meta && meta.name) || (file && file.name) || "image";
    recogState.fileType = (file && file.type) || (meta && meta.type) || "";
    recogState.fileSize = file ? file.size : 0;
    recogState.width = (meta && meta.width) || 0;
    recogState.height = (meta && meta.height) || 0;
    recogState.source = (meta && meta.source) || "local";
    recogState.photoId = (meta && meta.photoId) || "";
    if (file) {
      recogState.objectUrl = URL.createObjectURL(file);
      if (els.recogPreview) {
        els.recogPreview.src = recogState.objectUrl;
        els.recogPreview.hidden = false;
        els.recogPreview.alt = recogState.fileName;
      }
      if (els.recogPreviewEmpty) els.recogPreviewEmpty.hidden = true;
    } else if (els.recogPreview) {
      els.recogPreview.removeAttribute("src");
      els.recogPreview.hidden = true;
      if (els.recogPreviewEmpty) els.recogPreviewEmpty.hidden = false;
    }
    if (els.recogFileMeta) {
      els.recogFileMeta.textContent = file
        ? recogState.fileName + " · " + (recogState.fileType || "image") + " · " + (recogState.width && recogState.height ? recogState.width + "×" + recogState.height + " · " : "") + CRSUtil.formatMb(recogState.fileSize) + " · " + (recogState.source === "uploaded" ? "from uploaded photos, original/send bytes" : "local file, original bytes")
        : "";
    }
  }

  function loadRecogLocalFile(fileList) {
    var raw = fileList && fileList[0];
    if (!raw) return Promise.resolve();
    return CRSUtil.cloneFile(raw).then(function (cloned) {
      return CRSUtil.readHeader(cloned, 24).then(function (header) {
        var sniff = CRSUtil.sniffImageType(cloned, header);
        if (!sniff.accepted) {
          lg("error", "recog", raw.name + " was skipped: unsupported type (" + (sniff.label || sniff.mime || "unknown") + ").");
          showToast("That file type is not supported.");
          return;
        }
        var ready = Promise.resolve(cloned);
        if (sniff.heic) {
          ready = CRSUtil.decodeHeic(cloned).then(function (jpg) {
            lg("info", "recog", raw.name + " was HEIC; a JPEG copy was made so it can be sent to the API.");
            return CRSUtil.cloneFile(jpg);
          });
        }
        return ready.then(function (file) {
          return CRSUtil.nativeDimensions(file).then(function (dims) {
            setRecogPreviewFromFile(file, { name: file.name || raw.name, type: file.type || sniff.mime, width: dims.width, height: dims.height, source: "local" });
            if (els.recogExisting) els.recogExisting.value = "";
            lg("info", "recog", "Loaded " + recogState.fileName + " (" + (recogState.fileType || "image") + ", " + recogState.fileSize + " bytes, " + dims.width + "x" + dims.height + ") for recognition test.");
          });
        });
      });
    });
  }

  function loadRecogExisting(id) {
    if (!id) return;
    var photo = photoById(id);
    if (!photo) { showToast("That photo is not in this session."); return; }
    var file = sendFile(photo) || originalFile(photo);
    if (!file) { showToast("The file is missing. Re-add the photo."); return; }
    setRecogPreviewFromFile(file, {
      name: photo.origName || photo.name,
      type: file.type || photo.sendType || photo.origType,
      width: photo.sendWidth || photo.width,
      height: photo.sendHeight || photo.height,
      source: "uploaded",
      photoId: photo.id
    });
    lg("info", "recog", "Using uploaded photo " + recogState.fileName + " (" + recogState.fileType + ", " + recogState.fileSize + " bytes) for recognition test.");
  }

  function prepareVisionFile(file, w, h, evt) {
    var usePreview = file.size > ANALYZE_PREVIEW_BYTES || Math.max(w || 0, h || 0) > ANALYZE_PREVIEW_DIM;
    if (!usePreview) {
      lg("info", evt, "Sending the original " + (file.type || "image") + " (" + file.size + " bytes) with no recompression.");
      return Promise.resolve({ file: file, preview: false });
    }
    return CRSUtil.makeThumb(file, { maxDim: ANALYZE_PREVIEW_DIM }).then(function (thumb) {
      lg("info", evt, "analysis preview only — original is over the size limit, sending a " + thumb.width + "x" + thumb.height + " / " + thumb.blob.size + " byte JPEG preview. The source file is unchanged.");
      return { file: new File([thumb.blob], "analysis-preview-only.jpg", { type: "image/jpeg" }), preview: true };
    });
  }

  function prepareRecogImage(file) {
    return prepareVisionFile(file, recogState.width, recogState.height, "recog");
  }

  function recogUserText() {
    return BENCH_NEUTRAL_TEXT;
  }

  function parseContentFilter(status, text, json) {
    var msg = (json && (json.error && (json.error.message || json.error.code) || json.message)) || text || "";
    if (status === 422 || /content safety|content_policy|not allowed by our content safety/i.test(msg)) {
      return "Content filter blocked this model (HTTP " + status + "). The other models can still run. You can tag the image yourself in Analyze.";
    }
    return parseApiError(status, text, json);
  }

  function runOneRecogModel(modelId, dataUrl, imgFile, opts) {
    opts = opts || {};
    var evName = opts.event || "recog";
    var meta = recogState.byId[modelId] || { id: modelId, pricing: {} };
    var ctrl = new AbortController();
    if (opts.onController) opts.onController(ctrl);
    var timer = setTimeout(function () { ctrl.abort(); }, 90000);
    var t0 = Date.now();
    var body = {
      model: modelId,
      messages: [
        { role: "system", content: analyzePrompt() },
        { role: "user", content: [
          { type: "text", text: opts.text || recogUserText() },
          { type: "image_url", image_url: { url: dataUrl } }
        ] }
      ],
      temperature: 0.1
    };
    return postJson(ANALYZE_PATH, body, currentKey(), ctrl.signal).then(function (res) {
      return res.text().then(function (text) {
        var json = null;
        try { json = JSON.parse(text); } catch (e) { json = null; }
        var ms = Date.now() - t0;
        var usage = (json && json.usage) || null;
        var cost = res.ok ? estimateModelCost(meta, usage) : { pollen: 0, estimated: true, usage: null };
        var excerpt = (text || "").slice(0, 240);
        lg(res.ok ? "info" : "error", evName,
          modelId + " HTTP " + res.status + " in " + ms + " ms. " +
          (res.ok ? "OK" : "Excerpt: " + excerpt) +
          (usageFromHeaders(res.headers) ? " usage=" + usageFromHeaders(res.headers) : "") +
          " cost=" + formatPollen(cost.pollen) + (cost.estimated ? " (estimate)" : " pollen") +
          " bytes=" + (imgFile && imgFile.size));
        if (!res.ok) {
          return {
            modelId: modelId,
            title: meta.title || modelId,
            ok: false,
            status: res.status,
            ms: ms,
            cost: cost,
            usage: usage,
            raw: text || "",
            error: parseContentFilter(res.status, text, json),
            parsed: null,
            markedCorrect: false
          };
        }
        var content = json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
        if (!content && json && json.output_text) content = json.output_text;
        var parsed = parseModelJson(content) || null;
        if (parsed) {
          parsed.angle = normalizeAngle(parsed.angle) || parsed.angle || "";
          parsed.framing = normalizeFraming(parsed.framing) || parsed.framing || "";
          parsed.occlusions = parseOcclusions(parsed.occlusions);
          var cf = parsed.confidence;
          if (typeof cf === "string") cf = parseFloat(cf);
          if (typeof cf === "number" && isFinite(cf)) { if (cf > 1 && cf <= 100) cf = cf / 100; parsed.confidence = Math.max(0, Math.min(1, cf)); } else parsed.confidence = null;
        }
        return {
          modelId: modelId,
          title: meta.title || modelId,
          ok: true,
          status: res.status,
          ms: ms,
          cost: cost,
          usage: usage,
          raw: content || text || "",
          error: parsed ? "" : "The model replied, but the JSON could not be parsed. Raw output is below.",
          parsed: parsed,
          markedCorrect: false
        };
      });
    }).catch(function (err) {
      var msg = (err && err.name === "AbortError") ? "Timed out after 90s." : ((err && err.message) || "Request failed.");
      lg("error", evName, modelId + " failed: " + msg);
      return {
        modelId: modelId,
        title: meta.title || modelId,
        ok: false,
        status: 0,
        aborted: !!(opts.stopped && opts.stopped()),
        ms: Date.now() - t0,
        cost: { pollen: 0, estimated: true },
        usage: null,
        raw: "",
        error: msg,
        parsed: null,
        markedCorrect: false
      };
    }).then(function (row) {
      clearTimeout(timer);
      return row;
    });
  }

  function renderRecogResults() {
    if (!els.recogResultsGrid) return;
    if (!recogState.results.length) {
      if (els.recogResults) els.recogResults.hidden = true;
      return;
    }
    if (els.recogResults) els.recogResults.hidden = false;
    var totalMs = recogState.results.reduce(function (s, r) { return s + (r.ms || 0); }, 0);
    var totalCost = recogState.results.reduce(function (s, r) { return s + ((r.cost && r.cost.pollen) || 0); }, 0);
    var okN = recogState.results.filter(function (r) { return r.ok && r.parsed; }).length;
    if (els.recogResultsSummary) {
      els.recogResultsSummary.textContent = okN + " of " + recogState.results.length + " models returned parseable JSON. Combined latency " + totalMs + " ms. Combined cost " + formatPollen(totalCost) + " pollen (usage when present, otherwise an estimate).";
    }
    var current = getAnalyzeModel();
    els.recogResultsGrid.innerHTML = recogState.results.map(function (r, idx) {
      var parsed = r.parsed || {};
      var occ = parsed.occlusions || {};
      var cls = "recog-card" + (r.markedCorrect ? " is-correct" : "") + ((!r.ok || !r.parsed) ? " is-error" : "") + (r.modelId === current ? " is-default" : "");
      var costLabel = formatPollen(r.cost && r.cost.pollen) + " pollen" + ((r.cost && r.cost.estimated) ? " (est.)" : "");
      var conf = typeof parsed.confidence === "number" ? Math.round(parsed.confidence * 100) + "%" : "—";
      var occLine = r.parsed ? ((occ.glasses ? "glasses " : "") + (occ.hat ? "hat " : "") + (occ.hands ? "hands " : "") + (occ.notes || "")).trim() || "none" : "—";
      var usageLine = r.usage ? (toNum(r.usage.prompt_tokens || r.usage.input_tokens) + " in / " + toNum(r.usage.completion_tokens || r.usage.output_tokens) + " out") : "no usage field";
      var body = r.parsed
        ? "<dl><dt>Angle</dt><dd>" + escapeHtml(parsed.angle || "—") + "</dd><dt>Framing</dt><dd>" + escapeHtml(parsed.framing || "—") + "</dd><dt>Expression</dt><dd>" + escapeHtml(parsed.expression || "—") + "</dd><dt>Lighting</dt><dd>" + escapeHtml(parsed.lighting || "—") + "</dd><dt>Occlusions</dt><dd>" + escapeHtml(occLine) + "</dd><dt>Confidence</dt><dd>" + escapeHtml(conf) + "</dd></dl>"
        : "<p class=\"hint warn-text\">" + escapeHtml(r.error || "No structured result.") + "</p>";
      return "<article class=\"" + cls + "\" data-recog-idx=\"" + idx + "\"><h4>" + escapeHtml(r.modelId) + "</h4><p class=\"model-meta\">HTTP " + r.status + " · " + r.ms + " ms · " + escapeHtml(costLabel) + " · " + escapeHtml(usageLine) + "</p>" + body + "<details><summary>Raw output</summary><pre class=\"recog-raw\">" + escapeHtml((r.raw || "").slice(0, 4000) || r.error || "") + "</pre></details><div class=\"card-actions\"><button type=\"button\" class=\"btn btn-secondary btn-sm\" data-recog-correct=\"" + idx + "\">" + (r.markedCorrect ? "Correct ✓" : "This one was correct") + "</button><button type=\"button\" class=\"btn btn-primary btn-sm\" data-recog-default=\"" + idx + "\">Use as Analyze default</button></div></article>";
    }).join("");
  }

  function runRecognitionTest() {
    if (recogState.running) return Promise.resolve();
    if (!requireKey()) return Promise.resolve();
    if (!recogState.file) { showToast("Load one image first."); return Promise.resolve(); }
    var ids = selectedRecogIds();
    if (!ids.length) { showToast("Check at least one vision model."); return Promise.resolve(); }
    var paid = ids.filter(function (id) { return recogState.byId[id] && recogState.byId[id].paidOnly; });
    if (paid.length) {
      lg("info", "recog", "Selection includes paid-only model(s): " + paid.join(", ") + ". Those need Paid Pollen.");
    }
    recogState.running = true;
    if (els.recogRun) { els.recogRun.disabled = true; els.recogRun.classList.add("spin"); }
    setNotice(els.recogNote, "Running " + ids.length + " model" + (ids.length === 1 ? "" : "s") + " on this image…", false);
    recogState.results = [];
    renderRecogResults();
    var tAll = Date.now();
    return prepareRecogImage(recogState.file).then(function (prep) {
      return fileToDataUrl(prep.file).then(function (dataUrl) {
        var chain = Promise.resolve();
        ids.forEach(function (id) {
          chain = chain.then(function () {
            setNotice(els.recogNote, "Running " + id + "…", false);
            return runOneRecogModel(id, dataUrl, prep.file).then(function (row) {
              recogState.results.push(row);
              renderRecogResults();
              return row;
            });
          });
        });
        return chain;
      });
    }).then(function () {
      var totalCost = recogState.results.reduce(function (s, r) { return s + ((r.cost && r.cost.pollen) || 0); }, 0);
      var okN = recogState.results.filter(function (r) { return r.ok; }).length;
      var ms = Date.now() - tAll;
      lg("info", "recog", "Recognition test finished: " + okN + "/" + recogState.results.length + " HTTP-ok in " + ms + " ms, combined cost " + formatPollen(totalCost) + " pollen, file " + recogState.fileName + ".");
      setNotice(els.recogNote, "Done. Mark which model was correct, or set one as the Analyze default.", false);
      showToast("Recognition test finished.");
    }).catch(function (err) {
      var msg = (err && err.message) || "Recognition test failed.";
      lg("error", "recog", msg);
      setNotice(els.recogNote, msg, true);
      showToast(msg);
    }).then(function () {
      recogState.running = false;
      if (els.recogRun) { els.recogRun.disabled = false; els.recogRun.classList.remove("spin"); }
    });
  }

  /* ---------- Decision rule (main Analyze) ---------- */
  function getDecisionRule() {
    var d = { threshold: 0.7, secondOpinion: false, secondModel: "openai/gpt-6-luna" };
    try {
      var s = JSON.parse(localStorage.getItem(DECISION_STORE) || "null");
      if (s) {
        if (typeof s.threshold === "number" && s.threshold >= 0 && s.threshold <= 1) d.threshold = s.threshold;
        d.secondOpinion = !!s.secondOpinion;
        if (typeof s.secondModel === "string" && /^[\w./:+-]+$/.test(s.secondModel) && s.secondModel.length < 160) d.secondModel = s.secondModel;
      }
    } catch (e) {}
    return d;
  }

  function saveDecisionRule(d) {
    try { localStorage.setItem(DECISION_STORE, JSON.stringify(d)); } catch (e) {}
  }

  function paintRuleForm() {
    var d = getDecisionRule();
    if (els.ruleThreshold) els.ruleThreshold.value = String(d.threshold);
    if (els.ruleSecond) els.ruleSecond.checked = d.secondOpinion;
    if (els.ruleSecondModel) els.ruleSecondModel.value = d.secondModel;
  }

  function readRuleForm() {
    var d = getDecisionRule();
    if (els.ruleThreshold) {
      var th = parseFloat(els.ruleThreshold.value);
      if (isFinite(th) && th >= 0 && th <= 1) d.threshold = th;
    }
    if (els.ruleSecond) d.secondOpinion = !!els.ruleSecond.checked;
    if (els.ruleSecondModel) {
      var m = els.ruleSecondModel.value.trim();
      if (m && /^[\w./:+-]+$/.test(m) && m.length < 160) d.secondModel = m;
    }
    saveDecisionRule(d);
    lg("info", "analyze", "Decision rule saved: needs-your-check below " + d.threshold + ", second opinion " + (d.secondOpinion ? "on (" + d.secondModel + ")" : "off") + ".");
    return d;
  }

  function fillRuleModelList() {
    if (!els.ruleModels) return;
    els.ruleModels.innerHTML = recogState.catalog.map(function (m) {
      return "<option value=\"" + escapeHtml(m.id) + "\">" + escapeHtml(m.title) + "</option>";
    }).join("");
  }

  function isLowConfidence(row, rule) {
    if (!row || !row.ok || !row.parsed) return true;
    var c = row.parsed.confidence;
    if (typeof c !== "number") return true;
    if (c < rule.threshold) return true;
    if (ANGLE_CLASSES.indexOf(row.parsed.angle) < 0 || FRAMING_CLASSES.indexOf(row.parsed.framing) < 0) return true;
    return false;
  }

  /* ---------- Benchmark ---------- */
  var benchState = {
    source: "synthetic", running: false, stopped: false, controllers: [], records: [],
    total: 0, done: 0, startedAt: "", finishedAt: "", fromSaved: false, synth: null, imgCache: {}, setCount: 0
  };

  function setRecogMode(mode) {
    var bench = mode === "bench";
    benchState.mode = bench ? "bench" : "single";
    if (els.recogModeSingle) { els.recogModeSingle.classList.toggle("is-on", !bench); els.recogModeSingle.setAttribute("aria-pressed", String(!bench)); }
    if (els.recogModeBench) { els.recogModeBench.classList.toggle("is-on", bench); els.recogModeBench.setAttribute("aria-pressed", String(bench)); }
    var single = document.getElementById("recog-single-source");
    if (single) single.hidden = bench;
    if (els.benchSource) els.benchSource.hidden = !bench;
    if (els.recogSingleRun) els.recogSingleRun.hidden = bench;
    var hint = document.getElementById("recog-single-hint");
    if (hint) hint.hidden = bench;
    if (els.recogNote) els.recogNote.hidden = bench || els.recogNote.hidden;
    if (els.recogResults) els.recogResults.hidden = bench || !recogState.results.length;
    if (els.benchResults) els.benchResults.hidden = !bench || !benchState.records.length;
    if (bench) { refreshBenchSource(); renderBench(); }
  }

  function loadSyntheticSet() {
    if (benchState.synth) return Promise.resolve(benchState.synth);
    return fetch("bench/labels.json?v=" + VERSION).then(function (r) {
      if (!r.ok) throw new Error("bench/labels.json HTTP " + r.status);
      return r.json();
    }).then(function (doc) {
      benchState.synth = (doc.images || []).map(function (im) {
        return { id: im.id, angle: im.angle, framing: im.framing, url: "bench/" + im.file + "?v=" + VERSION, name: im.file, synthetic: true };
      });
      return benchState.synth;
    });
  }

  function userLabelOf(p) {
    var a = p.userAngle || (p.analysis ? "" : p.angle) || "";
    var f = p.userFraming || (p.analysis ? "" : p.framing) || "";
    return { angle: a, framing: f };
  }

  function ownBenchItems() {
    var out = [];
    state.photos.forEach(function (p) {
      if (p.excluded) return;
      var l = userLabelOf(p);
      if (ANGLE_CLASSES.indexOf(l.angle) < 0 || FRAMING_CLASSES.indexOf(l.framing) < 0) return;
      out.push({ id: p.id, angle: l.angle, framing: l.framing, photoId: p.id, name: p.name || p.origName, synthetic: false });
    });
    return out;
  }

  function benchItems() {
    return benchState.source === "own" ? Promise.resolve(ownBenchItems()) : loadSyntheticSet();
  }

  function benchImage(item) {
    var key = (item.synthetic ? "s:" : "p:") + item.id;
    if (benchState.imgCache[key]) return Promise.resolve(benchState.imgCache[key]);
    var getFile;
    var w = 0, h = 0;
    if (item.synthetic) {
      getFile = fetch(item.url).then(function (r) {
        if (!r.ok) throw new Error(item.name + " HTTP " + r.status);
        return r.blob();
      }).then(function (b) { return new File([b], item.name, { type: /^image\//.test(b.type) ? b.type : (/\.png$/i.test(item.name) ? "image/png" : "image/jpeg") }); });
    } else {
      var photo = photoById(item.photoId);
      var f = photo && (sendFile(photo) || originalFile(photo));
      if (!f) return Promise.reject(new Error("File missing for " + item.name));
      w = photo.sendWidth || photo.width; h = photo.sendHeight || photo.height;
      getFile = Promise.resolve(f);
    }
    return getFile.then(function (file) {
      return prepareVisionFile(file, w, h, "bench").then(function (prep) {
        return fileToDataUrl(prep.file).then(function (dataUrl) {
          var img = { dataUrl: dataUrl, file: prep.file, preview: prep.preview };
          benchState.imgCache[key] = img;
          return img;
        });
      });
    });
  }

  function benchEstimateText() {
    var ids = selectedRecogIds();
    var n = benchState.source === "own" ? ownBenchItems().length : (benchState.synth ? benchState.synth.length : 16);
    var est = 0;
    ids.forEach(function (id) { var m = recogState.byId[id]; if (m) est += estimateModelCost(m, null).pollen * n; });
    return ids.length + " model" + (ids.length === 1 ? "" : "s") + " × " + n + " images = " + (ids.length * n) + " calls, about " + formatPollen(est) + " pollen (rough, from token prices).";
  }

  function refreshBenchSource() {
    var own = ownBenchItems().length;
    if (els.benchOwnN) els.benchOwnN.textContent = String(own);
    if (els.benchSynthN) els.benchSynthN.textContent = String(benchState.synth ? benchState.synth.length : 16);
    var hint = els.benchSourceHint;
    if (hint) {
      hint.textContent = benchState.source === "own"
        ? (own ? own + " of your photos have angle and framing chips chosen in Review. Those chips are treated as ground truth, so label carefully." : "None of your photos are labeled yet. In Review, choose an angle chip and a framing chip, then Save. Photos with old chips (like “3/4”) or “other” are skipped.")
        : "Fictional cartoon person, fully clothed. Each label was checked by viewing the image. Left/right is named by where the nose points in the frame.";
    }
    if (els.benchEstimate) els.benchEstimate.textContent = benchEstimateText();
    if (!benchState.synth) loadSyntheticSet().then(function () { if (els.benchSynthN) els.benchSynthN.textContent = String(benchState.synth.length); if (els.benchEstimate) els.benchEstimate.textContent = benchEstimateText(); }).catch(function () {});
  }

  function updateBenchProgress() {
    if (!els.benchProgress) return;
    els.benchProgress.hidden = !benchState.running && benchState.done >= benchState.total;
    els.benchProgress.max = Math.max(1, benchState.total);
    els.benchProgress.value = benchState.done;
    if (benchState.running) setNotice(els.benchNote, "Running… " + benchState.done + " of " + benchState.total + " calls done" + (benchState.stopped ? " (stopping)" : "") + ".", false);
  }

  function benchRecord(task, row) {
    var p = row.parsed || {};
    var occ = p.occlusions || {};
    return {
      modelId: task.modelId,
      imageId: task.item.id,
      synthetic: !!task.item.synthetic,
      truthAngle: task.item.angle,
      truthFraming: task.item.framing,
      predAngle: p.angle || "",
      predFraming: p.framing || "",
      glasses: !!occ.glasses, hat: !!occ.hat, hands: !!occ.hands,
      confidence: typeof p.confidence === "number" ? p.confidence : null,
      ms: row.ms,
      status: row.status,
      ok: !!row.ok,
      refused: row.status === 422 || /content filter|content safety/i.test(row.error || ""),
      parseFail: !!(row.ok && !row.parsed),
      aborted: !!row.aborted,
      pollen: row.ok && row.cost ? row.cost.pollen : 0,
      pollenEstimated: !!(row.cost && row.cost.estimated),
      error: row.ok ? "" : String(row.error || "").slice(0, 160)
    };
  }

  function runBenchTask(task) {
    return benchImage(task.item).then(function (img) {
      return runOneRecogModel(task.modelId, img.dataUrl, img.file, {
        text: BENCH_NEUTRAL_TEXT,
        event: "bench",
        onController: function (c) { benchState.controllers.push(c); },
        stopped: function () { return benchState.stopped; }
      }).then(function (row) { return benchRecord(task, row); });
    }).catch(function (err) {
      lg("error", "bench", task.modelId + " / " + task.item.id + " could not run: " + ((err && err.message) || err));
      return benchRecord(task, { ok: false, status: 0, ms: 0, cost: { pollen: 0, estimated: true }, error: (err && err.message) || "Could not run", parsed: null, aborted: benchState.stopped });
    });
  }

  function runBenchTasks(tasks, conc) {
    return new Promise(function (resolve) {
      var i = 0, active = 0;
      function pump() {
        while (active < conc && i < tasks.length && !benchState.stopped) {
          (function (task) {
            active++;
            runBenchTask(task).then(function (rec) {
              benchState.records.push(rec);
              benchState.done++;
              updateBenchProgress();
            }).then(function () {
              active--;
              if (benchState.done % 8 === 0) renderBench();
              pump();
            });
          })(tasks[i++]);
        }
        if (active === 0 && (i >= tasks.length || benchState.stopped)) resolve();
      }
      pump();
    });
  }

  function runBenchmark() {
    if (benchState.running) return Promise.resolve();
    if (!requireKey()) return Promise.resolve();
    var ids = selectedRecogIds();
    if (!ids.length) { showToast("Check at least one vision model."); return Promise.resolve(); }
    var conc = Math.max(1, Math.min(6, Number(els.benchConcurrency && els.benchConcurrency.value) || 3));
    benchState.running = true; benchState.stopped = false; benchState.controllers = [];
    benchState.records = []; benchState.fromSaved = false; benchState.done = 0; benchState.total = 0;
    benchState.startedAt = new Date().toISOString(); benchState.finishedAt = "";
    if (els.benchRun) els.benchRun.disabled = true;
    if (els.benchStop) els.benchStop.disabled = false;
    setNotice(els.benchNote, "Preparing…", false);
    return benchItems().then(function (items) {
      if (!items.length) throw new Error("No labeled images in this set. Label photos in Review first, or use the synthetic set.");
      benchState.setCount = items.length;
      var tasks = [];
      items.forEach(function (it) { ids.forEach(function (m) { tasks.push({ item: it, modelId: m }); }); });
      benchState.total = tasks.length;
      lg("info", "bench", "Benchmark started: " + ids.length + " models × " + items.length + " " + benchState.source + " images = " + tasks.length + " calls, concurrency " + conc + ", retries 0.");
      updateBenchProgress();
      return runBenchTasks(tasks, conc);
    }).then(function () {
      benchState.finishedAt = new Date().toISOString();
      var scored = scoreBench(benchState.records);
      var spent = benchState.records.reduce(function (s, r) { return s + (r.pollen || 0); }, 0);
      lg("info", "bench", "Benchmark " + (benchState.stopped ? "stopped" : "finished") + ": " + benchState.records.length + " calls, " + formatPollen(spent) + " pollen" + (scored.rows[0] ? ", leader " + scored.rows[0].modelId + " (both-correct " + Math.round(scored.rows[0].bothAcc * 100) + "%)" : "") + ".");
      setNotice(els.benchNote, benchState.stopped ? "Stopped. Results below cover the calls that finished." : "Done. Results saved in this browser.", false);
      saveBench();
    }).catch(function (err) {
      var msg = (err && err.message) || "Benchmark failed.";
      lg("error", "bench", msg);
      setNotice(els.benchNote, msg, true);
    }).then(function () {
      benchState.running = false;
      if (els.benchRun) els.benchRun.disabled = false;
      if (els.benchStop) els.benchStop.disabled = true;
      updateBenchProgress();
      renderBench();
    });
  }

  function stopBenchmark() {
    if (!benchState.running) return;
    benchState.stopped = true;
    benchState.controllers.forEach(function (c) { try { c.abort(); } catch (e) {} });
    lg("info", "bench", "Stop pressed: aborting in-flight calls and queueing no more.");
    setNotice(els.benchNote, "Stopping…", false);
  }

  function median(a) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function percentile(a, p) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; });
    return s[Math.max(0, Math.ceil(p * s.length) - 1)];
  }
  function mean(a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; }

  function angleBase(a) { return /^3\/4/.test(a) ? "3/4" : (/^profile/.test(a) ? "profile" : a); }
  function angleSide(a) { return /left$/.test(a) ? "left" : (/right$/.test(a) ? "right" : ""); }
  function confusionKind(t, p) {
    if (!p) return "no valid answer";
    var tb = angleBase(t), pb = angleBase(p), ts = angleSide(t), ps = angleSide(p);
    if (tb === pb && ts && ps && ts !== ps) return "left/right swap";
    if ((tb === "3/4" && pb === "profile") || (tb === "profile" && pb === "3/4")) return "3/4 vs profile";
    if ((tb === "front" && pb === "back") || (tb === "back" && pb === "front")) return "front vs back";
    if ((tb === "front" && pb === "3/4") || (tb === "3/4" && pb === "front")) return "front vs 3/4";
    return "other";
  }

  function scoreBench(records) {
    var by = {};
    records.forEach(function (r) {
      if (r.aborted) return;
      (by[r.modelId] = by[r.modelId] || []).push(r);
    });
    var rows = Object.keys(by).map(function (id) {
      var rs = by[id];
      var n = rs.length, a = 0, f = 0, b = 0, fail = 0, ref = 0, pol = 0, ms = [], cr = [], cw = [], gfp = 0, hfp = 0, synthN = 0, estCost = false;
      var kinds = {};
      rs.forEach(function (r) {
        var answered = r.ok && !r.parseFail;
        if (!r.ok) { if (r.refused) ref++; else fail++; } else if (r.parseFail) fail++;
        var aok = answered && r.predAngle === r.truthAngle;
        var fok = answered && r.predFraming === r.truthFraming;
        if (aok) a++;
        if (fok) f++;
        if (aok && fok) b++;
        if (answered && !aok) { var k = confusionKind(r.truthAngle, r.predAngle); kinds[k] = (kinds[k] || 0) + 1; }
        pol += r.pollen || 0;
        if (r.pollenEstimated && r.ok) estCost = true;
        if (answered) {
          ms.push(r.ms);
          if (r.confidence != null) (aok && fok ? cr : cw).push(r.confidence);
          if (r.synthetic) { synthN++; if (r.glasses) gfp++; if (r.hat) hfp++; }
        }
      });
      return {
        modelId: id, n: n, angleOk: a, framingOk: f, bothOk: b,
        angleAcc: n ? a / n : 0, framingAcc: n ? f / n : 0, bothAcc: n ? b / n : 0,
        failures: fail, refusals: ref, failRate: n ? fail / n : 0, refusalRate: n ? ref / n : 0,
        pollenTotal: pol, pollenPerImage: n ? pol / n : 0, costPerCorrect: b ? pol / b : Infinity, costEstimated: estCost,
        medianMs: median(ms), p90Ms: percentile(ms, 0.9),
        confRight: mean(cr), confWrong: mean(cw), nRight: cr.length, nWrong: cw.length,
        glassesFP: synthN ? gfp / synthN : null, hatFP: synthN ? hfp / synthN : null, kinds: kinds
      };
    });
    rows.sort(function (x, y) {
      if (y.bothOk !== x.bothOk) return y.bothOk - x.bothOk;
      if (x.costPerCorrect !== y.costPerCorrect) return x.costPerCorrect - y.costPerCorrect;
      return (x.medianMs == null ? 1e12 : x.medianMs) - (y.medianMs == null ? 1e12 : y.medianMs);
    });
    return { rows: rows, recommended: rows.length && rows[0].bothOk > 0 ? rows[0] : null };
  }

  function pct(v) { return v == null ? "—" : Math.round(v * 1000) / 10 + "%"; }
  function fmtMs(v) { return v == null ? "—" : Math.round(v) + " ms"; }
  function fmtConf(v) { return v == null ? "—" : v.toFixed(2); }

  function renderBench() {
    var recs = benchState.records;
    if (els.benchResults) els.benchResults.hidden = !recs.length || benchState.mode !== "bench";
    if (!recs.length) return;
    var sc = scoreBench(recs);
    var rows = sc.rows;
    var imgs = {};
    recs.forEach(function (r) { imgs[r.imageId] = 1; });
    var spent = recs.reduce(function (s, r) { return s + (r.pollen || 0); }, 0);
    if (els.benchSummary) {
      els.benchSummary.textContent = (benchState.fromSaved ? "Last saved run" + (benchState.finishedAt ? " (" + benchState.finishedAt.replace("T", " ").slice(0, 16) + " UTC)" : "") + ": " : "This run: ") +
        rows.length + " models × " + Object.keys(imgs).length + " images (" + (benchState.source === "own" ? "your labeled photos" : "synthetic set") + "), " + recs.length + " calls, " + formatPollen(spent) + " pollen from usage.";
    }
    var head = "<thead><tr><th>#</th><th>Model</th><th>Angle</th><th>Framing</th><th>Both</th><th>Pollen / correct</th><th>Pollen / image</th><th>Median</th><th>p90</th><th>Fail</th><th>Refused</th><th>Conf. right / wrong</th><th>Glasses / hat false alarms</th><th></th></tr></thead>";
    var body = rows.map(function (r, i) {
      var best = sc.recommended && r.modelId === sc.recommended.modelId;
      return "<tr class=\"" + (best ? "is-best" : "") + "\"><td>" + (i + 1) + "</td><td><code>" + escapeHtml(r.modelId) + "</code>" + (best ? "<span class=\"rec-badge\">recommended</span>" : "") + (r.modelId === getAnalyzeModel() ? "<span class=\"rec-badge\" style=\"background:#6b6250\">default</span>" : "") + "</td>" +
        "<td>" + pct(r.angleAcc) + " <span class=\"muted\">(" + r.angleOk + "/" + r.n + ")</span></td><td>" + pct(r.framingAcc) + " <span class=\"muted\">(" + r.framingOk + "/" + r.n + ")</span></td><td><strong>" + pct(r.bothAcc) + "</strong> <span class=\"muted\">(" + r.bothOk + "/" + r.n + ")</span></td>" +
        "<td>" + (r.costPerCorrect === Infinity ? "—" : formatPollen(r.costPerCorrect)) + "</td><td>" + formatPollen(r.pollenPerImage) + (r.costEstimated ? "*" : "") + "</td><td>" + fmtMs(r.medianMs) + "</td><td>" + fmtMs(r.p90Ms) + "</td>" +
        "<td>" + pct(r.failRate) + "</td><td>" + pct(r.refusalRate) + "</td><td>" + fmtConf(r.confRight) + " / " + fmtConf(r.confWrong) + "</td><td>" + (r.glassesFP == null ? "—" : pct(r.glassesFP) + " / " + pct(r.hatFP)) + "</td>" +
        "<td><button type=\"button\" class=\"btn btn-ghost btn-sm\" data-bench-default=\"" + escapeHtml(r.modelId) + "\">Use</button></td></tr>";
    }).join("");
    if (els.benchLeaderboard) els.benchLeaderboard.innerHTML = head + "<tbody>" + body + "</tbody>";
    if (els.benchSetDefault) {
      els.benchSetDefault.disabled = !sc.recommended;
      els.benchSetDefault.textContent = sc.recommended ? "Set as default analysis model (" + sc.recommended.modelId + ")" : "Set as default analysis model";
    }
    if (els.benchExportJson) els.benchExportJson.disabled = !recs.length;
    if (els.benchExportCsv) els.benchExportCsv.disabled = !recs.length;
    if (els.benchMatrixModel) {
      var cur = els.benchMatrixModel.value;
      els.benchMatrixModel.innerHTML = "<option value=\"__all__\">All models combined</option>" + rows.map(function (r) { return "<option value=\"" + escapeHtml(r.modelId) + "\">" + escapeHtml(r.modelId) + "</option>"; }).join("");
      var want = cur && (cur === "__all__" || rows.some(function (r) { return r.modelId === cur; })) ? cur : (sc.recommended ? sc.recommended.modelId : "__all__");
      els.benchMatrixModel.value = want;
    }
    renderBenchMatrix();
    renderBenchHighlights(sc);
  }

  function renderBenchMatrix() {
    if (!els.benchMatrix) return;
    var sel = (els.benchMatrixModel && els.benchMatrixModel.value) || "__all__";
    var recs = benchState.records.filter(function (r) { return !r.aborted && r.ok && !r.parseFail && (sel === "__all__" || r.modelId === sel); });
    var truths = ANGLE_CLASSES.filter(function (c) { return benchState.records.some(function (r) { return r.truthAngle === c; }); });
    var cols = ANGLE_CLASSES.concat(["other/none"]);
    var m = {};
    recs.forEach(function (r) {
      var p = ANGLE_CLASSES.indexOf(r.predAngle) >= 0 ? r.predAngle : "other/none";
      m[r.truthAngle + "|" + p] = (m[r.truthAngle + "|" + p] || 0) + 1;
    });
    var html = "<table class=\"confusion\"><thead><tr><th>true ↓ / said →</th>" + cols.map(function (c) { return "<th>" + escapeHtml(c) + "</th>"; }).join("") + "<th>failed</th></tr></thead><tbody>";
    truths.forEach(function (t) {
      var failed = benchState.records.filter(function (r) { return !r.aborted && r.truthAngle === t && (sel === "__all__" || r.modelId === sel) && (!r.ok || r.parseFail); }).length;
      html += "<tr><th class=\"row-h\">" + escapeHtml(t) + "</th>" + cols.map(function (c) {
        var v = m[t + "|" + c] || 0;
        return "<td class=\"" + (v === 0 ? "zero" : (t === c ? "ok" : "bad")) + "\">" + v + "</td>";
      }).join("") + "<td class=\"" + (failed ? "bad" : "zero") + "\">" + failed + "</td></tr>";
    });
    els.benchMatrix.innerHTML = html + "</tbody></table>";
  }

  function renderBenchHighlights(sc) {
    if (!els.benchHighlights) return;
    var items = [];
    var ang = {}, frm = {};
    benchState.records.forEach(function (r) {
      if (r.aborted || !r.ok || r.parseFail) return;
      if (r.predAngle !== r.truthAngle) { var k = r.truthAngle + " → " + (r.predAngle || "(none)"); ang[k] = ang[k] || { n: 0, t: r.truthAngle, p: r.predAngle, models: {} }; ang[k].n++; ang[k].models[r.modelId] = (ang[k].models[r.modelId] || 0) + 1; }
      if (r.predFraming !== r.truthFraming) { var k2 = r.truthFraming + " → " + (r.predFraming || "(none)"); frm[k2] = frm[k2] || { n: 0, models: {} }; frm[k2].n++; frm[k2].models[r.modelId] = (frm[k2].models[r.modelId] || 0) + 1; }
    });
    function top(obj, n) { return Object.keys(obj).map(function (k) { return { k: k, v: obj[k] }; }).sort(function (a, b) { return b.v.n - a.v.n; }).slice(0, n); }
    function who(models) { return Object.keys(models).map(function (id) { return id.replace(/^[^/]+\//, "") + " ×" + models[id]; }).join(", "); }
    top(ang, 6).forEach(function (e) {
      items.push("<li><strong>Angle:</strong> " + escapeHtml(e.k) + " — " + e.v.n + " time" + (e.v.n === 1 ? "" : "s") + " <span class=\"muted\">(" + escapeHtml(confusionKind(e.v.t, e.v.p)) + "; " + escapeHtml(who(e.v.models)) + ")</span></li>");
    });
    top(frm, 5).forEach(function (e) {
      items.push("<li><strong>Framing:</strong> " + escapeHtml(e.k) + " — " + e.v.n + " time" + (e.v.n === 1 ? "" : "s") + " <span class=\"muted\">(" + escapeHtml(who(e.v.models)) + ")</span></li>");
    });
    sc.rows.forEach(function (r) {
      var ks = Object.keys(r.kinds);
      if (ks.length) items.push("<li><code>" + escapeHtml(r.modelId) + "</code> wrong-angle kinds: " + ks.map(function (k) { return escapeHtml(k) + " ×" + r.kinds[k]; }).join(", ") + "</li>");
    });
    els.benchHighlights.innerHTML = items.join("") || "<li class=\"muted\">No angle or framing mistakes in this run.</li>";
  }

  function benchLeaderboardPlain() {
    return scoreBench(benchState.records).rows.map(function (r) {
      var o = {}; Object.keys(r).forEach(function (k) { o[k] = (r[k] === Infinity ? null : r[k]); }); return o;
    });
  }

  function saveBench() {
    try {
      var slim = benchState.records.map(function (r) { var c = {}; Object.keys(r).forEach(function (k) { c[k] = r[k]; }); return c; });
      localStorage.setItem(BENCH_STORE, JSON.stringify({ version: VERSION, startedAt: benchState.startedAt, finishedAt: benchState.finishedAt, source: benchState.source, setCount: benchState.setCount, stopped: benchState.stopped, records: slim }));
    } catch (e) { lg("error", "bench", "Could not save the last run: " + e.message); }
  }

  function loadSavedBench() {
    if (benchState.records.length) return;
    try {
      var s = JSON.parse(localStorage.getItem(BENCH_STORE) || "null");
      if (s && Array.isArray(s.records) && s.records.length) {
        benchState.records = s.records;
        benchState.source = s.source === "own" ? "own" : "synthetic";
        benchState.startedAt = s.startedAt || "";
        benchState.finishedAt = s.finishedAt || "";
        benchState.setCount = s.setCount || 0;
        benchState.fromSaved = true;
        benchState.total = s.records.length; benchState.done = s.records.length;
        if (els.benchSource) {
          Array.prototype.forEach.call(document.querySelectorAll('input[name="bench-source"]'), function (el) { el.checked = el.value === benchState.source; });
        }
      }
    } catch (e) {}
  }

  function exportBenchJson() {
    var doc = { app: "Character Reference Studio", version: VERSION, exportedAt: new Date().toISOString(), source: benchState.source, startedAt: benchState.startedAt, finishedAt: benchState.finishedAt,
      rule: "highest both-correct accuracy; ties broken by cost per correct, then median latency", leaderboard: benchLeaderboardPlain(), records: benchState.records };
    downloadBlob(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }), "crs-benchmark.json");
    lg("info", "bench", "Exported benchmark JSON (" + benchState.records.length + " calls).");
  }

  function csvCell(v) {
    var s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? "\"" + s.replace(/"/g, "\"\"") + "\"" : s;
  }

  function exportBenchCsv() {
    var cols = ["modelId", "imageId", "truthAngle", "predAngle", "truthFraming", "predFraming", "confidence", "glasses", "hat", "hands", "ms", "status", "ok", "refused", "parseFail", "pollen", "pollenEstimated", "error"];
    var lines = [cols.join(",")].concat(benchState.records.filter(function (r) { return !r.aborted; }).map(function (r) {
      return cols.map(function (c) { return csvCell(r[c]); }).join(",");
    }));
    downloadBlob(new Blob([lines.join("\n") + "\n"], { type: "text/csv" }), "crs-benchmark.csv");
    lg("info", "bench", "Exported benchmark CSV (" + (lines.length - 1) + " rows).");
  }

  function openRecognitionTest() {
    loadSavedBench();
    setRecogMode(benchState.mode || "single");
    fillRecogExisting();
    updateRecogDefaultLabel();
    updateAnalyzeCostHint();
    if (!recogState.catalog.length) loadVisionCatalog().catch(function () {});
    else {
      renderRecogModelList();
      if (els.recogCatalogMeta && recogState.fetchedAt) {
        els.recogCatalogMeta.textContent = recogState.catalog.length + " vision models · fetched " + recogState.fetchedAt.replace("T", " ").slice(0, 19) + " UTC.";
      }
    }
    if (!recogState.file && els.recogPreviewEmpty) els.recogPreviewEmpty.hidden = false;
  }

  function usageFromHeaders(headers) {
    if (!headers || !headers.get) return "";
    var u = headers.get("x-usage") || headers.get("x-pollinations-usage") || "";
    return u ? String(u) : "";
  }

  function parseApiError(status, text, json) {
    var msg = (json && (json.error && (json.error.message || json.error.code) || json.message)) || "";
    if (!msg) msg = (text || "").slice(0, 240);
    if (/content safety|not allowed by our content safety/i.test(msg)) {
      return "The vision service blocked this image (content safety). You can tag it yourself and Approve, or try a different photo. HTTP " + status;
    }
    return "HTTP " + status + (msg ? ": " + msg : "");
  }

  function parseGenerateError(status, text, json) {
    var msg = (json && (json.error && (json.error.message || json.error.code) || json.message)) || "";
    if (!msg) msg = (text || "").slice(0, 240);
    if (status === 422 || /content safety|content_policy|not allowed by our content safety|content filter/i.test(msg)) {
      return "The image service blocked this request (content filter, HTTP " + status + "). The prompt was not retried or reworded. You can switch back to blue jeans and a plain white t-shirt, or try a different shot.";
    }
    return "HTTP " + status + (msg ? ": " + msg : "");
  }

  function postJson(path, body, key, signal) {
    return fetch(GEN_URL + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify(body),
      signal: signal
    });
  }

  function currentAnalyzePhoto() {
    var list = reviewedPhotos();
    if (!list.length) return null;
    if (state.analyzeIndex < 0) state.analyzeIndex = 0;
    if (state.analyzeIndex >= list.length) state.analyzeIndex = list.length - 1;
    return list[state.analyzeIndex];
  }

  function openAnalyze(index) {
    var list = reviewedPhotos();
    if (!list.length) return;
    state.analyzeIndex = Math.max(0, Math.min(index || 0, list.length - 1));
    var photo = list[state.analyzeIndex];
    if (els.analyzeTitle) els.analyzeTitle.textContent = "Analyze image " + (state.analyzeIndex + 1) + " of " + list.length;
    if (els.analyzePreview) {
      els.analyzePreview.src = thumbUrl(photo) || "";
      els.analyzePreview.alt = photo.name || photo.origName || "Photo";
    }
    if (els.analyzeFileMeta) {
      els.analyzeFileMeta.textContent = (photo.name || photo.origName) + " · " + (photo.sendType || photo.origType) + " · " +
        (photo.sendWidth || photo.width) + "×" + (photo.sendHeight || photo.height) + " · " +
        CRSUtil.formatMb(photo.sendSize || photo.origSize) + " (full-quality send file)";
    }
    paintAnalyzeForm(photo);
    if (els.analyzeResult) els.analyzeResult.hidden = !(photo.analysis && (photo.analysis.caption || photo.analysis.shotId || photo.analysis.angle));
    if (els.analyzeApprove) els.analyzeApprove.disabled = false;
    setNotice(els.analyzeNote, "", false);
    updateAnalyzeCostHint();
    paintRuleForm();
    if (!recogState.catalog.length) loadVisionCatalog().catch(function () {});
    if (els.identityLine) {
      if (state.identity) { els.identityLine.hidden = false; els.identityLine.textContent = "Identity: " + state.identity; }
      else els.identityLine.hidden = true;
    }
  }

  function decideAnalysis(photo, res, rule, primary) {
    var cands = [{ id: primary, row: res.first }];
    if (res.second) cands.push({ id: rule.secondModel, row: res.second });
    var spent = cands.reduce(function (s, c) { return s + ((c.row.ok && c.row.cost) ? c.row.cost.pollen : 0); }, 0);
    var usable = cands.filter(function (c) { return c.row.ok && c.row.parsed; });
    if (!usable.length) {
      photo.analysis = { shotId: shotFromTags(photo), caption: photo.notes || "", tags: [], approved: false, rawOk: false, needsCheck: true, angle: "", framing: "", modelId: primary, occlusions: parseOcclusions({}) };
      var err = (res.first && res.first.error) || "No usable answer.";
      lg("error", "analyze", photo.origName + ": no usable answer from " + cands.map(function (c) { return c.id; }).join(" + ") + " (" + err + ").");
      paintAnalyzeForm(photo);
      if (els.analyzeResult) { els.analyzeResult.hidden = false; els.analyzeResult.classList.add("needs-check"); }
      setNotice(els.analyzeNote, "Needs your check — " + err + " Choose angle and framing yourself, then Approve.", true);
      return;
    }
    var best = null;
    usable.forEach(function (c) {
      var cf = typeof c.row.parsed.confidence === "number" ? c.row.parsed.confidence : -1;
      if (!best || cf > best.cf) best = { c: c, cf: cf };
    });
    var agreed = usable.length === 2 && usable[0].row.parsed.angle === usable[1].row.parsed.angle && usable[0].row.parsed.framing === usable[1].row.parsed.framing &&
      ANGLE_CLASSES.indexOf(usable[0].row.parsed.angle) >= 0 && FRAMING_CLASSES.indexOf(usable[0].row.parsed.framing) >= 0;
    var needs = agreed ? false : isLowConfidence(best.c.row, rule);
    applyParsedAnalysis(photo, best.c.row.parsed, {
      needsCheck: needs, modelId: best.c.id,
      secondOpinion: res.second ? { modelId: rule.secondModel, agreed: agreed, angle: res.second.parsed && res.second.parsed.angle, framing: res.second.parsed && res.second.parsed.framing, confidence: res.second.parsed && res.second.parsed.confidence } : null
    });
    var pc = typeof best.c.row.parsed.confidence === "number" ? Math.round(best.c.row.parsed.confidence * 100) + "%" : "unknown";
    lg("info", "analyze", photo.origName + ": " + best.c.id + " said " + photo.analysis.angle + " / " + photo.analysis.framing + " at confidence " + pc + (res.second ? (agreed ? "; second opinion agreed" : "; second opinion " + (best.c.id === rule.secondModel ? "was more confident" : "disagreed")) : "") + (needs ? " → needs your check (chips not filled)" : " → chips filled") + ". cost=" + formatPollen(spent) + " pollen.");
    paintAnalyzeForm(photo);
    if (els.analyzeResult) { els.analyzeResult.hidden = false; els.analyzeResult.classList.toggle("needs-check", needs); }
    if (needs) {
      setNotice(els.analyzeNote, "Needs your check — " + best.c.id + " said " + (photo.analysis.angle || "?") + " / " + (photo.analysis.framing || "?") + " at " + pc + " confidence, below your " + Math.round(rule.threshold * 100) + "% rule" + (res.second ? " (second opinion did not settle it)" : "") + ". Your chips were not filled. Choose angle and framing yourself, then Approve.", true);
    } else {
      setNotice(els.analyzeNote, "Analysis ready from " + best.c.id + " (" + pc + " confidence" + (agreed ? ", second opinion agreed" : "") + "). Approve or edit, then continue.", false);
    }
    showToast(needs ? "Needs your check: " + photo.name : "Analysis ready for " + photo.name + ".");
  }

  function analyzeCurrent() {
    var photo = currentAnalyzePhoto();
    if (!photo) { showToast("Review and save a photo first."); return Promise.resolve(); }
    if (!requireKey()) return Promise.resolve();
    var file = sendFile(photo) || originalFile(photo);
    if (!file) { showToast("The file is missing. Re-add the photo."); return Promise.resolve(); }
    els.analyzeBtn.disabled = true;
    els.analyzeBtn.classList.add("spin");
    setNotice(els.analyzeNote, "Analyzing this image…", false);
    var primary = getAnalyzeModel();
    var rule = getDecisionRule();
    return prepareVisionFile(file, photo.sendWidth || photo.width, photo.sendHeight || photo.height, "analyze").then(function (prep) {
      return fileToDataUrl(prep.file).then(function (dataUrl) {
        return runOneRecogModel(primary, dataUrl, prep.file, { text: BENCH_NEUTRAL_TEXT, event: "analyze" }).then(function (first) {
          if (isLowConfidence(first, rule) && rule.secondOpinion && rule.secondModel && rule.secondModel !== primary) {
            lg("info", "analyze", "Low confidence from " + primary + "; asking " + rule.secondModel + " for a second opinion.");
            setNotice(els.analyzeNote, "Low confidence from " + primary + ". Asking " + rule.secondModel + " for a second opinion…", false);
            return runOneRecogModel(rule.secondModel, dataUrl, prep.file, { text: BENCH_NEUTRAL_TEXT, event: "analyze" }).then(function (second) { return { first: first, second: second }; });
          }
          return { first: first, second: null };
        });
      });
    }).then(function (res) {
      decideAnalysis(photo, res, rule, primary);
    }).catch(function (err) {
      var msg = (err && err.message) || "Analysis failed.";
      lg("error", "analyze", photo.origName + " failed: " + msg);
      if (!photo.analysis) {
        photo.analysis = { shotId: shotFromTags(photo), caption: photo.notes || "", tags: [], approved: false, rawOk: false, needsCheck: true, occlusions: parseOcclusions({}) };
        paintAnalyzeForm(photo);
        if (els.analyzeResult) els.analyzeResult.hidden = false;
      }
      setNotice(els.analyzeNote, msg + " You can still set the tags yourself and Approve.", true);
      showToast(msg);
    }).then(function () {
      els.analyzeBtn.disabled = false;
      els.analyzeBtn.classList.remove("spin");
      render();
      persistState();
    });
  }

  function readAnalyzeForm(photo) {
    if (!photo) return;
    if (!photo.analysis) photo.analysis = { shotId: shotFromTags(photo), caption: "", tags: [], approved: false, occlusions: parseOcclusions({}) };
    if (els.analyzeAngle) photo.analysis.angle = els.analyzeAngle.value || photo.analysis.angle || "";
    if (els.analyzeFraming) photo.analysis.framing = els.analyzeFraming.value || photo.analysis.framing || "";
    if (els.analyzeShot) photo.analysis.shotId = els.analyzeShot.value || photo.analysis.shotId;
    if (els.analyzeExpression) photo.analysis.expression = els.analyzeExpression.value.trim();
    if (els.analyzeLighting) photo.analysis.lighting = els.analyzeLighting.value.trim();
    photo.analysis.occlusions = parseOcclusions({
      glasses: !!(els.analyzeOccGlasses && els.analyzeOccGlasses.checked),
      hat: !!(els.analyzeOccHat && els.analyzeOccHat.checked),
      hands: !!(els.analyzeOccHands && els.analyzeOccHands.checked),
      notes: (photo.analysis.occlusions && photo.analysis.occlusions.notes) || ""
    });
    if (els.analyzeCaption) photo.analysis.caption = els.analyzeCaption.value.trim();
    if (photo.analysis.angle) photo.angle = photo.analysis.angle;
    if (photo.analysis.framing) photo.framing = photo.analysis.framing;
  }

  function afterAllApproved() {
    var approved = approvedPhotos();
    if (approved.length > MAX_REFS) {
      state.suggestedIds = suggestBestFive(approved);
      state.selectedIds = state.suggestedIds.slice();
      setStage(4);
    } else {
      state.selectedIds = approved.map(function (p) { return p.id; });
      setStage(5);
    }
  }

  function approveCurrent() {
    var photo = currentAnalyzePhoto();
    if (!photo) return;
    if (photo.analysis && photo.analysis.needsCheck && ((els.analyzeAngle && !els.analyzeAngle.value) || (els.analyzeFraming && !els.analyzeFraming.value))) {
      setNotice(els.analyzeNote, "Needs your check: choose both an angle and a framing before you Approve.", true);
      showToast("Choose angle and framing first.");
      return;
    }
    readAnalyzeForm(photo);
    if (photo.analysis.needsCheck) { photo.analysis.needsCheck = false; photo.analysis.userConfirmed = true; }
    photo.analysis.approved = true;
    if (!photo.angle && photo.analysis.angle) photo.angle = String(photo.analysis.angle).toLowerCase();
    if (!photo.framing && photo.analysis.framing) photo.framing = String(photo.analysis.framing).toLowerCase();
    lg("info", "analyze", "Approved " + photo.name + " as " + ((shotById(photo.analysis.shotId) || {}).label || photo.analysis.shotId) + ".");
    var list = reviewedPhotos();
    if (state.analyzeIndex < list.length - 1) {
      openAnalyze(state.analyzeIndex + 1);
      persistState();
      render();
    } else {
      afterAllApproved();
    }
  }

  function coverageScore(photo) {
    var shot = (photo.analysis && photo.analysis.shotId) || shotFromTags(photo);
    var score = 0;
    var pa = String(photo.angle || ""), pf = String(photo.framing || "");
    if (shot === "front-close" || /close-up/.test(pf)) score += 6;
    if (shot === "full-body" || pf === "full body") score += 6;
    if (shot === "three-quarter" || /3\/4/.test(pa)) score += 4;
    if (shot === "profile" || /profile/.test(pa)) score += 4;
    if (shot === "back" || pa === "back") score += 3;
    if (photo.sendWidth && photo.sendHeight) score += Math.min(3, Math.log2(Math.max(1, photo.sendWidth * photo.sendHeight)) - 16);
    return { shot: shot, score: score, photo: photo };
  }

  function suggestBestFive(approved) {
    var wanted = ["front-close", "three-quarter", "profile", "full-body", "back"];
    var used = {};
    var picks = [];
    wanted.forEach(function (shot) {
      var best = null;
      approved.forEach(function (p) {
        if (used[p.id]) return;
        var s = coverageScore(p);
        if (s.shot === shot && (!best || s.score > best.score)) best = s;
      });
      if (best) { picks.push(best.photo.id); used[best.photo.id] = true; }
    });
    var rest = approved.filter(function (p) { return !used[p.id]; }).map(coverageScore).sort(function (a, b) { return b.score - a.score; });
    rest.forEach(function (s) {
      if (picks.length >= MAX_REFS) return;
      picks.push(s.photo.id);
    });
    return picks.slice(0, MAX_REFS);
  }

  function renderSelect() {
    var approved = approvedPhotos();
    if (!els.selectGrid) return;
    if (!state.suggestedIds.length) state.suggestedIds = suggestBestFive(approved);
    if (!state.selectedIds.length) state.selectedIds = state.suggestedIds.slice();
    if (els.selectHint) {
      els.selectHint.textContent = approved.length + " approved photos. Select exactly " + MAX_REFS + " for Flux. Suggested set is pre-checked for coverage (face close-up, varied angles, full body).";
    }
    els.selectGrid.innerHTML = approved.map(function (p) {
      var picked = state.selectedIds.indexOf(p.id) >= 0;
      var suggested = state.suggestedIds.indexOf(p.id) >= 0;
      var shot = (p.analysis && p.analysis.shotId) || shotFromTags(p);
      var label = (shotById(shot) || {}).label || shot;
      return "<li class=\"select-card" + (picked ? " is-picked" : "") + (suggested ? " is-suggested" : "") + "\">" +
        "<img src=\"" + escapeHtml(thumbUrl(p)) + "\" alt=\"\">" +
        "<label><input type=\"checkbox\" data-select-id=\"" + escapeHtml(p.id) + "\"" + (picked ? " checked" : "") + ">" +
        "<span><strong>" + escapeHtml(p.name || p.origName) + "</strong><br>" + escapeHtml(label) +
        (suggested ? " · suggested" : "") + "<br>" + escapeHtml((p.sendType || p.origType) + " · " + CRSUtil.formatMb(p.sendSize || p.origSize)) +
        "</span></label></li>";
    }).join("");
    if (els.confirmSelect) els.confirmSelect.disabled = state.selectedIds.length !== MAX_REFS;
  }

  function confirmSelect() {
    if (state.selectedIds.length !== MAX_REFS) {
      showToast("Select exactly five photos.");
      return;
    }
    lg("info", "select", "Confirmed 5 refs for normalization: " + state.selectedIds.map(function (id) {
      var p = photoById(id);
      return p ? p.name : id;
    }).join(", "));
    setStage(5);
  }

  function backgroundPhrase() {
    return BG_PROMPT[state.normBackground] || BG_PROMPT["grey-seamless"];
  }

  function isBodyRefClothing(id) {
    return !!BODY_REF_CLOTHING[id || state.normClothing];
  }

  function clothingConsentOk() {
    return !isBodyRefClothing() || !!state.normBodyConsent;
  }

  function otherClothingText() {
    return String(state.normClothingOther || "").replace(/\s+/g, " ").trim();
  }

  function promptGuardMessage(text, kind) {
    var t = String(text || "");
    if (NUDE_GUARD_RE.test(t)) {
      return kind === "clothing"
        ? "Nude edits of real people aren’t supported. Describe opaque, everyday or athletic clothing instead."
        : "Nude or sexual edits of real people aren’t supported.";
    }
    if (SEXUAL_GUARD_RE.test(t)) {
      return kind === "clothing"
        ? "Sexual descriptions aren’t supported. Describe opaque, everyday or athletic clothing instead."
        : "Nude or sexual edits of real people aren’t supported.";
    }
    return "";
  }

  function clothingGuardMessage(text) {
    return promptGuardMessage(text, "clothing");
  }

  function clothingReadyMessage() {
    if (isBodyRefClothing() && !state.normBodyConsent) {
      return "Check the consent box to use this outfit. Generate stays off until you do.";
    }
    if (state.normClothing === "other") {
      var desc = otherClothingText();
      if (!desc) return "Describe the clothing first.";
      var blocked = clothingGuardMessage(desc);
      if (blocked) return blocked;
    }
    return "";
  }

  function clothingPhrase() {
    if (state.normClothing === "basic-underwear" || state.normClothing === "yoga-briefs-sports-bra") {
      return CLOTHING_BODY_PROMPT[state.normClothing];
    }
    if (state.normClothing === "other") {
      var desc = otherClothingText() || "the described garments";
      return BODY_REF_STYLE + " The person is wearing " + desc + ". Fully clothed in the described garments, opaque.";
    }
    return CLOTHING_PROMPT[state.normClothing] || CLOTHING_PROMPT["jeans-white-tee"];
  }

  function clothingCaptionPhrase() {
    if (state.normClothing === "basic-underwear") return "basic underwear, opaque full-coverage";
    if (state.normClothing === "yoga-briefs-sports-bra") return "yoga briefs and sports bra, opaque athletic";
    if (state.normClothing === "other") return otherClothingText() || "described clothing";
    return CLOTHING_PROMPT[state.normClothing] || CLOTHING_PROMPT["jeans-white-tee"];
  }

  function buildGeneratePrompt(shot, identity, classWord) {
    var s = shot || SHOTS[0];
    var who = "Keep the face, hair, eyes, body proportions, and identity identical to the reference.";
    if (identity) who = "Keep this identity: " + identity + ". " + who;
    var lines = [
      "Photograph of the same person as in the reference images.",
      "Exact framing: " + s.label + " (" + s.framing + ").",
      "Sharp focus on face and body. Photorealistic, high detail, no blur."
    ];
    var custom = (state.customOutfit || "").trim();
    if (custom) {
      lines.push("The person is wearing " + custom + ". Keep the clothing exactly as described.");
    } else if (isBodyRefClothing()) {
      lines.push(BODY_REF_STYLE);
      if (state.normClothing === "other") {
        lines.push("The person is wearing " + (otherClothingText() || "the described garments") + ". Fully clothed in the described garments, opaque.");
      } else {
        lines.push(CLOTHING_BODY_PROMPT[state.normClothing]);
      }
    } else {
      lines.push("The person is " + clothingPhrase() + ".");
    }
    lines.push("Background: " + backgroundPhrase() + ".");
    lines.push("Even, soft studio lighting. No text, no watermark, no logo.");
    lines.push(who);
    lines.push("Use the same standard clothing and background in this shot so the set is comparable. Do not change identity, age, or facial features. Use only the attached original references.");
    return lines.join(" ");
  }

  function buildManualPrompt(shot) {
    var s = shot || shotById(state.genShotId) || SHOTS[0];
    return [
      buildGeneratePrompt(s, state.identity, state.classWord),
      "",
      "Instructions:",
      "- Attach the full-quality reference photo(s) only, in their original file types. Do not attach earlier generated outputs or downscaled previews.",
      "- Ask for a single " + s.label + " with " + s.framing.toLowerCase() + " framing.",
      "- Keep the same clothing and the plain light grey studio seamless background described above.",
      "- When the image is ready, upload it back into Character Reference Studio."
    ].join("\n");
  }

  function extractImageFromEdit(json) {
    var data0 = json && json.data && json.data[0];
    if (data0 && data0.b64_json) {
      var mime = data0.media_type || data0.mime_type || "image/png";
      return { dataUrl: "data:" + mime + ";base64," + data0.b64_json, url: data0.url || "" };
    }
    if (data0 && data0.url) return { dataUrl: "", url: data0.url };
    if (json && json.url) return { dataUrl: "", url: json.url };
    return null;
  }

  function addResult(fields) {
    var result = {
      id: nextId("result"),
      shotId: fields.shotId,
      providerId: fields.providerId,
      rating: 0,
      status: "pending",
      flagOpen: false,
      flagReason: "",
      createdAt: new Date(),
      seed: fields.seed || null,
      imageUrl: fields.imageUrl || "",
      dataUrl: fields.dataUrl || "",
      error: fields.error || "",
      busy: !!fields.busy,
      source: fields.source || "generate",
      caption: fields.caption || ""
    };
    state.results.unshift(result);
    return result;
  }

  function defaultCaption(shot) {
    var s = shot || SHOTS[0];
    var bits = [state.trigger, state.classWord, s.label.toLowerCase(), clothingCaptionPhrase(), backgroundPhrase()].filter(Boolean);
    return bits.join(", ");
  }

  function requestImageEdit(form, opts) {
    var label = opts.label || "image";
    var model = opts.model || GENERATE_MODEL;
    var seed = opts.seed;
    var cost = opts.cost != null ? opts.cost : KLEIN_COST;
    var refBytes = opts.refBytes || 0;
    var refsMeta = opts.refsMeta || [];
    var logEvent = opts.logEvent || "generate";
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 180000);
    var t0 = Date.now();
    return fetch(GEN_URL + EDIT_PATH, {
      method: "POST",
      headers: { Authorization: "Bearer " + currentKey() },
      body: form,
      signal: ctrl.signal
    }).then(function (res) {
      return res.text().then(function (text) {
        var json = null;
        try { json = JSON.parse(text); } catch (e) { json = null; }
        var ms = Date.now() - t0;
        var excerpt = (text || "").slice(0, 180);
        var filterHit = !res.ok && (res.status === 422 || /content safety|content_policy|not allowed by our content safety|content filter/i.test(excerpt));
        lg(res.ok ? "info" : "error", logEvent,
          label + " HTTP " + res.status + " in " + ms + " ms, est. " + cost + " pollen. " +
          (res.ok ? "Image received." : (filterHit ? "Content filter blocked the request. The prompt was not retried or reworded. " : "") + "Excerpt: " + excerpt),
          { status: res.status, ms: ms, cost: cost, seed: seed, refBytes: refBytes, refs: refsMeta, contentFilter: !!filterHit, model: model });
        if (!res.ok) {
          var fail = new Error(parseGenerateError(res.status, text, json));
          fail.ms = ms;
          throw fail;
        }
        var img = extractImageFromEdit(json);
        if (!img) {
          var missing = new Error("The model returned no image.");
          missing.ms = ms;
          throw missing;
        }
        return { img: img, seed: seed, ms: ms, model: model };
      });
    }).then(function (out) {
      clearTimeout(timer);
      return out;
    }, function (err) {
      clearTimeout(timer);
      if (err && err.ms == null) err.ms = Date.now() - t0;
      throw err;
    });
  }

  function createModelInfo(id) {
    var mid = id || state.createModel || GENERATE_MODEL;
    for (var i = 0; i < CREATE_MODELS.length; i++) if (CREATE_MODELS[i].id === mid) return CREATE_MODELS[i];
    return CREATE_MODELS[0];
  }

  function createCostFor(id) {
    var info = createModelInfo(id);
    return info.cost != null ? info.cost : KLEIN_COST;
  }

  function createKey(kind, id) {
    return kind + ":" + id;
  }

  function parseCreateKey(key) {
    var s = String(key || "");
    var i = s.indexOf(":");
    if (i < 0) return null;
    return { kind: s.slice(0, i), id: s.slice(i + 1) };
  }

  function createUploadById(id) {
    for (var i = 0; i < state.createUploads.length; i++) if (state.createUploads[i].id === id) return state.createUploads[i];
    return null;
  }

  function createResultById(id) {
    for (var i = 0; i < state.createResults.length; i++) if (state.createResults[i].id === id) return state.createResults[i];
    return null;
  }

  function createSourceItems() {
    var items = [];
    includedPhotos().forEach(function (p) {
      items.push({
        key: createKey("photo", p.id),
        kind: "photo",
        id: p.id,
        name: p.name || p.origName || "Photo",
        group: "upload",
        thumb: thumbUrl(p),
        file: sendFile(p) || originalFile(p)
      });
    });
    state.createUploads.forEach(function (p) {
      if (!objectUrls["createthumb:" + p.id] && fileMap["createthumb:" + p.id]) rememberUrl("createthumb:" + p.id, fileMap["createthumb:" + p.id]);
      items.push({
        key: createKey("upload", p.id),
        kind: "upload",
        id: p.id,
        name: p.name || p.origName || "Upload",
        group: "upload",
        thumb: objectUrls["createthumb:" + p.id] || "",
        file: fileMap["create:" + p.id] || null
      });
    });
    function pushResultItem(r, kind, fileKey, groupLabel) {
      var has = fileMap[fileKey] || r.dataUrl || r.imageUrl;
      if (!has || r.busy || r.error) return;
      var src = "";
      if (kind === "norm") src = resultSrc(r);
      else {
        if (fileMap[fileKey] && !objectUrls[fileKey]) rememberUrl(fileKey, fileMap[fileKey]);
        src = objectUrls[fileKey] || r.dataUrl || r.imageUrl || "";
      }
      var shot = shotById(r.shotId);
      items.push({
        key: createKey(kind, r.id),
        kind: kind,
        id: r.id,
        name: r.label || (shot && shot.label) || groupLabel,
        group: "norm",
        thumb: src,
        file: fileMap[fileKey] || (r.dataUrl ? dataUrlToBlob(r.dataUrl) : null)
      });
    }
    state.results.forEach(function (r) { pushResultItem(r, "norm", "result:" + r.id, "Normalized"); });
    state.createResults.forEach(function (r) { pushResultItem(r, "created", "create-result:" + r.id, "Created"); });
    return items;
  }

  function selectedCreateRefs() {
    var map = {};
    createSourceItems().forEach(function (it) { map[it.key] = it; });
    return state.createSelected.map(function (key) { return map[key]; }).filter(function (it) { return it && it.file; }).slice(0, MAX_REFS);
  }

  function autoSelectCreateRefs() {
    var items = createSourceItems().filter(function (it) { return it.file; });
    var valid = {};
    items.forEach(function (it) { valid[it.key] = true; });
    state.createSelected = (state.createSelected || []).filter(function (k) { return valid[k]; });
    if (state.createSelected.length) return;
    var norms = items.filter(function (it) { return it.group === "norm"; });
    var uploads = items.filter(function (it) { return it.group === "upload"; });
    var pick = (norms.length ? norms : uploads).slice(0, MAX_REFS);
    state.createSelected = pick.map(function (it) { return it.key; });
    if (pick.length) {
      lg("info", "create", "Pre-selected " + pick.length + " reference(s) already in this session (" + (norms.length ? "normalized/generated shots" : "uploaded photos") + ").");
    }
  }

  function toggleCreateSelected(key, checked) {
    var has = state.createSelected.indexOf(key) >= 0;
    if (checked && !has) {
      if (state.createSelected.length >= MAX_REFS) {
        showToast("You can attach up to " + MAX_REFS + " reference photos.");
        return false;
      }
      state.createSelected.push(key);
    } else if (!checked && has) {
      state.createSelected = state.createSelected.filter(function (k) { return k !== key; });
    }
    if (state.createSelected.length === 0) state.createConsent = false;
    renderCreate();
    persistState();
    return true;
  }

  function addCreateFiles(fileList) {
    var list = Array.prototype.slice.call(fileList || []);
    if (!list.length) return Promise.resolve([]);
    var jobs = list.map(function (raw) {
      return CRSUtil.cloneFile(raw).then(function (cloned) {
        return CRSUtil.readHeader(cloned, 24).then(function (header) {
          var sniff = CRSUtil.sniffImageType(cloned, header);
          if (!sniff.accepted) {
            lg("error", "create", (raw.name || "file") + " was skipped: unsupported type.");
            return { error: "unsupported", name: raw.name };
          }
          var ready = Promise.resolve(cloned);
          if (sniff.heic) {
            ready = CRSUtil.decodeHeic(cloned).then(function (jpg) { return CRSUtil.cloneFile(jpg); });
          }
          return ready.then(function (file) {
            if (sniff.mime && file.type !== sniff.mime && !sniff.heic) {
              return CRSUtil.cloneFile(file, file.name, sniff.mime);
            }
            return file;
          }).then(function (file) {
            return CRSUtil.nativeDimensions(file).then(function (dims) {
              return CRSUtil.makeThumb(file, { maxDim: 512 }).then(function (thumb) {
                var item = {
                  id: nextId("cupload"),
                  name: (file.name || raw.name || "photo").replace(/\.[^.]+$/, ""),
                  origName: file.name || raw.name || "photo",
                  origType: file.type || sniff.mime || "application/octet-stream",
                  origSize: file.size,
                  width: dims.width,
                  height: dims.height
                };
                fileMap["create:" + item.id] = file;
                fileMap["createthumb:" + item.id] = thumb.blob;
                rememberUrl("createthumb:" + item.id, thumb.blob);
                lg("info", "create", "Uploaded " + item.origName + " as a create-panel reference (" + dims.width + "x" + dims.height + ", " + CRSUtil.formatMb(file.size) + ").");
                return item;
              });
            });
          });
        });
      }).catch(function (err) {
        lg("error", "create", (raw.name || "file") + " could not be added: " + ((err && err.message) || err));
        return { error: "clone", name: raw.name };
      });
    });
    return Promise.all(jobs).then(function (rows) {
      var added = [];
      rows.forEach(function (row) {
        if (!row || row.error) return;
        state.createUploads.push(row);
        var key = createKey("upload", row.id);
        if (state.createSelected.length < MAX_REFS && state.createSelected.indexOf(key) < 0) state.createSelected.push(key);
        added.push(row);
      });
      var skipped = rows.filter(function (r) { return r && r.error; }).length;
      if (els.createUploadHint) {
        els.createUploadHint.textContent = added.length
          ? ("Added " + added.length + " photo(s) as references." + (skipped ? " " + skipped + " skipped." : ""))
          : (skipped ? skipped + " file(s) could not be added." : "");
      }
      renderCreate();
      persistState();
      return added;
    });
  }

  function createPromptText() {
    return String(state.createPrompt || "").replace(/\s+/g, " ").trim();
  }

  function createReadyMessage() {
    var prompt = createPromptText();
    if (!prompt) return "Write a prompt first.";
    var blocked = promptGuardMessage(prompt, "create");
    if (blocked) return blocked;
    var refs = selectedCreateRefs();
    if (!refs.length) return "Upload a photo or pick a normalized reference first.";
    if (state.createSelected.length > MAX_REFS) return "Select at most " + MAX_REFS + " reference photos.";
    if (!state.createConsent) return "Check the consent box to generate with a reference photo. Generate stays off until you do.";
    return "";
  }

  function renderCreateSources() {
    var items = createSourceItems();
    var uploads = items.filter(function (it) { return it.group === "upload"; });
    var norms = items.filter(function (it) { return it.group === "norm"; });
    function card(it) {
      var on = state.createSelected.indexOf(it.key) >= 0;
      var img = it.thumb
        ? "<img src=\"" + escapeHtml(it.thumb) + "\" alt=\"\">"
        : "<div class=\"empty-thumb\">No preview</div>";
      return "<li><label class=\"" + (on ? "is-on" : "") + "\">" +
        "<input type=\"checkbox\" data-create-ref=\"" + escapeHtml(it.key) + "\"" + (on ? " checked" : "") + ">" +
        img + "<span>" + escapeHtml(it.name) + "</span></label></li>";
    }
    if (els.createUploadGrid) {
      els.createUploadGrid.innerHTML = uploads.length ? uploads.map(card).join("") : "<li class=\"muted\">No uploaded photos in this session yet.</li>";
    }
    if (els.createNormGrid) {
      els.createNormGrid.innerHTML = norms.length ? norms.map(card).join("") : "<li class=\"muted\">No normalized or generated shots yet. Finish Normalize, or generate here and use the result as a reference.</li>";
    }
    if (els.createRefCount) {
      var n = state.createSelected.length;
      els.createRefCount.textContent = n
        ? (n + " of " + MAX_REFS + " reference(s) selected.")
        : "No references selected.";
    }
    if (els.createMaxRefs) els.createMaxRefs.textContent = String(MAX_REFS);
  }

  function renderCreateResults() {
    if (!els.createResults) return;
    if (els.createResultsEmpty) els.createResultsEmpty.hidden = state.createResults.length > 0;
    els.createResults.innerHTML = state.createResults.map(function (r) {
      var src = "";
      if (fileMap["create-result:" + r.id] && !objectUrls["create-result:" + r.id]) rememberUrl("create-result:" + r.id, fileMap["create-result:" + r.id]);
      src = objectUrls["create-result:" + r.id] || r.dataUrl || r.imageUrl || "";
      return "<li class=\"result-card" + (r.busy ? " is-busy" : "") + "\" data-create-result=\"" + escapeHtml(r.id) + "\">" +
        (src ? "<img src=\"" + escapeHtml(src) + "\" alt=\"Generated image\">" : "<div class=\"thumb\"><span class=\"muted\">" + (r.busy ? "Generating…" : (r.error || "No image")) + "</span></div>") +
        "<div class=\"result-meta\"><p><strong>Created</strong>" + (r.model ? " · " + escapeHtml(r.model.split("/").pop()) : "") + (r.size ? " · " + escapeHtml(r.size) : "") + (r.seed ? " · seed " + r.seed : "") + "</p>" +
        (r.prompt ? "<p class=\"muted small\">" + escapeHtml(r.prompt) + "</p>" : "") +
        (r.error ? "<p class=\"warn-text\">" + escapeHtml(r.error) + "</p>" : "") +
        "<div class=\"result-actions\">" +
        (src ? "<button type=\"button\" class=\"btn btn-secondary btn-sm\" data-create-download=\"" + escapeHtml(r.id) + "\">Download</button>" : "") +
        (src ? "<button type=\"button\" class=\"btn btn-primary btn-sm\" data-create-use-ref=\"" + escapeHtml(r.id) + "\">Use as reference</button>" : "") +
        "</div></div></li>";
    }).join("");
  }

  function renderCreate() {
    if (els.createPrompt && document.activeElement !== els.createPrompt) {
      els.createPrompt.value = state.createPrompt || "";
    }
    if (els.createModel) els.createModel.value = state.createModel || GENERATE_MODEL;
    if (els.createSize) els.createSize.value = state.createSize || "768x1024";
    if (els.createConsent) els.createConsent.checked = !!state.createConsent;
    renderCreateSources();
    var refs = selectedCreateRefs();
    if (els.createConsentBox) els.createConsentBox.hidden = refs.length === 0;
    var readyMsg = createReadyMessage();
    if (els.createConsentHint) {
      var hint = "";
      if (refs.length === 0) hint = "";
      else if (!state.createConsent) hint = "Check the consent box to generate with a reference photo. Generate stays off until you do.";
      else hint = "Consent recorded. Generate can use these reference photos.";
      var blocked = promptGuardMessage(createPromptText(), "create");
      if (blocked) hint = blocked;
      els.createConsentHint.textContent = hint;
      els.createConsentHint.classList.toggle("warn-text", !!blocked || (refs.length > 0 && !state.createConsent));
    }
    var info = createModelInfo();
    if (els.createCost) {
      var cost = createCostFor();
      els.createCost.textContent = (info.label || "Model") + ": about " + cost + " pollen per image" + (info.cost == null ? " (estimate; cost varies)" : "") + ". " + refs.length + " full-quality ref(s). Size " + (state.createSize || "768x1024") + ".";
    }
    if (els.createGenerateBtn) els.createGenerateBtn.disabled = !!readyMsg || !!state.createBusy;
    if (els.createReadyHint) {
      var hintText = "";
      if (state.createBusy) hintText = "Generating…";
      else if (readyMsg) hintText = readyMsg;
      else hintText = "Ready to generate with " + refs.length + " reference(s).";
      els.createReadyHint.textContent = hintText;
      els.createReadyHint.classList.toggle("warn-text", !!readyMsg && !state.createBusy);
    }
    renderCreateResults();
  }

  function useCreateAsReference(id) {
    var r = createResultById(id);
    if (!r) return;
    var blob = fileMap["create-result:" + r.id] || (r.dataUrl ? dataUrlToBlob(r.dataUrl) : null);
    if (!blob) { showToast("That result has no image to use as a reference."); return; }
    var file = new File([blob], "created-" + id + (blob.type === "image/jpeg" ? ".jpg" : ".png"), { type: blob.type || "image/png" });
    return addCreateFiles([file]).then(function (added) {
      if (added && added.length) showToast("Added to references.");
    });
  }

  function downloadCreateResult(id) {
    var r = createResultById(id);
    if (!r) return;
    var blob = fileMap["create-result:" + r.id] || (r.dataUrl ? dataUrlToBlob(r.dataUrl) : null);
    if (!blob) { showToast("Nothing to download yet."); return; }
    var ext = blob.type === "image/jpeg" ? "jpg" : "png";
    downloadBlob(blob, "crs-create-" + (r.seed || id) + "." + ext);
  }

  function runCreateGenerate() {
    var ready = createReadyMessage();
    if (ready) {
      setNotice(els.createNotice, ready, true);
      showToast(ready);
      lg("info", "create", "Generate blocked: " + ready);
      renderCreate();
      return Promise.resolve(null);
    }
    if (!requireKey()) return Promise.resolve(null);
    var refs = selectedCreateRefs();
    var files = refs.map(function (it) { return it.file; }).filter(Boolean);
    if (!files.length) {
      showToast("No original reference files are available to send.");
      return Promise.resolve(null);
    }
    var model = state.createModel || GENERATE_MODEL;
    var size = state.createSize || "768x1024";
    var prompt = createPromptText();
    var seed = randomSeed();
    var cost = createCostFor(model);
    var item = {
      id: nextId("created"),
      prompt: prompt,
      model: model,
      size: size,
      seed: seed,
      dataUrl: "",
      imageUrl: "",
      error: "",
      busy: true,
      createdAt: new Date()
    };
    state.createResults.unshift(item);
    state.createBusy = true;
    renderCreate();
    setNotice(els.createNotice, "Generating with " + model + " · about " + cost + " pollen…", false);

    var form = new FormData();
    form.append("model", model);
    form.append("prompt", prompt);
    form.append("size", size);
    form.append("seed", String(seed));
    form.append("response_format", "b64_json");
    var refBytes = 0;
    var refsMeta = [];
    files.slice(0, MAX_REFS).forEach(function (file, i) {
      var name = file.name || ("ref-" + (i + 1) + "." + ((file.type || "").split("/")[1] || "img"));
      form.append("image", file, name);
      refBytes += file.size || 0;
      refsMeta.push({ name: name, type: file.type || "", size: file.size || 0 });
      lg("info", "create", "Sending ref " + (i + 1) + " to " + model + ": name=" + name + " MIME=" + (file.type || "unknown") + " bytes=" + (file.size || 0) + " (full-quality send, not a preview).");
    });
    lg("info", "create", "Starting prompt generate with " + model + ", " + Math.min(files.length, MAX_REFS) + " ref(s), " + refBytes + " bytes total. Estimated cost " + cost + " pollen.");

    return requestImageEdit(form, {
      label: "Create with prompt",
      model: model,
      seed: seed,
      cost: cost,
      refBytes: refBytes,
      refsMeta: refsMeta,
      logEvent: "create"
    }).then(function (out) {
      item.dataUrl = out.img.dataUrl;
      item.imageUrl = out.img.url;
      item.busy = false;
      item.error = "";
      if (out.img.dataUrl) fileMap["create-result:" + item.id] = dataUrlToBlob(out.img.dataUrl);
      addLog("Created", "Prompt image via Pollinations " + model + " (seed " + seed + ").");
      setNotice(els.createNotice, "Generated. Download it, or use it as a reference. About " + cost + " pollen used for this run.", false);
      return item;
    }).catch(function (err) {
      item.busy = false;
      item.error = (err && err.name === "AbortError") ? "Timed out." : ((err && err.message) || "Generation failed.");
      addLog("Create failed", item.error);
      lg("error", "create", "Prompt generate failed after " + ((err && err.ms) || "?") + " ms: " + item.error);
      setNotice(els.createNotice, item.error, true);
      showToast(item.error);
      return item;
    }).then(function (r) {
      state.createBusy = false;
      renderCreate();
      persistState();
      return r;
    });
  }


  function generateOne(shotId, existing) {
    var shot = shotById(shotId) || SHOTS[0];
    var provider = providerById("pollinations");
    var blocked = clothingReadyMessage();
    if (blocked) {
      setNotice(els.genNotice, blocked, true);
      showToast(blocked);
      lg("info", "generate", "Generate blocked: " + blocked);
      return Promise.resolve(null);
    }
    if (!requireKey()) return Promise.resolve(null);
    var refs = selectedRefPhotos();
    var files = refs.map(sendFile).filter(Boolean);
    if (!files.length) {
      showToast("No original reference files are available to send.");
      return Promise.resolve(null);
    }
    var seed = randomSeed();
    var result = existing || addResult({
      shotId: shot.id,
      providerId: provider.id,
      busy: true,
      seed: seed,
      source: "pollinations",
      caption: defaultCaption(shot)
    });
    result.busy = true;
    result.error = "";
    result.seed = seed;
    result.status = "pending";
    render();
    var modelName = (els["gen-model"] && els["gen-model"].value) || GENERATE_MODEL;
    setNotice(els.genNotice, "Generating " + shot.label + " with " + modelName + "…", false);

    var form = new FormData();
    var model = (els["gen-model"] && els["gen-model"].value) || state.genModel || GENERATE_MODEL;
    var size = (els["gen-size"] && els["gen-size"].value) || state.genSize || "768x1024";
    var seedInput = els["gen-seed"] && String(els["gen-seed"].value || "").trim();
    if (seedInput && !isNaN(Number(seedInput))) seed = Number(seedInput);
    var modelInfo = createModelInfo(model);
    var cost = modelInfo && modelInfo.cost != null ? modelInfo.cost : KLEIN_COST;
    form.append("model", model);
    form.append("prompt", buildGeneratePrompt(shot, state.identity, state.classWord));
    form.append("size", size);
    form.append("seed", String(seed));
    form.append("response_format", "b64_json");
    result.seed = seed;
    var refBytes = 0;
    lastGenerateRefs = [];
    files.slice(0, MAX_REFS).forEach(function (file, i) {
      var name = file.name || ("ref-" + (i + 1) + "." + ((file.type || "").split("/")[1] || "img"));
      form.append("image", file, name);
      refBytes += file.size || 0;
      lastGenerateRefs.push({ name: name, type: file.type || "", size: file.size || 0 });
      lg("info", "generate", "Sending ref " + (i + 1) + " to Flux: name=" + name + " MIME=" + (file.type || "unknown") + " bytes=" + (file.size || 0) + " (full-quality send, not a preview).");
    });
    lg("info", "generate", "Starting " + shot.label + " with " + model + ", size " + size + ", " + Math.min(files.length, MAX_REFS) + " ref(s), " + refBytes + " bytes total. Estimated cost " + cost + " pollen.");

    return requestImageEdit(form, {
      label: shot.label,
      model: model,
      seed: seed,
      cost: cost,
      refBytes: refBytes,
      refsMeta: lastGenerateRefs,
      logEvent: "generate"
    }).then(function (out) {
      result.dataUrl = out.img.dataUrl;
      result.imageUrl = out.img.url;
      result.busy = false;
      result.error = "";
      if (out.img.dataUrl) {
        fileMap["result:" + result.id] = dataUrlToBlob(out.img.dataUrl);
      }
      addLog("Generated", shot.label + " via Pollinations " + model + " (seed " + seed + ").");
      setNotice(els.genNotice, "Generated " + shot.label + ". Rate it, then accept or reject. About " + cost + " pollen used for this run.", false);
      return result;
    }).catch(function (err) {
      result.busy = false;
      result.error = (err && err.name === "AbortError") ? "Timed out." : ((err && err.message) || "Generation failed.");
      addLog("Generate failed", shot.label + " — " + result.error);
      lg("error", "generate", shot.label + " failed after " + ((err && err.ms) != null ? err.ms : "?") + " ms: " + result.error);
      setNotice(els.genNotice, result.error, true);
      showToast(result.error);
      return result;
    }).then(function (r) {
      render();
      persistState();
      return r;
    });
  }

  function remainingShotsToRun() {
    var needed = [];
    var accepted = acceptedResults();
    var remainingGoal = Math.max(0, GOAL - accepted.length);
    if (!remainingGoal) return needed;
    nextNeededShots().forEach(function (s) {
      if (needed.length >= remainingGoal) return;
      if (accepted.some(function (r) { return r.shotId === s.id; })) return;
      needed.push(s.id);
    });
    if (needed.length < remainingGoal) {
      SHOTS.forEach(function (s) {
        if (needed.length >= remainingGoal) return;
        if (needed.indexOf(s.id) < 0) needed.push(s.id);
      });
    }
    return needed.slice(0, remainingGoal);
  }

  function runGenerate() {
    if (acceptedResults().length >= GOAL) {
      showToast("Five accepted views are already in the set.");
      return;
    }
    var shotId = (els.genShot && els.genShot.value) || (nextNeededShot() && nextNeededShot().id);
    return generateOne(shotId);
  }

  function runAllRemaining() {
    var ids = remainingShotsToRun();
    if (!ids.length) { showToast("Nothing left to generate. Five accepted, or all shots are covered."); return; }
    var chain = Promise.resolve();
    ids.forEach(function (id) {
      chain = chain.then(function () {
        if (acceptedResults().length >= GOAL) return null;
        return generateOne(id);
      });
    });
    return chain;
  }

  function addManualUpload(file) {
    if (!file) return;
    CRSUtil.cloneFile(file).then(function (cloned) {
      return fileToDataUrl(cloned).then(function (url) {
        var shotId = (els.genShot && els.genShot.value) || SHOTS[0].id;
        var result = addResult({
          shotId: shotId,
          providerId: state.providerId,
          dataUrl: url,
          source: "manual",
          caption: defaultCaption(shotById(shotId))
        });
        fileMap["result:" + result.id] = cloned;
        addLog("Uploaded", "Manual result for " + (shotById(shotId) || {}).label);
        render();
        persistState();
      });
    });
  }

  function setResultStatus(id, status, reason) {
    var result = null;
    state.results.forEach(function (r) { if (r.id === id) result = r; });
    if (!result) return;
    if (status === "accepted" && acceptedResults().length >= GOAL && result.status !== "accepted") {
      showToast("The five-image goal is already filled. Reject one first if you want to swap.");
      return;
    }
    result.status = status;
    result.flagReason = reason || "";
    addLog(status === "accepted" ? "Accepted" : status === "rejected" ? "Rejected" : "Updated", (shotById(result.shotId) || {}).label + (reason ? " — " + reason : ""));
    render();
    persistState();
  }

  function addLog(action, detail) {
    state.log.unshift({ t: new Date(), action: action, detail: detail });
  }

  function shotOptions(selected) {
    return SHOTS.map(function (s) {
      return "<option value=\"" + s.id + "\"" + (s.id === selected ? " selected" : "") + ">" + escapeHtml(s.label) + "</option>";
    }).join("");
  }

  function renderPhotos() {
    if (!els.photoGrid) return;
    if (!state.photos.length) {
      els.photoGrid.innerHTML = "";
      if (els.photoCount) els.photoCount.textContent = "No photos yet.";
      if (els.clearPhotos) els.clearPhotos.hidden = true;
      return;
    }
    if (els.photoCount) els.photoCount.textContent = state.photos.length + " photo(s), " + includedPhotos().length + " included.";
    if (els.clearPhotos) els.clearPhotos.hidden = false;
    els.photoGrid.innerHTML = state.photos.map(function (p) {
      var status = p.excluded ? "Excluded" : p.analysis && p.analysis.approved ? "Approved" : p.reviewed ? "Reviewed" : "Uploaded";
      return "<li class=\"photo-card" + (p.excluded ? " is-excluded" : "") + "\">" +
        "<div class=\"thumb\">" + (thumbUrl(p) ? "<img src=\"" + escapeHtml(thumbUrl(p)) + "\" alt=\"\">" : "<span class=\"muted\">No preview</span>") + "</div>" +
        "<p><strong>" + escapeHtml(p.name || p.origName) + "</strong></p>" +
        "<p class=\"muted small\">" + escapeHtml((p.typeLabel || p.origType) + " · " + (p.width || "?") + "×" + (p.height || "?") + " · " + (window.CRSUtil ? CRSUtil.formatMb(p.origSize) : "?")) + "</p>" +
        "<p class=\"muted small\">" + escapeHtml(status) + (p.decodeError ? " · decode issue" : "") + "</p>" +
        "<button type=\"button\" class=\"btn btn-ghost btn-sm\" data-remove=\"" + escapeHtml(p.id) + "\">Remove</button>" +
        "</li>";
    }).join("");
  }

  function renderGoal() {
    var n = acceptedResults().length;
    if (els.goalCount) els.goalCount.textContent = n + " of " + GOAL + " accepted";
    if (els.goalFill) els.goalFill.style.width = Math.min(100, (n / GOAL) * 100) + "%";
    if (els.goalSlots) {
      els.goalSlots.innerHTML = SHOTS.map(function (s) {
        var got = acceptedResults().some(function (r) { return r.shotId === s.id; });
        return "<li class=\"" + (got ? "is-filled" : "") + "\">" + escapeHtml(s.label) + (got ? " · accepted" : " · needed") + "</li>";
      }).join("");
    }
    if (els.doneBanner) els.doneBanner.hidden = n < GOAL;
  }

  function renderGenerate() {
    if (els.genShot && !els.genShot.options.length) els.genShot.innerHTML = shotOptions(state.genShotId);
    if (els.genShot && state.genShotId) els.genShot.value = state.genShotId;
    if (els["custom-outfit"]) els["custom-outfit"].value = state.customOutfit || "";
    if (els["gen-model"]) els["gen-model"].value = state.genModel || "black-forest-labs/flux.2-klein-4b";
    if (els["gen-size"]) els["gen-size"].value = state.genSize || "768x1024";
    if (els["gen-seed"]) els["gen-seed"].value = state.genSeed || "";
    updateModelInfo();
    if (els.genNextHint) {
      var next = nextNeededShot();
      els.genNextHint.textContent = acceptedResults().length >= GOAL
        ? "Goal reached. You can still export."
        : "Next needed: " + next.label + ".";
    }
    if (els.providerRow) {
      els.providerRow.innerHTML = PROVIDERS.map(function (p) {
        var on = state.providerId === p.id;
        return "<label class=\"provider" + (on ? " is-on" : "") + "\"><input type=\"radio\" name=\"provider\" value=\"" + p.id + "\"" + (on ? " checked" : "") + "> <span><strong>" + escapeHtml(p.label) + "</strong><br><span class=\"muted small\">" + escapeHtml(p.note) + "</span></span></label>";
      }).join("");
    }
    var wired = providerById(state.providerId).wired;
    if (els.manualBox) els.manualBox.hidden = wired;
    if (els.manualPrompt && !wired) els.manualPrompt.value = buildManualPrompt();
    if (els.costEstimate) {
      var refs = selectedRefPhotos();
      var bytes = refs.reduce(function (n, p) { return n + (sendFile(p) && sendFile(p).size || p.sendSize || 0); }, 0);
      els.costEstimate.textContent = "Pollinations Klein: about " + KLEIN_COST + " pollen per image. " + refs.length + " full-quality ref(s), " + (window.CRSUtil ? CRSUtil.formatMb(bytes) : (bytes + " B")) + " total. Run all remaining stops once five are accepted.";
    }
    if (els.normBackground) els.normBackground.value = state.normBackground;
    if (els.normClothing) els.normClothing.value = state.normClothing;
    if (els.normClothingOther && document.activeElement !== els.normClothingOther) {
      els.normClothingOther.value = state.normClothingOther || "";
    }
    if (els.normBodyConsent) els.normBodyConsent.checked = !!state.normBodyConsent;
    var bodyRef = isBodyRefClothing();
    if (els.normOtherBox) els.normOtherBox.hidden = state.normClothing !== "other";
    if (els.normBodyConsentBox) els.normBodyConsentBox.hidden = !bodyRef;
    var readyMsg = clothingReadyMessage();
    if (els.normBodyConsentHint) {
      els.normBodyConsentHint.textContent = readyMsg || "Consent recorded. Generate can use this outfit.";
      els.normBodyConsentHint.classList.toggle("warn-text", !!readyMsg);
    }
    if (els.normOtherHint) {
      var otherMsg = state.normClothing === "other" ? (clothingGuardMessage(otherClothingText()) || (otherClothingText() ? "" : "Describe the clothing first.")) : "";
      els.normOtherHint.textContent = otherMsg || "The prompt will ask for a fully clothed, opaque catalog-style photo in the garments you describe.";
      els.normOtherHint.classList.toggle("warn-text", !!clothingGuardMessage(otherClothingText()) || (state.normClothing === "other" && !otherClothingText()));
    }
    if (els.generateBtn) els.generateBtn.disabled = acceptedResults().length >= GOAL || !!readyMsg;
    if (els.runAllBtn) els.runAllBtn.disabled = remainingShotsToRun().length === 0 || !!readyMsg;
  }

  function resultSrc(r) {
    if (r.dataUrl) return r.dataUrl;
    if (fileMap["result:" + r.id] && !objectUrls["result:" + r.id]) rememberUrl("result:" + r.id, fileMap["result:" + r.id]);
    return objectUrls["result:" + r.id] || r.imageUrl || "";
  }

  function renderResults() {
    if (!els.results) return;
    if (els.resultsEmpty) els.resultsEmpty.hidden = state.results.length > 0;
    els.results.innerHTML = state.results.map(function (r) {
      var shot = shotById(r.shotId);
      var src = resultSrc(r);
      return "<li class=\"result-card is-" + escapeHtml(r.status) + (r.busy ? " is-busy" : "") + "\" data-result=\"" + escapeHtml(r.id) + "\">" +
        (src ? "<img src=\"" + escapeHtml(src) + "\" alt=\"\">" : "<div class=\"thumb\"><span class=\"muted\">" + (r.busy ? "Generating…" : (r.error || "No image")) + "</span></div>") +
        "<div class=\"result-meta\"><p><strong>" + escapeHtml((shot && shot.label) || r.shotId) + "</strong> · " + escapeHtml(r.status) + (r.seed ? " · seed " + r.seed : "") + "</p>" +
        (r.error ? "<p class=\"warn-text\">" + escapeHtml(r.error) + "</p>" : "") +
        "<div class=\"result-actions\">" +
        "<button type=\"button\" class=\"btn btn-ghost btn-sm\" data-rate=\"" + escapeHtml(r.id) + "\" data-stars=\"1\">1★</button>" +
        "<button type=\"button\" class=\"btn btn-ghost btn-sm\" data-rate=\"" + escapeHtml(r.id) + "\" data-stars=\"3\">3★</button>" +
        "<button type=\"button\" class=\"btn btn-ghost btn-sm\" data-rate=\"" + escapeHtml(r.id) + "\" data-stars=\"5\">5★</button>" +
        "<button type=\"button\" class=\"btn btn-secondary btn-sm\" data-accept=\"" + escapeHtml(r.id) + "\">Accept</button>" +
        "<button type=\"button\" class=\"btn btn-ghost btn-sm\" data-reject=\"" + escapeHtml(r.id) + "\">Reject</button>" +
        "<button type=\"button\" class=\"btn btn-ghost btn-sm\" data-regen=\"" + escapeHtml(r.id) + "\">Regenerate</button>" +
        "</div></div></li>";
    }).join("");
  }

  function renderLog() {
    if (!els.logList) return;
    els.logList.innerHTML = state.log.length
      ? state.log.slice(0, 40).map(function (e) { return "<li><time>" + escapeHtml(formatTime(e.t instanceof Date ? e.t : new Date(e.t))) + "</time> <strong>" + escapeHtml(e.action) + "</strong> " + escapeHtml(e.detail) + "</li>"; }).join("")
      : "<li class=\"muted\">No decisions yet.</li>";
  }

  function renderStageHints() {
    if (els.toReview) els.toReview.disabled = !canEnterReview();
    if (els.stage1Hint) {
      els.stage1Hint.textContent = canEnterReview()
        ? "Ready to review each image one by one."
        : "Check consent and add at least one photo to continue.";
    }
  }

  function render() {
    renderPhotos();
    renderGoal();
    renderGenerate();
    renderResults();
    renderLog();
    renderStageHints();
    if (state.stage === 2 && els.reviewTitle) {
      var list = reviewList();
      els.reviewTitle.textContent = "Review image " + (list.length ? state.reviewIndex + 1 : 0) + " of " + list.length;
    }
    if (state.stage === 4) renderSelect();
    if (state.stage === "test") fillRecogExisting();
    renderCreate();
  }

  function resetAll() {
    Object.keys(objectUrls).forEach(function (k) { URL.revokeObjectURL(objectUrls[k]); });
    objectUrls = {};
    fileMap = {};
    state = blankState();
    lastGenerateRefs = [];
    if (window.CRSUtil) CRSUtil.clearBundle();
    if (els.consent) els.consent.checked = false;
    if (els.createConsent) els.createConsent.checked = false;
    if (els.createPrompt) els.createPrompt.value = "";
    setStage(1);
    showToast("Prototype reset.");
  }

  function extFromName(name, fallback) {
    var m = String(name || "").match(/\.([a-z0-9]+)$/i);
    return m ? m[1].toLowerCase() : (fallback || "img");
  }

  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl).split(",");
    var head = parts[0] || "";
    var mime = (head.match(/data:([^;]+)/) || [])[1] || "image/png";
    var bin = atob(parts[1] || "");
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function slug(s) {
    return String(s || "item").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";
  }

  function logPayload() {
    return {
      version: VERSION,
      exportedAt: new Date().toISOString(),
      identity: state.identity,
      classWord: state.classWord,
      normBackground: state.normBackground,
      normClothing: state.normClothing,
      normClothingOther: state.normClothingOther,
      selectedIds: state.selectedIds,
      photos: state.photos.map(function (p) {
        return { id: p.id, name: p.name, origName: p.origName, origType: p.origType, origSize: p.origSize, sendType: p.sendType, sendSize: p.sendSize, sendWidth: p.sendWidth, sendHeight: p.sendHeight, angle: p.angle, framing: p.framing, approved: !!(p.analysis && p.analysis.approved) };
      }),
      results: state.results.map(function (r) {
        return { id: r.id, shotId: r.shotId, status: r.status, rating: r.rating, seed: r.seed, source: r.source };
      }),
      log: state.log,
      liveLog: window.CRSUtil ? CRSUtil.getLog() : state.liveLog
    };
  }

  function loadJsZip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";
      s.onload = function () { window.JSZip ? resolve(window.JSZip) : reject(new Error("JSZip missing")); };
      s.onerror = function () { reject(new Error("Could not load JSZip")); };
      document.head.appendChild(s);
    });
  }

  function downloadBlob(blob, name) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  function exportZip() {
    return loadJsZip().then(function (JSZip) {
      var zip = new JSZip();
      state.photos.forEach(function (p, i) {
        var orig = originalFile(p);
        var pad = String(i + 1);
        if (pad.length < 2) pad = "0" + pad;
        if (orig) zip.file("originals/" + pad + "-" + slug(p.name) + "." + extFromName(p.origName, "jpg"), orig);
        var send = fileMap["send:" + p.id];
        if (send) zip.file("send/" + pad + "-" + slug(p.name) + "." + extFromName(send.name, "jpg"), send);
      });
      acceptedResults().forEach(function (r, i) {
        var blob = fileMap["result:" + r.id] || (r.dataUrl ? dataUrlToBlob(r.dataUrl) : null);
        var shot = shotById(r.shotId);
        var pad = String(i + 1);
        if (pad.length < 2) pad = "0" + pad;
        var base = pad + "-" + slug(shot && shot.label);
        if (blob) zip.file("accepted/" + base + "." + (blob.type === "image/jpeg" ? "jpg" : "png"), blob);
        zip.file("accepted/" + base + ".txt", r.caption || defaultCaption(shot));
      });
      zip.file("log.json", JSON.stringify(logPayload(), null, 2));
      return zip.generateAsync({ type: "blob" }).then(function (blob) {
        downloadBlob(blob, "character-reference-studio.zip");
        lg("info", "export", "Exported zip (" + blob.size + " bytes).");
      });
    }).catch(function (err) {
      showToast((err && err.message) || "Export failed.");
    });
  }

  function regenerate(id) {
    var result = null;
    state.results.forEach(function (r) { if (r.id === id) result = r; });
    if (!result) return;
    return generateOne(result.shotId, result);
  }

  function restoreFromIdb() {
    if (!window.CRSUtil) return Promise.resolve();
    return CRSUtil.loadBundle().then(function (bundle) {
      if (!bundle || !bundle.meta) return;
      var meta = bundle.meta;
      var files = bundle.files || {};
      if (meta.version && meta.photos) {
        state.consent = !!meta.consent;
        state.stage = meta.stage || 1;
        state.reviewIndex = meta.reviewIndex || 0;
        state.analyzeIndex = meta.analyzeIndex || 0;
        state.selectedIds = meta.selectedIds || [];
        state.suggestedIds = meta.suggestedIds || [];
        state.identity = meta.identity || "";
        state.classWord = meta.classWord || "person";
        state.trigger = meta.trigger || "crswxyz";
        state.genShotId = meta.genShotId || SHOTS[0].id;
        state.providerId = meta.providerId || "pollinations";
        state.normBackground = meta.normBackground || "grey-seamless";
        state.normClothing = meta.normClothing || "jeans-white-tee";
        if (!CLOTHING_PROMPT[state.normClothing] && !CLOTHING_BODY_PROMPT[state.normClothing] && state.normClothing !== "other") {
          state.normClothing = "jeans-white-tee";
        }
        state.normClothingOther = meta.normClothingOther || "";
        state.normBodyConsent = !!meta.normBodyConsent && isBodyRefClothing();
        state.photos = meta.photos || [];
        state.results = (meta.results || []).map(function (r) {
          if (r.createdAt) r.createdAt = new Date(r.createdAt);
          return r;
        });
        state.createPrompt = meta.createPrompt || "";
        state.createModel = meta.createModel || GENERATE_MODEL;
        state.createSize = meta.createSize || "768x1024";
        state.createConsent = !!meta.createConsent;
        state.createSelected = meta.createSelected || [];
        state.createUploads = meta.createUploads || [];
        state.createResults = (meta.createResults || []).map(function (r) {
          if (r.createdAt) r.createdAt = new Date(r.createdAt);
          return r;
        });
        state.log = meta.log || [];
        Object.keys(files).forEach(function (k) { fileMap[k] = files[k]; });
        state.photos.forEach(function (p) {
          if (fileMap["thumb:" + p.id]) rememberUrl("thumb:" + p.id, fileMap["thumb:" + p.id]);
        });
        state.createUploads.forEach(function (p) {
          if (fileMap["createthumb:" + p.id]) rememberUrl("createthumb:" + p.id, fileMap["createthumb:" + p.id]);
        });
        if (els.consent) els.consent.checked = state.consent;
        lg("info", "restore", "Restored " + state.photos.length + " photo(s) from IndexedDB (original Blobs, not data URLs).");
        setStage(state.stage || 1);
      }
    }).catch(function (err) {
      lg("error", "restore", "IndexedDB restore failed: " + ((err && err.message) || err));
    });
  }

  bindEls();

  if (window.CRSUtil) {
    CRSUtil.onLog(function () { renderLiveLog(); });
    if (CRSUtil.getLog().length) renderLiveLog();
  }

  if (els.consent) els.consent.addEventListener("change", function () {
    state.consent = !!els.consent.checked;
    render();
    persistState();
  });
  if (els.pickBtn) els.pickBtn.addEventListener("click", function () { els.fileInput.click(); });
  if (els.fileInput) els.fileInput.addEventListener("change", function () {
    addFiles(els.fileInput.files);
    els.fileInput.value = "";
  });
  ["dragenter", "dragover"].forEach(function (type) {
    if (!els.drop) return;
    els.drop.addEventListener(type, function (e) { e.preventDefault(); els.drop.classList.add("is-over"); });
  });
  ["dragleave", "drop"].forEach(function (type) {
    if (!els.drop) return;
    els.drop.addEventListener(type, function (e) { e.preventDefault(); els.drop.classList.remove("is-over"); });
  });
  if (els.drop) els.drop.addEventListener("drop", function (e) { addFiles(e.dataTransfer && e.dataTransfer.files); });
  if (els.clearPhotos) els.clearPhotos.addEventListener("click", clearPhotos);
  if (els.toReview) els.toReview.addEventListener("click", function () { setStage(2); });
  if (els.reviewRotateLeft) els.reviewRotateLeft.addEventListener("click", function () { rotateReview(-1); });
  if (els.reviewRotateRight) els.reviewRotateRight.addEventListener("click", function () { rotateReview(1); });
  if (els.reviewResetCrop) els.reviewResetCrop.addEventListener("click", resetCrop);
  if (els.reviewAiCrop) els.reviewAiCrop.addEventListener("click", function () {
    var photo = currentReviewPhoto();
    if (!photo) return;
    var key = currentKey();
    if (!key) { showToast("Connect a Pollinations key for AI crop."); return; }
    showToast("Asking AI for crop…");
    var file = originalFile(photo);
    prepareVisionFile(file, photo.width, photo.height, "review-crop").then(function (prep) {
      return fileToDataUrl(prep.file).then(function (dataUrl) {
        var prompt = "Return only JSON. Suggest a crop rectangle (0-1 fractions) that keeps the person, prefers the face and upper body if visible, and leaves a small margin. Format: {\"x\":0.1,\"y\":0.05,\"w\":0.8,\"h\":0.9,\"reason\":\"...\"}";
        return runOneRecogModel(getAnalyzeModel(), dataUrl, prep.file, { text: prompt, event: "review-crop" }).then(function (res) {
          var text = (res && (res.raw || res.text)) || "";
          var m = text.match(/\{[\s\S]*\}/);
          if (m) {
            try {
              var j = JSON.parse(m[0]);
              reviewCrop = {
                x: Math.max(0, Math.min(0.9, Number(j.x) || 0)),
                y: Math.max(0, Math.min(0.9, Number(j.y) || 0)),
                w: Math.max(0.1, Math.min(1, Number(j.w) || 1)),
                h: Math.max(0.1, Math.min(1, Number(j.h) || 1))
              };
              placeBox(els.cropBox, reviewCrop);
              updateSizeFrame(photo);
              showToast("AI crop applied. Drag handles to override.");
              return;
            } catch (e) {}
          }
          showToast("AI reply unclear. Drag the crop box yourself.");
        });
      });
    }).catch(function (err) { showToast("AI crop failed: " + (err && err.message || err)); });
  });
  if (els.reviewBgRemove) els.reviewBgRemove.addEventListener("click", function () {
    var photo = currentReviewPhoto();
    if (!photo) return;
    var key = currentKey();
    if (!key) { showToast("Connect a Pollinations key for background removal."); return; }
    showToast("Removing background…");
    var file = originalFile(photo);
    var form = new FormData();
    form.append("image", file, photo.origName || "photo.jpg");
    form.append("prompt", "Replace the background with a plain light grey studio seamless. Keep the person exactly the same, including face, hair, clothing, and pose. Do not crop.");
    form.append("model", GENERATE_MODEL);
    fetch(GEN_URL + EDIT_PATH, {
      method: "POST",
      headers: { Authorization: "Bearer " + key },
      body: form
    }).then(function (res) {
      return res.text().then(function (text) {
        if (!res.ok) throw new Error("Background remove failed: HTTP " + res.status);
        var json = null;
        try { json = JSON.parse(text); } catch (e) {}
        var img = extractImageFromEdit(json);
        if (!img || !img.dataUrl) throw new Error("No image returned.");
        var blob = dataUrlToBlob(img.dataUrl);
        fileMap["orig:" + photo.id] = blob;
        photo.origName = (photo.origName || "photo").replace(/\.\w+$/, "") + "-nobg.png";
        paintReviewCanvas(photo, reviewRotation);
        showToast("Background replaced with grey. Review and Save.");
      });
    }).catch(function (err) { showToast(err.message || "Background remove failed."); });
  });
  if (els.globalReset) els.globalReset.addEventListener("click", function () {
    if (confirm("Reset everything and return to Upload?")) resetAll();
  });
  if (els.reviewBack) els.reviewBack.addEventListener("click", reviewBack);
  if (els.reviewExclude) els.reviewExclude.addEventListener("click", reviewExclude);
  if (els.reviewSave) els.reviewSave.addEventListener("click", function () { saveReview(currentReviewPhoto()); });
  if (els.reviewNext) els.reviewNext.addEventListener("click", reviewNext);
  if (els.keepFullBtn) els.keepFullBtn.addEventListener("click", function () {
    var p = currentReviewPhoto();
    if (!p) return;
    p.overLimitChoice = "keep";
    lg("info", "review", p.origName + ": user chose to keep the full file over 32 MiB.");
    saveReview(p, { forceKeep: true });
  });
  if (els.shrinkForApiBtn) els.shrinkForApiBtn.addEventListener("click", function () {
    var p = currentReviewPhoto();
    if (!p) return;
    p.overLimitChoice = "shrink";
    saveReview(p, { forceShrink: true });
  });
  if (els.angleChips) els.angleChips.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-chip]");
    if (!btn) return;
    var p = currentReviewPhoto();
    if (!p) return;
    p.angle = btn.getAttribute("data-chip");
    p.userAngle = p.angle;
    renderChips(els.angleChips, ANGLE_CHIPS, p.angle);
  });
  if (els.framingChips) els.framingChips.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-chip]");
    if (!btn) return;
    var p = currentReviewPhoto();
    if (!p) return;
    p.framing = btn.getAttribute("data-chip");
    p.userFraming = p.framing;
    renderChips(els.framingChips, FRAMING_CHIPS, p.framing);
  });
  if (els.cropBox) els.cropBox.addEventListener("pointerdown", onCropPointerDown);
  document.addEventListener("pointermove", onCropPointerMove);
  document.addEventListener("pointerup", onCropPointerUp);
  document.addEventListener("pointercancel", onCropPointerUp);

  if (els.analyzeBtn) els.analyzeBtn.addEventListener("click", analyzeCurrent);
  if (els.analyzeApprove) els.analyzeApprove.addEventListener("click", approveCurrent);
  if (els.analyzeEdit) els.analyzeEdit.addEventListener("click", function () {
    if (els.analyzeResult) els.analyzeResult.hidden = false;
    if (els.analyzeCaption) els.analyzeCaption.focus();
  });
  if (els.toRecogFromAnalyze) els.toRecogFromAnalyze.addEventListener("click", function (e) {
    e.preventDefault();
    setStage("test");
  });
  if (els.recogPickBtn) els.recogPickBtn.addEventListener("click", function () { if (els.recogFileInput) els.recogFileInput.click(); });
  if (els.recogFileInput) els.recogFileInput.addEventListener("change", function () {
    loadRecogLocalFile(els.recogFileInput.files);
    els.recogFileInput.value = "";
  });
  if (els.recogExisting) els.recogExisting.addEventListener("change", function () {
    loadRecogExisting(els.recogExisting.value);
  });
  if (els.recogRefresh) els.recogRefresh.addEventListener("click", function () {
    loadVisionCatalog().then(function () { showToast("Catalog refreshed."); }).catch(function () {});
  });
  if (els.recogRecommend) els.recogRecommend.addEventListener("click", setRecommendedModels);
  if (els.recogClear) els.recogClear.addEventListener("click", clearRecogSelection);
  ["recogOfficial", "recogHidePaid", "recogHideDown"].forEach(function (k) {
    if (els[k]) els[k].addEventListener("change", renderRecogModelList);
  });
  if (els.recogSearch) els.recogSearch.addEventListener("input", renderRecogModelList);
  if (els.recogModelList) els.recogModelList.addEventListener("change", function () { recogState._userTouched = true; });
  if (els.recogRun) els.recogRun.addEventListener("click", runRecognitionTest);
  if (els.recogModeSingle) els.recogModeSingle.addEventListener("click", function () { setRecogMode("single"); });
  if (els.recogModeBench) els.recogModeBench.addEventListener("click", function () { setRecogMode("bench"); });
  Array.prototype.forEach.call(document.querySelectorAll('input[name="bench-source"]'), function (el) {
    el.addEventListener("change", function () { if (el.checked) { benchState.source = el.value; refreshBenchSource(); } });
  });
  if (els.recogModelList) els.recogModelList.addEventListener("change", function () { if (els.benchEstimate) els.benchEstimate.textContent = benchEstimateText(); });
  if (els.benchRun) els.benchRun.addEventListener("click", runBenchmark);
  if (els.benchStop) els.benchStop.addEventListener("click", stopBenchmark);
  if (els.benchSetDefault) els.benchSetDefault.addEventListener("click", function () {
    var sc = scoreBench(benchState.records);
    if (sc.recommended && setAnalyzeModel(sc.recommended.modelId)) renderBench();
  });
  if (els.benchLeaderboard) els.benchLeaderboard.addEventListener("click", function (e) {
    var b = e.target.closest("[data-bench-default]");
    if (b && setAnalyzeModel(b.getAttribute("data-bench-default"))) renderBench();
  });
  if (els.benchMatrixModel) els.benchMatrixModel.addEventListener("change", renderBenchMatrix);
  if (els.benchExportJson) els.benchExportJson.addEventListener("click", exportBenchJson);
  if (els.benchExportCsv) els.benchExportCsv.addEventListener("click", exportBenchCsv);
  ["ruleThreshold", "ruleSecond", "ruleSecondModel"].forEach(function (k) {
    if (els[k]) els[k].addEventListener("change", readRuleForm);
  });
  if (els.recogResetDefault) els.recogResetDefault.addEventListener("click", resetAnalyzeModel);
  if (els.recogResultsGrid) els.recogResultsGrid.addEventListener("click", function (e) {
    var correct = e.target.closest("[data-recog-correct]");
    var def = e.target.closest("[data-recog-default]");
    if (correct) {
      var i = Number(correct.getAttribute("data-recog-correct"));
      if (recogState.results[i]) {
        recogState.results[i].markedCorrect = !recogState.results[i].markedCorrect;
        lg("info", "recog", (recogState.results[i].markedCorrect ? "Marked correct: " : "Unmarked: ") + recogState.results[i].modelId);
        renderRecogResults();
      }
    }
    if (def) {
      var j = Number(def.getAttribute("data-recog-default"));
      if (recogState.results[j]) setAnalyzeModel(recogState.results[j].modelId);
    }
  });
  if (els.confirmSelect) els.confirmSelect.addEventListener("click", confirmSelect);

  function updateModelInfo() {
    var info = {
      "black-forest-labs/flux.2-klein-4b": "FLUX.2 Klein 4B — fast, good for reference edits, ~0.005 pollen.",
      "black-forest-labs/flux.1-schnell": "FLUX.1 Schnell — very fast, lower quality, ~0.002 pollen.",
      "black-forest-labs/flux.1.1-pro": "FLUX.1.1 Pro — higher quality, slower, ~0.03 pollen.",
      "black-forest-labs/flux.1-kontext-pro": "FLUX.1 Kontext Pro — strong image-to-image, ~0.03 pollen.",
      "black-forest-labs/flux.2-flex": "FLUX.2 Flex — flexible, ~0.0375 pollen."
    };
    var m = state.genModel || "black-forest-labs/flux.2-klein-4b";
    if (els["gen-model-info"]) els["gen-model-info"].textContent = info[m] || m;
  }

  if (els.generateBtn) els.generateBtn.addEventListener("click", runGenerate);
  if (els.runAllBtn) els.runAllBtn.addEventListener("click", runAllRemaining);
  if (els.resetBtn) els.resetBtn.addEventListener("click", resetAll);
  if (els.exportBtn) els.exportBtn.addEventListener("click", exportZip);
  if (els.exportBtnAlways) els.exportBtnAlways.addEventListener("click", exportZip);
  if (els.genShot) els.genShot.addEventListener("change", function () { state.genShotId = els.genShot.value; });
  if (els["custom-outfit"]) els["custom-outfit"].addEventListener("input", function () {
    state.customOutfit = els["custom-outfit"].value || "";
    scheduleSave();
  });
  if (els["gen-model"]) els["gen-model"].addEventListener("change", function () {
    state.genModel = els["gen-model"].value;
    updateModelInfo();
    scheduleSave();
  });
  if (els["gen-size"]) els["gen-size"].addEventListener("change", function () {
    state.genSize = els["gen-size"].value;
    scheduleSave();
  });
  if (els["gen-seed"]) els["gen-seed"].addEventListener("input", function () {
    state.genSeed = els["gen-seed"].value || "";
    scheduleSave();
  });
  if (els.normBackground) els.normBackground.addEventListener("change", function () {
    if (els.normBackground.options[els.normBackground.selectedIndex].disabled) {
      els.normBackground.value = "grey-seamless";
      state.normBackground = "grey-seamless";
      return;
    }
    state.normBackground = els.normBackground.value;
    persistState();
  });
  if (els.normClothing) els.normClothing.addEventListener("change", function () {
    if (els.normClothing.options[els.normClothing.selectedIndex].disabled) {
      els.normClothing.value = "jeans-white-tee";
      state.normClothing = "jeans-white-tee";
      state.normBodyConsent = false;
      persistState();
      renderGenerate();
      return;
    }
    var next = els.normClothing.value;
    if (!isBodyRefClothing(next)) state.normBodyConsent = false;
    state.normClothing = next;
    persistState();
    renderGenerate();
  });
  if (els.normBodyConsent) els.normBodyConsent.addEventListener("change", function () {
    state.normBodyConsent = isBodyRefClothing() && !!els.normBodyConsent.checked;
    persistState();
    renderGenerate();
  });
  if (els.normClothingOther) {
    var onOther = function () {
      state.normClothingOther = (els.normClothingOther.value || "").slice(0, 240);
      persistState();
      renderGenerate();
    };
    els.normClothingOther.addEventListener("input", onOther);
    els.normClothingOther.addEventListener("change", onOther);
  }
  if (els.copyPromptBtn) els.copyPromptBtn.addEventListener("click", function () {
    if (!els.manualPrompt) return;
    navigator.clipboard.writeText(els.manualPrompt.value).then(function () { showToast("Prompt copied."); });
  });
  if (els.manualUpload) els.manualUpload.addEventListener("change", function () {
    addManualUpload(els.manualUpload.files && els.manualUpload.files[0]);
    els.manualUpload.value = "";
  });
  if (els.fbConnect) els.fbConnect.addEventListener("click", startFragmentConnect);
  if (els.fbDisconnect) els.fbDisconnect.addEventListener("click", function () { setFallbackKey(null); showToast("Disconnected."); });
  if (els.pasteKeyBtn) els.pasteKeyBtn.addEventListener("click", function () { if (els.keyForm) els.keyForm.hidden = false; });
  if (els.keyCancel) els.keyCancel.addEventListener("click", function () { els.keyForm.hidden = true; if (els.keyErr) els.keyErr.hidden = true; });
  if (els.keyForm) els.keyForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var k = (els.keyInput && els.keyInput.value || "").trim();
    if (k.indexOf("sk_") !== 0) {
      if (els.keyErr) { els.keyErr.hidden = false; els.keyErr.textContent = "Key should start with sk_."; }
      return;
    }
    setFallbackKey(k);
    els.keyInput.value = "";
    els.keyForm.hidden = true;
    if (els.keyErr) els.keyErr.hidden = true;
    lg("info", "auth", "Pollen key pasted and stored in this tab only.");
    showToast("Pollen connected.");
  });

  document.addEventListener("click", function (e) {
    var gotoBtn = e.target.closest("[data-goto]");
    if (gotoBtn) {
      var rawGoto = gotoBtn.getAttribute("data-goto");
      setStage((rawGoto === "test" || rawGoto === "create" || rawGoto === "cropcheck") ? rawGoto : Number(rawGoto));
      return;
    }
    var remove = e.target.closest("[data-remove]");
    if (remove) { removePhoto(remove.getAttribute("data-remove")); return; }
    var accept = e.target.closest("[data-accept]");
    if (accept) { setResultStatus(accept.getAttribute("data-accept"), "accepted"); return; }
    var reject = e.target.closest("[data-reject]");
    if (reject) { setResultStatus(reject.getAttribute("data-reject"), "rejected"); return; }
    var regen = e.target.closest("[data-regen]");
    if (regen) { regenerate(regen.getAttribute("data-regen")); return; }
    var createDl = e.target.closest("[data-create-download]");
    if (createDl) { downloadCreateResult(createDl.getAttribute("data-create-download")); return; }
    var createUse = e.target.closest("[data-create-use-ref]");
    if (createUse) { useCreateAsReference(createUse.getAttribute("data-create-use-ref")); return; }
    var rate = e.target.closest("[data-rate]");
    if (rate) {
      var id = rate.getAttribute("data-rate");
      var stars = Number(rate.getAttribute("data-stars")) || 0;
      state.results.forEach(function (r) { if (r.id === id) r.rating = stars; });
      addLog("Rated", stars + " star(s)");
      render();
      persistState();
    }
  });

  document.addEventListener("change", function (e) {
    var sel = e.target.closest("[data-select-id]");
    if (sel) {
      var id = sel.getAttribute("data-select-id");
      if (sel.checked) {
        if (state.selectedIds.indexOf(id) < 0) state.selectedIds.push(id);
      } else {
        state.selectedIds = state.selectedIds.filter(function (x) { return x !== id; });
      }
      renderSelect();
      persistState();
      return;
    }
    if (e.target && e.target.name === "provider") {
      state.providerId = e.target.value;
      renderGenerate();
    }
    var createRef = e.target.closest("[data-create-ref]");
    if (createRef) {
      toggleCreateSelected(createRef.getAttribute("data-create-ref"), createRef.checked);
    }
  });

  if (els.copyLogBtn) els.copyLogBtn.addEventListener("click", function () {
    var text = window.CRSUtil ? CRSUtil.logText() : "";
    navigator.clipboard.writeText(text).then(function () { showToast("Log copied."); });
  });
  if (els.downloadLogBtn) els.downloadLogBtn.addEventListener("click", function () {
    var text = window.CRSUtil ? CRSUtil.logText() : "";
    downloadBlob(new Blob([text], { type: "text/plain" }), "crs-log.txt");
  });

  if (els.createPickBtn && els.createFileInput) {
    els.createPickBtn.addEventListener("click", function () { els.createFileInput.click(); });
    els.createFileInput.addEventListener("change", function () {
      addCreateFiles(els.createFileInput.files);
      els.createFileInput.value = "";
    });
  }
  if (els.createPrompt) els.createPrompt.addEventListener("input", function () {
    state.createPrompt = els.createPrompt.value;
    if (els.createNotice && /nude or sexual edits of real people/i.test(els.createNotice.textContent || "") && !promptGuardMessage(createPromptText(), "create")) {
      setNotice(els.createNotice, "", false);
    }
    renderCreate();
  });
  if (els.createModel) els.createModel.addEventListener("change", function () {
    state.createModel = els.createModel.value || GENERATE_MODEL;
    renderCreate();
    persistState();
  });
  if (els.createSize) els.createSize.addEventListener("change", function () {
    state.createSize = els.createSize.value || "768x1024";
    renderCreate();
    persistState();
  });
  if (els.createConsent) els.createConsent.addEventListener("change", function () {
    state.createConsent = !!els.createConsent.checked;
    renderCreate();
    persistState();
  });
  if (els.createGenerateBtn) els.createGenerateBtn.addEventListener("click", function () { runCreateGenerate(); });

  window.CRS = {
    VERSION: VERSION,
    getState: function () {
      return {
        version: VERSION,
        stage: state.stage,
        photos: state.photos,
        selectedIds: state.selectedIds,
        suggestedIds: state.suggestedIds,
        results: state.results,
        lastGenerateRefs: lastGenerateRefs.slice(),
        consent: state.consent,
        identity: state.identity,
        normBackground: state.normBackground,
        normClothing: state.normClothing,
        normClothingOther: state.normClothingOther,
        normBodyConsent: !!state.normBodyConsent,
        createPrompt: state.createPrompt,
        createModel: state.createModel,
        createSize: state.createSize,
        createConsent: !!state.createConsent,
        createSelected: (state.createSelected || []).slice(),
        createUploads: state.createUploads,
        createResults: state.createResults
      };
    },
    clothingConsentOk: clothingConsentOk,
    clothingReadyMessage: clothingReadyMessage,
    clothingGuardMessage: clothingGuardMessage,
    promptGuardMessage: promptGuardMessage,
    createReadyMessage: createReadyMessage,
    addCreateFiles: addCreateFiles,
    runCreateGenerate: runCreateGenerate,
    useCreateAsReference: useCreateAsReference,
    toggleCreateSelected: toggleCreateSelected,
    selectedCreateRefs: selectedCreateRefs,
    addTestNormResult: function (dataUrl, label) {
      var result = addResult({
        shotId: "front-close",
        providerId: "pollinations",
        dataUrl: dataUrl || "",
        source: "test",
        caption: label || "test normalized"
      });
      if (dataUrl) fileMap["result:" + result.id] = dataUrlToBlob(dataUrl);
      renderCreate();
      persistState();
      return result.id;
    },
    buildGeneratePrompt: function (shotId) {
      return buildGeneratePrompt(shotById(shotId) || SHOTS[0], state.identity, state.classWord);
    },
    setNormClothing: function (id, other, consented) {
      state.normClothing = id || "jeans-white-tee";
      if (other != null) state.normClothingOther = String(other).slice(0, 240);
      state.normBodyConsent = isBodyRefClothing() && !!consented;
      if (els.normClothing) els.normClothing.value = state.normClothing;
      renderGenerate();
      persistState();
    },
    addFiles: addFiles,
    setConsent: function (v) { state.consent = !!v; if (els.consent) els.consent.checked = !!v; render(); },
    setStage: setStage,
    saveReview: function () { return saveReview(currentReviewPhoto()); },
    reviewNext: reviewNext,
    analyzeCurrent: analyzeCurrent,
    approveCurrent: approveCurrent,
    confirmSelect: confirmSelect,
    generateOne: generateOne,
    sendFile: function (id) { return sendFile(photoById(id) || currentReviewPhoto()); },
    originalFile: function (id) { return originalFile(photoById(id) || currentReviewPhoto()); },
    setFallbackKey: setFallbackKey,
    getAnalyzeModel: getAnalyzeModel,
    setAnalyzeModel: setAnalyzeModel,
    runRecognitionTest: runRecognitionTest,
    runBenchmark: runBenchmark,
    stopBenchmark: stopBenchmark,
    setRecogMode: setRecogMode,
    scoreBench: function () { return scoreBench(benchState.records); },
    getBench: function () { return { records: benchState.records, source: benchState.source, running: benchState.running, startedAt: benchState.startedAt, finishedAt: benchState.finishedAt }; },
    getDecisionRule: getDecisionRule,
    isLowConfidence: isLowConfidence,
    decideAnalysis: decideAnalysis,
    getRecogState: function () {
      return {
        fileName: recogState.fileName,
        fileType: recogState.fileType,
        fileSize: recogState.fileSize,
        results: recogState.results,
        catalogCount: recogState.catalog.length,
        selected: selectedRecogIds()
      };
    },
    loadVisionCatalog: loadVisionCatalog
  };

  // Crop Check: multi-file queue, AI suggest, manual override
  var ccQueue = [];
  var ccIndex = 0;
  var ccPhoto = null;
  var ccRotation = 0;
  var ccCrop = { x: 0, y: 0, w: 1, h: 1 };

  function ccLog(msg) {
    if (els.ccLog) els.ccLog.textContent = msg;
    lg("info", "cropcheck", msg);
  }

  function ccRenderSize() {
    if (!ccPhoto || !els.ccSizeFrame) return;
    var px = CRSUtil.cropPixelSize(ccPhoto.width || 0, ccPhoto.height || 0, ccRotation, ccCrop);
    var bytes = ccPhoto.origSize || 0;
    var frame = CRSUtil.sizeFrame({ width: px.width, height: px.height, bytes: bytes });
    els.ccSizeFrame.className = "size-frame is-" + frame.tone;
    if (els.ccSizeType) els.ccSizeType.textContent = "Type: " + (ccPhoto.typeLabel || "image");
    if (els.ccSizeDims) els.ccSizeDims.textContent = "Crop: " + px.width + " × " + px.height + " px (" + (px.pixels / 1e6).toFixed(2) + " MP)";
    if (els.ccSizeBytes) els.ccSizeBytes.textContent = "Original: " + CRSUtil.formatMb(bytes);
    if (els.ccSizeStatus) els.ccSizeStatus.textContent = frame.reasons.join(" ");
  }

  function ccDraw() {
    if (!ccPhoto || !els.ccReviewCanvas) {
      ccLog("Cannot draw: missing photo or canvas");
      return;
    }
    var img = new Image();
    img.onload = function () {
      var c = els.ccReviewCanvas;
      var ctx = c.getContext("2d");
      var stage = els.ccReviewStage;
      var parent = stage && stage.parentElement;
      var availW = parent ? Math.min(420, parent.clientWidth || 420) : 380;
      var availH = Math.min(520, Math.max(280, window.innerHeight - 280));
      var scale = Math.min(availW / img.width, availH / img.height, 1);
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      ctx.drawImage(img, 0, 0, c.width, c.height);
      if (stage) {
        stage.style.position = "relative";
        stage.style.width = c.width + "px";
        stage.style.height = c.height + "px";
        stage.style.maxWidth = "100%";
        stage.style.overflow = "hidden";
      }
      if (els.ccCropBox) {
        placeBox(els.ccCropBox, ccCrop);
        els.ccCropBox.style.display = "block";
      }
      ccLog("Canvas drawn " + c.width + "×" + c.height + " (fit " + Math.round(availW) + "×" + Math.round(availH) + ")");
    };
    img.onerror = function () {
      ccLog("Image failed to load into canvas");
    };
    img.src = URL.createObjectURL(ccPhoto.file);
  }

  function ccUpdateCounter() {
    if (els.ccCounter) els.ccCounter.textContent = ccQueue.length ? ((ccIndex + 1) + " of " + ccQueue.length) : "";
  }

  function ccShowCurrent() {
    ccPhoto = ccQueue[ccIndex] || null;
    if (!ccPhoto) return;
    ccRotation = ccPhoto.rotation || 0;
    ccCrop = ccPhoto.crop || { x: 0, y: 0, w: 1, h: 1 };
    if (els.ccReview) els.ccReview.hidden = false;
    ccDraw();
    ccRenderSize();
    ccUpdateCounter();
  }

  function ccLoadFiles(fileList) {
    var list = Array.prototype.slice.call(fileList || []);
    if (!list.length) return;
    ccQueue = [];
    ccIndex = 0;
    var jobs = list.map(function (file) {
      return CRSUtil.readHeader(file).then(function (header) {
        var sniff = CRSUtil.sniffImageType(file, header);
        if (!sniff.accepted) {
          ccLog("Skipped " + file.name + ": unsupported");
          return null;
        }
        return CRSUtil.decodeToBitmap(file).then(function (bmp) {
          return {
            file: file,
            origName: file.name,
            origSize: file.size,
            typeLabel: sniff.label || "image",
            width: bmp.width,
            height: bmp.height,
            rotation: 0,
            crop: { x: 0, y: 0, w: 1, h: 1 }
          };
        });
      }).catch(function () { return null; });
    });
    Promise.all(jobs).then(function (items) {
      ccQueue = items.filter(Boolean);
      if (!ccQueue.length) { ccLog("No usable images"); return; }
      ccIndex = 0;
      ccShowCurrent();
      ccLog("Loaded " + ccQueue.length + " image" + (ccQueue.length === 1 ? "" : "s") + ". Use AI suggest or drag the box.");
    });
  }

  if (els.ccPickBtn && els.ccFileInput) {
    els.ccPickBtn.addEventListener("click", function () { els.ccFileInput.click(); });
    els.ccFileInput.addEventListener("change", function () {
      ccLoadFiles(els.ccFileInput.files);
      els.ccFileInput.value = "";
    });
  }
  if (els.ccDrop) {
    els.ccDrop.addEventListener("dragover", function (e) { e.preventDefault(); });
    els.ccDrop.addEventListener("drop", function (e) {
      e.preventDefault();
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) ccLoadFiles(f);
    });
  }
  if (els.ccResetCrop) els.ccResetCrop.addEventListener("click", function () {
    ccCrop = { x: 0, y: 0, w: 1, h: 1 };
    ccDraw();
    ccRenderSize();
    ccLog("Crop reset to full frame.");
  });
  if (els.ccRotateLeft) els.ccRotateLeft.addEventListener("click", function () {
    ccRotation = (ccRotation + 270) % 360;
    ccDraw();
    ccRenderSize();
    ccLog("Rotated left.");
  });
  if (els.ccRotateRight) els.ccRotateRight.addEventListener("click", function () {
    ccRotation = (ccRotation + 90) % 360;
    ccDraw();
    ccRenderSize();
    ccLog("Rotated right.");
  });
  if (els.ccAiSuggest) els.ccAiSuggest.addEventListener("click", function () {
    if (!ccPhoto) return;
    var key = currentKey();
    if (!key) {
      ccCrop = { x: 0.08, y: 0.04, w: 0.84, h: 0.92 };
      if (ccPhoto) ccPhoto.crop = ccCrop;
      ccDraw();
      ccRenderSize();
      ccLog("No key — applied centered crop. Connect a key for AI recommend.");
      return;
    }
    ccLog("Asking AI for crop…");
    prepareVisionFile(ccPhoto.file, ccPhoto.width, ccPhoto.height, "cropcheck").then(function (prep) {
      return fileToDataUrl(prep.file).then(function (dataUrl) {
        var prompt = "Return only JSON. Suggest a crop rectangle (0-1) that keeps the person, prefers face and upper body if present, and leaves a small margin. Format: {\"x\":0.1,\"y\":0.05,\"w\":0.8,\"h\":0.9,\"reason\":\"...\"}";
        return runOneRecogModel(getAnalyzeModel(), dataUrl, prep.file, { text: prompt, event: "cropcheck" }).then(function (res) {
          var text = (res && res.raw) || (res && res.text) || "";
          var m = text.match(/\{[\s\S]*\}/);
          if (m) {
            try {
              var j = JSON.parse(m[0]);
              ccCrop = {
                x: Math.max(0, Math.min(0.9, Number(j.x) || 0)),
                y: Math.max(0, Math.min(0.9, Number(j.y) || 0)),
                w: Math.max(0.1, Math.min(1, Number(j.w) || 1)),
                h: Math.max(0.1, Math.min(1, Number(j.h) || 1))
              };
              if (ccPhoto) ccPhoto.crop = ccCrop;
              ccDraw();
              ccRenderSize();
              ccLog("AI crop applied" + (j.reason ? ": " + j.reason : "") + ". Drag handles to override.");
              return;
            } catch (e) {}
          }
          ccCrop = { x: 0.08, y: 0.04, w: 0.84, h: 0.92 };
          if (ccPhoto) ccPhoto.crop = ccCrop;
          ccDraw();
          ccRenderSize();
          ccLog("AI reply unclear — applied centered crop. Drag to override.");
        });
      });
    }).catch(function (err) {
      ccLog("AI suggest failed: " + (err && err.message || err));
    });
  });
  if (els.ccPrev) els.ccPrev.addEventListener("click", function () {
    if (ccIndex > 0) { ccIndex--; ccShowCurrent(); }
  });
  if (els.ccNext) els.ccNext.addEventListener("click", function () {
    if (ccIndex < ccQueue.length - 1) { ccIndex++; ccShowCurrent(); }
  });
  if (els.ccReset) els.ccReset.addEventListener("click", function () {
    ccQueue = [];
    ccIndex = 0;
    ccPhoto = null;
    ccRotation = 0;
    ccCrop = { x: 0, y: 0, w: 1, h: 1 };
    if (els.ccReview) els.ccReview.hidden = true;
    if (els.ccCounter) els.ccCounter.textContent = "";
    if (els.ccLog) els.ccLog.textContent = "";
    if (els.ccIntakeNote) els.ccIntakeNote.hidden = true;
    ccLog("Reset. Drop or choose photos to start again.");
  });
  var ccCropDrag = null;
  function onCcCropDown(e) {
    if (!ccPhoto || !els.ccCropBox) return;
    e.preventDefault();
    var handle = (e.target && e.target.getAttribute && e.target.getAttribute("data-handle")) || "move";
    var rect = els.ccReviewStage.getBoundingClientRect();
    ccCropDrag = {
      handle: handle,
      startX: e.clientX,
      startY: e.clientY,
      sw: rect.width,
      sh: rect.height,
      orig: { x: ccCrop.x, y: ccCrop.y, w: ccCrop.w, h: ccCrop.h }
    };
  }
  function onCcCropMove(e) {
    if (!ccCropDrag) return;
    var dx = (e.clientX - ccCropDrag.startX) / Math.max(1, ccCropDrag.sw);
    var dy = (e.clientY - ccCropDrag.startY) / Math.max(1, ccCropDrag.sh);
    var c = { x: ccCropDrag.orig.x, y: ccCropDrag.orig.y, w: ccCropDrag.orig.w, h: ccCropDrag.orig.h };
    var h = ccCropDrag.handle;
    if (h === "move") { c.x += dx; c.y += dy; }
    if (h.indexOf("w") >= 0) { c.x += dx; c.w -= dx; }
    if (h.indexOf("e") >= 0) { c.w += dx; }
    if (h.indexOf("n") >= 0) { c.y += dy; c.h -= dy; }
    if (h.indexOf("s") >= 0) { c.h += dy; }
    ccCrop = {
      x: Math.max(0, Math.min(1 - 0.05, c.x)),
      y: Math.max(0, Math.min(1 - 0.05, c.y)),
      w: Math.max(0.05, Math.min(1 - c.x, c.w)),
      h: Math.max(0.05, Math.min(1 - c.y, c.h))
    };
    if (els.ccCropBox) placeBox(els.ccCropBox, ccCrop);
    ccRenderSize();
  }
  function onCcCropUp() { ccCropDrag = null; }

  if (els.ccCropBox) {
    els.ccCropBox.addEventListener("pointerdown", onCcCropDown);
  }
  document.addEventListener("pointermove", onCcCropMove);
  document.addEventListener("pointerup", onCcCropUp);

  if (els.ccDownloadOrig) els.ccDownloadOrig.addEventListener("click", function () {
    if (!ccPhoto) return;
    var a = document.createElement("a");
    a.href = URL.createObjectURL(ccPhoto.file);
    a.download = "original-" + (ccPhoto.origName || "photo.jpg");
    a.click();
    ccLog("Downloaded original.");
  });
  if (els.ccDownloadCrop) els.ccDownloadCrop.addEventListener("click", function () {
    if (!ccPhoto) return;
    CRSUtil.applyTransform(ccPhoto.file, { rotation: ccRotation, crop: ccCrop }).then(function (result) {
      var blob = result && result.blob ? result.blob : result;
      if (!blob) { ccLog("Crop export returned nothing"); return; }
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "cropped-" + (ccPhoto.origName || "photo.jpg");
      a.click();
      ccLog("Downloaded cropped " + (result.width || "") + "×" + (result.height || ""));
    }).catch(function (err) {
      ccLog("Crop export failed: " + (err && err.message || err));
    });
  });

  lg("info", "boot", "Character Reference Studio v" + VERSION + " ready. Analyze model: " + getAnalyzeModel() + ".");
  fillClassSelect(els.analyzeAngle, ANGLE_CLASSES);
  fillClassSelect(els.analyzeFraming, FRAMING_CLASSES);
  updateAnalyzeCostHint();
  updateRecogDefaultLabel();
  initAuth();
  restoreFromIdb().then(function () { render(); fillRecogExisting(); });
  render();
})();

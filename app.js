/* Character Reference Studio v2.1.0
   Browser-only except calls to gen.pollinations.ai / enter.pollinations.ai.
   Never logs or embeds a secret key. */
(function () {
  "use strict";

  var VERSION = "2.1.0";
  var GEN_URL = "https://gen.pollinations.ai";
  var ENTER_URL = "https://enter.pollinations.ai";
  var CHAT_PATH = "/v1/chat/completions";
  var EDIT_PATH = "/v1/images/edits";
  var ANALYZE_MODEL = "openai/gpt-5.4-nano";
  var GENERATE_MODEL = "black-forest-labs/flux.2-klein-4b";
  var KLEIN_COST = 0.005;
  var MAX_REFS = 5;
  var GOAL = 5;
  var KEY_STORE = "crs_pollen_key";
  var STATE_STORE = "crs_oauth_state";
  var CONNECT_BUDGET = 5;
  var CONNECT_EXPIRY_DAYS = 7;
  var CONNECT_MODELS = "text,image";
  var JSZIP_SRC = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";

  var SHOTS = [
    { id: "front-closeup", label: "Front close-up", framing: "Face" },
    { id: "front-full", label: "Front full body", framing: "Full body" },
    { id: "left-34-closeup", label: "Left three-quarter close-up", framing: "Face" },
    { id: "right-34-closeup", label: "Right three-quarter close-up", framing: "Face" },
    { id: "profile", label: "Profile", framing: "Face" },
    { id: "34-waist", label: "Three-quarter waist-up", framing: "Waist-up" },
    { id: "back-full", label: "Back full body", framing: "Full body" }
  ];

  var SHOT_IDS = SHOTS.map(function (s) { return s.id; });

  var PROVIDERS = [
    { id: "pollinations", label: "Pollinations", cost: "~0.005 pollen/img", live: true, detail: "FLUX.2 Klein 4B, quest-payable" },
    { id: "grok-imagine", label: "Grok Imagine", live: false, detail: "Manual · consumer app" },
    { id: "gemini", label: "Gemini", live: false, detail: "Manual · consumer app" },
    { id: "flux", label: "Flux (BFL)", live: false, detail: "Manual · consumer app" }
  ];

  var REJECT_REASONS = [
    "Identity drift",
    "Wrong angle or framing",
    "Artifacts or over-sharpening",
    "Hands or anatomy issue",
    "Other"
  ];

  var uid = 0;
  function nextId(prefix) {
    uid += 1;
    return prefix + "-" + uid;
  }

  function blankState() {
    return {
      stage: 1,
      consent: false,
      photos: [],
      analyzed: false,
      analyzeError: "",
      identity: "",
      trigger: "crswxyz",
      classWord: "person",
      providerId: "pollinations",
      genShotId: SHOTS[0].id,
      results: [],
      log: [],
      busy: false,
      runningAll: false
    };
  }

  var state = blankState();
  var auth = { key: null, el: null };

  var els = {
    toast: document.getElementById("toast"),
    consent: document.getElementById("consent"),
    drop: document.getElementById("drop"),
    fileInput: document.getElementById("file-input"),
    pickBtn: document.getElementById("pick-btn"),
    photoCount: document.getElementById("photo-count"),
    clearPhotos: document.getElementById("clear-photos"),
    photoGrid: document.getElementById("photo-grid"),
    toAnalyze: document.getElementById("to-analyze"),
    stage1Hint: document.getElementById("stage1-hint"),
    analyzeBtn: document.getElementById("analyze-btn"),
    analyzeNote: document.getElementById("analyze-note"),
    tagList: document.getElementById("tag-list"),
    nextShot: document.getElementById("next-shot"),
    shotList: document.getElementById("shot-list"),
    toNormalize: document.getElementById("to-normalize"),
    identityBox: document.getElementById("identity-box"),
    identityText: document.getElementById("identity-text"),
    triggerWord: document.getElementById("trigger-word"),
    classWord: document.getElementById("class-word"),
    goalFill: document.getElementById("goal-fill"),
    goalCount: document.getElementById("goal-count"),
    goalSlots: document.getElementById("goal-slots"),
    genShot: document.getElementById("gen-shot"),
    genNextHint: document.getElementById("gen-next-hint"),
    providerRow: document.getElementById("provider-row"),
    generateBtn: document.getElementById("generate-btn"),
    runAllBtn: document.getElementById("run-all-btn"),
    genNotice: document.getElementById("gen-notice"),
    costEstimate: document.getElementById("cost-estimate"),
    manualBox: document.getElementById("manual-box"),
    manualPrompt: document.getElementById("manual-prompt"),
    copyPromptBtn: document.getElementById("copy-prompt-btn"),
    manualUpload: document.getElementById("manual-upload"),
    resultsEmpty: document.getElementById("results-empty"),
    results: document.getElementById("results"),
    logList: document.getElementById("log-list"),
    doneBanner: document.getElementById("done-banner"),
    exportBtn: document.getElementById("export-btn"),
    exportBtnAlways: document.getElementById("export-btn-always"),
    resetBtn: document.getElementById("reset-btn"),
    connectSlot: document.getElementById("connect-slot"),
    fbConnect: document.getElementById("fallback-connect"),
    fbDisconnect: document.getElementById("fallback-disconnect"),
    authStatus: document.getElementById("auth-status"),
    pasteKeyBtn: document.getElementById("paste-key-btn"),
    keyForm: document.getElementById("key-form"),
    keyInput: document.getElementById("key-input"),
    keyCancel: document.getElementById("key-cancel"),
    keyErr: document.getElementById("key-err"),
    liveLog: document.getElementById("live-log"),
    copyLogBtn: document.getElementById("copy-log-btn"),
    downloadLogBtn: document.getElementById("download-log-btn"),
    saveStatus: document.getElementById("save-status")
  };
  var persistTimer = null;
  var restoring = false;

  function lg(level, event, detail, extra) {
    if (window.CRSUtil) CRSUtil.log(level, event, detail, extra);
    renderLiveLog();
  }

  function renderLiveLog() {
    if (!els.liveLog || !window.CRSUtil) return;
    var items = CRSUtil.getLog();
    els.liveLog.innerHTML = items.map(function (e) {
      var cls = e.level === "error" ? "error" : (e.level === "warn" ? "warn" : "");
      var extra = e.extra ? " " + CRSUtil.redact(JSON.stringify(e.extra)) : "";
      return "<li class=\"" + cls + "\"><span class=\"ts\">" + escapeHtml(e.t.replace("T", " ").replace("Z", " UTC")) +
        "</span><strong>" + escapeHtml(e.event) + "</strong> " + escapeHtml(e.detail + extra) + "</li>";
    }).join("") || '<li class="muted">No log entries yet.</li>';
    els.liveLog.scrollTop = els.liveLog.scrollHeight;
  }

  function setSaveStatus(text) {
    if (els.saveStatus) els.saveStatus.textContent = text || "";
  }

  function persistState() {
    if (restoring || !window.CRSUtil) return;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(runPersist, 400);
  }

  function metaForSave() {
    return {
      version: VERSION,
      stage: state.stage,
      consent: state.consent,
      analyzed: state.analyzed,
      analyzeError: state.analyzeError,
      identity: state.identity,
      trigger: state.trigger,
      classWord: state.classWord,
      providerId: state.providerId,
      genShotId: state.genShotId,
      photos: state.photos.map(function (p) {
        return {
          id: p.id, name: p.name, shotId: p.shotId, caption: p.caption,
          size: p.size, workSize: p.workSize, width: p.width, height: p.height
        };
      }),
      results: state.results.map(function (r) {
        var copy = {};
        Object.keys(r).forEach(function (k) {
          if (k !== "dataUrl" && k !== "imageUrl") copy[k] = r[k] instanceof Date ? r[k].toISOString() : r[k];
        });
        return copy;
      }),
      appLog: state.log.map(function (e) {
        return { id: e.id, at: e.at instanceof Date ? e.at.toISOString() : e.at, action: e.action, detail: e.detail };
      }),
      utilLog: CRSUtil.getLog()
    };
  }

  function filesForSave() {
    var files = {};
    state.photos.forEach(function (p) {
      if (p.file) files["photo-" + p.id] = p.file;
      if (p.originalFile) files["orig-" + p.id] = p.originalFile;
    });
    state.results.forEach(function (r) {
      if (r.dataUrl && r.dataUrl.indexOf("data:") === 0) {
        try { files["result-" + r.id] = dataUrlToBlob(r.dataUrl); } catch (e) { /* skip */ }
      }
    });
    return files;
  }

  function runPersist() {
    if (!window.CRSUtil) return;
    var files = filesForSave();
    CRSUtil.saveBundle(metaForSave(), files).then(function (res) {
      if (res && res.ok) setSaveStatus("Saved in this browser");
      else setSaveStatus("Save failed — work is only in this tab");
    });
  }


  function shotById(id) {
    for (var i = 0; i < SHOTS.length; i++) if (SHOTS[i].id === id) return SHOTS[i];
    return null;
  }

  function providerById(id) {
    for (var i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === id) return PROVIDERS[i];
    return null;
  }

  function acceptedResults() {
    return state.results.filter(function (r) { return r.status === "accepted"; });
  }

  function coveredShotIds() {
    var set = {};
    state.photos.forEach(function (p) { if (p.shotId) set[p.shotId] = true; });
    acceptedResults().forEach(function (r) { if (r.shotId) set[r.shotId] = true; });
    return set;
  }

  function nextNeededShots() {
    var covered = coveredShotIds();
    return SHOTS.filter(function (s) { return !covered[s.id]; });
  }

  function nextNeededShot() {
    var list = nextNeededShots();
    return list.length ? list[0] : null;
  }

  function canEnterAnalyze() {
    return state.consent && state.photos.length > 0;
  }

  function originalFiles() {
    return state.photos.slice(0, MAX_REFS).map(function (p) { return p.file; }).filter(Boolean);
  }

  function showToast(message) {
    els.toast.hidden = false;
    els.toast.textContent = message;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { els.toast.hidden = true; }, 4800);
  }

  function setNotice(text, warn) {
    if (!els.genNotice) return;
    if (!text) { els.genNotice.hidden = true; els.genNotice.textContent = ""; return; }
    els.genNotice.hidden = false;
    els.genNotice.textContent = text;
    els.genNotice.className = "banner" + (warn ? " warn" : "");
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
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
    var meta = document.querySelector('meta[name="pollinations-app-key"]');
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
    var p = new URLSearchParams({
      redirect_uri: redirectUri(),
      state: st,
      models: CONNECT_MODELS,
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
    if (k && /^sk_/.test(k)) {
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

  function setStage(n) {
    if (n >= 2 && !canEnterAnalyze()) {
      showToast("Add at least one photo and confirm consent first.");
      n = 1;
    }
    state.stage = n;
    document.querySelectorAll(".panel").forEach(function (panel) {
      panel.hidden = Number(panel.getAttribute("data-stage")) !== n;
    });
    document.querySelectorAll(".stage-btn").forEach(function (btn) {
      var goto = Number(btn.getAttribute("data-goto"));
      btn.classList.toggle("is-active", goto === n);
      btn.classList.toggle("is-done", goto < n);
      btn.disabled = goto !== 1 && !canEnterAnalyze();
    });
    render();
    persistState();
  }

  function addFiles(fileList) {
    if (!fileList || !fileList.length) return Promise.resolve();
    var added = [];
    Array.prototype.forEach.call(fileList, function (file) {
      if (!file.type || file.type.indexOf("image/") !== 0) return;
      var url = URL.createObjectURL(file);
      var photo = {
        id: nextId("photo"),
        name: file.name || "photo.png",
        url: url,
        file: file,
        originalFile: file,
        shotId: "",
        caption: "",
        size: file.size,
        workSize: file.size
      };
      state.photos.push(photo);
      added.push(photo);
    });
    if (!added.length) {
      showToast("Those files were not recognized as images.");
      return Promise.resolve();
    }
    render();
    var dim = (window.CRSUtil && CRSUtil.MAX_DIM) || 1024;
    var quality = (window.CRSUtil && CRSUtil.JPEG_QUALITY) || 0.85;
    return Promise.all(added.map(function (photo) {
      var before = photo.file && photo.file.size || 0;
      lg("info", "upload", photo.name + " received, " + before + " bytes. Downscaling to " + dim + "px JPEG " + quality + "…");
      if (!window.CRSUtil || !CRSUtil.downscale) return Promise.resolve();
      return CRSUtil.downscale(photo.file, { maxDim: dim, quality: quality }).then(function (out) {
        var base = photo.name.replace(/\.[^.]+$/, "") + ".jpg";
        var work = new File([out.blob], base, { type: "image/jpeg" });
        photo.originalFile = photo.file;
        photo.file = work;
        photo.workSize = out.afterBytes;
        photo.width = out.width;
        photo.height = out.height;
        if (photo.url) URL.revokeObjectURL(photo.url);
        photo.url = URL.createObjectURL(work);
        lg("info", "upload", photo.name + " " + out.beforeBytes + " bytes → " + out.afterBytes + " bytes (" + out.width + "×" + out.height + ", " + out.ms + " ms, " + out.from + ")");
      }).catch(function (err) {
        lg("error", "upload", "Downscale failed for " + photo.name + "; keeping the original in memory. " + (err && err.message || err));
      });
    })).then(function () {
      render();
      persistState();
    });
  }

  function removePhoto(id) {
    state.photos = state.photos.filter(function (p) {
      if (p.id === id) {
        if (p.url) URL.revokeObjectURL(p.url);
        return false;
      }
      return true;
    });
    if (state.photos.length === 0) state.analyzed = false;
    render();
    persistState();
    if (state.photos.length === 0 && state.stage > 1) setStage(1);
  }

  function clearPhotos() {
    state.photos.forEach(function (p) { if (p.url) URL.revokeObjectURL(p.url); });
    state.photos = [];
    state.analyzed = false;
    state.identity = "";
    render();
  }

  function fileToDataUrl(file, maxDim) {
    maxDim = maxDim || 1024;
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        var scale = Math.min(1, maxDim / Math.max(w, h));
        var cw = Math.max(1, Math.round(w * scale));
        var ch = Math.max(1, Math.round(h * scale));
        var canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        canvas.getContext("2d").drawImage(img, 0, 0, cw, ch);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        var reader = new FileReader();
        reader.onload = function () { resolve(String(reader.result)); };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      };
      img.src = url;
    });
  }

  function parseModelJson(text) {
    if (!text) return null;
    var raw = String(text).trim();
    var fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) raw = fence[1].trim();
    var start = raw.indexOf("{");
    var end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) raw = raw.slice(start, end + 1);
    try { return JSON.parse(raw); } catch (e) { /* continue */ }
    try { return JSON.parse(raw.replace(/,\s*([}\]])/g, "$1")); } catch (e2) { return null; }
  }

  function normalizeShotId(value) {
    if (!value) return "";
    var v = String(value).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (SHOT_IDS.indexOf(v) >= 0) return v;
    var aliases = {
      "front-close-up": "front-closeup",
      "close-up": "front-closeup",
      "closeup": "front-closeup",
      "face": "front-closeup",
      "front-full-body": "front-full",
      "full-body": "front-full",
      "fullbody": "front-full",
      "left-three-quarter-close-up": "left-34-closeup",
      "left-3-4-close-up": "left-34-closeup",
      "left-34": "left-34-closeup",
      "right-three-quarter-close-up": "right-34-closeup",
      "right-3-4-close-up": "right-34-closeup",
      "right-34": "right-34-closeup",
      "side": "profile",
      "left-profile": "profile",
      "right-profile": "profile",
      "three-quarter-waist-up": "34-waist",
      "3-4-waist-up": "34-waist",
      "waist-up": "34-waist",
      "back-full-body": "back-full",
      "back": "back-full"
    };
    return aliases[v] || "";
  }

  function analyzePrompt(photoCount) {
    return [
      "Analyze " + photoCount + " reference photo(s) of one person or character.",
      "The seed shot list, in order, is:",
      SHOTS.map(function (s) { return "- " + s.id + " (" + s.label + ", " + s.framing + ")"; }).join("\n"),
      "Reply with a single JSON object only, no markdown, using this shape:",
      JSON.stringify({
        identity: { description: "short identity description", class_word: "man|woman|person|character" },
        photos: [{ index: 0, shot_id: "front-closeup", angle: "short angle label", framing: "Face", caption: "varying details only, no fixed traits", confidence: 0.8 }],
        covered_shot_ids: ["front-closeup"],
        next_needed_shot_ids: ["front-full", "left-34-closeup"]
      }),
      "Rules:",
      "- photos[i] matches the i-th attached image, 0-based.",
      "- shot_id MUST be one of: " + SHOT_IDS.join(", ") + ".",
      "- covered_shot_ids are seed shots clearly present in the photos.",
      "- next_needed_shot_ids is the remaining seed shots in the official order, enough to support collecting 5 normalized views.",
      "- caption: only details that vary (pose, clothing, lighting, accessories). Do not mention eye color, skin tone, face shape, age, or body type. Do not include a trigger word.",
      "- Be conservative: if unsure of the angle, still pick the closest shot_id."
    ].join("\n");
  }

  function buildAnalyzeBody(dataUrls) {
    var content = [{ type: "text", text: analyzePrompt(dataUrls.length) }];
    dataUrls.forEach(function (url, i) {
      content.push({ type: "text", text: "Photo " + i + ":" });
      content.push({ type: "image_url", image_url: { url: url } });
    });
    return {
      model: ANALYZE_MODEL,
      messages: [
        { role: "system", content: "You label reference photos for a character dataset. Reply with strict JSON only." },
        { role: "user", content: content }
      ],
      response_format: { type: "json_object" },
      max_tokens: 1500
    };
  }

  function applyAnalysis(parsed) {
    if (!parsed || typeof parsed !== "object") return false;
    var photos = parsed.photos || parsed.images || [];
    if (Array.isArray(photos)) {
      photos.forEach(function (item, i) {
        var idx = typeof item.index === "number" ? item.index : i;
        var photo = state.photos[idx];
        if (!photo) return;
        var shotId = normalizeShotId(item.shot_id || item.shotId || item.angle);
        if (shotId) photo.shotId = shotId;
        if (item.caption) photo.caption = String(item.caption);
        else if (item.description) photo.caption = String(item.description);
      });
    }
    var covered = parsed.covered_shot_ids || parsed.covered || [];
    if (Array.isArray(covered)) {
      covered.forEach(function (id) {
        var shotId = normalizeShotId(id);
        var already = state.photos.some(function (p) { return p.shotId === shotId; });
        if (shotId && !already && state.photos[0] && !state.photos[0].shotId) state.photos[0].shotId = shotId;
      });
    }
    var nextIds = parsed.next_needed_shot_ids || parsed.next_needed || [];
    if (Array.isArray(nextIds) && nextIds.length) {
      var first = normalizeShotId(nextIds[0]);
      if (first) state.genShotId = first;
    } else {
      var next = nextNeededShot();
      if (next) state.genShotId = next.id;
    }
    var ident = parsed.identity || {};
    if (typeof ident === "string") state.identity = ident;
    else {
      state.identity = ident.description || ident.summary || "";
      if (ident.class_word) state.classWord = String(ident.class_word).trim() || state.classWord;
    }
    if (parsed.class_word && !ident.class_word) state.classWord = String(parsed.class_word).trim();
    return true;
  }

  function usageFromHeaders(headers) {
    var out = {};
    if (!headers || !headers.forEach) return out;
    headers.forEach(function (v, k) {
      var lk = k.toLowerCase();
      if (lk.indexOf("x-usage-") === 0 || lk === "x-model" || lk === "x-request-id") out[lk] = v;
    });
    return out;
  }

  function parseApiError(status, text, json) {
    if (status === 401) return "The key was rejected. Reconnect Pollen or paste a fresh key.";
    if (status === 402) return "Out of pollen on this key. Use quest credit or add pollen, then try again.";
    var msg = (json && (json.error && (json.error.message || json.error.code) || json.message)) || "";
    if (msg) return "HTTP " + status + ": " + String(msg).slice(0, 240);
    return "HTTP " + status + (text ? ": " + String(text).slice(0, 160) : "");
  }

  function postJson(path, body, key, signal) {
    return fetch(GEN_URL + path, {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: signal
    }).then(function (res) {
      return res.text().then(function (text) {
        var json = null;
        try { json = JSON.parse(text); } catch (e) { json = null; }
        return { ok: res.ok, status: res.status, json: json, text: text, headers: res.headers };
      });
    });
  }

  function analyzePhotos() {
    if (!canEnterAnalyze()) { showToast("Add photos and confirm consent first."); return; }
    if (!requireKey()) return;
    if (state.busy) return;
    state.busy = true;
    els.analyzeBtn.disabled = true;
    els.analyzeBtn.classList.add("spin");
    els.analyzeNote.hidden = false;
    els.analyzeNote.className = "banner";
    els.analyzeNote.textContent = "Analyzing with " + ANALYZE_MODEL + "…";
    var key = currentKey();
    var files = originalFiles();
    if (!files.length) {
      state.busy = false;
      els.analyzeBtn.disabled = false;
      els.analyzeBtn.classList.remove("spin");
      showToast("The photos could not be read. Try uploading them again.");
      return;
    }
    var t0 = Date.now();
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 90000);
    lg("info", "analyze", "Starting analysis with " + ANALYZE_MODEL + " on " + state.photos.length + " photo(s).");
    Promise.all(state.photos.map(function (p) { return fileToDataUrl(p.file || p.blob, 1024); }))
      .then(function (urls) {
        var body = buildAnalyzeBody(urls);
        var bytes = 0;
        try { bytes = JSON.stringify(body).length; } catch (e) { bytes = 0; }
        lg("info", "analyze", "Request ready for " + ANALYZE_MODEL + ", body " + bytes + " bytes (downscaled data URLs).", { model: ANALYZE_MODEL, bytes: bytes, photos: urls.length });
        return postJson(CHAT_PATH, body, key, ctrl.signal).then(function (res) {
          res._bytes = bytes;
          res._ms = Date.now() - t0;
          return res;
        });
      })
      .then(function (res) {
        var content = res.json && res.json.choices && res.json.choices[0] && res.json.choices[0].message
          ? res.json.choices[0].message.content
          : (res.json && res.json.content) || res.text;
        if (typeof content !== "string" && content) content = JSON.stringify(content);
        var excerpt = (typeof content === "string" ? content : (res.text || "")).slice(0, 400);
        lg(res.ok ? "info" : "error", "analyze",
          "HTTP " + res.status + " in " + (res._ms || (Date.now() - t0)) + " ms, body " + (res._bytes || 0) + " bytes. Excerpt: " + excerpt,
          { status: res.status, ms: res._ms, bytes: res._bytes });
        if (!res.ok) throw new Error(parseApiError(res.status, res.text, res.json));
        var parsed = parseModelJson(content);
        if (!parsed) {
          state.analyzed = true;
          state.analyzeError = "The model did not return usable JSON. Tags were left as they are — set them by hand.";
          els.analyzeNote.className = "banner warn";
          els.analyzeNote.textContent = state.analyzeError;
          addLog("Analyze warning", "Bad JSON from " + ANALYZE_MODEL + ". Manual tags still work.");
          lg("warn", "analyze", "Parse failed. Raw excerpt: " + excerpt);
          showToast("Analyze returned unreadable JSON. Please tag the photos yourself.");
          return;
        }
        applyAnalysis(parsed);
        state.analyzed = true;
        state.analyzeError = "";
        els.analyzeNote.className = "banner";
        els.analyzeNote.textContent = "Analysis from " + ANALYZE_MODEL + ". Review the tags and correct anything that’s off.";
        addLog("Analyzed", "Tagged " + state.photos.length + " photo(s) with " + ANALYZE_MODEL + ".");
        lg("info", "analyze", "Parsed OK. Identity: " + (state.identity || "(none)") + ". Next: " + ((nextNeededShot() || {}).label || "none"));
        var next = nextNeededShot();
        if (next) state.genShotId = next.id;
        showToast("Analysis complete. Check the tags, then continue to normalization.");
      })
      .catch(function (err) {
        var msg = err && err.name === "AbortError" ? "Analyze timed out or was cancelled." : (err && err.message) || "Analyze failed.";
        state.analyzeError = msg;
        els.analyzeNote.hidden = false;
        els.analyzeNote.className = "banner warn";
        els.analyzeNote.textContent = msg;
        lg("error", "analyze", msg + " after " + (Date.now() - t0) + " ms");
        showToast(msg);
      })
      .then(function () {
        clearTimeout(timer);
        state.busy = false;
        els.analyzeBtn.disabled = false;
        els.analyzeBtn.classList.remove("spin");
        render();
        persistState();
      });
  }

  function buildGeneratePrompt(shot, identity, classWord) {
    var s = shot || SHOTS[0];
    var who = identity ? "Keep this identity: " + identity + "." : "Keep the same person’s identity, face, hair, skin, and body as in the reference photos.";
    var cls = classWord ? " The subject is a " + classWord + "." : "";
    return [
      "Photograph of the same " + (classWord || "person") + " as in the reference images.",
      "Exact framing: " + s.label + " (" + s.framing + ").",
      "Neutral, plain background. Even, natural lighting. Photorealistic. No text, no watermark, no logo.",
      who + cls,
      "Do not change identity, age, or facial features. Use only the attached original references, not any earlier generation."
    ].join(" ");
  }

  function buildManualPrompt(shot) {
    var s = shot || shotById(state.genShotId) || SHOTS[0];
    return [
      buildGeneratePrompt(s, state.identity, state.classWord),
      "",
      "Instructions:",
      "- Attach the original reference photo(s) only. Do not attach earlier generated outputs.",
      "- Ask for a single " + s.label + " with " + s.framing.toLowerCase() + " framing.",
      "- Keep clothing and identity consistent unless a change is required for the angle.",
      "- When the image is ready, upload it back into Character Reference Studio."
    ].join("\n");
  }

  function extractImageFromEdit(json, text) {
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
    var trigger = (els.triggerWord && els.triggerWord.value.trim()) || state.trigger;
    var cls = (els.classWord && els.classWord.value.trim()) || state.classWord;
    var bits = [trigger, cls, s.label.toLowerCase(), "neutral background"].filter(Boolean);
    return bits.join(" ");
  }

  function generateOne(shotId, existing) {
    var shot = shotById(shotId) || SHOTS[0];
    var provider = providerById("pollinations");
    if (!requireKey()) return Promise.resolve(null);
    var files = originalFiles();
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
    setNotice("Generating " + shot.label + " with " + GENERATE_MODEL + " · about " + KLEIN_COST + " pollen…", false);

    var form = new FormData();
    form.append("model", GENERATE_MODEL);
    form.append("prompt", buildGeneratePrompt(shot, state.identity, state.classWord));
    form.append("size", "768x1024");
    form.append("seed", String(seed));
    form.append("response_format", "b64_json");
    var refBytes = 0;
    files.slice(0, MAX_REFS).forEach(function (file, i) {
      form.append("image", file, file.name || ("ref-" + (i + 1) + ".jpg"));
      refBytes += file.size || 0;
    });
    lg("info", "generate", "Starting " + shot.label + " with " + GENERATE_MODEL + ", " + Math.min(files.length, MAX_REFS) + " ref(s), " + refBytes + " bytes. Estimated cost " + KLEIN_COST + " pollen.");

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
        lg(res.ok ? "info" : "error", "generate",
          shot.label + " HTTP " + res.status + " in " + ms + " ms, est. " + KLEIN_COST + " pollen. " + (res.ok ? "Image received." : "Excerpt: " + excerpt),
          { status: res.status, ms: ms, cost: KLEIN_COST, seed: seed });
        if (!res.ok) throw new Error(parseApiError(res.status, text, json));
        var img = extractImageFromEdit(json, text);
        if (!img) throw new Error("The model returned no image.");
        result.dataUrl = img.dataUrl;
        result.imageUrl = img.url;
        result.busy = false;
        result.error = "";
        addLog("Generated", shot.label + " via Pollinations " + GENERATE_MODEL + " (seed " + seed + ").");
        setNotice("Generated " + shot.label + ". Rate it, then accept or reject. About " + KLEIN_COST + " pollen used for this run.", false);
        return result;
      });
    }).catch(function (err) {
      result.busy = false;
      result.error = (err && err.name === "AbortError") ? "Timed out." : ((err && err.message) || "Generation failed.");
      addLog("Generate failed", shot.label + " — " + result.error);
      lg("error", "generate", shot.label + " failed after " + (Date.now() - t0) + " ms: " + result.error);
      setNotice(result.error, true);
      showToast(result.error);
      return result;
    }).then(function (r) {
      clearTimeout(timer);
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
    var havePendingFor = {};
    state.results.forEach(function (r) {
      if (r.status === "pending" && r.dataUrl && !r.error) havePendingFor[r.shotId] = true;
    });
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
    if (state.busy || state.runningAll) return;
    var provider = providerById(state.providerId);
    if (!provider || !provider.live) {
      setNotice("That provider is manual. Copy the prompt, run it elsewhere, then upload the result.", true);
      return;
    }
    state.busy = true;
    els.generateBtn.disabled = true;
    generateOne(state.genShotId).then(function () {
      state.busy = false;
      els.generateBtn.disabled = false;
      render();
    });
  }

  function runAllRemaining() {
    if (state.busy || state.runningAll) return;
    if (!requireKey()) return;
    var queue = remainingShotsToRun();
    if (!queue.length) {
      showToast("Nothing left to run. Accept or reject the results you have, or the goal is already full.");
      return;
    }
    state.runningAll = true;
    state.busy = true;
    els.runAllBtn.disabled = true;
    els.generateBtn.disabled = true;
    setNotice("Running " + queue.length + " remaining shot(s) one at a time…", false);

    var i = 0;
    function step() {
      if (i >= queue.length) {
        state.runningAll = false;
        state.busy = false;
        els.runAllBtn.disabled = false;
        els.generateBtn.disabled = false;
        setNotice("Finished running remaining shots. Review, then accept or reject.", false);
        render();
        return;
      }
      var shotId = queue[i];
      i += 1;
      state.genShotId = shotId;
      generateOne(shotId).then(step);
    }
    render();
    step();
  }

  function addManualUpload(file) {
    if (!file || !file.type || file.type.indexOf("image/") !== 0) {
      showToast("Please choose an image file.");
      return;
    }
    var shot = shotById(state.genShotId) || SHOTS[0];
    var url = URL.createObjectURL(file);
    var reader = new FileReader();
    reader.onload = function () {
      addResult({
        shotId: shot.id,
        providerId: state.providerId,
        dataUrl: String(reader.result),
        imageUrl: url,
        source: "manual",
        caption: defaultCaption(shot)
      });
      addLog("Manual upload", shot.label + " from " + (providerById(state.providerId) || {}).label + ".");
      showToast("Result added. Rate it, then accept or reject.");
      render();
    };
    reader.readAsDataURL(file);
  }

  function setResultStatus(id, status, reason) {
    var result = state.results.filter(function (r) { return r.id === id; })[0];
    if (!result) return;
    if (status === "accepted" && acceptedResults().length >= GOAL && result.status !== "accepted") {
      showToast("The five-image goal is already full. Move one accepted result back to review if you want to swap it.");
      return;
    }
    if (status === "accepted" && !result.dataUrl && !result.imageUrl) {
      showToast("This slot has no image to accept.");
      return;
    }
    var shot = shotById(result.shotId);
    var label = shot ? shot.label : "Unknown shot";
    result.status = status;
    if (status === "rejected") {
      result.flagReason = reason || result.flagReason || "No reason given";
      result.flagOpen = false;
    }
    if (status === "accepted") result.flagOpen = false;
    var detail = label;
    if (status === "rejected") detail += " — " + (result.flagReason || "no reason");
    if (status === "accepted" && result.rating) detail += " — " + result.rating + " stars";
    addLog(status === "accepted" ? "Accepted" : status === "rejected" ? "Rejected" : "Reopened", detail);
    var next = nextNeededShot();
    if (next) state.genShotId = next.id;
    render();
    persistState();
  }

  function addLog(action, detail) {
    state.log.unshift({ id: nextId("log"), at: new Date(), action: action, detail: detail });
  }

  function shotOptions(selected, includeBlank) {
    var html = includeBlank ? '<option value="">Untagged</option>' : "";
    SHOTS.forEach(function (s) {
      html += '<option value="' + s.id + '"' + (s.id === selected ? " selected" : "") + ">" +
        escapeHtml(s.label) + " · " + escapeHtml(s.framing) + "</option>";
    });
    return html;
  }

  function renderStageNavHints() {
    var ready = canEnterAnalyze();
    els.toAnalyze.disabled = !ready;
    if (!state.consent && state.photos.length === 0) els.stage1Hint.textContent = "Check consent and add at least one photo to continue.";
    else if (!state.consent) els.stage1Hint.textContent = "Confirm consent before continuing.";
    else if (state.photos.length === 0) els.stage1Hint.textContent = "Add at least one photo to continue.";
    else els.stage1Hint.textContent = "Ready for analysis.";
  }

  function renderPhotos() {
    var n = state.photos.length;
    els.photoCount.textContent = n === 0 ? "No photos yet." : (n + (n === 1 ? " photo" : " photos") + " in this browser tab.");
    els.clearPhotos.hidden = n === 0;
    els.photoGrid.innerHTML = state.photos.map(function (p) {
      var shot = shotById(p.shotId);
      return '<li class="photo-card"><div class="thumb"><img alt="" src="' + p.url + '">' +
        (shot ? '<span class="cap">' + escapeHtml(shot.label) + "</span>" : "") +
        "</div><div class=\"meta\"><div class=\"name\" title=\"" + escapeHtml(p.name) + '">' + escapeHtml(p.name) +
        "</div><button type=\"button\" class=\"btn btn-ghost\" data-remove=\"" + p.id + '">Remove</button></div></li>';
    }).join("");
  }

  function renderTags() {
    if (!state.photos.length) els.tagList.innerHTML = '<li class="muted">No photos to tag.</li>';
    else {
      els.tagList.innerHTML = state.photos.map(function (p) {
        return '<li class="tag-card"><div class="thumb"><img alt="" src="' + p.url + '"></div><div class="body">' +
          '<div class="file-name">' + escapeHtml(p.name) + "</div>" +
          "<label>Angle / framing<select data-tag=\"" + p.id + "\">" + shotOptions(p.shotId, true) + "</select></label>" +
          (p.caption ? '<p class="muted small">' + escapeHtml(p.caption) + "</p>" : "") +
          "</div></li>";
      }).join("");
    }
    if (state.analyzeError) {
      els.analyzeNote.hidden = false;
      els.analyzeNote.className = "banner warn";
      if (!els.analyzeNote.textContent) els.analyzeNote.textContent = state.analyzeError;
    } else if (state.analyzed) {
      els.analyzeNote.hidden = false;
    }
  }

  function renderCoverage() {
    var covered = coveredShotIds();
    var next = nextNeededShot();
    var remaining = Math.max(0, GOAL - acceptedResults().length);
    if (next) els.nextShot.textContent = "Next needed shot: " + next.label + " (" + next.framing + "). " + remaining + " accepted view(s) still needed.";
    else els.nextShot.textContent = "Every seed shot is covered. You can still generate extra views toward the five-image goal.";
    els.shotList.innerHTML = SHOTS.map(function (s) {
      var isCovered = !!covered[s.id];
      var isNext = next && next.id === s.id;
      var pill = isCovered ? '<span class="pill ok">Covered</span>' : (isNext ? '<span class="pill wait">Next</span>' : '<span class="pill">Needed</span>');
      return '<li class="' + ((isCovered ? "is-covered " : "") + (isNext ? "is-next" : "")).trim() + '"><span>' +
        escapeHtml(s.label) + ' <span class="muted small">· ' + escapeHtml(s.framing) + "</span></span>" + pill + "</li>";
    }).join("");
    if (state.identity) {
      els.identityBox.hidden = false;
      els.identityText.textContent = state.identity;
    }
    if (els.triggerWord && document.activeElement !== els.triggerWord) els.triggerWord.value = state.trigger;
    if (els.classWord && document.activeElement !== els.classWord) els.classWord.value = state.classWord;
  }

  function renderGoal() {
    var accepted = acceptedResults();
    var count = accepted.length;
    els.goalCount.textContent = count + " of " + GOAL + " accepted";
    els.goalFill.style.width = Math.round((count / GOAL) * 100) + "%";
    var slots = "";
    for (var i = 0; i < GOAL; i++) {
      if (i < count) {
        var shot = shotById(accepted[i].shotId);
        var src = accepted[i].dataUrl || accepted[i].imageUrl;
        slots += '<li class="filled" title="' + escapeHtml(shot ? shot.label : "") + '">' +
          (src ? '<img alt="" src="' + src + '">' : String(i + 1)) + "</li>";
      } else slots += "<li>" + (i + 1) + "</li>";
    }
    els.goalSlots.innerHTML = slots;
    els.doneBanner.hidden = count < GOAL;
  }

  function renderGenerate() {
    var next = nextNeededShot();
    if (!shotById(state.genShotId)) state.genShotId = next ? next.id : SHOTS[0].id;
    els.genShot.innerHTML = shotOptions(state.genShotId, false);
    els.genShot.value = state.genShotId;
    if (next) els.genNextHint.textContent = "Suggested next: " + next.label + ". Face-lock uses the original uploads, never earlier outputs. Max " + MAX_REFS + " refs.";
    else els.genNextHint.textContent = "Seed set is covered. Extra accepted views still count toward the five-image goal.";
    els.providerRow.innerHTML = PROVIDERS.map(function (p) {
      var selected = p.id === state.providerId;
      var cost = p.cost ? '<span class="cost">' + escapeHtml(p.cost) + "</span>" : '<span class="cost">' + escapeHtml(p.detail || "") + "</span>";
      return '<button type="button" class="provider' + (selected ? " is-selected" : "") +
        '" data-provider="' + p.id + '" role="radio" aria-checked="' + (selected ? "true" : "false") + '">' +
        '<span class="name">' + escapeHtml(p.label) + "</span>" + cost + "</button>";
    }).join("");
    var live = !!(providerById(state.providerId) && providerById(state.providerId).live);
    els.manualBox.hidden = live;
    els.generateBtn.hidden = !live;
    els.runAllBtn.hidden = !live;
    if (live) {
      els.costEstimate.textContent = "Estimated cost: " + KLEIN_COST.toFixed(3) + " pollen per Klein image (quest-payable). Run all remaining will do one shot at a time and bill each separately.";
    } else {
      els.costEstimate.textContent = "Manual mode uses your consumer-app quota, not Pollinations pollen.";
      els.manualPrompt.value = buildManualPrompt(shotById(state.genShotId));
    }
    els.generateBtn.disabled = state.busy || state.runningAll;
    els.runAllBtn.disabled = state.busy || state.runningAll;
  }

  function renderResults() {
    els.resultsEmpty.hidden = state.results.length > 0;
    els.results.innerHTML = state.results.map(function (r) {
      var shot = shotById(r.shotId);
      var provider = providerById(r.providerId);
      var status = r.status === "accepted" ? '<div class="status accepted">Accepted</div>' :
        r.status === "rejected" ? '<div class="status rejected">Rejected</div>' : "";
      var stars = "";
      for (var s = 1; s <= 5; s++) {
        stars += '<button type="button" class="star' + (r.rating >= s ? " is-on" : "") +
          '" data-rate="' + r.id + '" data-stars="' + s + '" aria-label="' + s + " star" + (s > 1 ? "s" : "") + '">★</button>';
      }
      var flag = "";
      if (r.flagOpen) {
        var opts = REJECT_REASONS.map(function (reason) {
          return '<option value="' + escapeHtml(reason) + '"' + (r.flagReason === reason ? " selected" : "") + ">" + escapeHtml(reason) + "</option>";
        }).join("");
        flag = '<div class="flag-box"><label class="small">Reason<select data-reason="' + r.id + '"><option value="">Choose a reason</option>' +
          opts + "</select></label>" +
          '<button type="button" class="btn btn-danger" data-confirm-reject="' + r.id + '">Confirm reject</button>' +
          '<button type="button" class="btn btn-ghost" data-cancel-flag="' + r.id + '">Cancel</button></div>';
      }
      var actions = "";
      if (r.status === "pending") {
        actions = '<button type="button" class="btn btn-ok" data-accept="' + r.id + '">Accept</button>' +
          '<button type="button" class="btn btn-danger" data-flag="' + r.id + '">Flag / reject</button>' +
          (provider && provider.live ? '<button type="button" class="btn btn-ghost" data-regen="' + r.id + '">Regenerate</button>' : "");
      } else {
        actions = '<button type="button" class="btn btn-ghost" data-reopen="' + r.id + '">Move back to review</button>';
        if (provider && provider.live) actions += '<button type="button" class="btn btn-ghost" data-regen="' + r.id + '">Regenerate</button>';
      }
      var reasonLine = r.status === "rejected" && r.flagReason ? '<p class="muted small">Reason: ' + escapeHtml(r.flagReason) + "</p>" : "";
      var errLine = r.error ? '<p class="muted small warn-text">' + escapeHtml(r.error) + "</p>" : "";
      var src = r.dataUrl || r.imageUrl;
      var ph = src
        ? '<div class="ph is-image"><img alt="" src="' + src + '"><span class="ph-label">' + escapeHtml(shot ? shot.label : "Shot") + "</span></div>"
        : '<div class="ph"><strong>' + escapeHtml(shot ? shot.label : "Shot") + "</strong><span>" +
          (r.busy ? "Generating…" : escapeHtml(provider ? provider.label : "")) + "</span></div>";
      return '<li class="result-card' + (r.busy ? " is-busy" : "") + '" data-result="' + r.id + '">' + ph +
        '<div class="body">' + status + errLine +
        '<p class="small muted">Rate this result' + (r.seed ? " · seed " + r.seed : "") + "</p>" +
        '<div class="stars" role="group" aria-label="Rating">' + stars + "</div>" +
        reasonLine + flag +
        '<div class="result-actions">' + actions + "</div></div></li>";
    }).join("");
  }

  function renderLog() {
    if (!state.log.length) {
      els.logList.innerHTML = '<li class="muted">No decisions yet.</li>';
      return;
    }
    els.logList.innerHTML = state.log.map(function (entry) {
      return '<li><span class="when">' + formatTime(entry.at) + "</span><strong>" +
        escapeHtml(entry.action) + "</strong> — " + escapeHtml(entry.detail) + "</li>";
    }).join("");
  }

  function render() {
    if (els.consent) els.consent.checked = state.consent;
    renderStageNavHints();
    renderPhotos();
    renderTags();
    renderCoverage();
    renderGoal();
    renderGenerate();
    renderResults();
    renderLog();
  }

  function resetAll() {
    if (state.busy || state.runningAll) {
      showToast("Wait for the current run to finish first.");
      return;
    }
    state.photos.forEach(function (p) { if (p.url) URL.revokeObjectURL(p.url); });
    state.results.forEach(function (r) {
      if (r.imageUrl && r.imageUrl.indexOf("blob:") === 0) URL.revokeObjectURL(r.imageUrl);
    });
    state = blankState();
    setNotice("");
    if (window.CRSUtil) {
      CRSUtil.setLog([]);
      CRSUtil.clearBundle();
    }
    setSaveStatus("");
    setStage(1);
    showToast("Prototype reset. Photos were cleared from this tab. Your Pollen connection was kept.");
    lg("info", "save", "Prototype reset; IndexedDB cleared. The Pollen key was kept in this tab.");
  }

  function captionFor(photoOrResult, shot, isOriginal) {
    var trigger = (els.triggerWord && els.triggerWord.value.trim()) || state.trigger || "crswxyz";
    var cls = (els.classWord && els.classWord.value.trim()) || state.classWord || "person";
    var varying = (photoOrResult && photoOrResult.caption) || (shot ? shot.label.toLowerCase() + ", neutral background" : "neutral background");
    varying = String(varying).replace(new RegExp("^" + trigger + "\\s+", "i"), "");
    if (varying.toLowerCase().indexOf(cls.toLowerCase()) !== 0) varying = cls + ", " + varying;
    return trigger + " " + varying;
  }

  function extFromName(name, fallback) {
    var m = String(name || "").match(/\.(png|jpe?g|webp|gif|webp)$/i);
    if (m) return m[1].toLowerCase() === "jpeg" ? "jpg" : m[1].toLowerCase();
    return fallback || "png";
  }

  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl).split(",");
    var header = parts[0] || "";
    var data = parts[1] || "";
    var mime = (header.match(/data:([^;]+)/) || [])[1] || "image/png";
    var bin = atob(data);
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
      trigger: (els.triggerWord && els.triggerWord.value.trim()) || state.trigger,
      classWord: (els.classWord && els.classWord.value.trim()) || state.classWord,
      identity: state.identity,
      analyzeModel: ANALYZE_MODEL,
      generateModel: GENERATE_MODEL,
      photos: state.photos.map(function (p) {
        return { name: p.name, shotId: p.shotId, caption: captionFor(p, shotById(p.shotId), true) };
      }),
      results: state.results.map(function (r) {
        return {
          id: r.id, shotId: r.shotId, providerId: r.providerId, status: r.status,
          rating: r.rating, flagReason: r.flagReason, seed: r.seed, source: r.source,
          caption: captionFor(r, shotById(r.shotId), false)
        };
      }),
      actions: state.log.map(function (e) {
        return { at: e.at.toISOString(), action: e.action, detail: e.detail };
      })
    };
  }

  function loadJsZip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = JSZIP_SRC;
      s.onload = function () { window.JSZip ? resolve(window.JSZip) : reject(new Error("JSZip failed to load")); };
      s.onerror = function () { reject(new Error("Could not load JSZip from the CDN.")); };
      document.head.appendChild(s);
    });
  }

  function downloadBlob(blob, name) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  function exportZip() {
    var accepted = acceptedResults();
    loadJsZip().then(function (JSZip) {
      var zip = new JSZip();
      var jobs = [];
      state.photos.forEach(function (p, i) {
        var shot = shotById(p.shotId);
        var base = "originals/" + String(i + 1).padStart(2, "0") + "_" + slug(shot ? shot.id : p.name);
        var ext = extFromName(p.name, "png");
        if (p.file) jobs.push(p.file.arrayBuffer().then(function (buf) { zip.file(base + "." + ext, buf); }));
        else if (p.url) jobs.push(fetch(p.url).then(function (r) { return r.arrayBuffer(); }).then(function (buf) { zip.file(base + "." + ext, buf); }));
        zip.file(base + ".txt", captionFor(p, shot, true) + "\n");
      });
      accepted.forEach(function (r, i) {
        var shot = shotById(r.shotId);
        var base = "accepted/" + String(i + 1).padStart(2, "0") + "_" + slug(shot ? shot.id : r.id);
        if (r.dataUrl && r.dataUrl.indexOf("data:") === 0) {
          zip.file(base + ".png", dataUrlToBlob(r.dataUrl));
        } else if (r.imageUrl) {
          jobs.push(fetch(r.imageUrl).then(function (res) { return res.arrayBuffer(); }).then(function (buf) { zip.file(base + ".png", buf); }));
        }
        zip.file(base + ".txt", captionFor(r, shot, false) + "\n");
      });
      zip.file("log.json", JSON.stringify(logPayload(), null, 2));
      zip.file("README.txt", "Character Reference Studio export\nTrigger: " + state.trigger + "\nClass: " + state.classWord + "\nAccepted: " + accepted.length + "\nOriginals: " + state.photos.length + "\n");
      return Promise.all(jobs).then(function () { return zip.generateAsync({ type: "blob" }); });
    }).then(function (blob) {
      downloadBlob(blob, "character-reference-studio-export.zip");
      addLog("Exported", acceptedResults().length + " accepted view(s) and " + state.photos.length + " original(s).");
      showToast("Export downloaded.");
      renderLog();
    }).catch(function (err) {
      showToast((err && err.message) || "Export failed. Try again, or use a browser that can download files.");
    });
  }

  function regenerate(id) {
    var result = state.results.filter(function (r) { return r.id === id; })[0];
    var shotId = result ? result.shotId : state.genShotId;
    if (state.busy || state.runningAll) {
      showToast("Wait for the current run to finish first.");
      return;
    }
    state.busy = true;
    generateOne(shotId).then(function () {
      state.busy = false;
      render();
    });
  }

  // Events
  if (els.consent) els.consent.addEventListener("change", function () {
    state.consent = els.consent.checked;
    render();
    persistState();
  });
  if (els.triggerWord) els.triggerWord.addEventListener("input", function () { state.trigger = els.triggerWord.value.trim() || "crswxyz"; });
  if (els.classWord) els.classWord.addEventListener("input", function () { state.classWord = els.classWord.value.trim() || "person"; });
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
  if (els.toAnalyze) els.toAnalyze.addEventListener("click", function () { setStage(2); });
  if (els.toNormalize) els.toNormalize.addEventListener("click", function () {
    var next = nextNeededShot();
    if (next) state.genShotId = next.id;
    setStage(3);
  });
  if (els.analyzeBtn) els.analyzeBtn.addEventListener("click", analyzePhotos);
  if (els.generateBtn) els.generateBtn.addEventListener("click", runGenerate);
  if (els.runAllBtn) els.runAllBtn.addEventListener("click", runAllRemaining);
  if (els.resetBtn) els.resetBtn.addEventListener("click", resetAll);
  if (els.exportBtn) els.exportBtn.addEventListener("click", exportZip);
  if (els.exportBtnAlways) els.exportBtnAlways.addEventListener("click", exportZip);
  if (els.genShot) els.genShot.addEventListener("change", function () {
    state.genShotId = els.genShot.value;
    if (!els.manualBox.hidden) els.manualPrompt.value = buildManualPrompt(shotById(state.genShotId));
  });
  if (els.copyPromptBtn) els.copyPromptBtn.addEventListener("click", function () {
    var text = els.manualPrompt.value;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { showToast("Prompt copied."); }).catch(function () { els.manualPrompt.select(); showToast("Copy the prompt from the box."); });
    } else { els.manualPrompt.select(); showToast("Copy the prompt from the box."); }
  });
  if (els.manualUpload) els.manualUpload.addEventListener("change", function () {
    addManualUpload(els.manualUpload.files && els.manualUpload.files[0]);
    els.manualUpload.value = "";
  });
  if (els.fbConnect) els.fbConnect.addEventListener("click", startFragmentConnect);
  if (els.fbDisconnect) els.fbDisconnect.addEventListener("click", function () { setFallbackKey(null); showToast("Disconnected."); });
  if (els.pasteKeyBtn) els.pasteKeyBtn.addEventListener("click", function () {
    els.keyForm.hidden = !els.keyForm.hidden;
    if (!els.keyForm.hidden) els.keyInput.focus();
  });
  if (els.keyCancel) els.keyCancel.addEventListener("click", function () { els.keyForm.hidden = true; els.keyErr.hidden = true; });
  if (els.keyForm) els.keyForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var k = (els.keyInput.value || "").trim();
    if (!/^sk_[A-Za-z0-9_\-]+$/.test(k)) {
      els.keyErr.hidden = false;
      els.keyErr.textContent = "That does not look like a Pollinations secret key (it should start with sk_).";
      return;
    }
    setFallbackKey(k);
    els.keyInput.value = "";
    els.keyForm.hidden = true;
    els.keyErr.hidden = true;
    showToast("Key stored in this tab only.");
  });

  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-goto]");
    if (btn && btn.closest(".stages, .panel-foot")) { setStage(Number(btn.getAttribute("data-goto"))); return; }
    var remove = e.target.closest("[data-remove]");
    if (remove) { removePhoto(remove.getAttribute("data-remove")); return; }
    var provider = e.target.closest("[data-provider]");
    if (provider) {
      state.providerId = provider.getAttribute("data-provider");
      renderGenerate();
      return;
    }
    var star = e.target.closest("[data-rate]");
    if (star) {
      var id = star.getAttribute("data-rate");
      var starsN = Number(star.getAttribute("data-stars"));
      state.results.forEach(function (r) { if (r.id === id) r.rating = starsN; });
      renderResults();
      return;
    }
    var accept = e.target.closest("[data-accept]");
    if (accept) { setResultStatus(accept.getAttribute("data-accept"), "accepted"); return; }
    var flag = e.target.closest("[data-flag]");
    if (flag) {
      state.results.forEach(function (r) { if (r.id === flag.getAttribute("data-flag")) r.flagOpen = true; });
      renderResults();
      return;
    }
    var cancel = e.target.closest("[data-cancel-flag]");
    if (cancel) {
      state.results.forEach(function (r) { if (r.id === cancel.getAttribute("data-cancel-flag")) r.flagOpen = false; });
      renderResults();
      return;
    }
    var confirm = e.target.closest("[data-confirm-reject]");
    if (confirm) {
      var rid = confirm.getAttribute("data-confirm-reject");
      var result = state.results.filter(function (r) { return r.id === rid; })[0];
      setResultStatus(rid, "rejected", result && result.flagReason);
      return;
    }
    var reopen = e.target.closest("[data-reopen]");
    if (reopen) { setResultStatus(reopen.getAttribute("data-reopen"), "pending"); return; }
    var regen = e.target.closest("[data-regen]");
    if (regen) regenerate(regen.getAttribute("data-regen"));
  });

  document.addEventListener("change", function (e) {
    var tag = e.target.closest("[data-tag]");
    if (tag) {
      var id = tag.getAttribute("data-tag");
      state.photos.forEach(function (p) { if (p.id === id) p.shotId = tag.value; });
      var next = nextNeededShot();
      if (next) state.genShotId = next.id;
      renderCoverage();
      renderGenerate();
      renderPhotos();
      return;
    }
    var reason = e.target.closest("[data-reason]");
    if (reason) {
      var rid = reason.getAttribute("data-reason");
      state.results.forEach(function (r) { if (r.id === rid) r.flagReason = reason.value; });
    }
  });

  window.CRS = {
    version: VERSION,
    analyzeModel: ANALYZE_MODEL,
    generateModel: GENERATE_MODEL,
    shots: SHOTS,
    parseModelJson: parseModelJson,
    normalizeShotId: normalizeShotId,
    buildAnalyzeBody: buildAnalyzeBody,
    buildGeneratePrompt: buildGeneratePrompt,
    buildManualPrompt: buildManualPrompt,
    currentKey: currentKey,
    setKey: setFallbackKey,
    getState: function () {
      return {
        version: VERSION,
        stage: state.stage,
        photos: state.photos.length,
        analyzed: state.analyzed,
        accepted: acceptedResults().length,
        results: state.results.length,
        providerId: state.providerId,
        genShotId: state.genShotId,
        identity: state.identity,
        connected: !!currentKey(),
        busy: !!(state.busy || state.runningAll)
      };
    },
    addTestPhoto: function (dataUrl, name) {
      return fetch(dataUrl).then(function (r) { return r.blob(); }).then(function (blob) {
        var file = new File([blob], name || "test.png", { type: blob.type || "image/png" });
        return addFiles([file]);
      });
    }
  };

  function restoreFromIdb() {
    if (!window.CRSUtil) return Promise.resolve();
    restoring = true;
    return CRSUtil.loadBundle().then(function (bundle) {
      var meta = bundle && bundle.meta;
      var files = (bundle && bundle.files) || {};
      if (!meta) { restoring = false; return; }
      state.consent = !!meta.consent;
      state.analyzed = !!meta.analyzed;
      state.analyzeError = meta.analyzeError || "";
      state.identity = meta.identity || "";
      state.trigger = meta.trigger || state.trigger;
      state.classWord = meta.classWord || state.classWord;
      state.providerId = meta.providerId || state.providerId;
      state.genShotId = meta.genShotId || state.genShotId;
      if (Array.isArray(meta.utilLog) && window.CRSUtil) CRSUtil.setLog(meta.utilLog);
      if (Array.isArray(meta.appLog)) {
        state.log = meta.appLog.map(function (e) {
          return { id: e.id || nextId("log"), at: e.at ? new Date(e.at) : new Date(), action: e.action, detail: e.detail };
        });
      }
      (meta.photos || []).forEach(function (rec) {
        var work = files["photo-" + rec.id];
        var orig = files["orig-" + rec.id];
        var blob = work || orig;
        if (!blob) return;
        var file = blob instanceof File ? blob : new File([blob], rec.name || "photo.jpg", { type: blob.type || "image/jpeg" });
        state.photos.push({
          id: rec.id,
          name: rec.name || file.name,
          url: URL.createObjectURL(file),
          file: file,
          originalFile: orig ? (orig instanceof File ? orig : new File([orig], rec.name || "original.jpg", { type: orig.type || "image/jpeg" })) : file,
          shotId: rec.shotId || "",
          caption: rec.caption || "",
          size: rec.size || file.size,
          workSize: rec.workSize || file.size,
          width: rec.width,
          height: rec.height
        });
      });
      (meta.results || []).forEach(function (rec) {
        var blob = files["result-" + rec.id];
        var dataUrl = rec.dataUrl || "";
        var imageUrl = rec.imageUrl || "";
        if (blob) imageUrl = URL.createObjectURL(blob);
        rec.createdAt = rec.createdAt ? new Date(rec.createdAt) : new Date();
        rec.dataUrl = dataUrl;
        rec.imageUrl = imageUrl;
        rec.busy = false;
        state.results.push(rec);
      });
      var stage = meta.stage || 1;
      restoring = false;
      lg("info", "save", "Restored " + state.photos.length + " photo(s) and " + state.results.length + " result(s) from IndexedDB.");
      setStage(stage);
      setSaveStatus("Restored from this browser");
    }).catch(function (err) {
      restoring = false;
      lg("error", "save", "Restore failed: " + (err && err.message || err));
    });
  }

  if (els.copyLogBtn) els.copyLogBtn.addEventListener("click", function () {
    var text = window.CRSUtil ? CRSUtil.logText() : "";
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { showToast("Log copied."); }).catch(function () { showToast("Could not copy the log."); });
    } else showToast("Copy is not available in this browser.");
  });
  if (els.downloadLogBtn) els.downloadLogBtn.addEventListener("click", function () {
    var text = window.CRSUtil ? CRSUtil.logText() : "";
    downloadBlob(new Blob([text], { type: "text/plain" }), "crs-log.txt");
  });
  if (window.CRSUtil) CRSUtil.onLog(function () { renderLiveLog(); });

  initAuth();
  restoreFromIdb().then(function () {
    if (!state.photos.length) setStage(1);
    renderLiveLog();
    lg("info", "boot", "Character Reference Studio " + VERSION + " ready.");
  });
})();

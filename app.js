/* Character Reference Studio v3.0.0
   Sequential review, per-image analysis, select-5, full-quality refs to Flux.
   Never logs secret keys. */
(function () {
  "use strict";

  var VERSION = "3.0.0";
  var MAX_REFS = 5;
  var GOAL = 5;
  var KLEIN_COST = 0.005;
  var GEN_URL = "https://gen.pollinations.ai";
  var ENTER_URL = "https://enter.pollinations.ai";
  var ANALYZE_PATH = "/v1/chat/completions";
  var EDIT_PATH = "/v1/images/edits";
  var ANALYZE_MODEL = "openai/gpt-5.4-nano";
  var GENERATE_MODEL = "black-forest-labs/flux.2-klein-4b";
  var KEY_STORE = "crs.pollinations.sk";
  var STATE_STORE = "crs.pollinations.state";
  var CONNECT_BUDGET = 0.25;
  var CONNECT_EXPIRY_DAYS = 7;
  var CONNECT_MODELS = "openai/gpt-5.4-nano,black-forest-labs/flux.2-klein-4b,flux,kontext";
  var ANALYZE_PREVIEW_BYTES = 4 * 1024 * 1024;
  var ANALYZE_PREVIEW_DIM = 2048;
  var ANGLE_CHIPS = ["front", "3/4", "profile", "back", "other"];
  var FRAMING_CHIPS = ["close-up", "waist-up", "full body", "other"];
  var BG_PROMPT = {
    "grey-seamless": "plain light grey studio seamless background, even soft lighting"
  };
  var CLOTHING_PROMPT = {
    "jeans-white-tee": "wearing blue jeans and a plain white t-shirt"
  };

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
      "review-rotate-left", "review-rotate-right", "review-reset-crop",
      "size-frame", "size-frame-type", "size-frame-dims", "size-frame-bytes", "size-frame-limits", "size-frame-status",
      "overlimit-box", "overlimit-actions", "keep-full-btn", "shrink-for-api-btn",
      "review-name", "angle-chips", "framing-chips", "review-notes", "review-hint",
      "review-back", "review-exclude", "review-save", "review-next",
      "analyze-title", "analyze-preview", "analyze-file-meta", "analyze-btn", "analyze-note", "analyze-cost",
      "analyze-result", "analyze-shot", "analyze-caption", "identity-line", "analyze-edit", "analyze-approve",
      "select-hint", "select-grid", "confirm-select",
      "norm-background", "norm-clothing",
      "goal-fill", "goal-count", "goal-slots", "gen-shot", "gen-next-hint", "provider-row",
      "cost-estimate", "manual-box", "manual-prompt", "copy-prompt-btn", "manual-upload",
      "generate-btn", "run-all-btn", "gen-notice", "results-empty", "results",
      "log-list", "done-banner", "export-btn", "export-btn-always", "reset-btn",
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
      results: [],
      log: [],
      liveLog: []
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

  function setStage(n) {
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
    [1, 2, 3, 4, 5].forEach(function (i) {
      var panel = document.getElementById("stage-" + i);
      if (panel) panel.hidden = i !== n;
      var btn = document.getElementById("nav-" + i);
      if (btn) {
        btn.classList.toggle("is-active", i === n);
        var enable = i === 1 || (i === 2 && canEnterReview()) || (i === 3 && canEnterAnalyze()) || (i === 4 && (canEnterSelect() || approvedPhotos().length > MAX_REFS)) || (i === 5 && canEnterNormalize());
        btn.disabled = !enable && i !== n;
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
                lg("info", "intake", photo.origName + " cloned (" + photo.typeLabel + ", " + dims.width + "x" + dims.height + ", " + CRSUtil.formatMb(file.size) + " MB). Original bytes kept; thumbnail is UI preview only.");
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
      canvas.width = rot.width;
      canvas.height = rot.height;
      var ctx = canvas.getContext("2d");
      ctx.save();
      var r = ((rotation % 360) + 360) % 360;
      if (r === 90) { ctx.translate(sh, 0); ctx.rotate(Math.PI / 2); }
      else if (r === 180) { ctx.translate(sw, sh); ctx.rotate(Math.PI); }
      else if (r === 270) { ctx.translate(0, sw); ctx.rotate(-Math.PI / 2); }
      ctx.drawImage(bmp._img || bmp, 0, 0, sw, sh);
      ctx.restore();
      if (bmp.close) bmp.close();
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
    els.sizeFrameBytes.textContent = "File: " + (exact ? CRSUtil.formatMb(photo.origSize) + " MB (original)" : "~" + CRSUtil.formatMb(bytes) + " MB estimated; exact size is measured on Save");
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
    if (/front|close/.test(v) && /close|face|head/.test(v)) return "front-close";
    if (/three|3\/4|three-quarter|quarter/.test(v)) return "three-quarter";
    if (/profile|side/.test(v)) return "profile";
    if (/full/.test(v)) return "full-body";
    if (/back|behind/.test(v)) return "back";
    return "";
  }

  function shotFromTags(photo) {
    var a = (photo.angle || "").toLowerCase();
    var f = (photo.framing || "").toLowerCase();
    if (f === "full body") return "full-body";
    if (a === "profile") return "profile";
    if (a === "back") return "back";
    if (a === "3/4") return "three-quarter";
    if (f === "close-up") return "front-close";
    if (f === "waist-up" && a === "front") return "three-quarter";
    return normalizeShotId(a + " " + f) || "front-close";
  }

  function analyzePrompt() {
    return [
      "You analyze one reference photograph of a person for a character sheet.",
      "Return ONLY JSON with keys: shotId (one of front-close, three-quarter, profile, full-body, back),",
      "angle, framing, qualityNotes, tags (array of short strings), identity (short description), classWord (usually person).",
      "Be concise. Do not mention policy or that you are a language model."
    ].join(" ");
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
        CRSUtil.formatMb(photo.sendSize || photo.origSize) + " MB (full-quality send file)";
    }
    if (els.analyzeShot) {
      els.analyzeShot.innerHTML = SHOTS.map(function (s) {
        var sel = (photo.analysis && photo.analysis.shotId) || shotFromTags(photo);
        return "<option value=\"" + s.id + "\"" + (s.id === sel ? " selected" : "") + ">" + escapeHtml(s.label) + "</option>";
      }).join("");
    }
    if (els.analyzeCaption) {
      els.analyzeCaption.value = (photo.analysis && photo.analysis.caption) || [photo.angle, photo.framing, photo.notes].filter(Boolean).join(" · ");
    }
    if (els.analyzeResult) els.analyzeResult.hidden = !(photo.analysis && (photo.analysis.caption || photo.analysis.shotId));
    if (els.analyzeApprove) els.analyzeApprove.disabled = false;
    setNotice(els.analyzeNote, "", false);
    if (els.identityLine) {
      if (state.identity) { els.identityLine.hidden = false; els.identityLine.textContent = "Identity: " + state.identity; }
      else els.identityLine.hidden = true;
    }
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

    var usePreview = file.size > ANALYZE_PREVIEW_BYTES || Math.max(photo.sendWidth || photo.width || 0, photo.sendHeight || photo.height || 0) > ANALYZE_PREVIEW_DIM;
    var ready = usePreview
      ? CRSUtil.makeThumb(file, { maxDim: ANALYZE_PREVIEW_DIM }).then(function (t) {
          lg("info", "analyze", "analysis preview only — sending a " + t.width + "x" + t.height + " / " + t.blob.size + " byte JPEG preview to " + ANALYZE_MODEL + " for " + photo.origName + ". The Flux send file is unchanged (" + file.type + ", " + file.size + " bytes).");
          return new File([t.blob], "analysis-preview-only.jpg", { type: "image/jpeg" });
        })
      : Promise.resolve(file).then(function (f) {
          lg("info", "analyze", "Sending the full " + (f.type || "image") + " (" + f.size + " bytes) to " + ANALYZE_MODEL + " for " + photo.origName + ". Not a downscaled Flux copy.");
          return f;
        });

    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 90000);
    var t0 = Date.now();
    return ready.then(function (imgFile) {
      return fileToDataUrl(imgFile).then(function (dataUrl) {
        var body = {
          model: ANALYZE_MODEL,
          messages: [
            { role: "system", content: analyzePrompt() },
            { role: "user", content: [
              { type: "text", text: "Analyze this single reference photo. Name: " + (photo.name || photo.origName) + ". User tags: angle=" + (photo.angle || "unset") + ", framing=" + (photo.framing || "unset") + ", notes=" + (photo.notes || "none") + "." },
              { type: "image_url", image_url: { url: dataUrl } }
            ] }
          ],
          temperature: 0.2
        };
        return postJson(ANALYZE_PATH, body, currentKey(), ctrl.signal).then(function (res) {
          return res.text().then(function (text) {
            var json = null;
            try { json = JSON.parse(text); } catch (e) { json = null; }
            var ms = Date.now() - t0;
            var excerpt = (text || "").slice(0, 200);
            lg(res.ok ? "info" : "error", "analyze",
              photo.origName + " HTTP " + res.status + " in " + ms + " ms. " + (res.ok ? "OK" : "Excerpt: " + excerpt) + (usageFromHeaders(res.headers) ? " usage=" + usageFromHeaders(res.headers) : ""));
            if (!res.ok) throw new Error(parseApiError(res.status, text, json));
            var content = json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
            var parsed = parseModelJson(content) || {};
            photo.analysis = {
              shotId: normalizeShotId(parsed.shotId) || shotFromTags(photo),
              angle: parsed.angle || photo.angle,
              framing: parsed.framing || photo.framing,
              caption: parsed.qualityNotes || parsed.caption || "",
              tags: parsed.tags || [],
              approved: false,
              rawOk: true
            };
            if (parsed.identity && !state.identity) state.identity = String(parsed.identity);
            if (parsed.classWord) state.classWord = String(parsed.classWord);
            if (parsed.angle && !photo.angle) photo.angle = String(parsed.angle).toLowerCase();
            if (parsed.framing && !photo.framing) photo.framing = String(parsed.framing).toLowerCase();
            if (els.analyzeShot) els.analyzeShot.value = photo.analysis.shotId;
            if (els.analyzeCaption) els.analyzeCaption.value = photo.analysis.caption;
            if (els.analyzeResult) els.analyzeResult.hidden = false;
            setNotice(els.analyzeNote, "Analysis ready. Approve or edit, then continue.", false);
            showToast("Analysis ready for " + photo.name + ".");
            return photo;
          });
        });
      });
    }).catch(function (err) {
      var msg = (err && err.name === "AbortError") ? "Timed out." : ((err && err.message) || "Analysis failed.");
      lg("error", "analyze", photo.origName + " failed: " + msg);
      if (!photo.analysis) {
        photo.analysis = { shotId: shotFromTags(photo), caption: photo.notes || "", tags: [], approved: false, rawOk: false };
        if (els.analyzeShot) els.analyzeShot.value = photo.analysis.shotId;
        if (els.analyzeCaption) els.analyzeCaption.value = photo.analysis.caption;
        if (els.analyzeResult) els.analyzeResult.hidden = false;
      }
      setNotice(els.analyzeNote, msg + " You can still set the tags yourself and Approve.", true);
      showToast(msg);
    }).then(function () {
      clearTimeout(timer);
      els.analyzeBtn.disabled = false;
      els.analyzeBtn.classList.remove("spin");
      render();
      persistState();
    });
  }

  function readAnalyzeForm(photo) {
    if (!photo) return;
    if (!photo.analysis) photo.analysis = { shotId: shotFromTags(photo), caption: "", tags: [], approved: false };
    if (els.analyzeShot) photo.analysis.shotId = els.analyzeShot.value || photo.analysis.shotId;
    if (els.analyzeCaption) photo.analysis.caption = els.analyzeCaption.value.trim();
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
    readAnalyzeForm(photo);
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
    if (shot === "front-close" || photo.framing === "close-up") score += 6;
    if (shot === "full-body" || photo.framing === "full body") score += 6;
    if (shot === "three-quarter" || photo.angle === "3/4") score += 4;
    if (shot === "profile" || photo.angle === "profile") score += 4;
    if (shot === "back" || photo.angle === "back") score += 3;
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
        (suggested ? " · suggested" : "") + "<br>" + escapeHtml((p.sendType || p.origType) + " · " + CRSUtil.formatMb(p.sendSize || p.origSize) + " MB") +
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

  function clothingPhrase() {
    return CLOTHING_PROMPT[state.normClothing] || CLOTHING_PROMPT["jeans-white-tee"];
  }

  function buildGeneratePrompt(shot, identity, classWord) {
    var s = shot || SHOTS[0];
    var who = identity ? "Keep this identity: " + identity + "." : "Keep the same person’s identity, face, hair, skin, and body as in the reference photos.";
    var cls = classWord ? " The subject is a " + classWord + "." : "";
    return [
      "Photograph of the same " + (classWord || "person") + " as in the reference images.",
      "Exact framing: " + s.label + " (" + s.framing + ").",
      "The person is " + clothingPhrase() + ".",
      "Background: " + backgroundPhrase() + ".",
      "Even, soft studio lighting. Photorealistic. No text, no watermark, no logo.",
      who + cls,
      "Use the same standard clothing and background in this shot so the set is comparable. Do not change identity, age, or facial features. Use only the attached original references, not any earlier generation."
    ].join(" ");
  }

  function buildManualPrompt(shot) {
    var s = shot || shotById(state.genShotId) || SHOTS[0];
    return [
      buildGeneratePrompt(s, state.identity, state.classWord),
      "",
      "Instructions:",
      "- Attach the full-quality reference photo(s) only, in their original file types. Do not attach earlier generated outputs or downscaled previews.",
      "- Ask for a single " + s.label + " with " + s.framing.toLowerCase() + " framing.",
      "- Keep the standard clothing (blue jeans and a plain white t-shirt) and the plain light grey studio seamless background.",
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
    var bits = [state.trigger, state.classWord, s.label.toLowerCase(), clothingPhrase(), backgroundPhrase()].filter(Boolean);
    return bits.join(", ");
  }

  function generateOne(shotId, existing) {
    var shot = shotById(shotId) || SHOTS[0];
    var provider = providerById("pollinations");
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
    setNotice(els.genNotice, "Generating " + shot.label + " with " + GENERATE_MODEL + " · about " + KLEIN_COST + " pollen…", false);

    var form = new FormData();
    form.append("model", GENERATE_MODEL);
    form.append("prompt", buildGeneratePrompt(shot, state.identity, state.classWord));
    form.append("size", "768x1024");
    form.append("seed", String(seed));
    form.append("response_format", "b64_json");
    var refBytes = 0;
    lastGenerateRefs = [];
    files.slice(0, MAX_REFS).forEach(function (file, i) {
      var name = file.name || ("ref-" + (i + 1) + "." + ((file.type || "").split("/")[1] || "img"));
      form.append("image", file, name);
      refBytes += file.size || 0;
      lastGenerateRefs.push({ name: name, type: file.type || "", size: file.size || 0 });
      lg("info", "generate", "Sending ref " + (i + 1) + " to Flux: name=" + name + " MIME=" + (file.type || "unknown") + " bytes=" + (file.size || 0) + " (full-quality send, not a preview).");
    });
    lg("info", "generate", "Starting " + shot.label + " with " + GENERATE_MODEL + ", " + Math.min(files.length, MAX_REFS) + " ref(s), " + refBytes + " bytes total. Estimated cost " + KLEIN_COST + " pollen.");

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
          { status: res.status, ms: ms, cost: KLEIN_COST, seed: seed, refBytes: refBytes, refs: lastGenerateRefs });
        if (!res.ok) throw new Error(parseApiError(res.status, text, json));
        var img = extractImageFromEdit(json);
        if (!img) throw new Error("The model returned no image.");
        result.dataUrl = img.dataUrl;
        result.imageUrl = img.url;
        result.busy = false;
        result.error = "";
        if (img.dataUrl) {
          fileMap["result:" + result.id] = dataUrlToBlob(img.dataUrl);
        }
        addLog("Generated", shot.label + " via Pollinations " + GENERATE_MODEL + " (seed " + seed + ").");
        setNotice(els.genNotice, "Generated " + shot.label + ". Rate it, then accept or reject. About " + KLEIN_COST + " pollen used for this run.", false);
        return result;
      });
    }).catch(function (err) {
      result.busy = false;
      result.error = (err && err.name === "AbortError") ? "Timed out." : ((err && err.message) || "Generation failed.");
      addLog("Generate failed", shot.label + " — " + result.error);
      lg("error", "generate", shot.label + " failed after " + (Date.now() - t0) + " ms: " + result.error);
      setNotice(els.genNotice, result.error, true);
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
        "<p class=\"muted small\">" + escapeHtml((p.typeLabel || p.origType) + " · " + (p.width || "?") + "×" + (p.height || "?") + " · " + (window.CRSUtil ? CRSUtil.formatMb(p.origSize) : "?") + " MB") + "</p>" +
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
      els.costEstimate.textContent = "Pollinations Klein: about " + KLEIN_COST + " pollen per image. " + refs.length + " full-quality ref(s), " + (window.CRSUtil ? CRSUtil.formatMb(bytes) : bytes) + " MB total. Run all remaining stops once five are accepted.";
    }
    if (els.generateBtn) els.generateBtn.disabled = acceptedResults().length >= GOAL;
    if (els.runAllBtn) els.runAllBtn.disabled = remainingShotsToRun().length === 0;
    if (els.normBackground) els.normBackground.value = state.normBackground;
    if (els.normClothing) els.normClothing.value = state.normClothing;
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
  }

  function resetAll() {
    Object.keys(objectUrls).forEach(function (k) { URL.revokeObjectURL(objectUrls[k]); });
    objectUrls = {};
    fileMap = {};
    state = blankState();
    lastGenerateRefs = [];
    if (window.CRSUtil) CRSUtil.clearBundle();
    if (els.consent) els.consent.checked = false;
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
        state.photos = meta.photos || [];
        state.results = (meta.results || []).map(function (r) {
          if (r.createdAt) r.createdAt = new Date(r.createdAt);
          return r;
        });
        state.log = meta.log || [];
        Object.keys(files).forEach(function (k) { fileMap[k] = files[k]; });
        state.photos.forEach(function (p) {
          if (fileMap["thumb:" + p.id]) rememberUrl("thumb:" + p.id, fileMap["thumb:" + p.id]);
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
    renderChips(els.angleChips, ANGLE_CHIPS, p.angle);
  });
  if (els.framingChips) els.framingChips.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-chip]");
    if (!btn) return;
    var p = currentReviewPhoto();
    if (!p) return;
    p.framing = btn.getAttribute("data-chip");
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
  if (els.confirmSelect) els.confirmSelect.addEventListener("click", confirmSelect);
  if (els.generateBtn) els.generateBtn.addEventListener("click", runGenerate);
  if (els.runAllBtn) els.runAllBtn.addEventListener("click", runAllRemaining);
  if (els.resetBtn) els.resetBtn.addEventListener("click", resetAll);
  if (els.exportBtn) els.exportBtn.addEventListener("click", exportZip);
  if (els.exportBtnAlways) els.exportBtnAlways.addEventListener("click", exportZip);
  if (els.genShot) els.genShot.addEventListener("change", function () { state.genShotId = els.genShot.value; });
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
      return;
    }
    state.normClothing = els.normClothing.value;
    persistState();
    renderGenerate();
  });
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
    if (gotoBtn) { setStage(Number(gotoBtn.getAttribute("data-goto"))); return; }
    var remove = e.target.closest("[data-remove]");
    if (remove) { removePhoto(remove.getAttribute("data-remove")); return; }
    var accept = e.target.closest("[data-accept]");
    if (accept) { setResultStatus(accept.getAttribute("data-accept"), "accepted"); return; }
    var reject = e.target.closest("[data-reject]");
    if (reject) { setResultStatus(reject.getAttribute("data-reject"), "rejected"); return; }
    var regen = e.target.closest("[data-regen]");
    if (regen) { regenerate(regen.getAttribute("data-regen")); return; }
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
  });

  if (els.copyLogBtn) els.copyLogBtn.addEventListener("click", function () {
    var text = window.CRSUtil ? CRSUtil.logText() : "";
    navigator.clipboard.writeText(text).then(function () { showToast("Log copied."); });
  });
  if (els.downloadLogBtn) els.downloadLogBtn.addEventListener("click", function () {
    var text = window.CRSUtil ? CRSUtil.logText() : "";
    downloadBlob(new Blob([text], { type: "text/plain" }), "crs-log.txt");
  });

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
        normClothing: state.normClothing
      };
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
    setFallbackKey: setFallbackKey
  };

  lg("info", "boot", "Character Reference Studio v" + VERSION + " ready.");
  initAuth();
  restoreFromIdb().then(function () { render(); });
  render();
})();

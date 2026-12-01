/* Character Reference Studio wireframe.
   Browser-only. No network calls. Generate is intentionally not wired. */
(function () {
  "use strict";

  var SHOTS = [
    { id: "front-closeup", label: "Front close-up", framing: "Face" },
    { id: "front-full", label: "Front full body", framing: "Full body" },
    { id: "left-34-closeup", label: "Left three-quarter close-up", framing: "Face" },
    { id: "right-34-closeup", label: "Right three-quarter close-up", framing: "Face" },
    { id: "profile", label: "Profile", framing: "Face" },
    { id: "34-waist", label: "Three-quarter waist-up", framing: "Waist-up" },
    { id: "back-full", label: "Back full body", framing: "Full body" }
  ];

  var PROVIDERS = [
    { id: "grok-imagine", label: "Grok Imagine" },
    { id: "gemini", label: "Gemini" },
    { id: "flux", label: "Flux" },
    { id: "pollinations", label: "Pollinations", cost: "~0.005 pollen/img" }
  ];

  var REJECT_REASONS = [
    "Identity drift",
    "Wrong angle or framing",
    "Artifacts or over-sharpening",
    "Hands or anatomy issue",
    "Other"
  ];

  var GOAL = 5;
  var uid = 0;
  function nextId(prefix) {
    uid += 1;
    return prefix + "-" + uid;
  }

  var state = blankState();

  function blankState() {
    return {
      stage: 1,
      consent: false,
      photos: [],
      analyzed: false,
      providerId: "grok-imagine",
      genShotId: SHOTS[0].id,
      results: [],
      log: []
    };
  }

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
    goalFill: document.getElementById("goal-fill"),
    goalCount: document.getElementById("goal-count"),
    goalSlots: document.getElementById("goal-slots"),
    genShot: document.getElementById("gen-shot"),
    genNextHint: document.getElementById("gen-next-hint"),
    providerRow: document.getElementById("provider-row"),
    generateBtn: document.getElementById("generate-btn"),
    genNotice: document.getElementById("gen-notice"),
    resultsEmpty: document.getElementById("results-empty"),
    results: document.getElementById("results"),
    logList: document.getElementById("log-list"),
    doneBanner: document.getElementById("done-banner"),
    resetBtn: document.getElementById("reset-btn")
  };

  function shotById(id) {
    for (var i = 0; i < SHOTS.length; i++) {
      if (SHOTS[i].id === id) return SHOTS[i];
    }
    return null;
  }

  function providerById(id) {
    for (var i = 0; i < PROVIDERS.length; i++) {
      if (PROVIDERS[i].id === id) return PROVIDERS[i];
    }
    return null;
  }

  function acceptedResults() {
    return state.results.filter(function (r) { return r.status === "accepted"; });
  }

  function coveredShotIds() {
    var set = {};
    state.photos.forEach(function (p) {
      if (p.shotId) set[p.shotId] = true;
    });
    acceptedResults().forEach(function (r) {
      if (r.shotId) set[r.shotId] = true;
    });
    return set;
  }

  function nextNeededShot() {
    var covered = coveredShotIds();
    for (var i = 0; i < SHOTS.length; i++) {
      if (!covered[SHOTS[i].id]) return SHOTS[i];
    }
    return null;
  }

  function canEnterAnalyze() {
    return state.consent && state.photos.length > 0;
  }

  function showToast(message) {
    els.toast.hidden = false;
    els.toast.textContent = message;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      els.toast.hidden = true;
    }, 4200);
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
      if (goto === 1) btn.disabled = false;
      else if (goto === 2) btn.disabled = !canEnterAnalyze();
      else btn.disabled = !canEnterAnalyze();
    });
    render();
  }

  function addFiles(fileList) {
    if (!fileList || !fileList.length) return;
    var added = 0;
    Array.prototype.forEach.call(fileList, function (file) {
      if (!file.type || file.type.indexOf("image/") !== 0) return;
      var url = URL.createObjectURL(file);
      state.photos.push({
        id: nextId("photo"),
        name: file.name,
        url: url,
        shotId: "",
        size: file.size
      });
      added += 1;
    });
    if (!added) showToast("Those files were not recognized as images.");
    render();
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
    if (state.photos.length === 0 && state.stage > 1) setStage(1);
  }

  function clearPhotos() {
    state.photos.forEach(function (p) {
      if (p.url) URL.revokeObjectURL(p.url);
    });
    state.photos = [];
    state.analyzed = false;
    render();
  }

  function placeholderAnalyze() {
    var used = {};
    state.photos.forEach(function (p) {
      if (p.shotId) used[p.shotId] = true;
    });
    state.photos.forEach(function (p) {
      if (p.shotId) return;
      var pick = null;
      for (var i = 0; i < SHOTS.length; i++) {
        if (!used[SHOTS[i].id]) {
          pick = SHOTS[i].id;
          break;
        }
      }
      if (!pick) pick = SHOTS[state.photos.indexOf(p) % SHOTS.length].id;
      p.shotId = pick;
      used[pick] = true;
    });
    state.analyzed = true;
    var next = nextNeededShot();
    if (next) state.genShotId = next.id;
    render();
    showToast("Placeholder analysis filled in the untagged shots. Nothing was sent anywhere. Please review the tags.");
  }

  function addPlaceholderResult() {
    var shot = shotById(state.genShotId) || SHOTS[0];
    var provider = providerById(state.providerId) || PROVIDERS[0];
    var result = {
      id: nextId("result"),
      shotId: shot.id,
      providerId: provider.id,
      rating: 0,
      status: "pending",
      flagOpen: false,
      flagReason: "",
      createdAt: new Date()
    };
    state.results.unshift(result);
    els.genNotice.hidden = false;
    els.genNotice.textContent = "Not wired yet — no generation ran, and no request was sent. A placeholder is shown so you can try rating, flagging, and accept or reject.";
    addLog("Placeholder added", "A " + shot.label + " slot was created for " + provider.label + ". Generate is not wired.");
    render();
    showToast("Not wired yet. No image was generated.");
  }

  function setResultStatus(id, status, reason) {
    var result = state.results.filter(function (r) { return r.id === id; })[0];
    if (!result) return;
    if (status === "accepted" && acceptedResults().length >= GOAL && result.status !== "accepted") {
      showToast("The five-image goal is already full. Reject one accepted result first if you want to swap it.");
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
    if (status === "pending") result.flagReason = result.flagReason || "";
    var detail = label;
    if (status === "rejected") detail += " — " + (result.flagReason || "no reason");
    if (status === "accepted" && result.rating) detail += " — " + result.rating + " stars";
    addLog(status === "accepted" ? "Accepted" : status === "rejected" ? "Rejected" : "Reopened", detail);
    var next = nextNeededShot();
    if (next) state.genShotId = next.id;
    render();
  }

  function addLog(action, detail) {
    state.log.unshift({
      id: nextId("log"),
      at: new Date(),
      action: action,
      detail: detail
    });
  }

  function formatTime(d) {
    var h = d.getHours();
    var m = d.getMinutes();
    var ss = d.getSeconds();
    function pad(n) { return n < 10 ? "0" + n : String(n); }
    return pad(h) + ":" + pad(m) + ":" + pad(ss);
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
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
    if (!state.consent && state.photos.length === 0) {
      els.stage1Hint.textContent = "Check consent and add at least one photo to continue.";
    } else if (!state.consent) {
      els.stage1Hint.textContent = "Confirm consent before continuing.";
    } else if (state.photos.length === 0) {
      els.stage1Hint.textContent = "Add at least one photo to continue.";
    } else {
      els.stage1Hint.textContent = "Ready for analysis.";
    }
  }

  function renderPhotos() {
    var n = state.photos.length;
    els.photoCount.textContent = n === 0 ? "No photos yet." : (n + (n === 1 ? " photo" : " photos") + " in this browser tab.");
    els.clearPhotos.hidden = n === 0;
    els.photoGrid.innerHTML = state.photos.map(function (p) {
      var shot = shotById(p.shotId);
      return '<li class="photo-card">' +
        '<div class="thumb"><img alt="" src="' + p.url + '">' +
        (shot ? '<span class="cap">' + escapeHtml(shot.label) + "</span>" : "") +
        "</div>" +
        '<div class="meta"><div class="name" title="' + escapeHtml(p.name) + '">' + escapeHtml(p.name) + "</div>" +
        '<button type="button" class="btn btn-ghost" data-remove="' + p.id + '">Remove</button></div></li>';
    }).join("");
  }

  function renderTags() {
    if (!state.photos.length) {
      els.tagList.innerHTML = '<li class="muted">No photos to tag.</li>';
    } else {
      els.tagList.innerHTML = state.photos.map(function (p) {
        return '<li class="tag-card">' +
          '<div class="thumb"><img alt="" src="' + p.url + '"></div>' +
          '<div class="body"><div class="file-name">' + escapeHtml(p.name) + "</div>" +
          '<label>Angle / framing<select data-tag="' + p.id + '">' +
          shotOptions(p.shotId, true) +
          "</select></label></div></li>";
      }).join("");
    }
    els.analyzeNote.hidden = !state.analyzed;
  }

  function renderCoverage() {
    var covered = coveredShotIds();
    var next = nextNeededShot();
    if (next) {
      els.nextShot.textContent = "Next needed shot: " + next.label + " (" + next.framing + ").";
    } else {
      els.nextShot.textContent = "Every seed shot is covered. You can still generate extra views toward the five-image goal.";
    }
    els.shotList.innerHTML = SHOTS.map(function (s) {
      var isCovered = !!covered[s.id];
      var isNext = next && next.id === s.id;
      var cls = " " + (isCovered ? "is-covered" : "") + (isNext ? " is-next" : "");
      var pill = isCovered ? '<span class="pill ok">Covered</span>' : (isNext ? '<span class="pill wait">Next</span>' : '<span class="pill">Needed</span>');
      return '<li class="' + cls.trim() + '"><span>' + escapeHtml(s.label) +
        ' <span class="muted small">· ' + escapeHtml(s.framing) + "</span></span>" + pill + "</li>";
    }).join("");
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
        slots += '<li class="filled" title="' + escapeHtml(shot ? shot.label : "") + '">' + (i + 1) + "</li>";
      } else {
        slots += "<li>" + (i + 1) + "</li>";
      }
    }
    els.goalSlots.innerHTML = slots;
    els.doneBanner.hidden = count < GOAL;
  }

  function renderGenerate() {
    var next = nextNeededShot();
    if (!shotById(state.genShotId)) state.genShotId = next ? next.id : SHOTS[0].id;
    if (next && !state.genShotId) state.genShotId = next.id;
    els.genShot.innerHTML = shotOptions(state.genShotId, false);
    els.genShot.value = state.genShotId;
    if (next) {
      els.genNextHint.textContent = "Suggested next: " + next.label + ". Face-lock would use the original uploads, not earlier outputs.";
    } else {
      els.genNextHint.textContent = "Seed set is covered. Extra accepted views still count toward the five-image goal.";
    }
    els.providerRow.innerHTML = PROVIDERS.map(function (p) {
      var selected = p.id === state.providerId;
      var cost = p.cost ? '<span class="cost">' + escapeHtml(p.cost) + "</span>" : '<span class="cost">Select to use later</span>';
      return '<button type="button" class="provider' + (selected ? " is-selected" : "") +
        '" data-provider="' + p.id + '" role="radio" aria-checked="' + (selected ? "true" : "false") + '">' +
        '<span class="name">' + escapeHtml(p.label) + "</span>" + cost + "</button>";
    }).join("");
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
          '" data-rate="' + r.id + '" data-stars="' + s + '" aria-label="' + s + ' star' + (s > 1 ? "s" : "") + '">★</button>';
      }
      var flag = "";
      if (r.flagOpen) {
        var opts = REJECT_REASONS.map(function (reason) {
          return '<option value="' + escapeHtml(reason) + '"' +
            (r.flagReason === reason ? " selected" : "") + ">" + escapeHtml(reason) + "</option>";
        }).join("");
        flag = '<div class="flag-box">' +
          '<label class="small">Reason<select data-reason="' + r.id + '"><option value="">Choose a reason</option>' + opts + "</select></label>" +
          '<button type="button" class="btn btn-danger" data-confirm-reject="' + r.id + '">Confirm reject</button>' +
          '<button type="button" class="btn btn-ghost" data-cancel-flag="' + r.id + '">Cancel</button></div>';
      }
      var actions = "";
      if (r.status === "pending") {
        actions = '<button type="button" class="btn btn-ok" data-accept="' + r.id + '">Accept</button>' +
          '<button type="button" class="btn btn-danger" data-flag="' + r.id + '">Flag / reject</button>';
      } else {
        actions = '<button type="button" class="btn btn-ghost" data-reopen="' + r.id + '">Move back to review</button>';
      }
      var reasonLine = r.status === "rejected" && r.flagReason
        ? '<p class="muted small">Reason: ' + escapeHtml(r.flagReason) + "</p>"
        : "";
      return '<li class="result-card" data-result="' + r.id + '">' +
        '<div class="ph" aria-hidden="true"><strong>' + escapeHtml(shot ? shot.label : "Shot") +
        "</strong><span>Placeholder · " + escapeHtml(provider ? provider.label : "") +
        "<br>not generated</span></div>" +
        '<div class="body">' + status +
        '<p class="small muted">Rate this result</p>' +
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
      return "<li><span class=\"when\">" + formatTime(entry.at) + "</span><strong>" +
        escapeHtml(entry.action) + "</strong> — " + escapeHtml(entry.detail) + "</li>";
    }).join("");
  }

  function render() {
    els.consent.checked = state.consent;
    renderStageNavHints();
    renderPhotos();
    renderTags();
    renderCoverage();
    renderGoal();
    renderGenerate();
    renderResults();
    renderLog();
    document.querySelectorAll(".stage-btn").forEach(function (btn) {
      var goto = Number(btn.getAttribute("data-goto"));
      if (goto === 1) btn.disabled = false;
      else btn.disabled = !canEnterAnalyze();
    });
  }

  function resetAll() {
    state.photos.forEach(function (p) {
      if (p.url) URL.revokeObjectURL(p.url);
    });
    state = blankState();
    els.genNotice.hidden = true;
    els.genNotice.textContent = "";
    setStage(1);
    showToast("Prototype reset. Photos were cleared from this tab.");
  }

  // Events
  els.consent.addEventListener("change", function () {
    state.consent = els.consent.checked;
    render();
  });

  els.pickBtn.addEventListener("click", function () {
    els.fileInput.click();
  });
  els.fileInput.addEventListener("change", function () {
    addFiles(els.fileInput.files);
    els.fileInput.value = "";
  });

  ["dragenter", "dragover"].forEach(function (type) {
    els.drop.addEventListener(type, function (e) {
      e.preventDefault();
      els.drop.classList.add("is-over");
    });
  });
  ["dragleave", "drop"].forEach(function (type) {
    els.drop.addEventListener(type, function (e) {
      e.preventDefault();
      els.drop.classList.remove("is-over");
    });
  });
  els.drop.addEventListener("drop", function (e) {
    addFiles(e.dataTransfer && e.dataTransfer.files);
  });

  els.clearPhotos.addEventListener("click", clearPhotos);
  els.toAnalyze.addEventListener("click", function () { setStage(2); });
  els.toNormalize.addEventListener("click", function () {
    var next = nextNeededShot();
    if (next) state.genShotId = next.id;
    setStage(3);
  });
  els.analyzeBtn.addEventListener("click", placeholderAnalyze);
  els.generateBtn.addEventListener("click", addPlaceholderResult);
  els.resetBtn.addEventListener("click", resetAll);

  els.genShot.addEventListener("change", function () {
    state.genShotId = els.genShot.value;
  });

  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-goto]");
    if (btn && btn.closest(".stages, .panel-foot")) {
      setStage(Number(btn.getAttribute("data-goto")));
      return;
    }
    var remove = e.target.closest("[data-remove]");
    if (remove) {
      removePhoto(remove.getAttribute("data-remove"));
      return;
    }
    var provider = e.target.closest("[data-provider]");
    if (provider) {
      state.providerId = provider.getAttribute("data-provider");
      renderGenerate();
      return;
    }
    var star = e.target.closest("[data-rate]");
    if (star) {
      var id = star.getAttribute("data-rate");
      var stars = Number(star.getAttribute("data-stars"));
      state.results.forEach(function (r) {
        if (r.id === id) r.rating = stars;
      });
      renderResults();
      return;
    }
    var accept = e.target.closest("[data-accept]");
    if (accept) {
      setResultStatus(accept.getAttribute("data-accept"), "accepted");
      return;
    }
    var flag = e.target.closest("[data-flag]");
    if (flag) {
      state.results.forEach(function (r) {
        if (r.id === flag.getAttribute("data-flag")) r.flagOpen = true;
      });
      renderResults();
      return;
    }
    var cancel = e.target.closest("[data-cancel-flag]");
    if (cancel) {
      state.results.forEach(function (r) {
        if (r.id === cancel.getAttribute("data-cancel-flag")) r.flagOpen = false;
      });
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
    if (reopen) {
      setResultStatus(reopen.getAttribute("data-reopen"), "pending");
    }
  });

  document.addEventListener("change", function (e) {
    var tag = e.target.closest("[data-tag]");
    if (tag) {
      var id = tag.getAttribute("data-tag");
      state.photos.forEach(function (p) {
        if (p.id === id) p.shotId = tag.value;
      });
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
      state.results.forEach(function (r) {
        if (r.id === rid) r.flagReason = reason.value;
      });
    }
  });

  setStage(1);
})();

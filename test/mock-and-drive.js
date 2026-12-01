/* Injected only by test/run-flow.mjs. Mocks Pollinations and drives the UI. */
(function () {
  "use strict";
  var TINY_PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  var calls = [];
  var realFetch = window.fetch.bind(window);

  function jsonResponse(obj, status) {
    return new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { "Content-Type": "application/json", "x-usage-completion-text-tokens": "80" }
    });
  }

  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var method = ((init && init.method) || "GET").toUpperCase();
    if (url.indexOf("gen.pollinations.ai") === -1) return realFetch(input, init);
    calls.push({ url: url, method: method });
    if (url.indexOf("/v1/chat/completions") !== -1) {
      var body = {
        identity: { description: "A clearly synthetic painted figure with a blue circular head and a yellow rectangular body.", class_word: "character" },
        photos: [{ index: 0, shot_id: "front-closeup", angle: "front", framing: "Face", caption: "facing camera, painted backdrop", confidence: 0.9 }],
        covered_shot_ids: ["front-closeup"],
        next_needed_shot_ids: ["front-full", "left-34-closeup", "right-34-closeup", "profile", "34-waist"]
      };
      return Promise.resolve(jsonResponse({
        choices: [{ message: { content: JSON.stringify(body) } }]
      }));
    }
    if (url.indexOf("/v1/images/edits") !== -1) {
      return Promise.resolve(jsonResponse({
        data: [{ b64_json: TINY_PNG_B64, media_type: "image/png" }]
      }));
    }
    return Promise.resolve(jsonResponse({ error: { message: "unexpected " + url } }, 500));
  };

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function waitFor(fn, timeout) {
    var t0 = Date.now();
    return new Promise(function (resolve, reject) {
      function tick() {
        try {
          var v = fn();
          if (v) return resolve(v);
        } catch (e) { /* keep waiting */ }
        if (Date.now() - t0 > (timeout || 10000)) return reject(new Error("timeout waiting"));
        setTimeout(tick, 40);
      }
      tick();
    });
  }

  function report(payload) {
    return realFetch("/__test_result", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  }

  async function drive() {
    var errors = [];
    try {
      var CRS = await waitFor(function () { return window.CRS; }, 8000);
      document.getElementById("consent").checked = true;
      document.getElementById("consent").dispatchEvent(new Event("change", { bubbles: true }));
      CRS.setKey("sk_test_mock_key_not_real");
      await CRS.addTestPhoto("/test/synthetic-ref.png", "synthetic-ref.png");
      await sleep(80);
      document.getElementById("to-analyze").click();
      await sleep(80);
      document.getElementById("analyze-btn").click();
      await waitFor(function () { return CRS.getState().analyzed; }, 8000);
      var st = CRS.getState();
      if (st.photos !== 1) errors.push("expected 1 photo, got " + st.photos);
      var firstTag = document.querySelector("#tag-list select");
      if (!firstTag || firstTag.value !== "front-closeup") errors.push("analyze did not tag front-closeup, got " + (firstTag && firstTag.value));
      document.getElementById("to-normalize").click();
      await sleep(80);
      // Pollinations is default. Run all remaining should create 5 results (goal 5, 0 accepted).
      document.getElementById("run-all-btn").click();
      await waitFor(function () { var s = CRS.getState(); return s.results >= 5 && !s.busy; }, 15000);
      // Accept one at a time. Each click re-renders, so a NodeList from querySelectorAll goes stale.
      for (var a = 0; a < 8; a++) {
        var acceptBtn = document.querySelector("[data-accept]");
        if (!acceptBtn) break;
        acceptBtn.click();
        await sleep(20);
      }
      st = CRS.getState();
      if (st.accepted !== 5) errors.push("expected 5 accepted, got " + st.accepted);

      // manual mode: select Gemini, prompt should appear
      var gem = document.querySelector('[data-provider="gemini"]');
      if (gem) gem.click();
      await sleep(40);
      var box = document.getElementById("manual-box");
      if (box.hidden) errors.push("manual box hidden for Gemini");
      var prompt = document.getElementById("manual-prompt").value;
      if (prompt.indexOf("reference") === -1) errors.push("manual prompt missing reference instructions");

      var chatCalls = calls.filter(function (c) { return c.url.indexOf("chat/completions") !== -1; }).length;
      var editCalls = calls.filter(function (c) { return c.url.indexOf("images/edits") !== -1; }).length;
      if (chatCalls < 1) errors.push("no analyze call");
      if (editCalls < 5) errors.push("expected at least 5 edit calls, got " + editCalls);

      // bad JSON helper
      var parsed = CRS.parseModelJson("sorry\n```json\n{\"ok\":true}\n```");
      if (!parsed || parsed.ok !== true) errors.push("parseModelJson failed on fenced JSON");

      await report({
        ok: errors.length === 0,
        errors: errors,
        state: CRS.getState(),
        calls: calls.length,
        chatCalls: chatCalls,
        editCalls: editCalls,
        version: CRS.version,
        analyzeModel: CRS.analyzeModel,
        generateModel: CRS.generateModel
      });
    } catch (err) {
      await report({ ok: false, errors: errors.concat([String(err && err.stack || err)]), calls: calls.length });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(drive, 50); });
  else setTimeout(drive, 50);
})();

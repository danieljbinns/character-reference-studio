/* Shared helpers for Character Reference Studio: logging, downscale, IndexedDB.
   Never logs secret keys. */
(function (global) {
  "use strict";

  var MAX_DIM = 1024;
  var JPEG_QUALITY = 0.85;
  var DB_NAME = "crs-studio";
  var DB_VERSION = 1;
  var listeners = [];
  var entries = [];

  function redact(s) {
    return String(s == null ? "" : s)
      .replace(/sk_[A-Za-z0-9_\-]+/g, "sk_REDACTED")
      .replace(/Bearer\s+\S+/gi, "Bearer sk_REDACTED")
      .replace(/api_key=[^&\s#"]+/gi, "api_key=REDACTED")
      .replace(/("#api_key=)[^&"]+/gi, "$1REDACTED");
  }

  function log(level, event, detail, extra) {
    var entry = {
      t: new Date().toISOString(),
      level: level || "info",
      event: event || "log",
      detail: redact(detail || ""),
      extra: extra ? JSON.parse(redact(JSON.stringify(extra))) : undefined
    };
    entries.push(entry);
    if (entries.length > 500) entries = entries.slice(-500);
    listeners.forEach(function (fn) {
      try { fn(entry, entries); } catch (e) { /* ignore */ }
    });
    return entry;
  }

  function onLog(fn) { listeners.push(fn); }

  function getLog() { return entries.slice(); }

  function setLog(list) {
    entries = Array.isArray(list) ? list.slice() : [];
  }

  function logText() {
    return entries.map(function (e) {
      var line = e.t + "  [" + e.level + "]  " + e.event + "  " + e.detail;
      if (e.extra) line += "  " + redact(JSON.stringify(e.extra));
      return line;
    }).join("\n");
  }

  function downscale(file, opts) {
    opts = opts || {};
    var maxDim = opts.maxDim || MAX_DIM;
    var quality = opts.quality == null ? JPEG_QUALITY : opts.quality;
    var before = file && file.size || 0;
    var started = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();

    function blobFromCanvas(canvas) {
      return new Promise(function (resolve, reject) {
        if (canvas.toBlob) {
          canvas.toBlob(function (blob) {
            if (!blob) return reject(new Error("canvas.toBlob returned empty"));
            resolve(blob);
          }, "image/jpeg", quality);
        } else {
          try {
            var url = canvas.toDataURL("image/jpeg", quality);
            var parts = url.split(",");
            var bin = atob(parts[1] || "");
            var arr = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
            resolve(new Blob([arr], { type: "image/jpeg" }));
          } catch (e) { reject(e); }
        }
      });
    }

    function finish(blob, width, height, from) {
      var ms = Math.round(((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now()) - started);
      return {
        blob: blob,
        width: width,
        height: height,
        beforeBytes: before,
        afterBytes: blob.size,
        ms: ms,
        from: from
      };
    }

    function viaBitmap() {
      if (typeof createImageBitmap !== "function") return Promise.reject(new Error("no createImageBitmap"));
      var optsBmp = { imageOrientation: "from-image" };
      return createImageBitmap(file, optsBmp).catch(function () { return createImageBitmap(file); })
        .then(function (bmp) {
          var scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
          var w = Math.max(1, Math.round(bmp.width * scale));
          var h = Math.max(1, Math.round(bmp.height * scale));
          var canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext("2d");
          ctx.drawImage(bmp, 0, 0, w, h);
          if (bmp.close) bmp.close();
          return blobFromCanvas(canvas).then(function (blob) { return finish(blob, w, h, "bitmap"); });
        });
    }

    function viaImage() {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(file);
        var img = new Image();
        img.onload = function () {
          try {
            var scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
            var w = Math.max(1, Math.round(img.naturalWidth * scale));
            var h = Math.max(1, Math.round(img.naturalHeight * scale));
            var canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            canvas.getContext("2d").drawImage(img, 0, 0, w, h);
            URL.revokeObjectURL(url);
            blobFromCanvas(canvas).then(function (blob) { resolve(finish(blob, w, h, "image")); }).catch(reject);
          } catch (e) {
            URL.revokeObjectURL(url);
            reject(e);
          }
        };
        img.onerror = function () {
          URL.revokeObjectURL(url);
          reject(new Error("image failed to decode"));
        };
        img.src = url;
      });
    }

    return viaBitmap().catch(function () { return viaImage(); });
  }

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) return reject(new Error("IndexedDB is not available"));
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
        if (!db.objectStoreNames.contains("files")) db.createObjectStore("files");
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("IndexedDB open failed")); };
    });
  }

  function idbPut(store, key, value) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(store, "readwrite");
        tx.objectStore(store).put(value, key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error || new Error("IndexedDB write failed")); };
      });
    });
  }

  function idbGet(store, key) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(store, "readonly");
        var req = tx.objectStore(store).get(key);
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function idbClear() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(["kv", "files"], "readwrite");
        tx.objectStore("kv").clear();
        tx.objectStore("files").clear();
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function saveBundle(meta, files) {
    var t0 = Date.now();
    return idbPut("kv", "meta", meta).then(function () {
      var jobs = [];
      Object.keys(files || {}).forEach(function (k) {
        jobs.push(idbPut("files", k, files[k]));
      });
      return Promise.all(jobs);
    }).then(function () {
      var n = Object.keys(files || {}).length;
      log("info", "save", "IndexedDB save ok (" + n + " file(s), " + (Date.now() - t0) + " ms)");
      return { ok: true, files: n, ms: Date.now() - t0 };
    }).catch(function (err) {
      log("error", "save", "IndexedDB save failed: " + (err && err.message || err));
      return { ok: false, error: String(err && err.message || err) };
    });
  }

  function loadBundle() {
    return openDb().then(function (db) {
      return Promise.all([idbGet("kv", "meta"), new Promise(function (resolve, reject) {
        var tx = db.transaction("files", "readonly");
        var req = tx.objectStore("files").openCursor();
        var out = {};
        req.onsuccess = function () {
          var c = req.result;
          if (c) { out[c.key] = c.value; c.continue(); }
          else resolve(out);
        };
        req.onerror = function () { reject(req.error); };
      })]);
    }).then(function (pair) {
      log("info", "save", "IndexedDB restore ok");
      return { meta: pair[0] || null, files: pair[1] || {} };
    }).catch(function (err) {
      log("error", "save", "IndexedDB restore failed: " + (err && err.message || err));
      return { meta: null, files: {}, error: String(err && err.message || err) };
    });
  }

  global.CRSUtil = {
    MAX_DIM: MAX_DIM,
    JPEG_QUALITY: JPEG_QUALITY,
    redact: redact,
    log: log,
    onLog: onLog,
    getLog: getLog,
    setLog: setLog,
    logText: logText,
    downscale: downscale,
    saveBundle: saveBundle,
    loadBundle: loadBundle,
    clearBundle: function () {
      return idbClear().then(function () {
        log("info", "save", "IndexedDB cleared");
        return { ok: true };
      }).catch(function (err) {
        log("error", "save", "IndexedDB clear failed: " + (err && err.message || err));
        return { ok: false, error: String(err && err.message || err) };
      });
    }
  };
})(window);

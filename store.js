/* Shared helpers for Character Reference Studio: logging, downscale, IndexedDB.
   Never logs secret keys. */
(function (global) {
  "use strict";

  var MAX_DIM = 1024;
  var JPEG_QUALITY = 0.85;
  var THUMB_DIM = 1024;
  var JPEG_EXPORT_QUALITY = 0.95;
  var MIN_SIDE = 256;
  var MAX_PIXELS = 2359296;
  var MAX_UPLOAD_BYTES = 32 * 1024 * 1024;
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

  function idbDelete(store, key) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(store, "readwrite");
        tx.objectStore(store).delete(key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error || new Error("IndexedDB delete failed")); };
      });
    });
  }

  function listFileKeys() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction("files", "readonly");
        var req = tx.objectStore("files").getAllKeys();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function saveBundle(meta, files) {
    var t0 = Date.now();
    var wanted = Object.keys(files || {});
    return idbPut("kv", "meta", meta).then(function () {
      return listFileKeys().then(function (existing) {
        var jobs = [];
        wanted.forEach(function (k) {
          jobs.push(idbPut("files", k, files[k]));
        });
        (existing || []).forEach(function (k) {
          if (wanted.indexOf(k) === -1) jobs.push(idbDelete("files", k));
        });
        return Promise.all(jobs);
      });
    }).then(function () {
      var n = wanted.length;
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


  function formatMb(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1000) return n + " B";
    if (n < 1000000) return (n / 1000000).toFixed(3) + " MB";
    return (n / 1000000).toFixed(2) + " MB";
  }

  function sniffImageType(file, header) {
    var name = String((file && file.name) || "").toLowerCase();
    var mime = String((file && file.type) || "").toLowerCase();
    var brand = "";
    if (header && header.length >= 12) {
      var isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
      var isPng = header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47;
      var isGif = header[0] === 0x47 && header[1] === 0x49 && header[2] === 0x46;
      var riff = String.fromCharCode(header[0], header[1], header[2], header[3]) === "RIFF";
      var webp = riff && String.fromCharCode(header[8], header[9], header[10], header[11]) === "WEBP";
      if (header.length >= 16) {
        var box = String.fromCharCode(header[4], header[5], header[6], header[7]);
        if (box === "ftyp") brand = String.fromCharCode(header[8], header[9], header[10], header[11]).toLowerCase();
      }
      if (isJpeg) mime = "image/jpeg";
      else if (isPng) mime = "image/png";
      else if (webp) mime = "image/webp";
      else if (isGif) mime = "image/gif";
      else if (brand && /^(heic|heif|mif1|msf1|heix|hevc|hevx|heim|heis|avif)$/.test(brand)) {
        mime = brand === "avif" ? "image/avif" : "image/heic";
      }
    }
    if (!mime) {
      if (/\.jpe?g$/.test(name)) mime = "image/jpeg";
      else if (/\.png$/.test(name)) mime = "image/png";
      else if (/\.webp$/.test(name)) mime = "image/webp";
      else if (/\.gif$/.test(name)) mime = "image/gif";
      else if (/\.(heic|heif)$/.test(name)) mime = "image/heic";
      else if (/\.avif$/.test(name)) mime = "image/avif";
    }
    var heic = mime === "image/heic" || mime === "image/heif" || /\.(heic|heif)$/.test(name);
    var accepted = mime === "image/jpeg" || mime === "image/png" || mime === "image/webp" || heic;
    var label = heic ? "HEIC" : (mime === "image/jpeg" ? "JPEG" : mime === "image/png" ? "PNG" : mime === "image/webp" ? "WebP" : mime === "image/gif" ? "GIF" : mime === "image/avif" ? "AVIF" : (mime || "Unknown"));
    return { mime: mime || "", label: label, accepted: accepted, heic: heic, brand: brand };
  }

  function readHeader(file, n) {
    n = n || 24;
    return file.slice(0, n).arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
  }

  function decodeToBitmap(file) {
    function viaBitmap() {
      if (typeof createImageBitmap !== "function") return Promise.reject(new Error("no createImageBitmap"));
      return createImageBitmap(file, { imageOrientation: "from-image" }).catch(function () { return createImageBitmap(file); });
    }
    function viaImage() {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(file);
        var img = new Image();
        img.onload = function () {
          URL.revokeObjectURL(url);
          resolve({ width: img.naturalWidth, height: img.naturalHeight, _img: img, close: function () {} });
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

  var heicLoader = null;
  function loadHeic2Any() {
    if (global.heic2any) return Promise.resolve(global.heic2any);
    if (heicLoader) return heicLoader;
    heicLoader = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js";
      s.async = true;
      s.onload = function () {
        if (global.heic2any) resolve(global.heic2any);
        else reject(new Error("heic2any did not load"));
      };
      s.onerror = function () { heicLoader = null; reject(new Error("Could not load the HEIC converter")); };
      document.head.appendChild(s);
    });
    return heicLoader;
  }

  function decodeHeic(file) {
    return loadHeic2Any().then(function (fn) {
      return fn({ blob: file, toType: "image/jpeg", quality: 0.92 });
    }).then(function (out) {
      var blob = Array.isArray(out) ? out[0] : out;
      return new File([blob], (file.name || "photo").replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
    });
  }

  function rotatedSize(w, h, rotation) {
    var r = ((rotation % 360) + 360) % 360;
    if (r === 90 || r === 270) return { width: h, height: w };
    return { width: w, height: h };
  }

  function drawRotated(ctx, source, sw, sh, rotation) {
    var r = ((rotation % 360) + 360) % 360;
    if (r === 90) { ctx.translate(sh, 0); ctx.rotate(Math.PI / 2); }
    else if (r === 180) { ctx.translate(sw, sh); ctx.rotate(Math.PI); }
    else if (r === 270) { ctx.translate(0, sw); ctx.rotate(-Math.PI / 2); }
    ctx.drawImage(source, 0, 0, sw, sh);
  }

  function canvasToJpeg(canvas, quality) {
    quality = quality == null ? JPEG_QUALITY : quality;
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

  function applyTransform(file, opts) {
    opts = opts || {};
    var rotation = ((opts.rotation || 0) % 360 + 360) % 360;
    var crop = opts.crop || null;
    var maxDim = opts.maxDim || MAX_DIM;
    var quality = opts.quality == null ? JPEG_QUALITY : opts.quality;
    return decodeToBitmap(file).then(function (bmp) {
      var sw = bmp.width, sh = bmp.height;
      var rot = rotatedSize(sw, sh, rotation);
      var full = document.createElement("canvas");
      full.width = rot.width;
      full.height = rot.height;
      var ctx = full.getContext("2d");
      ctx.save();
      drawRotated(ctx, bmp._img || bmp, sw, sh, rotation);
      ctx.restore();
      if (bmp.close) bmp.close();
      var sx = 0, sy = 0, cw = full.width, ch = full.height;
      if (crop && crop.w > 0 && crop.h > 0) {
        sx = Math.max(0, Math.round(crop.x * full.width));
        sy = Math.max(0, Math.round(crop.y * full.height));
        cw = Math.max(1, Math.round(crop.w * full.width));
        ch = Math.max(1, Math.round(crop.h * full.height));
        if (sx + cw > full.width) cw = full.width - sx;
        if (sy + ch > full.height) ch = full.height - sy;
      }
      var scale = Math.min(1, maxDim / Math.max(cw, ch));
      var dw = Math.max(1, Math.round(cw * scale));
      var dh = Math.max(1, Math.round(ch * scale));
      var out = document.createElement("canvas");
      out.width = dw;
      out.height = dh;
      out.getContext("2d").drawImage(full, sx, sy, cw, ch, 0, 0, dw, dh);
      return canvasToJpeg(out, quality).then(function (blob) {
        return { blob: blob, width: dw, height: dh, cropPx: { x: sx, y: sy, w: cw, h: ch }, rotation: rotation };
      });
    });
  }

  function nativeDimensions(file) {
    return decodeToBitmap(file).then(function (bmp) {
      var out = { width: bmp.width, height: bmp.height };
      if (bmp.close) bmp.close();
      return out;
    });
  }


  function cloneFile(file, name, type) {
    var destName = name || (file && file.name) || "photo";
    var destType = type || (file && file.type) || "application/octet-stream";
    return file.arrayBuffer().then(function (buf) {
      return new File([buf], destName, { type: destType, lastModified: (file && file.lastModified) || Date.now() });
    });
  }

  function extForMime(mime) {
    if (mime === "image/png") return "png";
    if (mime === "image/webp") return "webp";
    if (mime === "image/jpeg") return "jpg";
    return "img";
  }

  function canvasToBlob(canvas, mime, quality) {
    mime = mime || "image/jpeg";
    return new Promise(function (resolve, reject) {
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
          if (!blob) return reject(new Error("canvas.toBlob returned empty"));
          resolve(blob);
        }, mime, quality);
      } else {
        try {
          var url = canvas.toDataURL(mime, quality);
          var parts = url.split(",");
          var bin = atob(parts[1] || "");
          var arr = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          resolve(new Blob([arr], { type: mime }));
        } catch (e) { reject(e); }
      }
    });
  }

  function drawSourceToCanvas(file, opts) {
    opts = opts || {};
    var rotation = ((opts.rotation || 0) % 360 + 360) % 360;
    var crop = opts.crop || null;
    var maxDim = opts.maxDim || 0;
    return decodeToBitmap(file).then(function (bmp) {
      var sw = bmp.width, sh = bmp.height;
      var rot = rotatedSize(sw, sh, rotation);
      var full = document.createElement("canvas");
      full.width = rot.width;
      full.height = rot.height;
      var ctx = full.getContext("2d");
      ctx.save();
      var r = rotation;
      if (r === 90) { ctx.translate(sh, 0); ctx.rotate(Math.PI / 2); }
      else if (r === 180) { ctx.translate(sw, sh); ctx.rotate(Math.PI); }
      else if (r === 270) { ctx.translate(0, sw); ctx.rotate(-Math.PI / 2); }
      ctx.drawImage(bmp._img || bmp, 0, 0, sw, sh);
      ctx.restore();
      if (bmp.close) bmp.close();
      var sx = 0, sy = 0, cw = full.width, ch = full.height;
      if (crop && crop.w > 0 && crop.h > 0) {
        sx = Math.max(0, Math.round(crop.x * full.width));
        sy = Math.max(0, Math.round(crop.y * full.height));
        cw = Math.max(1, Math.round(crop.w * full.width));
        ch = Math.max(1, Math.round(crop.h * full.height));
        if (sx + cw > full.width) cw = Math.max(1, full.width - sx);
        if (sy + ch > full.height) ch = Math.max(1, full.height - sy);
      }
      var scale = 1;
      if (maxDim && maxDim > 0) scale = Math.min(1, maxDim / Math.max(cw, ch));
      var dw = Math.max(1, Math.round(cw * scale));
      var dh = Math.max(1, Math.round(ch * scale));
      var out = document.createElement("canvas");
      out.width = dw;
      out.height = dh;
      out.getContext("2d").drawImage(full, sx, sy, cw, ch, 0, 0, dw, dh);
      return { canvas: out, width: dw, height: dh, cropPx: { x: sx, y: sy, w: cw, h: ch }, rotation: rotation, downscaled: scale < 1 };
    });
  }

  function isIdentityTransform(opts) {
    opts = opts || {};
    var r = ((opts.rotation || 0) % 360 + 360) % 360;
    var c = opts.crop;
    var full = !c || (c.x <= 0.0001 && c.y <= 0.0001 && c.w >= 0.999 && c.h >= 0.999);
    return r === 0 && full;
  }

  function exportFullQuality(file, opts) {
    opts = opts || {};
    var mime = opts.mime || file.type || "image/jpeg";
    if (mime !== "image/png" && mime !== "image/webp") mime = mime === "image/jpeg" ? "image/jpeg" : (file.type || "image/jpeg");
    if (isIdentityTransform(opts)) {
      return cloneFile(file, file.name, file.type || mime).then(function (cloned) {
        return nativeDimensions(cloned).then(function (dims) {
          return { file: cloned, blob: cloned, width: dims.width, height: dims.height, mime: cloned.type || mime, identity: true, downscaled: false };
        });
      });
    }
    var quality = mime === "image/png" ? undefined : (opts.quality == null ? JPEG_EXPORT_QUALITY : opts.quality);
    return drawSourceToCanvas(file, { rotation: opts.rotation || 0, crop: opts.crop, maxDim: 0 }).then(function (drawn) {
      return canvasToBlob(drawn.canvas, mime, quality).then(function (blob) {
        var ext = extForMime(mime);
        var name = (opts.name || file.name || "photo").replace(/\.[^.]+$/, "") + "." + ext;
        var out = new File([blob], name, { type: mime });
        return { file: out, blob: blob, width: drawn.width, height: drawn.height, mime: mime, identity: false, downscaled: false };
      });
    });
  }

  function makeThumb(file, opts) {
    opts = opts || {};
    var maxDim = opts.maxDim || THUMB_DIM;
    return drawSourceToCanvas(file, { rotation: opts.rotation || 0, crop: opts.crop, maxDim: maxDim }).then(function (drawn) {
      return canvasToBlob(drawn.canvas, "image/jpeg", JPEG_QUALITY).then(function (blob) {
        return { blob: blob, width: drawn.width, height: drawn.height, downscaled: drawn.downscaled, previewOnly: true };
      });
    });
  }

  function cropPixelSize(origW, origH, rotation, crop) {
    var rot = rotatedSize(origW, origH, rotation || 0);
    var c = crop || { x: 0, y: 0, w: 1, h: 1 };
    var w = Math.max(1, Math.round((c.w || 1) * rot.width));
    var h = Math.max(1, Math.round((c.h || 1) * rot.height));
    return { width: w, height: h, pixels: w * h, rotWidth: rot.width, rotHeight: rot.height };
  }

  function sizeFrame(info) {
    var width = info.width || 0, height = info.height || 0, bytes = info.bytes || 0;
    var sidesOk = width >= MIN_SIDE && height >= MIN_SIDE;
    var underPixels = width * height <= MAX_PIXELS;
    var underBytes = bytes <= MAX_UPLOAD_BYTES;
    var tone = "green";
    var reasons = [];
    if (!sidesOk) { tone = "red"; reasons.push("A side is under " + MIN_SIDE + " px (Klein minimum)."); }
    if (!underBytes) { tone = "red"; reasons.push("File is over the 32 MiB Pollinations image upload cap."); }
    if (sidesOk && underBytes && !underPixels) { tone = "yellow"; reasons.push("Over Klein’s ~2.4 MP output cap (" + MAX_PIXELS.toLocaleString() + " pixels). The input can still be sent at full quality."); }
    if (tone === "green") reasons.push("Within Klein min 256 px/side, under 32 MiB, and at or under ~2.4 MP.");
    return { tone: tone, width: width, height: height, pixels: width * height, bytes: bytes, sidesOk: sidesOk, underPixels: underPixels, underBytes: underBytes, reasons: reasons };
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
    THUMB_DIM: THUMB_DIM,
    JPEG_EXPORT_QUALITY: JPEG_EXPORT_QUALITY,
    MIN_SIDE: MIN_SIDE,
    MAX_PIXELS: MAX_PIXELS,
    MAX_UPLOAD_BYTES: MAX_UPLOAD_BYTES,
    cloneFile: cloneFile,
    exportFullQuality: exportFullQuality,
    makeThumb: makeThumb,
    cropPixelSize: cropPixelSize,
    sizeFrame: sizeFrame,
    isIdentityTransform: isIdentityTransform,
    formatMb: formatMb,
    sniffImageType: sniffImageType,
    readHeader: readHeader,
    decodeToBitmap: decodeToBitmap,
    decodeHeic: decodeHeic,
    applyTransform: applyTransform,
    nativeDimensions: nativeDimensions,
    rotatedSize: rotatedSize,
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

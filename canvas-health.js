// Canvas health recorder. The canvas sometimes breaks or crashes after long use and a
// reload fixes it; this collects what is needed to find out why, without the user doing
// anything. Every 30 s it notes memory use and how many nodes / pictures / videos are on
// the page (kept in this browser). It sends a short report to the server log when:
//   - a script error happens (at most 10 per page),
//   - memory use passes 70 % / 85 % of what the tab may use (Chrome only),
//   - the page freezes for more than 20 s,
//   - the last page ended without closing normally (crashed tab, or discarded by the browser).
// Reports only go to the server log (journalctl -u laowu | grep client-log).
(function () {
  "use strict";

  const ENDPOINT = "/api/account/client-log";
  const PREFIX = "lw-health:";
  const BEAT_MS = 30_000;
  const DEAD_AFTER_MS = 3 * 60_000;
  const MAX_ERRORS = 10;
  const sid = Math.random().toString(36).slice(2, 10);
  const startedAt = Date.now();
  let errors = 0;
  const seen = new Set();
  const memoryLevels = new Set();

  const storage = {
    get(key) { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { return null; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {} },
    remove(key) { try { localStorage.removeItem(key); } catch (_) {} },
    keys() { try { return Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)); } catch (_) { return []; } },
  };

  const mb = (bytes) => Math.round(bytes / 1048576);

  function snapshot() {
    const memory = performance.memory;
    const canvas = document.querySelector(".laowu-canvas-viewport");
    const images = canvas ? [...canvas.querySelectorAll("img")] : [];
    let decoded = 0;
    let originals = 0;
    for (const img of images) {
      if (img.complete && img.naturalWidth) decoded += img.naturalWidth * img.naturalHeight * 4;
      if (img.dataset.canvasImageSource === "original") originals += 1;
    }
    let total = null;
    let imageNodes = null;
    let videoNodes = null;
    try {
      const nodes = globalThis.__laowuUnsavedCanvas?.()?.nodes;
      if (Array.isArray(nodes)) {
        total = nodes.length;
        imageNodes = nodes.filter((n) => n.type === "image").length;
        videoNodes = nodes.filter((n) => n.type === "video").length;
      }
    } catch (_) {}
    return {
      minutes: Math.round((Date.now() - startedAt) / 60_000),
      heapMB: memory ? mb(memory.usedJSHeapSize) : null,
      heapLimitMB: memory ? mb(memory.jsHeapSizeLimit) : null,
      nodes: total,
      imageNodes,
      videoNodes,
      shownNodes: document.querySelectorAll("[data-node-id]").length,
      shownImages: images.length,
      shownOriginals: originals,
      decodedMB: mb(decoded),
      shownVideos: canvas ? canvas.querySelectorAll("video").length : 0,
      visible: document.visibilityState,
    };
  }

  function send(kind, data) {
    const body = JSON.stringify({ kind, sid, page: location.pathname, ua: navigator.userAgent.slice(0, 160), ...data });
    try {
      fetch(ENDPOINT, { method: "POST", credentials: "same-origin", keepalive: body.length < 60_000, headers: { "Content-Type": "application/json" }, body }).catch(() => {});
    } catch (_) {}
  }

  // The last pages that never said goodbye (older than 3 min, so not another open tab).
  function reportUncleanExits() {
    const now = Date.now();
    for (const key of storage.keys()) {
      const entry = storage.get(key);
      if (!entry || key === PREFIX + sid) continue;
      if (entry.clean) { storage.remove(key); continue; }
      if (now - entry.t < DEAD_AFTER_MS) continue;
      storage.remove(key);
      if (now - entry.t > 3 * 86_400_000) continue;
      send("unclean-exit", { lastSeenMinutesAgo: Math.round((now - entry.t) / 60_000), wasDiscarded: document.wasDiscarded === true, frozen: entry.frozen === true, last: entry.snap });
    }
  }

  function beat(extra) {
    const snap = snapshot();
    storage.set(PREFIX + sid, { t: Date.now(), clean: false, snap, ...extra });
    const { heapMB, heapLimitMB } = snap;
    if (heapMB && heapLimitMB) {
      for (const level of [0.7, 0.85]) {
        if (heapMB / heapLimitMB >= level && !memoryLevels.has(level)) {
          memoryLevels.add(level);
          send("memory", { level, snap });
        }
      }
    }
  }

  function onError(message, detail) {
    const text = String(message || "").slice(0, 300);
    if (!text || /ResizeObserver loop/i.test(text) || seen.has(text) || errors >= MAX_ERRORS) return;
    seen.add(text);
    errors += 1;
    send(detail.kind, { message: text, ...detail.data, snap: snapshot() });
  }

  window.addEventListener("error", (event) => {
    if (!(event instanceof ErrorEvent)) return;
    onError(event.message, { kind: "error", data: { source: `${String(event.filename || "").split("/").pop()}:${event.lineno}:${event.colno}`, stack: String(event.error?.stack || "").slice(0, 500) } });
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    const message = reason instanceof Error ? reason.message : typeof reason === "string" ? reason : "";
    if (reason?.name === "AbortError") return;
    onError(message, { kind: "rejection", data: { stack: String(reason?.stack || "").slice(0, 500) } });
  });

  // 2026-12-17: the last few things the user did, sent with a crash so it can be made to happen again
  // (a user crashed the canvas by double-clicking generated text, selecting a lot and clicking outside,
  // and it could not be repeated here). Only what was clicked or which key, never any text.
  const trail = [];
  function describe(el) {
    if (el && el.nodeType === 3) el = el.parentElement;
    if (!el || el.nodeType !== 1) return "?";
    const node = el.closest ? el.closest("[data-node-id]") : null;
    const parts = [];
    if (node) parts.push(String(node.getAttribute("data-node-id") || "").split("-")[0] + "-node");
    if (el.isContentEditable) parts.push("editing");
    else if (el.nodeName === "TEXTAREA" || el.nodeName === "INPUT") parts.push(el.nodeName.toLowerCase());
    if (!node) parts.push(el.closest && el.closest(".laowu-canvas-viewport") ? "canvas" : String(el.nodeName || "").toLowerCase());
    return parts.join("/");
  }
  function note(text) {
    trail.push({ t: Date.now(), s: text });
    if (trail.length > 12) trail.shift();
  }
  function keyName(e) {
    if (e.isComposing) return "ime";
    const mod = e.ctrlKey || e.metaKey ? "mod+" : "";
    return mod + (String(e.key || "").length === 1 ? (mod ? String(e.key).toLowerCase() : "char") : String(e.key || "?"));
  }
  const watch = (type, text) => document.addEventListener(type, (e) => { try { note(text(e)); } catch (_) {} }, true);
  watch("pointerdown", (e) => `down ${describe(e.target)}`);
  watch("dblclick", (e) => `dblclick ${describe(e.target)}`);
  watch("pointerup", (e) => {
    const sel = typeof getSelection === "function" ? String(getSelection() || "").length : 0;
    return `up ${describe(e.target)}${sel ? ` sel=${sel}` : ""}`;
  });
  watch("keydown", (e) => `key ${keyName(e)} ${describe(e.target)}`);
  for (const type of ["paste", "cut", "dragstart", "drop", "compositionstart"]) watch(type, (e) => `${type} ${describe(e.target)}`);

  // The page's error screen (React Router's boundary in the bundle) calls this once it catches a
  // render error. Those errors never reach window "error", so before this nothing was reported.
  let crashes = 0;
  globalThis.__lwCrashReport = (error, componentStack) => {
    if (crashes >= 3) return;
    crashes += 1;
    const now = Date.now();
    const short = (text) => String(text || "").replace(/https?:\/\/[^\s)]*\//g, "");
    send("crash", {
      message: String(error && error.message || error || "").slice(0, 300),
      name: String(error && error.name || ""),
      stack: short(error && error.stack).slice(0, 600),
      components: short(componentStack).replace(/\s+/g, " ").trim().slice(0, 600),
      trail: trail.map((x) => `${((now - x.t) / 1000).toFixed(1)}s ${x.s}`).join("; ").slice(-600),
      snap: snapshot(),
    });
  };

  // Main thread frozen (a timer 5 s apart comes back more than 20 s late while the page is in front).
  // 2026-12-06: most stalls in the log were the computer sleeping (lid closed), not the page.
  // During sleep the wall clock runs on but performance.now() stands still, so a sleep shows
  // up as a large gap between the two; only count the time performance.now() also saw. Ticks
  // right after the page was hidden or frozen by the browser are skipped too.
  const monoNow = () => (typeof performance.now === "function" ? performance.now() : Date.now());
  let lastWall = Date.now();
  let lastMono = monoNow();
  let pausedSinceTick = false;
  let stallReported = false;
  const markPaused = () => { pausedSinceTick = true; };
  document.addEventListener("visibilitychange", markPaused);
  setInterval(() => {
    const wall = Date.now();
    const mono = monoNow();
    const lateWall = wall - lastWall - 5_000;
    const late = mono - lastMono - 5_000;
    lastWall = wall;
    lastMono = mono;
    const skip = pausedSinceTick || lateWall - late > 10_000;
    pausedSinceTick = false;
    if (!skip && late > 20_000 && document.visibilityState === "visible" && !stallReported) {
      stallReported = true;
      send("stall", { lateSeconds: Math.round(late / 1000), wallLateSeconds: Math.round(lateWall / 1000), snap: snapshot() });
    }
  }, 5_000);

  // The canvas reports failed picture / video saves into browser storage here (at most 5 per page).
  let reports = 0;
  globalThis.__lwHealthReport = (kind, data) => {
    if (reports >= 5) return;
    reports += 1;
    send(kind, { ...data, snap: snapshot() });
  };

  window.addEventListener("pagehide", () => storage.set(PREFIX + sid, { t: Date.now(), clean: true }));
  document.addEventListener("freeze", () => { markPaused(); beat({ frozen: true }); });
  document.addEventListener("resume", () => { markPaused(); beat(); });

  reportUncleanExits();
  beat();
  setInterval(() => beat(), BEAT_MS);
})();

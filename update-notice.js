// "New version" reminder. After a deploy, pages that are already open keep running the old
// files until they are refreshed. Every 5 minutes (and when the tab comes back into view)
// this fetches index.html again; if it now points at files this page did not load (a new
// ?v= or a new bundle name), it asks the user to save and refresh. "保存并刷新" saves the
// open project first (same as the left Save button) and only reloads once that worked.
// The new index.html may carry a short list of what changed (12-10, user's request):
//   <script type="application/json" id="lw-update-notes">{"for":"index-….js?v=…","items":["…"]}</script>
// It is shown under the title, but only when "for" names the bundle that index.html loads, so a list
// left over from an earlier release is never shown for a later one.
// Since 12-11 the block also carries "version" (user's numbering: v1.1, then +0.1 each release);
// the dialog shows it at the right of 「这次更新」, and the settings dialog shows the page's own.
(function () {
  "use strict";

  const CHECK_MS = 5 * 60_000;
  const MIN_GAP_MS = 60_000;
  const SNOOZE_MS = 30 * 60_000;
  const SAVE_WAIT_MS = 20_000;
  const ASSET = /^\.\/(?:assets\/[^"?#]+|[^"#]+\?v=[^"#]+)$/;

  // The page's own files as written in index.html: "./assets/index-….js?v=…", "./theme.css?v=…".
  function assetsInHtml(html) {
    const found = new Set();
    for (const match of String(html).matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="([^"]+)"/g)) {
      if (ASSET.test(match[1])) found.add(match[1]);
    }
    return found;
  }
  function loadedAssets() {
    const found = new Set();
    for (const el of document.querySelectorAll("script[src], link[href]")) {
      const value = el.getAttribute("src") || el.getAttribute("href");
      if (value && ASSET.test(value)) found.add(value);
    }
    return found;
  }
  const NOTES = /<script\b[^>]*\bid="lw-update-notes"[^>]*>([\s\S]*?)<\/script>/;
  const MAX_NOTES = 6;
  // The notes block, only when its "for" names the bundle this html loads.
  function notesBlock(html) {
    const text = String(html || "");
    const match = text.match(NOTES);
    if (!match) return null;
    let data;
    try { data = JSON.parse(match[1]); } catch (_) { return null; }
    const target = typeof data?.for === "string" ? data.for.trim() : "";
    if (!target || !text.includes(`./assets/${target}"`)) return null;
    return data;
  }
  // 2026-12-11 用户定的版本号（v1.1 起，每次上线加 0.1）写在同一块里，弹窗标题行右边显示。
  function versionInHtml(html) {
    const version = notesBlock(html)?.version;
    return typeof version === "string" && /^v\d+(\.\d+)*$/.test(version.trim()) ? version.trim() : "";
  }
  function notesInHtml(html) {
    const data = notesBlock(html);
    if (!data) return [];
    return (Array.isArray(data.items) ? data.items : [])
      .filter((item) => typeof item === "string" && item.trim())
      .map((item) => item.trim().slice(0, 80))
      .slice(0, MAX_NOTES);
  }
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Only files that are new count; extra tags the app added itself are ignored.
  function changedAssets(html, loaded) {
    const fresh = assetsInHtml(html);
    if (![...fresh].some((value) => value.startsWith("./assets/index-"))) return [];
    return [...fresh].filter((value) => !loaded.has(value));
  }

  // Read after the page has finished parsing: this script runs from the middle of index.html, and
  // the stylesheets below it would otherwise look like new files and trigger the reminder.
  let loaded = null;
  const loadedNow = () => loaded || (loaded = loadedAssets());
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", loadedNow, { once: true });
  else loadedNow();
  let lastCheck = 0;
  let snoozeUntil = 0;
  let dialog = null;

  let checking = false;
  async function check() {
    if (dialog || checking || Date.now() < snoozeUntil) return false;
    lastCheck = Date.now();
    checking = true;
    let changed, notes, version;
    try {
      const response = await fetch(new URL("./", location.href), { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) return false;
      const html = await response.text();
      changed = changedAssets(html, loadedNow());
      if (!changed.length) return false;
      notes = notesInHtml(html);
      version = versionInHtml(html);
    } catch (_) {
      return false;
    } finally {
      checking = false;
    }
    show(notes, version);
    return true;
  }

  function generatingCount() {
    try {
      const canvas = globalThis.__laowuUnsavedCanvas && globalThis.__laowuUnsavedCanvas();
      return (canvas?.nodes || []).filter((node) => node?.metadata?.status === "loading").length;
    } catch (_) {
      return 0;
    }
  }

  // Same look as the rest of the site: ink-black primary button, cool-grey lines, the kitty
  // logo, and the pink/lavender kitty silhouettes from the login page.
  // 2026-12-17 (user: "文字明显一点，现在有点看不清"): wider box, bigger and heavier text, the update
  // list on a light grey panel with a black title and a blue version tag. Pages only pick this up
  // once they run this file, so the first release shown in this look is the one after v2.1.
  const css = `
.lw-update-mask{position:fixed;inset:0;z-index:2147483200;display:flex;align-items:center;justify-content:center;padding:16px;background:rgb(15 23 42 / .22);backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px);animation:lw-update-fade .16s ease-out}
.lw-update{--u-bg:var(--lw-white);--u-ink:var(--lw-ink-cool-900);--u-muted:var(--lw-slate-cool-500);--u-line:var(--lw-cool-gray-180);--u-soft:var(--lw-cool-gray-50);--u-hover:var(--lw-cool-gray-80);--u-kitty-a:#fce7f3;--u-kitty-b:#ede9fe;--u-warn:var(--lw-amber-600);--u-accent:#2d6bf5;--u-err:var(--lw-red-wine-700);--u-err-bg:var(--lw-red-tint-50);box-sizing:border-box;position:relative;width:100%;max-width:420px;overflow:hidden;outline:none;border:1px solid var(--u-line);border-radius:16px;background:var(--u-bg);color:var(--u-ink);font:400 13px/1.6 var(--lw-font-ui,-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif);box-shadow:0 18px 50px rgb(15 23 42 / .18);animation:lw-update-rise .2s cubic-bezier(.2,.8,.2,1)}
.dark .lw-update{--u-bg:var(--lw-ink-cool-850);--u-ink:var(--lw-cool-gray-60);--u-muted:var(--lw-cool-gray-350);--u-line:var(--lw-ink-cool-700);--u-soft:var(--lw-ink-cool-950);--u-hover:var(--lw-ink-cool-800);--u-kitty-a:#3a2232;--u-kitty-b:#2a2540;--u-warn:var(--lw-amber-500);--u-accent:#6d9bff;--u-err:var(--lw-red-tint-300);--u-err-bg:var(--lw-red-wine-950);box-shadow:0 18px 50px rgb(0 0 0 / .5)}
.lw-update *{box-sizing:border-box}
.lw-update-kitties{position:absolute;inset:0 0 auto;height:130px;pointer-events:none}
.lw-update-kitties i{position:absolute;display:block;background:linear-gradient(140deg,var(--u-kitty-a),var(--u-kitty-b));-webkit-mask:url(./kitty.png) center/contain no-repeat;mask:url(./kitty.png) center/contain no-repeat}
.lw-update-body{position:relative;padding:28px 26px 22px}
.lw-update-logo{display:block;width:76px;height:76px;margin:-6px auto 14px;object-fit:contain}
.lw-update h2{margin:0;text-align:center;font-size:20px;font-weight:700;line-height:28px;color:inherit}
.lw-update-lead{margin:6px 0 0;text-align:center;font-size:14px;line-height:1.6;color:var(--u-muted)}
.lw-update-notes{margin:18px 0 0;padding:14px 16px 15px;border:1px solid var(--u-line);border-radius:12px;background:var(--u-soft);text-align:left}
.lw-update-notes-title{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 10px;font-size:14px;font-weight:700;line-height:20px;color:var(--u-ink)}
.lw-update-ver{padding:1px 8px;border-radius:999px;background:rgb(45 107 245 / .1);color:var(--u-accent);font-size:12px;font-weight:700;line-height:18px;font-variant-numeric:tabular-nums}
.lw-update-notes ul{margin:0;padding:0;list-style:none}
.lw-update-notes li{position:relative;padding-left:16px;font-size:14.5px;font-weight:500;line-height:1.65;color:var(--u-ink);overflow-wrap:anywhere}
.lw-update-notes li+li{margin-top:8px}
.lw-update-notes li::before{content:"";position:absolute;left:2px;top:.66em;width:6px;height:6px;border-radius:50%;background:var(--u-accent)}
.lw-update-notes li.has-tag{display:flex;align-items:flex-start;gap:8px;padding-left:0}
.lw-update-notes li.has-tag::before{display:none}
.lw-update-notes li.has-tag>span:last-child{flex:1;min-width:0}
.lw-update-tag{flex:none;margin-top:2px;padding:0 7px;border-radius:6px;font-size:12px;font-weight:700;line-height:20px;color:var(--u-tag);background:var(--u-tag-bg)}
.lw-update-tag.is-new{--u-tag:#15803d;--u-tag-bg:#dcfce7}
.lw-update-tag.is-up{--u-tag:#2d6bf5;--u-tag-bg:rgb(45 107 245 / .12)}
.lw-update-tag.is-better{--u-tag:#7c3aed;--u-tag-bg:#ede9fe}
.lw-update-tag.is-fix{--u-tag:#dc2626;--u-tag-bg:#fee2e2}
.lw-update-tag.is-change{--u-tag:#475569;--u-tag-bg:#e2e8f0}
.dark .lw-update-tag.is-new{--u-tag:#4ade80;--u-tag-bg:rgb(74 222 128 / .14)}
.dark .lw-update-tag.is-up{--u-tag:#6d9bff;--u-tag-bg:rgb(109 155 255 / .16)}
.dark .lw-update-tag.is-better{--u-tag:#a78bfa;--u-tag-bg:rgb(167 139 250 / .16)}
.dark .lw-update-tag.is-fix{--u-tag:#f87171;--u-tag-bg:rgb(248 113 113 / .16)}
.dark .lw-update-tag.is-change{--u-tag:#cbd5e1;--u-tag-bg:rgb(203 213 225 / .14)}
.lw-update-key{margin:0 2px;font-weight:700;color:#ea580c;white-space:nowrap}
.dark .lw-update-key{color:#fb923c}
.lw-update-notes+.lw-update-rows{margin-top:12px}
.lw-update-rows{margin:18px 0 0;padding:4px 14px;list-style:none;border-radius:12px;background:var(--u-soft)}
.lw-update-rows li{display:flex;align-items:center;gap:10px;min-height:40px;font-size:14px}
.lw-update-rows li+li{border-top:1px solid var(--u-line)}
.lw-update-rows .k{flex:none;width:52px;color:var(--u-muted);font-weight:600}
.lw-update-rows .v{flex:1;min-width:0;display:flex;align-items:center;gap:7px;font-weight:600}
.lw-update-rows .v svg{flex:none}
.lw-update-rows .is-ok svg{color:var(--u-muted)}
.lw-update-rows .is-warn{color:var(--u-warn)}
.lw-update-rows .is-bad{color:var(--u-err)}
.lw-update-error{margin:12px 0 0;padding:8px 10px;border-radius:8px;background:var(--u-err-bg);color:var(--u-err);font-size:12px;line-height:1.5}
.lw-update-actions{display:grid;grid-template-columns:1fr 1.4fr;gap:10px;margin-top:20px}
.lw-update button{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:40px;padding:0 14px;border:1px solid var(--u-line);border-radius:10px;background:transparent;color:var(--u-muted);font:inherit;font-size:14px;font-weight:600;cursor:pointer;transition:background .12s,color .12s}
.lw-update button:hover{background:var(--u-soft);color:var(--u-ink)}
.lw-update button:focus-visible{outline:2px solid var(--u-ink);outline-offset:2px}
.lw-update button.is-primary{border-color:var(--u-ink);background:var(--u-ink);color:var(--u-bg);font-weight:700}
.lw-update button.is-primary:hover{opacity:.88;background:var(--u-ink);color:var(--u-bg)}
.lw-update button:disabled{cursor:default;opacity:.8}
.lw-update-hint{margin:12px 0 0;text-align:center;font-size:12px;color:var(--u-muted)}
.lw-update-spin{width:13px;height:13px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:lw-update-spin .7s linear infinite}
@keyframes lw-update-fade{from{opacity:0}}
@keyframes lw-update-rise{from{opacity:0;transform:translateY(6px) scale(.985)}}
@keyframes lw-update-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.lw-update-mask,.lw-update,.lw-update-spin{animation:none}}
.dark .lw-update-mask{background:rgb(0 0 0 / .45)}
`;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  const svg = (d, size = 15) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON_OK = svg('<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>');
  const ICON_DOT = svg('<circle cx="12" cy="12" r="9"/><path d="M12 8v4.5M12 16h.01"/>');
  const ICON_BUSY = svg('<path d="M12 3a9 9 0 1 0 9 9"/>');
  const ICON_REFRESH = svg('<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>');
  // [left %, top px, size px, rotate deg, opacity] — a few kitties in the header, like the login page.
  const KITTIES = [[8, 22, 30, -14, .9], [24, 74, 20, 10, .7], [72, 16, 22, 12, .8], [86, 62, 34, -8, .9], [32, 14, 16, -18, .55], [64, 86, 14, 16, .5]];

  // Canvas row: what will happen to the open project when the user clicks the main button.
  const SAVE_ROWS = {
    saving: ["is-warn", ICON_BUSY, "正在保存…"],
    dirty: ["is-warn", ICON_DOT, "有未保存的修改，刷新前自动保存"],
    error: ["is-bad", ICON_DOT, "上次保存失败，刷新前再试一次"],
    saved: ["is-ok", ICON_OK, "已全部保存"],
  };
  function saveRowHtml(state) {
    const [tone, icon, text] = SAVE_ROWS[state] || SAVE_ROWS.saved;
    return `<span class="k">画布</span><span class="v ${tone}">${icon}<span>${text}</span></span>`;
  }
  function renderSaveRow() {
    const row = dialog?.querySelector("[data-row=save]");
    if (row) row.innerHTML = saveRowHtml(globalThis.__lwSaveStatus?.state);
  }

  // 2026-12-17 (user: "文字明显一点，可以用不同色"): a line that starts with 新增：/升级：/优化：/修复：/调整：
  // gets that word as a coloured tag, and what is written in 「」 shows in bold orange (user: 重要的用橙色)
  // without the brackets.
  // Both read as plain Chinese in older pages, which print the line as it is.
  const NOTE_TAGS = { 新增: "new", 升级: "up", 优化: "better", 修复: "fix", 调整: "change" };
  function noteHtml(note) {
    let text = String(note);
    const lead = text.match(/^(新增|升级|优化|修复|调整)[：:]\s*/);
    if (lead) text = text.slice(lead[0].length);
    const body = escapeHtml(text).replace(/「([^「」]{1,40})」/g, '<strong class="lw-update-key">$1</strong>');
    return lead
      ? `<li class="has-tag"><span class="lw-update-tag is-${NOTE_TAGS[lead[1]]}">${lead[1]}</span><span>${body}</span></li>`
      : `<li>${body}</li>`;
  }
  function notesHtml(notes, version) {
    if (!Array.isArray(notes) || !notes.length) return "";
    return `<div class="lw-update-notes"><p class="lw-update-notes-title">这次更新${version ? `<span class="lw-update-ver">${escapeHtml(version)}</span>` : ""}</p><ul>${notes.map(noteHtml).join("")}</ul></div>`;
  }

  function dialogHtml({ busy = 0, saveState, notes = [], version = "" } = {}) {
    return `<div class="lw-update" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="lw-update-title" aria-describedby="lw-update-lead">
<div class="lw-update-kitties" aria-hidden="true">${KITTIES.map(([x, y, size, rot, op]) => `<i style="left:${x}%;top:${y}px;width:${size}px;height:${size}px;rotate:${rot}deg;opacity:${op}"></i>`).join("")}</div>
<div class="lw-update-body">
<img class="lw-update-logo" src="./kitty.png" alt="">
<h2 id="lw-update-title">老屋作坊有新版本了</h2>
<p class="lw-update-lead" id="lw-update-lead">刷新就能用上新版本，画布会先自动保存，不会丢失。</p>
${notesHtml(notes, version)}
<ul class="lw-update-rows">
<li data-row="save">${saveRowHtml(saveState)}</li>
${busy ? `<li><span class="k">生成中</span><span class="v is-warn">${ICON_BUSY}<span>${busy} 个任务未完成，刷新会中断</span></span></li>` : ""}
</ul>
<p class="lw-update-error" hidden></p>
<div class="lw-update-actions"><button type="button" data-act="later">稍后提醒</button><button type="button" class="is-primary" data-act="reload">${ICON_REFRESH}保存并刷新</button></div>
<p class="lw-update-hint">稍后提醒：30 分钟后再弹出</p>
</div>
</div>`;
  }

  function show(notes = [], version = "") {
    if (dialog) return; // never two at once: the one underneath could not be closed
    dialog = document.createElement("div");
    dialog.className = "lw-update-mask";
    dialog.innerHTML = dialogHtml({ busy: generatingCount(), saveState: globalThis.__lwSaveStatus?.state, notes, version });
    dialog.addEventListener("click", (event) => {
      const act = event.target.closest?.("button")?.dataset.act;
      if (act === "later") later();
      else if (act === "reload") saveAndReload();
    });
    document.addEventListener("keydown", onKey, true);
    globalThis.addEventListener?.("laowu-save-status", renderSaveRow);
    document.body.appendChild(dialog);
    dialog.firstElementChild.focus({ preventScroll: true });
  }
  function close() {
    document.removeEventListener("keydown", onKey, true);
    globalThis.removeEventListener?.("laowu-save-status", renderSaveRow);
    dialog?.remove();
    dialog = null;
  }
  function later() {
    snoozeUntil = Date.now() + SNOOZE_MS;
    close();
  }
  function onKey(event) {
    if (event.key === "Escape") { event.stopPropagation(); later(); }
  }

  function setBusy(button, text) {
    button.disabled = true;
    button.innerHTML = `<span class="lw-update-spin" aria-hidden="true"></span>${text}`;
  }

  // Saves through the left Save button so the app's own save path (and its folder handling) is
  // used; waits for the autosave status (window.__lwSaveStatus) to say "saved".
  async function saveAndReload() {
    const button = dialog.querySelector('[data-act="reload"]');
    const error = dialog.querySelector(".lw-update-error");
    error.hidden = true;
    const state = () => globalThis.__lwSaveStatus?.state;
    const save = document.querySelector('.pointer-events-auto.flex.w-14.flex-col button[aria-label="保存"]');
    if (save && ["dirty", "error", "saving"].includes(state())) {
      setBusy(button, "正在保存…");
      if (state() !== "saving") save.click();
      const until = Date.now() + SAVE_WAIT_MS;
      let sawSaving = state() === "saving";
      await new Promise((resolve) => setTimeout(resolve, 300));
      sawSaving = sawSaving || state() === "saving" || state() === "saved";
      while (state() === "saving" && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, 200));
      // While something is generating the canvas keeps changing, so a finished save can already
      // read "dirty" again: that save still went through. Only an error or no save at all fails.
      const saved = state() === "saved" || (sawSaving && state() === "dirty");
      if (!saved) {
        error.textContent = "保存没有成功，请点左上角工程名，在菜单里手动「保存」后再刷新。";
        renderSaveRow();
        error.hidden = false;
        button.innerHTML = `${ICON_REFRESH}重试`;
        button.disabled = false;
        return;
      }
    }
    setBusy(button, "正在刷新…");
    location.reload();
  }

  setInterval(() => { if (document.visibilityState === "visible") check(); }, CHECK_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - lastCheck > MIN_GAP_MS) check();
  });

  // Local preview only: http://127.0.0.1:4176/?update-demo opens the dialog to check its look
  // (again after opening a project, so it can be seen on top of the canvas).
  if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname || "") && new URLSearchParams(location.search || "").has("update-demo")) {
    const demo = () => setTimeout(() => { if (!dialog) { const page = document.documentElement.outerHTML; show(notesInHtml(page), versionInHtml(page)); } }, 1500);
    demo();
    globalThis.addEventListener?.("hashchange", demo);
  }

  // This page's own version (the notes block sits just above this script), for the settings dialog.
  let version = "";
  try {
    const own = JSON.parse(document.getElementById?.("lw-update-notes")?.textContent || "{}").version;
    if (typeof own === "string" && /^v\d+(\.\d+)*$/.test(own.trim())) version = own.trim();
  } catch (_) {}

  globalThis.__lwUpdateNotice = { check, changedAssets, assetsInHtml, notesInHtml, versionInHtml, dialogHtml, version };
})();

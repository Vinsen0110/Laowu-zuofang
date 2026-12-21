// 2026-12-10：顺滑打字光标（用户要的「顺滑光标」，样式按用户截图：「外面稍微有点光晕，然后闪烁的」）。
// 输入框、提示词框里的原生光标藏起来，换成一根会滑动的细线，外面一圈同色的淡光晕：打字、点位置、按方向键时
// 滑过去，不再一格一格跳；停下来柔和地闪。颜色跟着面板主题色（用户：「光标颜色可以跟着当前板块的主题色吗」）：
// 读输入框自己的 caret-color——生图面板粉色（--lw-prompt-caret）、视频蓝、文本绿（theme.css 的 lw-kind-*），
// 没设颜色的输入框用品牌蓝。中文输入法拼字时也用这根光标（用户发现拼字时变成细细的原生光标、没光晕，问为什么不一样），
// 只有浏览器在拼字时给不出光标位置（选区不是一个点）才临时露出同色的原生光标；选中文字时不显示。
// 设置 → 外观「顺滑打字光标」可关（存在本机 localStorage）；系统开了「减少动态效果」时默认关。
// 只画在 pointer-events:none 的浮层上，不碰页面结构。
// （同一批里还做过画布上跟着鼠标走的小圆圈和拖尾，用户说看着奇怪，已整个去掉。）
(function () {
  "use strict";
  if (window.lwSmoothCaret) return;

  const KEY = "lw-smooth-caret";
  const reduced = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const state = { caret: !reduced };
  try {
    const v = localStorage.getItem(KEY);
    if (v != null) state.caret = v === "on";
  } catch {}

  // :root + the class three times: the panel colour rules in theme.css are !important too, and more specific than one class.
  const css = document.createElement("style");
  css.textContent = `
:root .lw-caret-host.lw-caret-host.lw-caret-host{caret-color:transparent!important}
:root .lw-caret-host.lw-caret-host.lw-caret-host.is-composing{caret-color:var(--lw-caret-c,#2d6bf5)!important}
.lw-caret{--lw-caret-c:var(--lw-brand-blue-500,#2d6bf5);position:fixed;left:0;top:0;z-index:2147483000;width:2.5px;height:16px;border-radius:2px;background:var(--lw-caret-c);box-shadow:0 0 3px color-mix(in srgb,var(--lw-caret-c) 65%,transparent),0 0 9px color-mix(in srgb,var(--lw-caret-c) 35%,transparent);pointer-events:none;opacity:0;will-change:transform;transition:transform 95ms cubic-bezier(.22,.8,.3,1),height 95ms ease}
.dark .lw-caret{--lw-caret-c:#6c9dff;box-shadow:0 0 4px color-mix(in srgb,var(--lw-caret-c) 75%,transparent),0 0 11px color-mix(in srgb,var(--lw-caret-c) 40%,transparent)}
.lw-caret.is-on{opacity:1;animation:lw-caret-blink 1.1s ease-in-out infinite}
.lw-caret.is-on.is-alt{animation-name:lw-caret-blink-b}
.lw-caret.is-jump{transition:none}
.lw-caret.is-covered{visibility:hidden}
@keyframes lw-caret-blink{0%,45%{opacity:1}60%,88%{opacity:0}100%{opacity:1}}
@keyframes lw-caret-blink-b{0%,45%{opacity:1}60%,88%{opacity:0}100%{opacity:1}}
`;
  document.head.appendChild(css);

  const raf = window.requestAnimationFrame.bind(window);
  const FIELD_TYPES = new Set(["text", "search", "url", "email", "tel", ""]);
  const MIRROR_PROPS = ["direction", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "fontStyle",
    "fontVariant", "fontVariantLigatures", "fontVariantNumeric", "fontVariantEastAsian", "fontWeight", "fontStretch",
    "fontSize", "fontSizeAdjust", "fontKerning", "fontOpticalSizing", "lineHeight", "fontFamily", "fontFeatureSettings",
    "fontVariationSettings", "textRendering", "textAlign", "textTransform", "textIndent", "textDecoration", "letterSpacing",
    "wordSpacing", "tabSize", "whiteSpace", "wordBreak", "overflowWrap", "lineBreak", "textSpacingTrim", "textAutospace",
    "webkitFontSmoothing"];
  const NO_COLOR = /^(auto|transparent|rgba\(0, 0, 0, 0\))$/;

  const caret = document.createElement("div");
  caret.className = "lw-caret";
  caret.setAttribute("aria-hidden", "true");
  let mirror = null;
  let host = null; // the focused editable
  let composing = false;
  let edits = 0;
  let lastSig = "";
  let last = null; // { x, y, h, rect }
  let caretLoop = 0;
  let lastCover = 0;

  function editable(el) {
    if (!el || el.disabled || el.readOnly || el.closest?.("[data-lw-native-caret]")) return false;
    if (el.nodeName === "TEXTAREA") return true;
    if (el.nodeName === "INPUT") return FIELD_TYPES.has(String(el.getAttribute("type") || "").toLowerCase());
    return !!el.isContentEditable;
  }

  // The field's own caret colour (the panel's theme colour); a field that sets none gets the brand blue.
  function themeColor(el) {
    const cs = getComputedStyle(el);
    const c = String(cs.caretColor || "").trim();
    return !c || NO_COLOR.test(c) || c === cs.color ? "" : c;
  }

  function prevCodePointIndex(str, idx) {
    if (idx >= 2) {
      const lo = str.charCodeAt(idx - 1);
      const hi = str.charCodeAt(idx - 2);
      if (lo >= 0xdc00 && lo <= 0xdfff && hi >= 0xd800 && hi <= 0xdbff) return idx - 2;
    }
    return Math.max(0, idx - 1);
  }

  function nextCodePointIndex(str, idx) {
    if (idx + 1 < str.length) {
      const hi = str.charCodeAt(idx);
      const lo = str.charCodeAt(idx + 1);
      if (hi >= 0xd800 && hi <= 0xdbff && lo >= 0xdc00 && lo <= 0xdfff) return idx + 2;
    }
    return Math.min(str.length, idx + 1);
  }

  function setMirrorText(text) {
    if (mirror._text !== text || !mirror.firstChild) {
      mirror.textContent = text;
      mirror._text = text;
    }
  }

  function fieldCaret(el) {
    const cs = getComputedStyle(el);
    const isInput = el.nodeName === "INPUT";
    if (!mirror) {
      mirror = document.createElement("div");
      mirror.setAttribute("aria-hidden", "true");
      document.body.appendChild(mirror);
    }
    const bt = parseFloat(cs.borderTopWidth) || 0;
    const bl = parseFloat(cs.borderLeftWidth) || 0;
    const br = parseFloat(cs.borderRightWidth) || 0;
    const pl = parseFloat(cs.paddingLeft) || 0;
    const pr = parseFloat(cs.paddingRight) || 0;
    const rawW = parseFloat(cs.width);
    const cssInner = Number.isFinite(rawW)
      ? (cs.boxSizing === "border-box" ? rawW - bl - br : rawW + pl + pr)
      : el.clientWidth;
    const frac = Number.isFinite(cssInner) ? cssInner - Math.round(cssInner) : 0;
    const innerW = Math.max(1, (el.clientWidth || cssInner || 1) + (el.clientWidth && Math.abs(frac) < 0.5 ? frac : 0));

    const s = mirror.style;
    for (const p of MIRROR_PROPS) {
      if (p in cs) s[p] = cs[p];
    }
    s.position = "fixed";
    s.visibility = "hidden";
    s.pointerEvents = "none";
    s.top = "0";
    s.left = "0";
    s.margin = "0";
    s.boxSizing = "border-box";
    s.borderStyle = "none";
    s.borderWidth = "0";
    s.width = `${innerW}px`;
    s.height = "auto";
    s.overflow = isInput ? "visible" : "hidden";
    s.whiteSpace = isInput ? "pre" : "pre-wrap";
    if (!isInput) s.overflowWrap = cs.overflowWrap === "normal" ? "break-word" : cs.overflowWrap;

    const val = el.value || "";
    const pos = Math.max(0, Math.min(val.length, el.selectionEnd ?? val.length));
    const rtl = cs.direction === "rtl";
    const defaultLineH = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 14) * 1.35;
    const range = document.createRange();
    let dx = pl;
    let dy = parseFloat(cs.paddingTop) || 0;
    let lineH = defaultLineH;
    let measured = false;

    if (pos < val.length && val[pos] !== "\n") {
      setMirrorText(val);
      const mRect = mirror.getBoundingClientRect();
      range.setStart(mirror.firstChild, pos);
      range.setEnd(mirror.firstChild, nextCodePointIndex(val, pos));
      const rects = range.getClientRects();
      if (rects.length && rects[0].height > 0) {
        const r = rects[0];
        dx = (rtl ? r.right : r.left) - mRect.left;
        dy = r.top - mRect.top;
        lineH = r.height;
        measured = true;
      }
    }
    if (!measured && pos > 0 && val[pos - 1] !== "\n") {
      setMirrorText(val);
      const mRect = mirror.getBoundingClientRect();
      range.setStart(mirror.firstChild, prevCodePointIndex(val, pos));
      range.setEnd(mirror.firstChild, pos);
      const rects = range.getClientRects();
      if (rects.length && rects[rects.length - 1].height > 0) {
        const r = rects[rects.length - 1];
        dx = (rtl ? r.left : r.right) - mRect.left;
        dy = r.top - mRect.top;
        lineH = r.height;
        measured = true;
      }
    }
    if (!measured) {
      setMirrorText(val.slice(0, pos) + "\u200b" + val.slice(pos));
      const mRect = mirror.getBoundingClientRect();
      range.setStart(mirror.firstChild, pos);
      range.setEnd(mirror.firstChild, pos + 1);
      const rects = range.getClientRects();
      if (rects.length) {
        const r = rects[0];
        dx = (rtl ? r.right : r.left) - mRect.left;
        dy = r.top - mRect.top;
        lineH = r.height || defaultLineH;
      }
    }

    let top = dy + bt - el.scrollTop;
    if (isInput) {
      const pt = parseFloat(cs.paddingTop) || 0;
      const pb = parseFloat(cs.paddingBottom) || 0;
      top = bt + pt + Math.max(0, (el.clientHeight - pt - pb - lineH) / 2);
    }
    const left = dx + bl - el.scrollLeft;
    const rect = el.getBoundingClientRect();
    const scale = el.offsetWidth ? rect.width / el.offsetWidth : 1;
    return { x: rect.left + left * scale, y: rect.top + top * scale, h: lineH * scale, scale, rect };
  }

  function editorCaret(el) {
    const sel = getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed || !el.contains(sel.anchorNode)) return null;
    const range = sel.getRangeAt(0);
    const rect = el.getBoundingClientRect();
    const scale = el.offsetWidth ? rect.width / el.offsetWidth : 1;
    const rects = range.getClientRects();
    let r = rects.length ? rects[rects.length - 1] : null;
    if (!r || (!r.height && !r.width && !r.top)) {
      // An empty line or editor gives no rect: use the element the caret sits in (or before).
      const node = sel.anchorNode.nodeType === 1 ? sel.anchorNode.childNodes[sel.anchorOffset] || sel.anchorNode : sel.anchorNode.parentElement;
      const box = (node && node.nodeType === 1 ? node : el).getBoundingClientRect();
      const cs = getComputedStyle(el);
      const lineH = (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4) * scale;
      const inner = node === el || !node || node.nodeType !== 1;
      r = {
        left: inner ? box.left + ((parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.borderLeftWidth) || 0)) * scale : box.left,
        top: inner ? box.top + ((parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.borderTopWidth) || 0)) * scale : box.top,
        height: inner ? lineH : box.height || lineH,
      };
    }
    return { x: r.left, y: r.top, h: r.height, scale, rect };
  }

  function hideCaret() {
    caret.classList.remove("is-on", "is-alt", "is-covered");
    last = null;
    lastSig = "";
  }

  // Composing and the browser gives no single caret position: show the native caret (same colour) instead of none.
  function nativeCaret(on) {
    host?.classList.toggle("is-composing", on);
  }

  function placeCaret() {
    if (!host || document.hidden || !state.caret) return hideCaret();
    let pos = null;
    if (host.nodeName === "TEXTAREA" || host.nodeName === "INPUT") {
      if (host.selectionStart !== host.selectionEnd) {
        nativeCaret(composing);
        return hideCaret();
      }
      const r = host.getBoundingClientRect();
      const sig = `${edits}|${host.value.length}|${host.selectionEnd}|${host.scrollTop}|${host.scrollLeft}|${host.clientWidth}|${host.clientHeight}|${r.left}|${r.top}|${r.width}|${r.height}`;
      if (sig === lastSig && last) return;
      lastSig = sig;
      pos = fieldCaret(host);
    } else {
      pos = editorCaret(host);
      if (!pos) {
        nativeCaret(composing);
        return hideCaret();
      }
    }
    nativeCaret(false);
    const { rect } = pos;
    // Outside the field's visible box (scrolled away) or the window: no caret.
    if (pos.y + pos.h < rect.top - 1 || pos.y > rect.bottom + 1 || pos.x < rect.left - 2 || pos.x > rect.right + 2
        || pos.y > innerHeight || pos.y + pos.h < 0) return hideCaret();
    const width = Math.max(1.5, Math.min(3.5, 2.5 * pos.scale));
    const moved = !last || Math.abs(last.x - pos.x) > 0.3 || Math.abs(last.y - pos.y) > 0.3 || Math.abs(last.h - pos.h) > 0.3;
    if (!moved) return;
    // The field itself moved (canvas pan/zoom, panel opened) or the caret came from far away: jump, don't slide.
    const fieldMoved = last && (Math.abs(last.rect.left - rect.left) > 0.5 || Math.abs(last.rect.top - rect.top) > 0.5 || Math.abs(last.rect.width - rect.width) > 0.5);
    const far = !last || Math.hypot(last.x - pos.x, last.y - pos.y) > 320 * pos.scale;
    if (fieldMoved || far) caret.classList.add("is-jump");
    caret.style.width = `${width}px`;
    caret.style.height = `${pos.h}px`;
    // Drawn from the gap rightwards (like the native caret), so it does not cover the letter before it.
    caret.style.transform = `translate3d(${pos.x - 0.5}px, ${pos.y}px, 0)`;
    if (fieldMoved || far) {
      void caret.offsetWidth;
      caret.classList.remove("is-jump");
    }
    // Each move starts the blink again (two identical animations, swapped), so it stays lit while typing.
    // The animation is never switched off mid-way: some browsers then leave the caret stuck on the dark frame.
    caret.classList.add("is-on");
    caret.classList.toggle("is-alt");
    last = { x: pos.x, y: pos.y, h: pos.h, rect: { left: rect.left, top: rect.top, width: rect.width } };
  }

  // A dialog or menu that opens over the field while it keeps focus (e.g. the update notice) hides the caret,
  // like the native one, instead of the caret floating on top of it. Checked a few times a second.
  function checkCovered(now) {
    if (now - lastCover < 150) return;
    lastCover = now;
    if (!last || !caret.classList.contains("is-on")) return caret.classList.remove("is-covered");
    const x = Math.min(last.x + 1, last.rect.left + last.rect.width - 2);
    const hit = document.elementFromPoint(x, last.y + last.h / 2);
    const covered = !!hit && hit !== host && !host.contains(hit) && !hit.contains(host);
    caret.classList.toggle("is-covered", covered);
  }

  function caretTick(now) {
    caretLoop = 0;
    if (!host) return;
    placeCaret();
    checkCovered(now || performance.now());
    caretLoop = raf(caretTick);
  }

  function attach(el) {
    if (host === el) return;
    detach();
    if (!state.caret || !editable(el)) return;
    host = el;
    // Read the colour before the class hides the native caret.
    const color = themeColor(el);
    if (color) {
      caret.style.setProperty("--lw-caret-c", color);
      el.style.setProperty("--lw-caret-c", color);
    } else {
      caret.style.removeProperty("--lw-caret-c");
    }
    el.classList.add("lw-caret-host");
    if (!caret.isConnected) document.body.appendChild(caret);
    hideCaret();
    if (!caretLoop) caretLoop = raf(caretTick);
  }

  function detach() {
    if (host) {
      host.classList.remove("lw-caret-host", "is-composing");
      host.style.removeProperty("--lw-caret-c");
    }
    host = null;
    composing = false;
    hideCaret();
  }

  document.addEventListener("focusin", (e) => attach(e.target), true);
  document.addEventListener("focusout", (e) => {
    if (e.target === host) setTimeout(() => { if (document.activeElement !== host) detach(); }, 0);
  }, true);
  window.addEventListener("focus", () => attach(document.activeElement));
  document.addEventListener("input", (e) => { if (e.target === host || host?.contains(e.target)) edits += 1; }, true);
  document.addEventListener("compositionstart", (e) => {
    if (!host || !(e.target === host || host.contains(e.target))) return;
    // The same glowing caret follows the word being built; placeCaret falls back to the native one if it must.
    composing = true;
  }, true);
  document.addEventListener("compositionend", (e) => {
    if (!host || !(e.target === host || host.contains(e.target))) return;
    composing = false;
    nativeCaret(false);
    edits += 1;
  }, true);

  const onFonts = () => {
    lastSig = "";
    if (host && !caretLoop) caretLoop = raf(caretTick);
  };
  document.fonts?.ready?.then(onFonts, () => {});
  document.fonts?.addEventListener?.("loadingdone", onFonts);

  // ---------------- 设置开关（外观） ----------------
  window.lwSmoothCaret = {
    on: () => state.caret,
    set(on) {
      state.caret = !!on;
      try { localStorage.setItem(KEY, on ? "on" : "off"); } catch {}
      if (!on) detach();
      else if (document.activeElement) attach(document.activeElement);
    },
  };
  if (document.activeElement) attach(document.activeElement);
})();

// 界面小动效（2026-12-15，v1.9；照 LiquidGlass-Vue 的效果自己写的，没用它的代码）。后台和画布共用。
//
// 一、lwGlide：分段切换的「跟手滑块」。
// 选中项底下的那块底色改成一块会移动的滑块：点别的项，滑块带一点回弹滑过去；
// 按住选中项拖动，滑块跟着手走，松手落在哪一项就选哪一项（等于点了那一项，原来的点击逻辑照旧）。
//
// 用法：lwGlide.attach(box, { items, active, key, axis })
//   items  选项的选择器（相对 box），比如 ":scope > .tab"
//   active 选中项要满足的选择器，比如 ".is-on" 或 '[aria-pressed="true"]'
//   key    同一个切换条被整个重画时，用它记住上次滑块在哪，好接着滑过去
//   axis   "x"（默认，横排）、"y"（竖排）或 "auto"（看选项排成横的还是竖的，窄窗口下会变的用这个）
// 只负责算位置：滑块本身是 box 的 ::before，长什么样由各页面的 CSS 决定（用 --glide-x/y/w/h 四个变量）。
//
// 二、lwRoll(el, key)：数字滚动。el 里是一段带数字的文字（比如 ¥45.74），和上次同一个 key 显示的不一样时，
// 每一位数字从旧值滚到新值，滚完换回纯文字。第一次见到、没变、或系统设置了「减少动态效果」时什么都不做。
(function () {
  "use strict";
  if (window.lwGlide && window.lwRoll) return;

  const last = new Map(); // key -> 上次滑块的位置
  const opts = new WeakMap(); // box -> 选项
  const holding = new WeakSet(); // 刚松手、还没替用户点下去的切换条：先别让滑块弹回原处
  let swallowClick = false;

  // 滑块的位置和动画（各页面只管它的颜色、圆角、阴影：写在「.xxx.has-glide::before」里）
  const EASE = "cubic-bezier(.34,1.56,.64,1)";
  const BASE = `
.glide-box{position:relative;isolation:isolate}
.has-glide::before{content:"";position:absolute;left:0;top:0;z-index:0;width:var(--glide-w,0);height:var(--glide-h,0);transform:translate(var(--glide-x,0),var(--glide-y,0));pointer-events:none;transition:transform .5s ${EASE},width .5s ${EASE},height .5s ${EASE}}
.has-glide.glide-instant::before{transition:none}
.has-glide.is-glide-drag::before{transition:none;transform:translate(var(--glide-x,0),var(--glide-y,0)) scale(1.04,.94)}
.has-glide.is-glide-drag,.has-glide.is-glide-drag *{cursor:grabbing!important;user-select:none}
.has-glide>*{position:relative;z-index:1;-webkit-user-drag:none}
@media (prefers-reduced-motion:reduce){.has-glide::before{transition:none}}
lw-roll-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
lw-roll-col{position:relative;display:inline-block;height:var(--roll-h,1.2em);line-height:var(--roll-h,1.2em);clip-path:inset(0 -.2em)}
lw-roll-ghost{visibility:hidden}
lw-roll-stack{position:absolute;left:0;right:0;top:0;display:flex;flex-direction:column;align-items:center;transition:transform .9s cubic-bezier(.34,1.3,.64,1)}
lw-roll-d{display:block;height:var(--roll-h,1.2em);line-height:var(--roll-h,1.2em)}`;
  const addBase = () => {
    if (document.getElementById("lw-motion-css")) return;
    const style = document.createElement("style");
    style.id = "lw-motion-css";
    style.textContent = BASE;
    document.head.appendChild(style);
  };

  const rectOf = (el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const put = (box, r) => {
    const s = box.style;
    s.setProperty("--glide-x", `${r.x}px`);
    s.setProperty("--glide-y", `${r.y}px`);
    s.setProperty("--glide-w", `${r.w}px`);
    s.setProperty("--glide-h", `${r.h}px`);
  };
  const itemsOf = (box) => [...box.querySelectorAll(opts.get(box).items)].filter((el) => el.offsetWidth > 0);
  const activeOf = (box) => itemsOf(box).find((el) => el.matches(opts.get(box).active)) || null;
  // 不要过渡，直接放到位（第一次出现、窗口大小变了的时候用）
  const instant = (box, r) => {
    box.classList.add("glide-instant");
    put(box, r);
    void box.offsetWidth;
    box.classList.remove("glide-instant");
  };

  function update(box, { jump = false } = {}) {
    const o = opts.get(box);
    if (!o || holding.has(box) || box.classList.contains("is-glide-drag")) return;
    const on = activeOf(box);
    if (!on) { box.classList.remove("has-glide"); return; }
    const to = rectOf(on);
    if (!box.classList.contains("has-glide")) {
      // 刚出现：如果这个切换条刚被重画，从上次的位置滑过来；否则直接放到位
      const from = last.get(o.key);
      instant(box, from && !jump ? from : to);
      box.classList.add("has-glide");
    }
    if (jump) instant(box, to); else put(box, to);
    last.set(o.key, to);
  }

  function wireDrag(box) {
    box.addEventListener("dragstart", (e) => { if (box.classList.contains("has-glide")) e.preventDefault(); });
    box.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.pointerType === "touch") return; // 手机上横着划是滚动，不抢
      const on = activeOf(box);
      if (!on || !on.contains(e.target)) return;
      const axis = opts.get(box).axis;
      const all = itemsOf(box);
      const vertical = axis === "y" || (axis === "auto" && all.length > 1 && all[0].offsetTop !== all[all.length - 1].offsetTop);
      const at = (ev) => (vertical ? ev.clientY : ev.clientX);
      const start = at(e);
      const from = rectOf(on);
      let dragging = false;
      let near = on;
      const move = (ev) => {
        const d = at(ev) - start;
        if (!dragging) {
          if (Math.abs(d) < 6) return;
          dragging = true;
          box.classList.add("is-glide-drag");
        }
        ev.preventDefault();
        const list = itemsOf(box);
        const a = rectOf(list[0]);
        const b = rectOf(list[list.length - 1]);
        const pos = vertical ? clamp(from.y + d, a.y, b.y + b.h - from.h) : clamp(from.x + d, a.x, b.x + b.w - from.w);
        put(box, vertical ? { ...from, y: pos } : { ...from, x: pos });
        const mid = pos + (vertical ? from.h : from.w) / 2;
        let best = Infinity;
        for (const el of list) {
          const r = rectOf(el);
          const dist = Math.abs((vertical ? r.y + r.h / 2 : r.x + r.w / 2) - mid);
          if (dist < best) { best = dist; near = el; }
        }
        list.forEach((el) => el.classList.toggle("is-glide-near", el === near));
      };
      const up = () => {
        removeEventListener("pointermove", move);
        removeEventListener("pointerup", up);
        removeEventListener("pointercancel", up);
        if (!dragging) return;
        holding.add(box);
        box.classList.remove("is-glide-drag");
        itemsOf(box).forEach((el) => el.classList.remove("is-glide-near"));
        // 从松手的地方弹到要选的那一项
        const to = rectOf(near);
        put(box, to);
        last.set(opts.get(box).key, to);
        // 松手后浏览器会补发一次点击（落在原来那项上），吞掉它，再替用户点要选的那一项
        swallowClick = true;
        setTimeout(() => {
          swallowClick = false;
          holding.delete(box);
          if (near !== on && near.isConnected) near.click();
          else if (box.isConnected) update(box);
        }, 0);
      };
      addEventListener("pointermove", move, { passive: false });
      addEventListener("pointerup", up);
      addEventListener("pointercancel", up);
    });
  }

  function attach(box, o) {
    if (!box) return;
    if (opts.has(box)) return; // 已经接上了：之后选中项变了由下面的监听自己跟过去
    addBase();
    // 先让切换条成为定位参照，再量选项的位置（不然第一次量的是相对外层的坐标）
    box.classList.add("glide-box");
    opts.set(box, { items: o.items, active: o.active, key: o.key || o.items, axis: o.axis || "x" });
    // 选中项换了（页面自己改 class / aria-pressed）就跟过去
    new MutationObserver((records) => {
      if (records.some((r) => r.target !== box)) update(box);
    }).observe(box, { subtree: true, attributes: true, attributeFilter: ["class", "aria-pressed", "aria-selected"] });
    // 字体加载完、窗口变宽变窄、角标出现，选项位置会变：直接放到位，不做动画
    let size = `${box.offsetWidth}x${box.offsetHeight}`;
    if (window.ResizeObserver) new ResizeObserver(() => {
      const now = `${box.offsetWidth}x${box.offsetHeight}`;
      if (now === size) return;
      size = now;
      update(box, { jump: true });
    }).observe(box);
    wireDrag(box);
    update(box);
  }

  // ---------- 数字滚动 ----------
  const shown = new Map(); // key -> 上次显示的文字
  const isDigit = (c) => c >= "0" && c <= "9";
  const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const DIGITS = "0123456789".split("").map((d) => `<lw-roll-d>${d}</lw-roll-d>`).join("");
  // 每格高度（em）= 这段文字自己的行高，滚的时候整行不会变高、不会把下面的内容顶下去
  function lineEm(el) {
    const cs = window.getComputedStyle?.(el);
    const lh = parseFloat(cs?.lineHeight);
    const fs = parseFloat(cs?.fontSize);
    return lh > 0 && fs > 0 ? Math.round((lh / fs) * 1000) / 1000 : 1.2;
  }
  function roll(el, key) {
    if (!el) return;
    // 正在滚的元素里是一堆数字列，真正的值记在 data-roll-text 里
    const text = el.dataset.rollText ?? el.textContent;
    const prev = shown.get(key);
    shown.set(key, text);
    if (prev == null || prev === text || !/\d/.test(text) || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    addBase();
    // 右对齐：个位对个位、小数对小数；新多出来的位从 0 滚上来
    const old = text.length >= prev.length ? " ".repeat(text.length - prev.length) + prev : prev.slice(prev.length - text.length);
    const step = lineEm(el);
    const token = `${Date.now()}${Math.random()}`;
    el.dataset.rollToken = token;
    el.dataset.rollText = text;
    // 用自定义标签，不会被页面上 span / b / i 的样式误伤；读屏软件只读完整的新数字
    el.innerHTML = `<lw-roll-sr>${esc(text)}</lw-roll-sr>` + [...text].map((c, i) => {
      if (!isDigit(c)) return `<lw-roll-ch aria-hidden="true">${esc(c)}</lw-roll-ch>`;
      const from = isDigit(old[i]) ? Number(old[i]) : 0;
      return `<lw-roll-col aria-hidden="true"><lw-roll-ghost>${c}</lw-roll-ghost><lw-roll-stack data-to="${c}" style="transform:translateY(${-from * step}em)">${DIGITS}</lw-roll-stack></lw-roll-col>`;
    }).join("");
    el.style?.setProperty("--roll-h", `${step}em`);
    void el.offsetWidth;
    el.querySelectorAll("lw-roll-stack").forEach((s) => { s.style.transform = `translateY(${-Number(s.dataset.to) * step}em)`; });
    setTimeout(() => {
      if (el.dataset.rollToken !== token) return;
      el.textContent = text;
      el.style?.removeProperty("--roll-h");
      if (el.getAttribute?.("style") === "") el.removeAttribute("style");
      delete el.dataset.rollToken;
      delete el.dataset.rollText;
    }, 1100);
  }

  addEventListener("click", (e) => {
    if (!swallowClick) return;
    swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  window.lwGlide = { attach, update };
  window.lwRoll = roll;
})();

// 2026-12-05：用户要求加一点冬天下雪的元素。登录/欢迎页（.lw-gate）飘雪；画布里也飘一点稀疏的雪，
// 落在点阵背景上、压在节点下面，不挡点击；头像菜单里「画布飘雪」可以关（存在本机 localStorage）。
// 只在 12、1、2 月出现，过了冬天自动消失，不用再改代码。
(function () {
  "use strict";
  const month = new Date().getMonth();
  if (month !== 11 && month > 1) return;

  const css = document.createElement("style");
  css.textContent = ".lw-snow{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}.lw-gate-side>.lw-snow{z-index:-1}";
  const KEY = "lw-canvas-snow";
  let canvasOn = true;
  try { canvasOn = localStorage.getItem(KEY) !== "off"; } catch {}
  document.head.appendChild(css);

  const still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const layers = [];
  let raf = 0;
  let last = 0;

  // dark：左侧深色图片墙，带柔光的白雪、更密；light：右侧登录区，少量淡蓝色六角雪花；
  // canvas：画布里，稀疏的柔光雪粒夹着几片六角雪花。
  function makeLayer(host, before, kind) {
    const canvas = document.createElement("canvas");
    canvas.className = "lw-snow";
    canvas.setAttribute("aria-hidden", "true");
    host.insertBefore(canvas, before);
    const layer = { host, canvas, ctx: canvas.getContext("2d"), kind, flakes: [], w: 0, h: 0 };
    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, kind === "canvas" ? 1.5 : 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      layer.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const want = Math.round((w * h) / ({ dark: 5500, light: 30000, canvas: 26000 })[kind]);
      while (layer.flakes.length < want) layer.flakes.push(flake(w, h, true, kind));
      layer.flakes.length = want;
      layer.w = w; layer.h = h;
      if (still) draw(layer);
    };
    layer.ro = new ResizeObserver(resize);
    layer.ro.observe(host);
    resize();
    layers.push(layer);
  }

  function flake(w, h, anywhere, kind) {
    // 左边：多数是小雪粒，少数大雪片；右边：少量六角雪花
    const star = kind === "light" || (kind === "canvas" && Math.random() < 0.18);
    const r = star ? 3.5 + Math.random() * 4.5 : Math.random() ** 2 * 3.4 + 0.8;
    return {
      star,
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : -r * 2,
      r,
      speed: star ? 12 + Math.random() * 10 : 14 + r * 11 + Math.random() * 8,
      rot: Math.random() * Math.PI,
      turn: (Math.random() - 0.5) * 0.8,
      sway: 6 + Math.random() * 14,
      phase: Math.random() * Math.PI * 2,
      spin: 0.4 + Math.random() * 0.8,
      alpha: 0.35 + Math.random() * 0.5,
    };
  }

  // 带柔光的雪球，先画好一张小图，每帧只贴图，省性能。
  function makeGlow(rgb) {
    const glow = document.createElement("canvas");
    glow.width = glow.height = 32;
    const g = glow.getContext("2d");
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, `rgba(${rgb},1)`);
    grad.addColorStop(0.35, `rgba(${rgb},.85)`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return glow;
  }
  const glow = makeGlow("255,255,255");
  const glowDay = makeGlow("120,146,196"); // 浅色画布上白雪看不见，用淡灰蓝

  function crystal(ctx, x, y, r, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);
      ctx.moveTo(0, -r * 0.55);
      ctx.lineTo(r * 0.28, -r * 0.8);
      ctx.moveTo(0, -r * 0.55);
      ctx.lineTo(-r * 0.28, -r * 0.8);
      ctx.rotate(Math.PI / 3);
    }
    ctx.stroke();
    ctx.restore();
  }

  function draw(layer) {
    const { ctx, w, h, flakes, kind } = layer;
    ctx.clearRect(0, 0, w, h);
    const night = document.documentElement.classList.contains("dark");
    ctx.strokeStyle = night ? "rgb(203,213,225)" : "rgb(45,107,245)";
    ctx.lineWidth = 1.1;
    ctx.lineCap = "round";
    const dot = kind === "dark" || night ? glow : glowDay;
    const fade = kind === "canvas" ? (night ? 0.55 : 0.45) : 1;
    for (const f of flakes) {
      const x = f.x + Math.sin(f.phase) * f.sway;
      if (!f.star) {
        ctx.globalAlpha = f.alpha * fade;
        const d = f.r * 3.2;
        ctx.drawImage(dot, x - d / 2, f.y - d / 2, d, d);
      } else {
        ctx.globalAlpha = f.alpha * (kind === "canvas" ? 0.28 : 0.32);
        crystal(ctx, x, f.y, f.r, f.rot);
      }
    }
    ctx.globalAlpha = 1;
  }

  function tick(now) {
    raf = 0;
    if (!layers.length || document.hidden) return;
    // Half the screen's frame rate is plenty for drifting snow, and while the canvas is being
    // dragged or zoomed the snow waits: those frames belong to the canvas.
    if (last && now - last < 30) { raf = requestAnimationFrame(tick); return; }
    if (document.querySelector('[data-canvas-interacting="true"]')) { last = now; raf = requestAnimationFrame(tick); return; }
    const dt = Math.min((now - (last || now)) / 1000, 0.05);
    last = now;
    for (const layer of layers) {
      for (const f of layer.flakes) {
        f.y += f.speed * dt;
        f.phase += f.spin * dt;
        f.rot += f.turn * dt;
        f.x += 4 * dt; // 一点点往右的风
        if (f.y > layer.h + f.r * 2) Object.assign(f, flake(layer.w, layer.h, false, layer.kind));
        if (f.x > layer.w + 20) f.x -= layer.w + 40;
      }
      draw(layer);
    }
    raf = requestAnimationFrame(tick);
  }

  function start() {
    if (still || raf || document.hidden) return;
    last = 0;
    raf = requestAnimationFrame(tick);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    for (const layer of layers) { layer.ro.disconnect(); layer.canvas.remove(); }
    layers.length = 0;
  }

  function sync() {
    const gate = document.querySelector(".lw-gate");
    // 画布视口：点阵背景是第一个子元素，节点层是第二个；雪插在两者之间。
    const view = !gate && canvasOn && document.querySelector(".laowu-canvas-viewport");
    if (layers.some((layer) => !layer.host.isConnected || (layer.kind === "canvas" ? layer.host !== view : !gate))) stop();
    if (layers.length) return;
    if (gate) {
      const art = gate.querySelector(".lw-gate-art");
      const side = gate.querySelector(".lw-gate-side");
      if (art) makeLayer(art, art.querySelector(".lw-gate-brand"), "dark");
      if (side) makeLayer(side, side.querySelector(".lw-gate-kitties")?.nextSibling || side.firstChild, "light");
    } else if (view && view.firstElementChild) {
      makeLayer(view, view.firstElementChild.nextSibling, "canvas");
    }
    if (layers.length) start();
  }

  // 头像菜单里的开关（account-ui.js 按 window.lwSnow 决定显示不显示这一项）。
  window.lwSnow = { canvasOn: () => canvasOn };
  document.addEventListener("click", (e) => {
    const btn = e.target.closest && e.target.closest('[data-act="snow"]');
    if (!btn) return;
    canvasOn = !canvasOn;
    try { localStorage.setItem(KEY, canvasOn ? "on" : "off"); } catch {}
    const state = btn.querySelector(".lw-am-kbd");
    if (state) state.textContent = canvasOn ? "开" : "关";
    sync();
  }, true);

  new MutationObserver(sync).observe(document.body, { childList: true });
  setInterval(sync, 1000); // 画布视口在很深的层级里，不用整树监听，每秒看一眼就够
  document.addEventListener("visibilitychange", () => (document.hidden ? null : start()));
  sync();
})();

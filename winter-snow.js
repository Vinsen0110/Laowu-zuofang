// 2026-12-05：用户要求加一点冬天下雪的元素。登录/欢迎页（.lw-gate）飘雪；画布里也飘一点稀疏的雪，
// 落在点阵背景上、压在节点下面，不挡点击；头像菜单里「画布飘雪」可以关（存在本机 localStorage）。
// 只在 12、1、2 月出现，过了冬天自动消失，不用再改代码。
// 2026-12-23：用户要「加点其他的动画、做得好一点，过完 2 月关」。开始页：雪会被鼠标拂开、不时一阵风、
// 底部慢慢积一层薄雪、左边偶尔划过流星；元旦（12/30–1/3）左边放烟花；春节（腊月到元宵）右边挂两盏
// 灯笼、左边放红金色烟花、雪里夹梅花。画布里只多几片梅花（春节），不放烟花，免得打扰干活。
// 本地预览别的日子：地址加 ?lwfx=2027-02-06（只认 localhost / 127.0.0.1）。
(function () {
  "use strict";
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const forced = local && new URLSearchParams(location.search).get("lwfx");
  const today = forced && !Number.isNaN(Date.parse(forced)) ? new Date(forced + "T12:00:00") : new Date();
  const month = today.getMonth();
  if (month !== 11 && month > 1) return;

  // 春节窗口：腊月二十左右到元宵。日期每年不同，按年份写死。
  const SPRING = { 2027: ["01-26", "02-20"], 2028: ["01-17", "02-09"], 2029: ["02-04", "02-27"] };
  const md = `${String(month + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const spring = !!SPRING[today.getFullYear()] && md >= SPRING[today.getFullYear()][0] && md <= SPRING[today.getFullYear()][1];
  const newYear = md >= "12-30" || md <= "01-03";
  const fireworksOn = spring || newYear;

  const css = document.createElement("style");
  css.textContent = `.lw-snow{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}.lw-gate-side>.lw-snow{z-index:-1}
.lw-fx-lanterns{position:absolute;top:0;left:0;right:0;height:0;z-index:0;pointer-events:none}
.lw-fx-lantern{position:absolute;top:0;width:64px;transform-origin:50% 0;animation:lw-fx-swing 3.6s cubic-bezier(.45,0,.55,1) infinite alternate;filter:drop-shadow(0 10px 18px rgb(220 38 38 / .28))}
.lw-fx-lantern.is-b{animation-duration:4.3s;animation-delay:-1.7s;width:54px}
.lw-fx-lantern svg{display:block;width:100%;height:auto;overflow:visible}
.lw-fx-lantern .glow{animation:lw-fx-glow 2.8s ease-in-out infinite alternate}
@keyframes lw-fx-swing{from{rotate:-5deg}to{rotate:5deg}}
@keyframes lw-fx-glow{from{opacity:.55}to{opacity:.95}}
@keyframes lw-fx-drop{from{translate:0 -100%;opacity:0}to{translate:0 0;opacity:1}}
.lw-fx-lanterns .lw-fx-hang{position:absolute;top:0;animation:lw-fx-drop .9s cubic-bezier(.34,1.56,.64,1) both}
@media (prefers-reduced-motion:reduce){.lw-fx-lantern,.lw-fx-lantern .glow,.lw-fx-lanterns .lw-fx-hang{animation:none}}
@media (max-width:860px){.lw-fx-lanterns{display:none}}
.lw-fx-cap{position:absolute;left:-3px;right:-3px;top:-13px;height:22px;pointer-events:none;z-index:3;transform-origin:50% 100%;animation:lw-fx-grow 80s cubic-bezier(.2,.7,.3,1) both;filter:drop-shadow(0 1.5px 1.5px rgb(90 110 150 / .32)) drop-shadow(0 0 3px rgb(160 180 215 / .35))}
.lw-fx-cap svg{display:block;width:100%!important;height:100%!important;max-width:none!important;overflow:visible}
.dark .lw-fx-cap{filter:drop-shadow(0 1px 2px rgb(0 0 0 / .5)) brightness(.92)}
@keyframes lw-fx-grow{from{transform:scaleY(.3)}to{transform:scaleY(1)}}
.lw-fx-charm{position:absolute;top:100%;width:26px;margin-left:-13px;pointer-events:none;z-index:3;transform-origin:50% 0;animation:lw-fx-swing 3.2s cubic-bezier(.45,0,.55,1) infinite alternate}
.lw-fx-charm svg{display:block;width:100%!important;height:auto!important;max-width:none!important;overflow:visible;filter:drop-shadow(0 3px 4px rgb(15 23 42 / .18))}
@media (prefers-reduced-motion:reduce){.lw-fx-cap,.lw-fx-charm{animation:none}}`;
  const KEY = "lw-canvas-snow";
  let canvasOn = true;
  try { canvasOn = localStorage.getItem(KEY) !== "off"; } catch {}
  document.head.appendChild(css);

  const still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const layers = [];
  let raf = 0;
  let last = 0;
  let clock = 0;
  const pointer = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0 };

  // dark：左侧深色图片墙，带柔光的白雪、更密；light：右侧登录区，少量淡蓝色六角雪花；
  // canvas：画布里，稀疏的柔光雪粒夹着几片六角雪花。
  function makeLayer(host, before, kind) {
    const canvas = document.createElement("canvas");
    canvas.className = "lw-snow";
    canvas.setAttribute("aria-hidden", "true");
    host.insertBefore(canvas, before);
    const layer = { host, canvas, ctx: canvas.getContext("2d"), kind, flakes: [], w: 0, h: 0, ground: null, sparks: [], rockets: [], flashes: [], star: null, nextShot: 4 + Math.random() * 6, nextStar: 6 + Math.random() * 10 };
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
      if (kind !== "canvas") {
        const cols = Math.ceil(w / GROUND_STEP) + 2;
        const old = layer.ground;
        layer.ground = new Float32Array(cols);
        // 每一段能堆多高略有起伏，堆满了像一道道小雪丘，不是一条平线；一打开就先有一层薄雪。
        layer.cap = new Float32Array(cols);
        const seed = Math.random() * 10;
        for (let i = 0; i < cols; i += 1) layer.cap[i] = GROUND_MAX[kind] * (0.62 + 0.22 * Math.sin(i * 0.11 + seed) + 0.16 * Math.sin(i * 0.37 + seed * 2));
        if (old) layer.ground.set(old.subarray(0, Math.min(cols, old.length)));
        else for (let i = 0; i < cols; i += 1) layer.ground[i] = layer.cap[i] * 0.6;
      }
      layer.w = w; layer.h = h;
      if (still) draw(layer);
    };
    layer.ro = new ResizeObserver(resize);
    layer.ro.observe(host);
    resize();
    layers.push(layer);
    return layer;
  }

  function flake(w, h, anywhere, kind) {
    // 左边：多数是小雪粒，少数大雪片；右边：少量六角雪花；春节时一部分换成梅花。
    const star = kind === "light" || (kind === "canvas" && Math.random() < 0.18);
    const plum = spring && kind !== "dark" && Math.random() < (kind === "light" ? 0.4 : 0.5) && (star || Math.random() < 0.08);
    const r = plum ? 4 + Math.random() * 3.5 : star ? 3.5 + Math.random() * 4.5 : Math.random() ** 2 * 3.4 + 0.8;
    return {
      star: star && !plum,
      plum,
      tint: Math.random() < 0.55 ? 0 : 1,
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : -r * 2,
      r,
      speed: plum ? 16 + Math.random() * 10 : star ? 12 + Math.random() * 10 : 14 + r * 11 + Math.random() * 8,
      rot: Math.random() * Math.PI,
      turn: (Math.random() - 0.5) * (plum ? 1.6 : 0.8),
      sway: 6 + Math.random() * 14,
      phase: Math.random() * Math.PI * 2,
      spin: 0.4 + Math.random() * 0.8,
      alpha: 0.35 + Math.random() * 0.5,
      vx: 0,
      vy: 0,
    };
  }

  // 带柔光的雪球，先画好一张小图，每帧只贴图，省性能。烟花的每种颜色也各画一张。
  function makeGlow(rgb, size = 32) {
    const glow = document.createElement("canvas");
    glow.width = glow.height = size;
    const g = glow.getContext("2d");
    const c = size / 2;
    const grad = g.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0, `rgba(${rgb},1)`);
    grad.addColorStop(0.35, `rgba(${rgb},.85)`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return glow;
  }
  const glow = makeGlow("255,255,255");
  const glowDay = makeGlow("120,146,196"); // 浅色画布上白雪看不见，用淡灰蓝
  const sprites = new Map();
  const sprite = (rgb) => { if (!sprites.has(rgb)) sprites.set(rgb, makeGlow(rgb, 24)); return sprites.get(rgb); };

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

  // 五瓣梅花：花瓣是五个圆，中间一点金色花蕊；侧着转的时候压扁一点，像在翻。
  const PLUM = [["244,163,181", "236,112,138"], ["232,86,108", "201,52,74"]];
  function blossom(ctx, x, y, r, rot, phase, tint) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.cos(phase)));
    const [a, b] = PLUM[tint];
    for (let i = 0; i < 5; i += 1) {
      const t = (i / 5) * Math.PI * 2;
      const px = Math.cos(t) * r * 0.52, py = Math.sin(t) * r * 0.52;
      const g = ctx.createRadialGradient(px * 0.4, py * 0.4, 0, px, py, r * 0.55);
      g.addColorStop(0, `rgb(${a})`);
      g.addColorStop(1, `rgb(${b})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgb(250,204,94)";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ---------- 积雪：底部一排小柱子，雪落到这里就加一点高度，慢慢化掉，画成一条柔和的雪线。
  const GROUND_STEP = 6;
  const GROUND_MAX = { dark: 24, light: 14 };
  function settle(layer, x, r) {
    const g = layer.ground;
    if (!g) return;
    const i = Math.round(x / GROUND_STEP) + 1;
    const add = r * 1.2;
    for (let k = -2; k <= 2; k += 1) {
      const j = i + k;
      if (j < 0 || j >= g.length) continue;
      g[j] = Math.min(layer.cap[j], g[j] + add * (1 - Math.abs(k) / 3));
    }
  }
  function groundAt(layer, x) {
    const g = layer.ground;
    if (!g) return 0;
    const i = Math.max(0, Math.min(g.length - 1, Math.round(x / GROUND_STEP) + 1));
    return g[i];
  }
  function drawGround(layer) {
    const { ctx, w, h, ground: g, kind } = layer;
    if (!g) return;
    let any = false;
    for (let i = 0; i < g.length; i += 1) if (g[i] > 0.4) { any = true; break; }
    if (!any) return;
    const night = document.documentElement.classList.contains("dark");
    ctx.beginPath();
    ctx.moveTo(-GROUND_STEP, h + 2);
    for (let i = 0; i < g.length; i += 1) {
      const x = (i - 1) * GROUND_STEP;
      const nx = i * GROUND_STEP;
      const y = h - g[i];
      const ny = h - (g[i + 1] ?? g[i]);
      ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
    ctx.lineTo(w + GROUND_STEP, h + 2);
    ctx.closePath();
    const top = h - GROUND_MAX[kind];
    const grad = ctx.createLinearGradient(0, top, 0, h);
    if (kind === "dark" || night) {
      grad.addColorStop(0, "rgba(255,255,255,.92)");
      grad.addColorStop(1, "rgba(214,226,245,.85)");
    } else {
      grad.addColorStop(0, "rgba(255,255,255,.95)");
      grad.addColorStop(1, "rgba(205,216,236,.9)");
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = grad;
    ctx.shadowColor = kind === "dark" || night ? "rgba(255,255,255,.55)" : "rgba(120,146,196,.35)";
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // ---------- 风：平时一点点往右，每隔十来秒来一阵，几秒钟里先变大再变小。
  const wind = { base: 4, amp: 0, start: 0, len: 1, next: 9 + Math.random() * 8 };
  function windNow() {
    if (clock >= wind.next && !wind.amp) {
      wind.amp = (18 + Math.random() * 26) * (Math.random() < 0.3 ? -0.6 : 1);
      wind.start = clock;
      wind.len = 3 + Math.random() * 2.5;
    }
    let gust = 0;
    if (wind.amp) {
      const p = (clock - wind.start) / wind.len;
      if (p >= 1) { wind.amp = 0; wind.next = clock + 9 + Math.random() * 10; }
      else gust = wind.amp * Math.sin(Math.PI * p) ** 2;
    }
    return wind.base + gust;
  }

  // ---------- 烟花（只在左边深色图片墙，元旦和春节）：升空带拖尾，炸开后受重力和空气阻力，最后闪几下熄灭。
  const PALETTE_NEW_YEAR = [["255,210,122", "255,170,80"], ["156,200,255", "255,255,255"], ["255,122,182", "255,190,220"], ["255,77,94", "255,170,150"], ["120,236,200", "200,255,240"]];
  const PALETTE_SPRING = [["255,210,122", "255,170,80"], ["255,77,94", "255,150,120"], ["255,64,64", "255,214,120"], ["255,180,90", "255,240,200"]];
  function launch(layer, x, y) {
    const { w, h } = layer;
    const tx = x ?? w * (0.18 + Math.random() * 0.64);
    const ty = y ?? h * (0.16 + Math.random() * 0.3);
    const sy = h + 8;
    const t = 0.9 + Math.random() * 0.35;
    const g = 220;
    layer.rockets.push({ x: tx + (Math.random() - 0.5) * 60, y: sy, tx, ty, vx: 0, vy: -((sy - ty) / t + 0.5 * g * t), g, trail: [] });
    layer.rockets.at(-1).vx = (tx - layer.rockets.at(-1).x) / t;
  }
  function burst(layer, x, y) {
    const palette = spring ? PALETTE_SPRING : PALETTE_NEW_YEAR;
    const [c1, c2] = palette[Math.floor(Math.random() * palette.length)];
    const roll = Math.random();
    const shape = roll < 0.1 ? "heart" : roll < 0.28 ? "ring" : roll < 0.45 ? "willow" : "peony";
    const n = shape === "ring" ? 54 : shape === "heart" ? 64 : 70 + Math.floor(Math.random() * 40);
    const S = 150 + Math.random() * 70;
    for (let i = 0; i < n && layer.sparks.length < 1100; i += 1) {
      let vx, vy;
      if (shape === "heart") {
        const t = (i / n) * Math.PI * 2;
        vx = 16 * Math.sin(t) ** 3;
        vy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        vx *= S / 17; vy *= S / 17;
      } else {
        const a = shape === "ring" ? (i / n) * Math.PI * 2 : Math.random() * Math.PI * 2;
        const s = shape === "ring" ? S : S * (0.35 + Math.random() * 0.65) ** 0.7;
        vx = Math.cos(a) * s; vy = Math.sin(a) * s;
      }
      const willow = shape === "willow";
      layer.sparks.push({
        x, y, px: x, py: y, vx, vy,
        life: 0, max: willow ? 2.4 + Math.random() * 0.8 : 1.3 + Math.random() * 0.8,
        drag: willow ? 1.6 : 2.4, g: willow ? 55 : 90,
        rgb: willow ? "255,200,110" : Math.random() < 0.7 ? c1 : c2,
        size: willow ? 1.6 : 1.8 + Math.random() * 1.2,
        tw: Math.random() * 10,
      });
    }
    layer.flashes.push({ x, y, life: 0, rgb: c1 });
  }
  function stepFireworks(layer, dt) {
    if (layer.kind !== "dark") return;
    if (fireworksOn && !still) {
      layer.nextShot -= dt;
      if (layer.nextShot <= 0) {
        const salvo = Math.random() < 0.22 ? 2 + Math.floor(Math.random() * 2) : 1;
        for (let i = 0; i < salvo; i += 1) setTimeout(() => layer.canvas.isConnected && launch(layer), i * 260);
        layer.nextShot = 2.2 + Math.random() * 2.8;
      }
    }
    for (let i = layer.rockets.length - 1; i >= 0; i -= 1) {
      const r = layer.rockets[i];
      r.trail.push(r.x, r.y);
      if (r.trail.length > 20) r.trail.splice(0, 2);
      r.vy += r.g * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      if (r.vy >= -10 || r.y <= r.ty) { burst(layer, r.x, r.y); layer.rockets.splice(i, 1); }
    }
    for (let i = layer.sparks.length - 1; i >= 0; i -= 1) {
      const p = layer.sparks[i];
      p.life += dt;
      if (p.life >= p.max) { layer.sparks.splice(i, 1); continue; }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k + p.g * dt;
      p.px = p.x; p.py = p.y;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.tw += dt * 22;
    }
    for (let i = layer.flashes.length - 1; i >= 0; i -= 1) {
      layer.flashes[i].life += dt;
      if (layer.flashes[i].life > 0.35) layer.flashes.splice(i, 1);
    }
    // 流星：整个冬天都有，二三十秒一颗，斜着划过上半部分。
    if (!still) {
      layer.nextStar -= dt;
      if (layer.nextStar <= 0 && !layer.star) {
        const fromLeft = Math.random() < 0.5;
        layer.star = { x: fromLeft ? layer.w * (0.05 + Math.random() * 0.4) : layer.w * (0.55 + Math.random() * 0.4), y: layer.h * (0.05 + Math.random() * 0.25), vx: (fromLeft ? 1 : -1) * (520 + Math.random() * 220), vy: 230 + Math.random() * 120, life: 0, max: 0.9 + Math.random() * 0.4 };
        layer.nextStar = 18 + Math.random() * 16;
      }
      if (layer.star) {
        const s = layer.star;
        s.life += dt; s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.life > s.max) layer.star = null;
      }
    }
  }
  function drawFireworks(layer) {
    if (layer.kind !== "dark" || (!layer.sparks.length && !layer.rockets.length && !layer.flashes.length && !layer.star)) return;
    const { ctx } = layer;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const f of layer.flashes) {
      const a = 1 - f.life / 0.35;
      const rr = 60 + f.life * 260;
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rr);
      g.addColorStop(0, `rgba(${f.rgb},${0.28 * a})`);
      g.addColorStop(1, `rgba(${f.rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(f.x - rr, f.y - rr, rr * 2, rr * 2);
    }
    ctx.lineCap = "round";
    for (const r of layer.rockets) {
      const t = r.trail;
      for (let i = 2; i < t.length; i += 2) {
        ctx.strokeStyle = `rgba(255,214,150,${(i / t.length) * 0.7})`;
        ctx.lineWidth = 1.6 * (i / t.length);
        ctx.beginPath(); ctx.moveTo(t[i - 2], t[i - 1]); ctx.lineTo(t[i], t[i + 1]); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(sprite("255,230,180"), r.x - 6, r.y - 6, 12, 12);
    }
    for (const p of layer.sparks) {
      const left = 1 - p.life / p.max;
      let a = Math.min(1, left * 1.6);
      if (left < 0.45) a *= 0.55 + 0.45 * Math.sin(p.tw); // 快熄灭时闪烁
      if (a <= 0.02) continue;
      ctx.globalAlpha = a * 0.85;
      ctx.strokeStyle = `rgb(${p.rgb})`;
      ctx.lineWidth = p.size * 0.8;
      ctx.beginPath(); ctx.moveTo(p.px, p.py); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.globalAlpha = a;
      const d = p.size * 5;
      ctx.drawImage(sprite(p.rgb), p.x - d / 2, p.y - d / 2, d, d);
    }
    if (layer.star) {
      const s = layer.star;
      const a = Math.sin(Math.PI * (s.life / s.max));
      const len = 0.16;
      const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * len, s.y - s.vy * len);
      g.addColorStop(0, `rgba(255,255,255,${0.9 * a})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.globalAlpha = 1;
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * len, s.y - s.vy * len); ctx.stroke();
      ctx.globalAlpha = a;
      ctx.drawImage(glow, s.x - 5, s.y - 5, 10, 10);
    }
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
      if (f.plum) {
        ctx.globalAlpha = (kind === "canvas" ? 0.5 : 0.62) * (0.7 + 0.3 * f.alpha);
        blossom(ctx, x, f.y, f.r, f.rot, f.phase, f.tint);
      } else if (!f.star) {
        ctx.globalAlpha = f.alpha * fade;
        const d = f.r * 3.2;
        ctx.drawImage(dot, x - d / 2, f.y - d / 2, d, d);
      } else {
        ctx.globalAlpha = f.alpha * (kind === "canvas" ? 0.28 : 0.32);
        crystal(ctx, x, f.y, f.r, f.rot);
      }
    }
    ctx.globalAlpha = 1;
    drawGround(layer);
    drawFireworks(layer);
  }

  function tick(now) {
    raf = 0;
    if (!layers.length || document.hidden) return;
    const gate = layers.some((l) => l.kind !== "canvas");
    // 画布里的雪用屏幕一半的帧率就够了，拖动或缩放画布时雪先停：那些帧留给画布。开始页（没有画布）
    // 跑满帧，烟花和拂雪才顺。
    if (!gate && last && now - last < 30) { raf = requestAnimationFrame(tick); return; }
    if (document.querySelector('[data-canvas-interacting="true"]')) { last = now; raf = requestAnimationFrame(tick); return; }
    const dt = Math.min((now - (last || now)) / 1000, 0.05);
    last = now;
    clock += dt;
    const breeze = windNow();
    const calm = Math.exp(-3 * dt);
    const pAge = now - pointer.t;
    for (const layer of layers) {
      let px = -1e4, py = -1e4;
      if (layer.kind !== "canvas" && pAge < 1500) {
        const box = layer.host.getBoundingClientRect();
        px = pointer.x - box.left; py = pointer.y - box.top;
      }
      const R = 120;
      const windK = layer.kind === "canvas" ? 0.4 : 1;
      for (const f of layer.flakes) {
        // 鼠标划过：附近的雪被推开，并跟着鼠标的方向带走一点。
        const dx = f.x - px, dy = f.y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 < R * R) {
          const d = Math.sqrt(d2) || 1;
          const k = 1 - d / R;
          f.vx += ((dx / d) * 240 * k + pointer.vx * 0.18 * k) * dt * 6;
          f.vy += ((dy / d) * 140 * k + pointer.vy * 0.12 * k) * dt * 6;
        }
        f.vx *= calm; f.vy *= calm;
        const depth = f.star || f.plum ? 0.8 : 0.5 + f.r / 4;
        f.y += (f.speed + f.vy) * dt;
        f.phase += f.spin * dt;
        f.rot += f.turn * dt;
        f.x += (breeze * windK * depth + f.vx) * dt;
        const floor = layer.h - groundAt(layer, f.x);
        if (layer.ground && !f.plum && f.y > floor - f.r * 0.5) {
          settle(layer, f.x, f.r * (f.star ? 0.5 : 1));
          Object.assign(f, flake(layer.w, layer.h, false, layer.kind));
        } else if (f.y > layer.h + f.r * 2) Object.assign(f, flake(layer.w, layer.h, false, layer.kind));
        if (f.x > layer.w + 20) f.x -= layer.w + 40;
        else if (f.x < -20) f.x += layer.w + 40;
      }
      if (layer.ground) {
        // 慢慢化：堆得越厚化得越快一点，所以会停在半满到满之间，偶尔被风吹薄。
        const melt = (layer.kind === "dark" ? 0.05 : 0.03) * dt;
        for (let i = 0; i < layer.ground.length; i += 1) layer.ground[i] = Math.max(0, layer.ground[i] - melt * (0.3 + layer.ground[i] / GROUND_MAX[layer.kind]));
      }
      stepFireworks(layer, dt);
      draw(layer);
    }
    pointer.vx *= calm; pointer.vy *= calm;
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
    document.querySelectorAll(".lw-fx-lanterns").forEach((n) => n.remove());
  }

  // ---------- 春节灯笼：挂在右边登录区顶上，绳子从页面顶边垂下来，轻轻摆。
  function lanternSvg(word, id) {
    return `<svg viewBox="0 0 64 120" aria-hidden="true"><defs>
<radialGradient id="lwl-body-${id}" cx="40%" cy="38%" r="70%"><stop offset="0" stop-color="#ff6b5b"/><stop offset=".55" stop-color="#e3262b"/><stop offset="1" stop-color="#a8101a"/></radialGradient>
<radialGradient id="lwl-glow-${id}" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffd27a" stop-opacity=".9"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>
<linearGradient id="lwl-gold-${id}" x1="0" x2="1"><stop offset="0" stop-color="#b8862b"/><stop offset=".5" stop-color="#f6d27a"/><stop offset="1" stop-color="#b8862b"/></linearGradient></defs>
<line x1="32" y1="-400" x2="32" y2="26" stroke="#8a6a3a" stroke-width="1.2"/>
<rect x="22" y="24" width="20" height="7" rx="2" fill="url(#lwl-gold-${id})"/>
<ellipse cx="32" cy="58" rx="27" ry="27" fill="url(#lwl-body-${id})"/>
<ellipse class="glow" cx="32" cy="56" rx="16" ry="18" fill="url(#lwl-glow-${id})"/>
<g fill="none" stroke="#7a0d14" stroke-opacity=".35" stroke-width="1"><ellipse cx="32" cy="58" rx="9" ry="27"/><ellipse cx="32" cy="58" rx="19" ry="27"/></g>
<text x="32" y="65" text-anchor="middle" font-size="19" font-weight="700" fill="#ffd98a" font-family="'Songti SC','STSong','SimSun',serif">${word}</text>
<rect x="22" y="84" width="20" height="7" rx="2" fill="url(#lwl-gold-${id})"/>
<line x1="32" y1="91" x2="32" y2="98" stroke="#f6d27a" stroke-width="2"/>
<g stroke="#e3262b" stroke-width="1.4" stroke-linecap="round"><line x1="28" y1="98" x2="27" y2="116"/><line x1="30" y1="98" x2="29.6" y2="118"/><line x1="32" y1="98" x2="32" y2="119"/><line x1="34" y1="98" x2="34.4" y2="118"/><line x1="36" y1="98" x2="37" y2="116"/></g>
<circle cx="32" cy="97" r="2.6" fill="#f6d27a"/></svg>`;
  }
  function hangLanterns(side) {
    if (!spring || side.querySelector(".lw-fx-lanterns")) return;
    const box = document.createElement("div");
    box.className = "lw-fx-lanterns";
    box.setAttribute("aria-hidden", "true");
    box.innerHTML = `<div class="lw-fx-hang" style="left:9%;top:-6px"><div class="lw-fx-lantern">${lanternSvg("福", "a")}</div></div>
<div class="lw-fx-hang" style="right:10%;left:auto;top:-14px;animation-delay:.15s"><div class="lw-fx-lantern is-b">${lanternSvg("春", "b")}</div></div>`;
    side.insertBefore(box, side.firstChild);
  }

  // ---------- 画布上的小窗口：顶上堆一层雪（顺着圆角往下包，挂几滴冰凌，打开后慢慢堆厚），
  // 顶部几个窗口底下垂小挂件（彩球、铃铛；春节换小灯笼、中国结）。都不挡点击、不改窗口大小。
  const CHROME = [
    { sel: ".lw-l2-proj", charms: [[0.82, "ball-red", 14]] },
    { sel: ".lw-l2-sitebar", charms: [[0.28, "bell", 10]] },
    { sel: ".lw-l2-right", charms: [[0.3, "ball-gold", 18], [0.78, "ball-blue", 8]] },
    { sel: ".lw-acct-chip", charms: [] },
    { sel: ".lw-l2-zoom", charms: [] },
    { sel: ".canvas-fps-meter", charms: [] },
  ];
  function capSvg(w, seed) {
    // 顶边是一串高低不一的小雪包，两头顺着圆角往下垂；中间随机挂两三滴冰凌。
    let rnd = seed;
    const rand = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);
    const W = w + 6, base = 14;
    let d = `M0 ${base + 4} C 1 ${base - 2}, 5 ${base - 5}, 10 ${base - 5}`;
    for (let x = 10; x < W - 14;) {
      const step = 16 + rand() * 22, top = base - 7 - rand() * 6;
      const nx = Math.min(W - 10, x + step);
      d += ` Q ${(x + nx) / 2} ${top - 2}, ${nx} ${base - 4 - rand() * 1.5}`;
      x = nx;
    }
    d += ` C ${W - 5} ${base - 5}, ${W - 1} ${base - 2}, ${W} ${base + 4}`;
    // 下沿：贴着窗口顶边，偶尔鼓出一滴
    const drips = [];
    const n = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < n; i += 1) drips.push(18 + rand() * (W - 36));
    drips.sort((a, b) => b - a);
    let bottom = ` L ${W} ${base + 4} Q ${W - 3} ${base + 6}, ${W - 8} ${base + 6}`;
    for (const x of drips) {
      const len = 3 + rand() * 4;
      bottom += ` L ${x + 4} ${base + 6} Q ${x + 2.2} ${base + 6 + len}, ${x} ${base + 6 + len} Q ${x - 2.2} ${base + 6 + len}, ${x - 4} ${base + 6}`;
    }
    bottom += ` L 8 ${base + 6} Q 3 ${base + 6}, 0 ${base + 4} Z`;
    return `<svg viewBox="0 0 ${W} 30" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="lwc${seed}" x1="0" y1="0" x2="0" y2="1"><stop offset=".35" stop-color="#fff"/><stop offset="1" stop-color="#d9e4f4"/></linearGradient></defs><path d="${d}${bottom}" fill="url(#lwc${seed})"/><path d="${d}" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".9"/></svg>`;
  }
  let charmN = 0;
  function charmSvg(kind, len) {
    const id = `lwch${(charmN += 1)}`;
    const thread = `<line x1="10" y1="0" x2="10" y2="${len}" stroke="#94a3b8" stroke-width=".9"/>`;
    const y = len;
    if (spring && kind.startsWith("ball")) kind = kind === "ball-red" ? "lantern" : "knot";
    if (spring && kind === "bell") kind = "lantern";
    const ball = (a, b) => `<rect x="7.5" y="${y}" width="5" height="3" rx="1" fill="#c9a24a"/><circle cx="10" cy="${y + 10}" r="7.5" fill="url(#${id})"/><ellipse cx="7.4" cy="${y + 7}" rx="2.2" ry="1.4" fill="#fff" opacity=".7"/><defs><radialGradient id="${id}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient></defs>`;
    const shapes = {
      "ball-red": ball("#ff8a8a", "#c81e3a"),
      "ball-gold": ball("#ffe7a3", "#c9902a"),
      "ball-blue": ball("#a9cbff", "#2d6bf5"),
      bell: `<path d="M10 ${y} c-5 0 -6.5 4 -6.5 8.5 v3.5 l-2 2.2 h17 l-2 -2.2 v-3.5 c0 -4.5 -1.5 -8.5 -6.5 -8.5z" fill="url(#${id})"/><circle cx="10" cy="${y + 15.6}" r="2" fill="#b07d1e"/><path d="M6 ${y + 6} q1 -3 4 -3.4" stroke="#fff" stroke-width="1.1" fill="none" opacity=".7" stroke-linecap="round"/><defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="#c9902a"/><stop offset=".45" stop-color="#ffe7a3"/><stop offset="1" stop-color="#b07d1e"/></linearGradient></defs>`,
      lantern: `<rect x="7" y="${y}" width="6" height="2.4" rx=".8" fill="#e8b84a"/><ellipse cx="10" cy="${y + 9}" rx="7.5" ry="7" fill="#e3262b"/><ellipse cx="10" cy="${y + 9}" rx="3.6" ry="7" fill="none" stroke="#7a0d14" stroke-opacity=".35" stroke-width=".8"/><ellipse cx="8" cy="${y + 6.5}" rx="2" ry="1.6" fill="#ffb4a0" opacity=".55"/><rect x="7" y="${y + 15.6}" width="6" height="2.4" rx=".8" fill="#e8b84a"/><path d="M8.6 ${y + 18} l-.6 6 M10 ${y + 18} v6.6 M11.4 ${y + 18} l.6 6" stroke="#e3262b" stroke-width="1" stroke-linecap="round"/>`,
      knot: `<g transform="translate(10 ${y + 8}) rotate(45)"><rect x="-5" y="-5" width="10" height="10" rx="1.5" fill="none" stroke="#e3262b" stroke-width="2.4"/><rect x="-2" y="-2" width="4" height="4" fill="#e3262b"/></g><path d="M10 ${y + 15} v3 M8.5 ${y + 18} l-.8 7 M10 ${y + 18} v7.6 M11.5 ${y + 18} l.8 7" stroke="#e3262b" stroke-width="1.1" stroke-linecap="round"/><circle cx="10" cy="${y + 17.4}" r="1.6" fill="#e8b84a"/>`,
    };
    return `<svg viewBox="0 0 20 ${len + 26}" aria-hidden="true">${thread}${shapes[kind] || shapes["ball-red"]}</svg>`;
  }
  let capSeed = 7;
  function decorateChrome(on) {
    if (!on) { document.querySelectorAll(".lw-fx-cap,.lw-fx-charm").forEach((n) => n.remove()); return; }
    for (const item of CHROME) {
      const el = document.querySelector(item.sel);
      if (!el || el.querySelector(":scope > .lw-fx-cap")) continue;
      const w = el.offsetWidth;
      if (!w) continue;
      if (getComputedStyle(el).position === "static") el.style.position = "relative";
      const cap = document.createElement("div");
      cap.className = "lw-fx-cap";
      cap.setAttribute("aria-hidden", "true");
      cap.innerHTML = capSvg(w, (capSeed += 13));
      el.appendChild(cap);
      item.charms.forEach(([at, kind, len], i) => {
        const charm = document.createElement("div");
        charm.className = "lw-fx-charm";
        charm.setAttribute("aria-hidden", "true");
        charm.style.left = `${at * 100}%`;
        charm.style.animationDelay = `${-i * 1.3 - at * 2}s`;
        charm.style.animationDuration = `${2.8 + at * 1.2}s`;
        charm.innerHTML = charmSvg(kind, len);
        el.appendChild(charm);
      });
    }
  }

  function sync() {
    const gate = document.querySelector(".lw-gate");
    // 画布视口：点阵背景是第一个子元素，节点层是第二个；雪插在两者之间。
    const view = !gate && canvasOn && document.querySelector(".laowu-canvas-viewport");
    decorateChrome(!!view);
    if (layers.some((layer) => !layer.host.isConnected || (layer.kind === "canvas" ? layer.host !== view : !gate))) stop();
    if (layers.length) return;
    if (gate) {
      const art = gate.querySelector(".lw-gate-art");
      const side = gate.querySelector(".lw-gate-side");
      if (art) {
        const layer = makeLayer(art, art.querySelector(".lw-gate-brand"), "dark");
        // 节日里点一下左边图片墙，就在点的地方放一发。
        if (fireworksOn) art.addEventListener("pointerdown", (e) => { const b = art.getBoundingClientRect(); launch(layer, e.clientX - b.left, Math.min(e.clientY - b.top, layer.h * 0.7)); });
      }
      if (side) { makeLayer(side, side.querySelector(".lw-gate-kitties")?.nextSibling || side.firstChild, "light"); hangLanterns(side); }
    } else if (view && view.firstElementChild) {
      makeLayer(view, view.firstElementChild.nextSibling, "canvas");
    }
    if (layers.length) start();
  }

  // 鼠标位置和速度（开始页拂雪用）。
  window.addEventListener("pointermove", (e) => {
    const now = performance.now();
    const dt = Math.max(16, now - (pointer.t || now - 16)) / 1000;
    if (pointer.t && now - pointer.t < 200) {
      pointer.vx = pointer.vx * 0.5 + ((e.clientX - pointer.x) / dt) * 0.5;
      pointer.vy = pointer.vy * 0.5 + ((e.clientY - pointer.y) / dt) * 0.5;
    }
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.t = now;
  }, { passive: true });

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

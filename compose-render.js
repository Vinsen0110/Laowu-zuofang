// 排版节点（12-30，亚马逊主附图）：用 Canvas 2D 把上游图片、文字、尺寸线、标签画成一张 1600×1600 的图。
// 网页和客户端（Electron 加载的就是网页）用同一份代码；不扣费、不调用模型。
// 这个文件只管「画」：给它 ctx、排版配置、已经解码好的图片（含产品边框），按模板配置画出来。
// 模板本身是声明式配置（compose-templates.js），加模板不用改这里。坐标一律按 1600×1600 写，
// 输出别的尺寸时整体缩放。

export const COMPOSE_SIZE = 1600;
export const FONT_FAMILY = '"LW Montserrat","Avenir Next","Helvetica Neue",Arial,sans-serif';
export const DEFAULT_THEME = { accent: "#4f8a8b", dark: "#3b6f70", ink: "#26323c" };
export const SUB_COLOR = "#41505b";
// Montserrat 的上下伸部（hhea）：CSS 的行盒按它们居中，canvas 拿不到时用这两个数
const ASCENT = 0.968, DESCENT = 0.251, NORMAL_LINE = ASCENT + DESCENT;

// ---------- 尺寸只出英寸 ----------
// 15.9 / "15.9" / '15.9"' / "15.9 in" → 15.9"；写了 cm / mm 的换算成英寸（保留 1 位）。空的返回 ""。
export function inch(value) {
    if (value == null) return "";
    const s = String(value).trim().toLowerCase();
    if (!s) return "";
    const n = parseFloat(s.replace(/[^\d.\-]/g, ""));
    if (!Number.isFinite(n)) return "";
    let v = n;
    if (/mm\b|毫米/.test(s)) v = n / 25.4;
    else if (/cm\b|厘米|公分/.test(s)) v = n / 2.54;
    const fixed = /cm|mm|厘米|毫米|公分/.test(s) ? v.toFixed(1) : String(Math.round(v * 100) / 100);
    return `${fixed.replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1")}"`;
}
export const inchList = (list, sep = " × ") => (Array.isArray(list) ? list : String(list || "").split(/[x×*,，\s]+/)).map(inch).filter(Boolean).join(sep);

// ---------- 产品边框 ----------
// data 是 RGBA 像素（ImageData.data）。透明图（有不透明度 < 250 的像素）按 alpha > 8 算产品；
// 白底图按「不是近白」算：min(r,g,b) < 235 或饱和度（max-min）> 14。只用来测量，不改像素。
// 返回 { x0, y0, x1, y1 }（x1、y1 不含），整张图都是空的返回 null。
export function productBox(data, width, height) {
    let transparent = false;
    for (let i = 3; i < data.length; i += 4 * 7) if (data[i] < 250) { transparent = true; break; }
    let x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let y = 0; y < height; y += 1) {
        let row = y * width * 4;
        for (let x = 0; x < width; x += 1, row += 4) {
            let hit;
            if (transparent) hit = data[row + 3] > 8;
            else {
                const r = data[row], g = data[row + 1], b = data[row + 2];
                const lo = Math.min(r, g, b), hi = Math.max(r, g, b);
                hit = lo < 235 || hi - lo > 14;
            }
            if (!hit) continue;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
        }
    }
    if (x1 < 0) return null;
    return { x0, y0, x1: x1 + 1, y1: y1 + 1, transparent };
}

// 图片顶部一条的平均色（材质图的色带「自动」用）
export function topColor(data, width, height, rows = 0.06) {
    const h = Math.max(1, Math.round(height * rows));
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        if (data[i + 3] < 128) continue;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n += 1;
    }
    if (!n) return null;
    return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;
}

// ---------- 摆放 ----------
// 把源图的 box 区域放进 slot：contain 等比放下并居中；cover 铺满 slot（超出的裁掉）。
// 返回 { x, y, w, h }：box 区域实际画在哪（cover 时会比 slot 大）。
export function fitBox(box, slot, mode = "contain") {
    const bw = Math.max(1, box.x1 - box.x0), bh = Math.max(1, box.y1 - box.y0);
    const s = mode === "cover" ? Math.max(slot.w / bw, slot.h / bh) : Math.min(slot.w / bw, slot.h / bh);
    const w = bw * s, h = bh * s;
    return { x: slot.x + (slot.w - w) / 2, y: slot.y + (slot.h - h) / 2, w, h, s };
}

export function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r || 0, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    if (rr) ctx.arcTo(x + w, y, x + w, y + rr, rr);
    ctx.lineTo(x + w, y + h - rr);
    if (rr) ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
    ctx.lineTo(x + rr, y + h);
    if (rr) ctx.arcTo(x, y + h, x, y + h - rr, rr);
    ctx.lineTo(x, y + rr);
    if (rr) ctx.arcTo(x, y, x + rr, y, rr);
    ctx.closePath();
}

// crop(img, box, slot)：源图 box 区域等比放进 slot 居中，超出 slot 的裁掉，可选圆角。返回实际画的区域（不超出 slot）。
export function crop(ctx, img, box, slot, { mode = "contain", radius = 0 } = {}) {
    const src = img.box && !box ? img.box : box || { x0: 0, y0: 0, x1: img.width, y1: img.height };
    const p = fitBox(src, slot, mode);
    const clip = mode === "cover" ? slot : p;
    ctx.save();
    roundRectPath(ctx, clip.x, clip.y, clip.w, clip.h, radius);
    ctx.clip();
    ctx.drawImage(img.source, src.x0, src.y0, src.x1 - src.x0, src.y1 - src.y0, p.x, p.y, p.w, p.h);
    ctx.restore();
    return { x: clip.x, y: clip.y, w: clip.w, h: clip.h };
}

// ---------- 文字 ----------
export const font = (size, weight = 700) => `${weight} ${size}px ${FONT_FAMILY}`;

// 手动换行（\n）+ 自动换行：英文按空格断，中文按字断
export function wrapLines(text, maxWidth, measure) {
    const out = [];
    for (const para of String(text ?? "").split(/\r?\n/)) {
        const tokens = para.match(/[⺀-鿿豈-﫿＀-￯]|[^\s⺀-鿿豈-﫿＀-￯]+|\s+/g) || [""];
        let line = "";
        for (const t of tokens) {
            const next = line + t;
            if (line.trim() && measure(next.trimEnd()) > maxWidth && !/^\s+$/.test(t)) { out.push(line.trimEnd()); line = t.trimStart(); }
            else line = next;
        }
        out.push(line.trimEnd());
    }
    return out;
}

function setSpacing(ctx, px) { if ("letterSpacing" in ctx) ctx.letterSpacing = `${px}px`; }

// 画几行字。top 是第一行行盒的上沿（跟 CSS 一样，字在行盒里竖直居中）。返回最后一行行盒的下沿。
export function textLines(ctx, lines, { top, left, width, align = "left", size, weight = 700, lineHeight = 1.2, color, spacing = 0 }) {
    ctx.save();
    ctx.font = font(size, weight);
    setSpacing(ctx, spacing);
    ctx.fillStyle = color;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = align === "center" ? "center" : align === "right" ? "right" : "left";
    const x = align === "center" ? left + width / 2 : align === "right" ? left + width : left;
    const L = size * lineHeight;
    lines.forEach((line, i) => {
        const y = top + i * L + (L - size * NORMAL_LINE) / 2 + size * ASCENT;
        ctx.fillText(line, x, y);
    });
    ctx.restore();
    return top + lines.length * L;
}

// headline：主标题 size / 700 / 行高 1.05 / 字距 -1；副标题 44 / 500 / #41505b，在主标题下 14px。返回下沿。
export function headline(ctx, { title, sub, top = 70, left = 80, align = "left", width = 1440, size = 86, color, subColor = SUB_COLOR, subSize = 44, subGap = 14 }) {
    let bottom = top;
    if (title) {
        ctx.save(); ctx.font = font(size, 700); setSpacing(ctx, -1);
        const lines = wrapLines(title, width, (t) => ctx.measureText(t).width);
        ctx.restore();
        bottom = textLines(ctx, lines, { top, left, width, align, size, weight: 700, lineHeight: 1.05, color, spacing: -1 });
    }
    if (sub) {
        ctx.save(); ctx.font = font(subSize, 500);
        const lines = wrapLines(sub, width, (t) => ctx.measureText(t).width);
        ctx.restore();
        bottom = textLines(ctx, lines, { top: bottom + (title ? subGap : 0), left, width, align, size: subSize, weight: 500, lineHeight: 1.25, color: subColor });
    }
    return bottom;
}

// pill：白色粗体字的全圆角色块。align=center 时 x 是中心。返回 { x, y, w, h }。
export function pill(ctx, { text, x, y, bg, size = 36, weight = 700, padX = 24, padY = 8, align = "left", alpha = 1, spacing = 0, color = "#ffffff" }) {
    if (!text) return null;
    ctx.save();
    ctx.font = font(size, weight);
    setSpacing(ctx, spacing);
    const tw = ctx.measureText(text).width;
    const w = tw + padX * 2, h = size * NORMAL_LINE + padY * 2;
    const left = align === "center" ? x - w / 2 : x;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = bg;
    roundRectPath(ctx, left, y, w, h, h / 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();
    textLines(ctx, [text], { top: y + padY, left: left + padX, width: tw, align: "left", size, weight, lineHeight: NORMAL_LINE, color, spacing });
    return { x: left, y, w, h };
}

// 竖向尺寸线（贴着产品左边），两端 33px 横线，左边写数值
export function dimV(ctx, rect, label, { color, offset = 46, tick = 33, lw = 3, size = 40 } = {}) {
    const hx = rect.x - offset;
    ctx.save();
    ctx.fillStyle = color;
    ctx.fillRect(hx, rect.y, lw, rect.h);
    for (const yy of [rect.y, rect.y + rect.h - lw]) ctx.fillRect(hx - (tick - lw) / 2, yy, tick, lw);
    ctx.restore();
    if (label) textLines(ctx, [label], { top: rect.y + rect.h / 2 - size * 0.65, left: hx - 160, width: 140, align: "right", size, weight: 600, lineHeight: 1.2, color });
}

// 横向尺寸线（产品下方 42px），两端 33px 竖线，下面写 W … · D …
export function dimH(ctx, rect, label, { color, offset = 42, tick = 33, lw = 3, size = 38 } = {}) {
    const wy = rect.y + rect.h + offset;
    ctx.save();
    ctx.fillStyle = color;
    ctx.fillRect(rect.x, wy, rect.w, lw);
    for (const xx of [rect.x, rect.x + rect.w - lw]) ctx.fillRect(xx, wy - (tick - lw) / 2, lw, tick);
    ctx.restore();
    if (label) textLines(ctx, [label], { top: wy + 18, left: rect.x - 60, width: rect.w + 120, align: "center", size, weight: 600, lineHeight: 1.2, color });
}

// CSS linear-gradient(angle, a, b) 的方向和长度
export function gradientLine(box, angle) {
    const a = (angle * Math.PI) / 180;
    const len = Math.abs(box.w * Math.sin(a)) + Math.abs(box.h * Math.cos(a));
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2, dx = (Math.sin(a) * len) / 2, dy = (-Math.cos(a) * len) / 2;
    return [cx - dx, cy - dy, cx + dx, cy + dy];
}

function fillGradient(ctx, box, angle, stops) {
    const g = ctx.createLinearGradient(...gradientLine(box, angle));
    stops.forEach((c, i) => g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), c));
    ctx.fillStyle = g;
    ctx.fillRect(box.x, box.y, box.w, box.h);
}

// 实心箭头（参考图 05 的 128×120 那个）
export function arrow(ctx, x, y, color, scale = 1) {
    const pts = [[6, 40], [70, 40], [70, 8], [122, 60], [70, 112], [70, 80], [6, 80]];
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, x + px * scale, y + py * scale));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

const toRgba = (color, alpha) => {
    const m = String(color).trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!m) return color;
    const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
    return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${alpha})`;
};
const fadeOf = (color) => {
    const m = String(color).match(/^rgba?\(([^)]+)\)$/);
    if (m) { const [r, g, b] = m[1].split(",").map((v) => v.trim()); return `rgba(${r},${g},${b},0)`; }
    return toRgba(color, 0);
};

// ---------- 模板解释器 ----------
// "$title" / "$tags.0" / "$dims.h" / "$accent" 这样的值从排版配置里取；其他原样用。
export function resolve(value, layout) {
    if (typeof value !== "string" || !value.startsWith("$")) return value;
    const path = value.slice(1).split(".");
    const theme = { ...DEFAULT_THEME, ...(layout.theme || {}) };
    if (path.length === 1 && path[0] in theme) return theme[path[0]];
    let v = layout.text || {};
    for (const k of path) v = v == null ? undefined : v[k];
    return v;
}

// 缺图的槽位画个浅灰框写上名字，预览时一眼看出还差哪张
function missing(ctx, slot, label, radius = 0) {
    ctx.save();
    ctx.fillStyle = "#eef1f2";
    roundRectPath(ctx, slot.x, slot.y, slot.w, slot.h, radius);
    ctx.fill();
    ctx.restore();
    textLines(ctx, [`缺图：${label}`], { top: slot.y + slot.h / 2 - 30, left: slot.x, width: slot.w, align: "center", size: Math.max(22, Math.min(44, slot.w / 12)), weight: 600, lineHeight: 1.2, color: "#9aa5ab" });
}

const boxOf = (b) => ({ x: b[0], y: b[1], w: b[2], h: b[3] });

// 画一个图片元素；返回产品（或整张图）实际落在哪，供尺寸线、虚线框用
function drawImage(ctx, el, img, label) {
    const slot = boxOf(el.box);
    if (!img) { missing(ctx, slot, label, el.radius); return null; }
    const full = { x0: 0, y0: 0, x1: img.width, y1: img.height };
    let box = el.fit === "product" ? img.box || full : full;
    if (el.fit === "product" && el.pad && img.box) box = { x0: Math.max(0, box.x0 - el.pad), y0: Math.max(0, box.y0 - el.pad), x1: Math.min(img.width, box.x1 + el.pad), y1: Math.min(img.height, box.y1 + el.pad) };
    return crop(ctx, img, box, slot, { mode: el.fit === "cover" ? "cover" : "contain", radius: el.radius });
}

const ELEMENTS = {
    bg(ctx, el, L) { ctx.save(); ctx.fillStyle = resolve(el.color, L) || "#ffffff"; ctx.fillRect(0, 0, COMPOSE_SIZE, COMPOSE_SIZE); ctx.restore(); },
    rect(ctx, el, L) {
        const b = boxOf(el.box);
        ctx.save();
        roundRectPath(ctx, b.x, b.y, b.w, b.h, el.radius);
        if (el.fill) { ctx.fillStyle = resolve(el.fill, L); ctx.fill(); }
        if (el.stroke) { ctx.strokeStyle = resolve(el.stroke, L); ctx.lineWidth = el.width || 2; ctx.stroke(); }
        ctx.restore();
    },
    gradient(ctx, el, L) { ctx.save(); fillGradient(ctx, boxOf(el.box), el.angle ?? 180, el.stops.map((c) => resolve(c, L))); ctx.restore(); },
    image(ctx, el, L, imgs, placed, tpl) {
        const r = drawImage(ctx, el, imgs[el.slot], slotLabel(tpl, el.slot));
        if (el.as) placed[el.as] = r;
    },
    headline(ctx, el, L) {
        const ink = resolve("$ink", L);
        headline(ctx, { ...el, title: resolve(el.title, L), sub: resolve(el.sub, L), color: resolve(el.color, L) || ink, subColor: resolve(el.subColor, L) || SUB_COLOR });
    },
    pill(ctx, el, L) { pill(ctx, { ...el, text: resolve(el.text, L), bg: resolve(el.bg, L) }); },
    dimV(ctx, el, L, imgs, placed) { const r = placed[el.ref]; if (r) dimV(ctx, r, inch(resolve(el.value, L)), { color: resolve("$ink", L) }); },
    dimH(ctx, el, L, imgs, placed) {
        const r = placed[el.ref];
        if (!r) return;
        const w = inch(resolve("$dims.w", L)), d = inch(resolve("$dims.d", L));
        dimH(ctx, r, [w && `W ${w}`, d && `D ${d}`].filter(Boolean).join("  ·  "), { color: resolve("$ink", L) });
    },
    arrow(ctx, el, L) { arrow(ctx, el.x, el.y, resolve(el.color, L), el.scale || 1); },
    // 尺寸图右边的卡片：张数跟着 text.cards，3 张以内照参考图的 378 高 / 408 间距，更多就等分 230–1500
    cards(ctx, el, L, imgs, placed, tpl) {
        const cards = (resolve(el.items, L) || []).slice(0, el.max || 5);
        const n = cards.length;
        if (!n) return;
        const span = el.bottom - el.y;
        const gap = n <= 3 ? el.gap : span / n, h = n <= 3 ? el.h : gap - 30;
        const k = h / el.h; // 卡片变矮时里面的东西一起缩
        cards.forEach((card, i) => {
            const y = el.y + i * gap;
            ELEMENTS.rect(ctx, { box: [el.x, y, el.w, h], fill: "#ffffff", stroke: "#e2e7e9", width: 2, radius: 24 }, L);
            drawImage(ctx, { box: [el.x + 40, y + 66 * k, el.w - 80, 200 * k], fit: "product", pad: 12 }, imgs[`${el.slotPrefix}${i + 1}`], slotLabel(tpl, `${el.slotPrefix}${i + 1}`));
            pill(ctx, { text: card.label, x: el.x + 22, y: y + 18 * k, bg: resolve("$accent", L), size: 28 * Math.max(0.8, k), weight: 600, padX: 18, padY: 4 });
            textLines(ctx, [inchList(card.dims)], { top: y + 296 * k, left: el.x, width: el.w, align: "center", size: 36 * Math.max(0.75, k), weight: 600, lineHeight: 1.2, color: resolve("$ink", L) });
        });
    },
    // 2×2 多场景：每格 cover + 圆角 + 左上角标签
    grid(ctx, el, L, imgs, placed, tpl) {
        el.slots.forEach((key, i) => {
            const x = el.x + (i % el.cols) * el.dx, y = el.y + Math.floor(i / el.cols) * el.dy;
            drawImage(ctx, { box: [x, y, el.w, el.h], fit: "cover", radius: el.radius }, imgs[key], slotLabel(tpl, key));
            pill(ctx, { text: resolve(`$tags.${i}`, L), x: x + 22, y: y + 22, bg: resolve("$accent", L), alpha: 0.95, size: 36, weight: 600, padX: 26, padY: 8 });
        });
    },
    // 卖点细节图：1 张居中大图，2 张左小右大中间箭头；每张圆角 40 + 外圈 5px 虚线框（圆角 52）
    details(ctx, el, L, imgs, placed, tpl) {
        const have = el.slots.filter((k) => imgs[k]);
        const keys = have.length ? have : el.slots.slice(0, 2);
        const layout = keys.length >= 2 ? el.two : el.one;
        const accent = resolve("$accent", L);
        keys.slice(0, layout.length).forEach((key, i) => {
            const r = drawImage(ctx, { box: layout[i], fit: "contain", radius: 40 }, imgs[key], slotLabel(tpl, key));
            if (!r) return;
            ctx.save();
            ctx.strokeStyle = accent; ctx.lineWidth = 5; ctx.setLineDash([16, 11]);
            roundRectPath(ctx, r.x - 14 + 2.5, r.y - 14 + 2.5, r.w + 28 - 5, r.h + 28 - 5, 52);
            ctx.stroke();
            ctx.restore();
        });
        if (keys.length >= 2 && el.arrow) arrow(ctx, el.arrow[0], el.arrow[1], accent);
    },
    // 顶部纯色带 + 渐变过渡到透明；颜色「auto」取背景图顶部的平均色
    band(ctx, el, L, imgs) {
        let color = resolve(L.text?.bandColor || el.color, L);
        if (!color || color === "auto") color = imgs[el.slot]?.topColor || "rgb(228,220,209)";
        ctx.save();
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, COMPOSE_SIZE, el.height);
        const g = ctx.createLinearGradient(0, el.height, 0, el.height + el.fade);
        g.addColorStop(0, color); g.addColorStop(1, fadeOf(color));
        ctx.fillStyle = g;
        ctx.fillRect(0, el.height, COMPOSE_SIZE, el.fade);
        ctx.restore();
    },
};

export const slotLabel = (tpl, key) => (tpl.slots.find((s) => s.key === key) || {}).label || key;

// 画整张图。ctx 已经是目标大小；size 是输出边长（预览 800、导出 1600），坐标统一按 1600 缩放。
// imgs：{ 槽位: { source, width, height, box, topColor } }。overrides（第二期拖动）：{ 元素 id: { dx, dy } }。
export function renderLayout(ctx, layout, imgs, tpl, size = COMPOSE_SIZE) {
    const k = size / COMPOSE_SIZE;
    ctx.save();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, COMPOSE_SIZE, COMPOSE_SIZE);
    const placed = {};
    const overrides = layout.overrides || {};
    for (const el of tpl.elements) {
        const draw = ELEMENTS[el.t];
        if (!draw) continue;
        const o = el.id && overrides[el.id];
        if (o) { ctx.save(); ctx.translate(o.dx || 0, o.dy || 0); }
        draw(ctx, el, layout, imgs, placed, tpl);
        if (o) ctx.restore();
    }
    ctx.restore();
    return placed;
}

// 这个模板这次要用到哪些槽位（尺寸图的卡片槽位跟着卡片张数走）
export function activeSlots(tpl, layout) {
    const cards = tpl.elements.find((e) => e.t === "cards");
    const n = cards ? Math.min(cards.max || 5, (resolve(cards.items, layout) || []).length) : 0;
    return tpl.slots.filter((s) => !s.card || s.card <= n);
}

// 槽位 → 上游节点：手动指定的优先，没指定的按连线顺序（去掉已经被指定的）依次填
export function assignSlots(slots, manual, upstream) {
    const out = {};
    const used = new Set();
    for (const s of slots) if (manual?.[s.key] && upstream.includes(manual[s.key])) { out[s.key] = manual[s.key]; used.add(manual[s.key]); }
    const rest = upstream.filter((id) => !used.has(id));
    for (const s of slots) if (!out[s.key] && rest.length) out[s.key] = rest.shift();
    return out;
}

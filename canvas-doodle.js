// 涂鸦标注 (12-10, user's request): the image editor ("涂鸦编辑") gets boxes, circles and arrows,
// works on generated pictures too, saves next to the picture wired to it, keeps its marks so they
// can be changed later, and can hand the marked picture straight to a new generation node.
//
// Marks are the editor's own "operations": { id, type, color, size, points, translateX, translateY }.
// A shape keeps two points, where the drag started and where it ended.

export const SKETCH_SHAPES = ["rect", "ellipse", "arrow"];
export const DOODLE_PROMPT = "请按图中的标注修改画面（方框、圆圈、箭头圈出的地方和旁边的文字说明）。改完后画面里不要保留任何标注、方框、箭头和文字。";
export const DOODLE_GAP = 96;

export const isSketchShape = (op) => SKETCH_SHAPES.includes(op?.type);

const num = (v) => Number(v) || 0;
const ends = (op) => {
    const points = Array.isArray(op?.points) ? op.points : [];
    const a = points[0] || { x: 0, y: 0 };
    const b = points[points.length - 1] || a;
    return [{ x: num(a.x), y: num(a.y) }, { x: num(b.x), y: num(b.y) }];
};

// Arrow head: two points either side of the tip, sized by the line width.
function arrowHead(a, b, size) {
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const length = Math.max(16, size * 3.2);
    const spread = Math.PI / 7;
    const base = Math.max(0, Math.min(length * 0.8, Math.hypot(b.x - a.x, b.y - a.y)));
    return {
        left: { x: b.x - length * Math.cos(angle - spread), y: b.y - length * Math.sin(angle - spread) },
        right: { x: b.x - length * Math.cos(angle + spread), y: b.y - length * Math.sin(angle + spread) },
        // the shaft stops inside the head, so its round cap does not poke out of the tip
        shaftEnd: { x: b.x - base * Math.cos(angle), y: b.y - base * Math.sin(angle) },
    };
}

// The shape's outline as a polyline (before translateX / translateY): used to click on it and to
// draw the selection box around it.
export function sketchShapeOutline(op) {
    const [a, b] = ends(op);
    if (op?.type === "rect") return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }, a];
    if (op?.type === "ellipse") {
        const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, rx = Math.abs(b.x - a.x) / 2, ry = Math.abs(b.y - a.y) / 2;
        return Array.from({ length: 33 }, (_, i) => {
            const t = (i / 32) * Math.PI * 2;
            return { x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) };
        });
    }
    if (op?.type === "arrow") {
        const head = arrowHead(a, b, Math.max(1, num(op.size) || 12));
        return [a, b, head.left, b, head.right];
    }
    return [];
}

// Draws a shape on a 2D context that already has the operation's translate applied.
export function drawSketchShape(ctx, op) {
    if (!ctx || !isSketchShape(op)) return;
    const size = Math.max(1, num(op.size) || 12);
    const color = op.color || "#ff3b30";
    const [a, b] = ends(op);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = size;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.globalCompositeOperation = "source-over";
    ctx.beginPath();
    if (op.type === "rect") {
        ctx.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
        ctx.stroke();
    } else if (op.type === "ellipse") {
        ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
    } else {
        const head = arrowHead(a, b, size);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(head.shaftEnd.x, head.shaftEnd.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(head.left.x, head.left.y);
        ctx.lineTo(head.right.x, head.right.y);
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = Math.max(1, size / 3);
        ctx.stroke();
    }
}

// A drag shorter than this is a stray click, not a shape.
export const shapeIsBigEnough = (op) => {
    const [a, b] = ends(op);
    return Math.hypot(b.x - a.x, b.y - a.y) >= 4;
};

// What to keep in the saved node: coordinates rounded to 0.1 px so long strokes stay small.
export function compactSketchOperations(ops) {
    const round = (v) => Math.round(num(v) * 10) / 10;
    return (Array.isArray(ops) ? ops : []).map((op) => ({
        ...op,
        translateX: round(op.translateX),
        translateY: round(op.translateY),
        ...(Array.isArray(op.points) ? { points: op.points.map((p) => ({ x: round(p.x), y: round(p.y) })) } : {}),
    }));
}

// Opening the editor on a node. A picture made here earlier (node.lwDoodle) whose original is still on
// the canvas opens the original with its marks, and saving updates that picture. Anything else opens
// the picture itself with no marks, and saving adds a new picture next to it.
export function doodleSession(nodes, nodeId) {
    const list = Array.isArray(nodes) ? nodes : [];
    const node = list.find((n) => n.id === nodeId);
    if (!node) return null;
    const saved = node.metadata?.lwDoodle;
    const source = saved && list.find((n) => n.id === saved.sourceId && n.metadata?.content);
    if (source && Array.isArray(saved.operations)) {
        return { base: source.metadata.content, operations: saved.operations, sourceId: source.id, targetId: node.id };
    }
    return { base: node.metadata?.content || "", operations: [], sourceId: node.id, targetId: null };
}

// The generation node already hanging off the marked picture, if there is one (so "按标注改图" a second
// time reuses it instead of piling up new ones).
export function doodleGenerationNode(nodes, connections, pictureId, isGenerationNode) {
    const list = Array.isArray(nodes) ? nodes : [];
    for (const link of Array.isArray(connections) ? connections : []) {
        if (link.fromNodeId !== pictureId) continue;
        const target = list.find((n) => n.id === link.toNodeId);
        if (target && isGenerationNode(target)) return target;
    }
    return null;
}

// Where a new picture goes beside `anchor`: to its right, centred on it, or the nearest free spot
// below / above that, so doodling the same picture twice does not stack the results.
export function freeSpotRight(nodes, anchor, size, gap = DOODLE_GAP) {
    const margin = 24;
    const boxes = (Array.isArray(nodes) ? nodes : []).filter((n) => n.position && Number.isFinite(n.width) && Number.isFinite(n.height));
    const x = anchor.position.x + anchor.width + gap;
    const y0 = anchor.position.y + (anchor.height - size.height) / 2;
    const step = size.height + 56;
    const clear = (y) => boxes.every((n) =>
        x + size.width + margin <= n.position.x || n.position.x + n.width + margin <= x ||
        y + size.height + margin <= n.position.y || n.position.y + n.height + margin <= y);
    for (let i = 0; i < 40; i += 1) {
        const k = Math.ceil(i / 2) * (i % 2 ? 1 : -1); // 0, +1, -1, +2, -2 …
        const y = y0 + k * step;
        if (clear(y)) return { x, y };
    }
    return { x, y: y0 };
}

// The biggest picture the editor draws on. A 3072 × 5504 picture opened blank (Safari refuses a
// canvas over 4096², and Chrome drew nothing either), and the editor keeps two or three canvases of
// this size. Reference pictures are sent at 2048 px at most anyway, so annotating at that size loses
// nothing for 按标注改图. Bigger pictures are scaled down to fit before editing.
export const DOODLE_MAX_SIDE = 2048;
export const DOODLE_MAX_AREA = 4_200_000;

export function doodleWorkingSize(width, height) {
    const w = Math.max(1, Number(width) || 1);
    const h = Math.max(1, Number(height) || 1);
    const scale = Math.min(1, DOODLE_MAX_SIDE / Math.max(w, h), Math.sqrt(DOODLE_MAX_AREA / (w * h)));
    if (scale >= 1) return { width: w, height: h, scale: 1 };
    return { width: Math.max(1, Math.floor(w * scale)), height: Math.max(1, Math.floor(h * scale)), scale };
}

// The picture itself when it is small enough, otherwise a scaled-down canvas copy of it.
export function doodleWorkingImage(img, doc = globalThis.document) {
    const size = doodleWorkingSize(img?.naturalWidth || img?.width, img?.naturalHeight || img?.height);
    if (size.scale >= 1 || !doc) return img;
    const canvas = doc.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return img;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, size.width, size.height);
    return canvas;
}

// What the editor draws: the picture decoded the way the canvas makes its previews (which do show
// in the user's browser): createImageBitmap from the file, resized while decoding, so the full-size
// picture never goes onto a canvas. `img` is the loaded <img> (for its size, and the fallback).
export async function loadDoodleImage(img, src, deps = {}) {
    const fetchFn = deps.fetch || globalThis.fetch;
    const decode = deps.createImageBitmap || globalThis.createImageBitmap;
    const size = doodleWorkingSize(img?.naturalWidth || img?.width, img?.naturalHeight || img?.height);
    if (typeof decode === "function" && typeof fetchFn === "function" && src) {
        try {
            const res = await fetchFn(src);
            if (res.ok) {
                const blob = await res.blob();
                const bitmap = size.scale < 1
                    ? await decode(blob, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: "high" })
                    : await decode(blob);
                if (bitmap?.width && bitmap?.height) {
                    if (bitmap.width <= size.width + 1 && bitmap.height <= size.height + 1) return bitmap;
                    // The browser ignored the resize: scale the bitmap down on a canvas instead.
                    const copy = doodleWorkingImage(bitmap, deps.document);
                    if (copy !== bitmap) bitmap.close?.();
                    return copy;
                }
            }
        } catch (_) { /* fall back to the <img> below */ }
    }
    return doodleWorkingImage(img, deps.document);
}

// After the first draw of a picture: if the editor canvas came out empty although the picture is
// not, draw once more on the next frame and send a short report (canvas-health.js) so the cause
// can be found from the server log. Returns true when it was empty. `deps.again` marks the check
// after that second draw (reported as doodle-blank-retry).
const checkedPictures = new WeakSet();
export function doodleCanvasLooksBlank(canvas, image, deps = {}) {
    if (!canvas || !image) return false;
    if (!deps.again) {
        if (checkedPictures.has(image)) return false;
        checkedPictures.add(image);
    }
    const doc = deps.document || globalThis.document;
    try {
        const ctx = canvas.getContext("2d");
        const w = canvas.width, h = canvas.height;
        let painted = 0;
        for (const fx of [0.25, 0.5, 0.75]) {
            for (const fy of [0.25, 0.5, 0.75]) {
                if (ctx.getImageData(Math.floor(w * fx), Math.floor(h * fy), 1, 1).data[3] !== 0) painted += 1;
            }
        }
        if (painted) return false;
        const thumb = doc.createElement("canvas");
        thumb.width = thumb.height = 16;
        const tctx = thumb.getContext("2d");
        tctx.drawImage(image, 0, 0, 16, 16);
        const data = tctx.getImageData(0, 0, 16, 16).data;
        let opaque = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 0) opaque += 1;
        if (!opaque) return false; // a see-through picture (e.g. a layer), nothing wrong
        (deps.report || globalThis.__lwHealthReport)?.(deps.again ? "doodle-blank-retry" : "doodle-blank", {
            canvas: `${w}x${h}`,
            picture: `${image.naturalWidth || image.width}x${image.naturalHeight || image.height}`,
            kind: image.constructor?.name || typeof image,
            lost: typeof ctx.isContextLost === "function" ? ctx.isContextLost() : null,
            thumbOpaque: opaque,
        });
        return true;
    } catch (_) {
        return false; // cross-site picture: cannot be read back, nothing to check
    }
}

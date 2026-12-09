// Nano Banana 3 layer results: the first image stays in the generating node (layer 1, the
// background); every other image gets its own node. All layers are laid out in order next to
// that node, joined into one canvas group, and wired to the same subject the node was made from.
// Image sizes are only known once the pictures load, so the layers are placed twice: right away
// with the node's own size for each, then again (settleLayerNodes) with the real sizes.
import { assignCanvasGroup } from "./canvas-groups.js?v=20260923-02";

const GAP_X = 48;
const GAP_Y = 56;   // room for the label drawn above each node
const MARGIN = 24;
const LAYER_GROUP_COLOR = "#4285e8";

const validLayer = value => value && Number.isInteger(value.index) && value.index >= 1 &&
    Number.isInteger(value.total) && value.total >= value.index;

export function layerLabel(node) {
    const layer = node?.lwLayer;
    if (!validLayer(layer)) return null;
    return layer.index === 1 ? "图层 1 · 背景" : `图层 ${layer.index}`;
}

// Offsets from the generating node (item 0) for items of the given sizes, in reading order.
// Column: one column top to bottom for up to 4 layers, two columns beyond (first filled first).
export function layerColumn(sizes) {
    const rows = sizes.length <= 4 ? sizes.length : Math.ceil(sizes.length / 2);
    const out = [];
    let x = 0, y = 0, widest = 0;
    sizes.forEach((size, k) => {
        if (k && k % rows === 0) { x += widest + GAP_X; y = 0; widest = 0; }
        out.push({ x, y });
        y += size.height + GAP_Y;
        widest = Math.max(widest, size.width);
    });
    return out;
}

// Row: used when the space under the node is taken; left to right, two rows beyond 4 layers.
export function layerRow(sizes) {
    const cols = sizes.length <= 4 ? sizes.length : Math.ceil(sizes.length / 2);
    const out = [];
    let x = 0, y = 0, tallest = 0;
    sizes.forEach((size, k) => {
        if (k && k % cols === 0) { y += tallest + GAP_Y; x = 0; tallest = 0; }
        out.push({ x, y });
        x += size.width + GAP_X;
        tallest = Math.max(tallest, size.height);
    });
    return out;
}

const rectOf = node => ({ x: node.position.x, y: node.position.y, width: node.width, height: node.height });
const hits = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
const padded = (a, b) => a.x < b.x + b.width + MARGIN && a.x + a.width + MARGIN > b.x &&
    a.y < b.y + b.height + MARGIN && a.y + a.height + MARGIN > b.y;

// The frame the group will draw (same padding as canvasGroupBounds) must not take in any other node.
function frameIsClear(rects, others) {
    const left = Math.min(...rects.map(r => r.x)), top = Math.min(...rects.map(r => r.y));
    const right = Math.max(...rects.map(r => r.x + r.width)), bottom = Math.max(...rects.map(r => r.y + r.height));
    const frame = { x: left - 24, y: top - 64, width: right - left + 48, height: bottom - top + 88 };
    return others.every(node => !hits(frame, rectOf(node)));
}

// Find the shift (closest to none) that keeps every new layer clear of the given boxes.
function clearShift(rects, obstacles, step) {
    const free = (dx, dy) => rects.every(rect =>
        obstacles.every(box => !padded({ ...rect, x: rect.x + dx, y: rect.y + dy }, box)));
    if (free(0, 0)) return { x: 0, y: 0 };
    let best = null;
    for (let ring = 1; ring <= 40 && !best; ring++) {
        for (let i = -ring; i <= ring; i++) {
            for (const [gx, gy] of [[i, -ring], [i, ring], [-ring, i], [ring, i]]) {
                const dx = gx * step, dy = gy * step;
                if (!free(dx, dy)) continue;
                const distance = Math.hypot(dx, dy);
                if (!best || distance < best.distance) best = { x: dx, y: dy, distance };
            }
        }
    }
    return best ? { x: best.x, y: best.y } : { x: 0, y: 0 };
}

// Positions for the new layers (items 1..n of sizes) around the anchor: under it if that leaves
// the group frame holding nothing else, else to its right, else under it moved clear of the rest.
function arrange(anchor, sizes, others) {
    const at = (layout) => layout(sizes).slice(1).map((offset, i) => ({
        x: anchor.position.x + offset.x, y: anchor.position.y + offset.y,
        width: sizes[i + 1].width, height: sizes[i + 1].height,
    }));
    const anchorRect = { ...rectOf(anchor), width: sizes[0].width, height: sizes[0].height };
    const clear = [layerColumn, layerRow].map(at).find(rects => frameIsClear([anchorRect, ...rects], others));
    if (clear) return clear;
    const rects = at(layerColumn);
    const shift = clearShift(rects, [anchorRect, ...others.map(rectOf)],
        Math.max(40, Math.round(Math.min(sizes[0].width, sizes[0].height) / 4)));
    return rects.map(rect => ({ ...rect, x: rect.x + shift.x, y: rect.y + shift.y }));
}

const isBox = node => node.position && Number.isFinite(node.width) && Number.isFinite(node.height);

function groupName(prompt) {
    const text = String(prompt || "").replace(/\s+/g, " ").trim();
    return text ? `图层 · ${text.slice(0, 12)}${text.length > 12 ? "…" : ""}` : "图层";
}

// Adds the new layer nodes right after the generating node, in order, and groups them all.
// cellHeight: the height the pictures will get (taller than the node while it is a placeholder).
export function placeLayerNodes(nodes, { anchorId, ids, type, metadata, groupId, cellHeight = 0 }) {
    const anchor = nodes.find(node => node.id === anchorId);
    if (!anchor || !ids.length) return nodes;
    const total = ids.length + 1;
    const size = { width: anchor.width, height: Math.max(anchor.height, cellHeight || 0) };
    const others = nodes.filter(node => node.id !== anchorId && isBox(node));
    const rects = arrange(anchor, Array.from({ length: total }, () => size), others);
    const added = ids.map((id, i) => ({
        id, type, title: `图层 ${i + 2}`,
        position: { x: rects[i].x, y: rects[i].y }, width: anchor.width, height: anchor.height,
        metadata: { ...metadata },
        lwLayer: { index: i + 2, total, placedAt: { x: rects[i].x, y: rects[i].y } },
    }));
    const at = nodes.indexOf(anchor);
    const next = [
        ...nodes.slice(0, at),
        { ...anchor, lwLayer: { index: 1, total } },
        ...added,
        ...nodes.slice(at + 1),
    ];
    return assignCanvasGroup(next, [anchorId, ...ids], {
        id: groupId, name: groupName(metadata?.prompt), color: LAYER_GROUP_COLOR,
    });
}

// Once the real picture sizes are known (sizes[0] for the generating node, then one per layer),
// lay the layers out again. Left alone if any of them was moved by hand in the meantime.
export function settleLayerNodes(nodes, { anchorId, ids, sizes }) {
    const anchor = nodes.find(node => node.id === anchorId);
    const layers = ids.map(id => nodes.find(node => node.id === id));
    if (!anchor || layers.some(node => !node) || sizes.length !== ids.length + 1) return nodes;
    const untouched = layers.every(node => node.lwLayer?.placedAt &&
        node.position.x === node.lwLayer.placedAt.x && node.position.y === node.lwLayer.placedAt.y);
    const strip = node => {
        if (!node.lwLayer?.placedAt) return node;
        const { placedAt, ...layer } = node.lwLayer;
        return { ...node, lwLayer: layer };
    };
    if (!untouched) return nodes.map(node => ids.includes(node.id) ? strip(node) : node);
    const members = new Set([anchorId, ...ids]);
    const others = nodes.filter(node => !members.has(node.id) && isBox(node));
    const rects = arrange(anchor, sizes, others);
    return nodes.map(node => {
        const i = ids.indexOf(node.id);
        if (i < 0) return node;
        return strip({ ...node, position: { x: rects[i].x, y: rects[i].y },
            width: sizes[i + 1].width, height: sizes[i + 1].height });
    });
}

// Each new layer gets the same inputs as the generating node (the subject it was split from).
// With no inputs, the layers hang off the generating node itself.
export function linkLayerNodes(connections, { anchorId, ids, createId }) {
    const incoming = connections.filter(item => item.toNodeId === anchorId);
    const added = ids.flatMap(id => incoming.length
        ? incoming.map(item => ({ ...item, id: createId(), toNodeId: id }))
        : [{ id: createId(), fromNodeId: anchorId, toNodeId: id }]);
    return added.length ? [...connections, ...added] : connections;
}

// A later result without layers takes the layer label off the node again.
export function clearLayerLabel(nodes, anchorId) {
    if (!nodes.some(node => node.id === anchorId && node.lwLayer)) return nodes;
    return nodes.map(node => {
        if (node.id !== anchorId) return node;
        const { lwLayer, ...rest } = node;
        return rest;
    });
}

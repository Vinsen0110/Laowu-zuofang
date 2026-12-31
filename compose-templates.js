// 排版节点的模板（12-30）：声明式配置，由 compose-render.js 的 renderLayout 解释执行。
// 坐标都按 1600×1600。加模板只要在这里加一项：
//   slots    要连的图（key、面板上显示的中文名；card: n 表示第 n 张卡片才用）
//   fields   面板上显示哪些文字项：title / subtitle / tags（labels 是每个标签的中文名）/ dims / cards / band
//   defaults 新建时的默认文字（图上的字默认英文，用户可改；尺寸只填数字，显示时统一加 "）
//   elements 从下往上画：bg / rect / gradient / image / headline / pill / dimV / dimH / arrow / cards / grid / details / band
//            "$title"、"$tags.0"、"$accent" 这类值从节点的排版配置里取

const card = (n) => ({ key: `card${n}`, label: `卡片 ${n} 的单品图`, card: n });

export const COMPOSE_TEMPLATES = [
    {
        id: "main", name: "白底主图",
        hint: "纯白背景，产品按边框放大到约 90% 高度居中，无阴影无文字。产品图最好用透明 PNG。",
        slots: [{ key: "product", label: "产品图" }],
        fields: [],
        defaults: {},
        elements: [
            { t: "bg", color: "#ffffff" },
            { t: "image", id: "product", slot: "product", fit: "product", box: [80, 80, 1440, 1440] },
        ],
    },
    {
        id: "dimensions", name: "尺寸图",
        hint: "左边整套产品 + 高度、宽深尺寸线，右边每个单品一张卡片（卡片可加减）。尺寸只填英寸数字。",
        slots: [{ key: "set", label: "整套产品图" }, card(1), card(2), card(3), card(4), card(5)],
        fields: ["title", "dims", "cards"],
        defaults: {
            title: "Product Dimensions",
            dims: { h: "15.9", w: "12", d: "7.3" },
            cards: [{ label: "Large ×1", dims: ["12", "7.3", "3.5"] }, { label: "Tall ×2", dims: ["6", "7.3", "7.9"] }, { label: "Small ×2", dims: ["6", "7.3", "4.5"] }],
        },
        elements: [
            { t: "bg", color: "#ffffff" },
            { t: "headline", id: "title", title: "$title", top: 56, left: 0, width: 1600, align: "center", size: 80 },
            { t: "image", id: "set", slot: "set", fit: "product", box: [210, 230, 700, 1110], as: "set" },
            { t: "dimV", ref: "set", value: "$dims.h" },
            { t: "dimH", ref: "set" },
            { t: "cards", id: "cards", items: "$cards", slotPrefix: "card", x: 1030, y: 230, w: 520, h: 378, gap: 408, bottom: 1520, max: 5 },
        ],
    },
    {
        id: "scene-center", name: "全图 + 居中标题",
        hint: "场景图铺满，标题在上方居中。",
        slots: [{ key: "scene", label: "场景图" }],
        fields: ["title", "subtitle"],
        defaults: { title: "Stacks Neatly to Save Space", subtitle: "" },
        elements: [
            { t: "image", id: "scene", slot: "scene", fit: "cover", box: [0, 0, 1600, 1600] },
            { t: "headline", id: "title", title: "$title", sub: "$subtitle", top: 70, left: 0, width: 1600, align: "center", size: 84 },
        ],
    },
    {
        id: "scene-left", name: "全图 + 左上标题",
        hint: "场景图铺满，左上角主标题和副标题。主标题可以手动换行。",
        slots: [{ key: "scene", label: "场景图" }],
        fields: ["title", "subtitle"],
        defaults: { title: "Keep Everything\nOrganized", subtitle: "Put an end to the clutter" },
        elements: [
            { t: "image", id: "scene", slot: "scene", fit: "cover", box: [0, 0, 1600, 1600] },
            { t: "headline", id: "title", title: "$title", sub: "$subtitle", top: 110, left: 90, width: 760, size: 96 },
        ],
    },
    {
        id: "feature", name: "卖点 + 细节图",
        hint: "顶部渐变色带写卖点，下面 1–2 张细节图（虚线框），两张时中间有箭头。",
        slots: [{ key: "detail1", label: "细节图 1" }, { key: "detail2", label: "细节图 2（可不连）" }],
        fields: ["title", "subtitle"],
        defaults: { title: "Non-Slip Design", subtitle: "Comes with stick-on silicone rubber feet for the bottom of the plastic bins—keeps them from sliding" },
        elements: [
            { t: "bg", color: "#ffffff" },
            { t: "gradient", box: [0, 0, 1600, 380], angle: 120, stops: ["$dark", "$accent"] },
            { t: "headline", id: "title", title: "$title", sub: "$subtitle", top: 70, left: 90, width: 1420, size: 92, color: "#ffffff", subColor: "#eef6f6", subSize: 40, subGap: 18 },
            { t: "details", id: "details", slots: ["detail1", "detail2"], one: [[200, 480, 1200, 1040]], two: [[70, 640, 520, 700], [790, 440, 740, 1100]], arrow: [628, 930] },
        ],
    },
    {
        id: "multi-scene", name: "多场景 2×2",
        hint: "四个场景格子，每格左上角一个标签。",
        slots: [{ key: "s1", label: "场景 1" }, { key: "s2", label: "场景 2" }, { key: "s3", label: "场景 3" }, { key: "s4", label: "场景 4" }],
        fields: ["title", "tags"],
        labels: ["场景 1 标签", "场景 2 标签", "场景 3 标签", "场景 4 标签"],
        defaults: { title: "Versatile for Various Settings and Uses", tags: ["Cosmetic Storage", "Pantry Organizer", "Office Organizer", "Under Sink Organizer"] },
        elements: [
            { t: "bg", color: "#ffffff" },
            { t: "headline", id: "title", title: "$title", top: 56, left: 0, width: 1600, align: "center", size: 66 },
            { t: "grid", id: "grid", slots: ["s1", "s2", "s3", "s4"], cols: 2, x: 40, y: 180, w: 750, h: 690, dx: 770, dy: 710, radius: 26 },
        ],
    },
    {
        id: "before-after", name: "前后对比",
        hint: "上面 Before、下面 After，各占一半。",
        slots: [{ key: "before", label: "Before 图" }, { key: "after", label: "After 图" }],
        fields: ["tags"],
        labels: ["上面的标签", "下面的标签"],
        defaults: { tags: ["Before", "After"] },
        elements: [
            { t: "bg", color: "#ffffff" },
            { t: "image", id: "before", slot: "before", fit: "cover", box: [0, 0, 1600, 797] },
            { t: "image", id: "after", slot: "after", fit: "cover", box: [0, 803, 1600, 797] },
            { t: "pill", id: "pill1", text: "$tags.0", x: 50, y: 44, bg: "#6d767b", size: 58, padX: 44, padY: 10 },
            { t: "pill", id: "pill2", text: "$tags.1", x: 50, y: 847, bg: "$accent", size: 58, padX: 44, padY: 10 },
        ],
    },
    {
        id: "material", name: "材质卖点",
        hint: "全图背景，顶部色带（自动取图片顶部颜色）写两行标题，下面一个标签。",
        slots: [{ key: "bg", label: "背景图" }],
        fields: ["title", "tags", "band"],
        labels: ["标签"],
        defaults: { title: "Safe, Sturdy & Shatter-resistant\nPlastic Material", tags: ["BPA Free"], bandColor: "auto" },
        elements: [
            { t: "image", id: "bg", slot: "bg", fit: "cover", box: [0, 0, 1600, 1600] },
            { t: "band", slot: "bg", height: 250, fade: 90, color: "auto" },
            { t: "headline", id: "title", title: "$title", top: 52, left: 0, width: 1600, align: "center", size: 72 },
            { t: "pill", id: "pill", text: "$tags.0", x: 800, y: 238, align: "center", bg: "$accent", size: 44, padX: 40, padY: 8, spacing: 1 },
        ],
    },
];

export const templateById = (id) => COMPOSE_TEMPLATES.find((t) => t.id === id) || COMPOSE_TEMPLATES[0];

// 新排版节点（或换模板时）的配置。旧的文字不丢：换模板时只补新模板缺的默认字。
export function newLayout(templateId = "main", from = null) {
    const tpl = templateById(templateId);
    const defaults = JSON.parse(JSON.stringify(tpl.defaults || {}));
    return {
        v: 1,
        template: tpl.id,
        size: 1600,
        format: from?.format || "jpg",
        slots: {},
        text: { ...defaults, ...(from?.text && from.template === tpl.id ? from.text : {}) },
        theme: { ...(from?.theme || {}) },
        overrides: {},
    };
}

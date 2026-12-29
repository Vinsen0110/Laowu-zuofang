const DISPLAY_NAME_MAP = new Map([
  ["gpt-image-2.6", "GPT image 2.6"],
  ["gpt-image-2-vip", "GPT image 2"],
  ["gpt-image-2", "GPT image 2"],
  ["nano-banana-3", "Nano Banana 3"],
  ["nano-banana-2.1", "Nano Banana 2.1"],
  ["nano-banana-pro-2k", "Nano Banana Pro"],
  ["nano-banana-pro-4k", "Nano Banana Pro"],
  ["nano-banana-pro", "Nano Banana Pro"],
  ["gemini-3.7-flash", "Gemini 3.7 Flash"],
  ["gemini-3.8-flash", "Gemini 3.8 Flash"],
  ["gemini-4-hydrogen", "Gemini 4 Hydrogen"],
  ["gemini-4-argon", "Gemini 4 Argon"],
  ["gpt-6.2-sol", "GPT-6.2 Sol"],
  ["deepseek-v4.1-flash", "DeepSeek V4.1 Flash"],
  ["deepseek-flash", "DeepSeek V4.1 Flash"],
  ["seedance-2-5-flash", "Seedance 2.5 Flash"],
  ["seedance-2.5", "Seedance 2.5"],
  ["seedance-2.0-fast", "Seedance 2.0 Fast"],
  ["seedance-2.0-mini", "Seedance 2.0 Mini"],
  ["seedance-2.0", "Seedance 2.0"],
  ["MiniMax-H3-Max", "MiniMax H3 Max"],
  ["MiniMax-H3-Lite", "MiniMax H3 Lite"],
  ["MiniMax-H3", "MiniMax H3"],
  ["magi-2", "MAGI 2"],
  ["muse-video-ext", "Muse Video 2"],
  ["muse-image-2", "Muse Image 2.0"],
  ["seedream-5.5", "Seedream 5.5"],
  ["kling-v4.5-preview", "Kling 4.5 Preview"],
  ["happywan-prime", "HappyWan Prime"],
  ["happywan", "HappyWan"],
  ["seed-audio-1.5", "Seed Audio 1.5"],
]);
// 老屋 Agent (canvas-assistant.js) names models the same way as the menus (12-22: it said "nano-banana-pro").
globalThis.__lwModelDisplayName = (id) => DISPLAY_NAME_MAP.get(String(id || "").split("::").pop()) || "";
const DISPLAY_ICON_MAP = new Map([
  ["gemini-3.7-flash", "./icons/gemini.svg"],
  ["gemini-3.8-flash", "./icons/gemini.svg"],
  ["gemini-4-hydrogen", "./icons/gemini.svg"],
  ["gemini-4-argon", "./icons/gemini.svg"],
  ["gpt-6.2-sol", "./icons/openai.svg"],
  ["deepseek", "./icons/deepseek.svg"],
  ["seedance", "./icons/bytedance.svg"],
  ["seedream", "./icons/bytedance.svg"],
  ["seed-audio", "./icons/bytedance.svg"],
  ["seed audio", "./icons/bytedance.svg"],
  ["minimax", "./icons/minimax.svg"],
  ["magi", "./icons/sand.svg"],
  ["muse", "./icons/meta.svg"],
  ["happywan", "./icons/alibaba.svg"],
  ["kling", "./icons/kling.svg"],
]);

const MODEL_CONTAINER_SELECTOR = [
  ".canvas-composer-model-picker",
  ".canvas-model-picker",
  ".canvas-model-menu",
  ".settings-model-select",
  '[role="listbox"]',
].join(", ");

const MODEL_ITEM_SELECTOR = [
  ".canvas-composer-model-picker",
  ".canvas-model-picker",
  '.canvas-model-menu [role="option"]',
  ".settings-model-select",
  '[role="listbox"] [role="option"]',
].join(", ");

function iconForLabel(label) {
  const normalized = String(label || "").toLowerCase();
  for (const [model, icon] of DISPLAY_ICON_MAP) {
    if (normalized.includes(model)) return icon;
  }
  return "";
}

function ensureModelIcon(item, icon) {
  const image = item.querySelector("img");
  if (image) {
    if (image.getAttribute("src") !== icon) image.setAttribute("src", icon);
    return;
  }

  // The composer trigger can render a generic SVG fallback instead of an img.
  // Replace only the leading model icon, leaving the dropdown chevron intact.
  const fallback = item.querySelector('svg.size-4.shrink-0, svg[class*="size-4"][class*="shrink-0"]');
  if (!fallback) return;
  const replacement = document.createElement("img");
  replacement.src = icon;
  replacement.alt = "";
  replacement.className = "size-4 shrink-0";
  fallback.replaceWith(replacement);
}

function normalizeModelLabels(root = document) {
  const containers = [
    ...(root.matches?.(MODEL_CONTAINER_SELECTOR) ? [root] : []),
    ...(root.querySelectorAll?.(MODEL_CONTAINER_SELECTOR) || []),
  ];
  for (const container of containers) {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const value = String(node.nodeValue || "");
      const trimmed = value.trim();
      const displayName = DISPLAY_NAME_MAP.get(trimmed);
      if (!displayName) continue;
      node.nodeValue = value.replace(trimmed, displayName);
    }
  }

  const modelItems = [
    ...(root.matches?.(MODEL_ITEM_SELECTOR) ? [root] : []),
    ...(root.querySelectorAll?.(MODEL_ITEM_SELECTOR) || []),
  ];
  for (const item of modelItems) {
    const label = String(item.textContent || "").trim();
    const icon = iconForLabel(label);
    if (!icon) continue;
    ensureModelIcon(item, icon);
  }
}

const pendingModelRoots = new Set();
let modelNormalizationFrame = null;

function queueModelNormalization(root) {
  if (!root.isConnected) return;
  for (const pending of pendingModelRoots) {
    if (pending.contains(root)) return;
    if (root.contains(pending)) pendingModelRoots.delete(pending);
  }
  pendingModelRoots.add(root);
  if (modelNormalizationFrame !== null) return;
  modelNormalizationFrame = requestAnimationFrame(() => {
    modelNormalizationFrame = null;
    const roots = [...pendingModelRoots];
    pendingModelRoots.clear();
    for (const pending of roots) {
      if (pending.isConnected) normalizeModelLabels(pending);
    }
  });
}

normalizeModelLabels();
new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    const target = mutation.target.nodeType === Node.ELEMENT_NODE
      ? mutation.target
      : mutation.target.parentElement;
    const container = target?.closest(MODEL_CONTAINER_SELECTOR);
    if (container) {
      queueModelNormalization(container);
      continue;
    }
    if (mutation.type !== "childList") continue;
    for (const node of mutation.addedNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE || !node.isConnected) continue;
      if (node.matches(MODEL_CONTAINER_SELECTOR) || node.querySelector(MODEL_CONTAINER_SELECTOR)) {
        queueModelNormalization(node);
      }
    }
  }
}).observe(document.documentElement, {
  subtree: true,
  childList: true,
  characterData: true,
});

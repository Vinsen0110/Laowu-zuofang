import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { apiMartFixedQuality } from "../apimart-api.js";
import { orderModelReferences } from "../display-order.js";

// These checks cover the admin's view, where every site (土豆 included) is listed.
globalThis.__lwIsAdmin = true;

const source = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");

function functionSource(name) {
    const start = source.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, name);
    for (let end = source.indexOf("}", start); end !== -1; end = source.indexOf("}", end + 1)) {
        const candidate = source.slice(start, end + 1);
        try {
            new vm.Script(`(${candidate})`);
            return candidate;
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
        }
    }
    throw new Error(`Cannot extract ${name}`);
}

const channels = [
    { id: "default", name: "Custom", provider: "custom", baseUrl: "https://custom.example", apiKey: "custom-latest", models: ["nano-banana-pro", "gpt-image-2", "gpt-image-2.6"] },
    { id: "tudou", name: "Tudou", provider: "tudou", baseUrl: "https://api.ai-tudou.net", apiKey: "tudou-latest", models: ["nano-banana-pro", "gpt-image-2"] },
    { id: "apimart", name: "Mart", provider: "apimart", baseUrl: "https://api.apimart.ai", apiKey: "mart-latest", models: ["nano-banana-pro", "gpt-image-2", "gpt-image-2.6"] },
    { id: "runninghub", name: "RH", provider: "runninghub", baseUrl: "https://www.runninghub.ai", apiKey: "rh-latest", models: ["nano-banana-pro", "gpt-image-2"] },
    { id: "grsai", name: "Grsai", provider: "grsai", baseUrl: "https://grsai.dakka.com.cn", apiKey: "grsai-latest", models: ["nano-banana-pro", "gpt-image-2-vip"] },
];

function config(site = "default") {
    const channel = channels.find(item => item.id === site);
    return {
        ...channel, channels, activeSiteId: site, imageModel: `${site}::nano-banana-pro`,
        model: `${site}::nano-banana-pro`, imageModels: channel.models.map(model => `${site}::${model}`),
        quality: "4k", size: "auto", gptImageQuality: "medium",
        apimartGpt25Variant: "flare", apimartOutputFormat: "jpeg", apimartBackground: "opaque",
    };
}

function runtime(extra = {}) {
    const scope = vm.createContext({
        VR: "::", DP: "default", an: config(), Blob, Date, apiMartFixedQuality,
        c: { useCallback: callback => callback },
        Ne: { Image: "image", Text: "text", Config: "config", Video: "video" },
        Vr: { image: { width: 400, height: 400 } },
        normalizeSiteApiKeys: site => ({ apiKey: site.apiKey, apiKeys: site.apiKeys || [] }),
        activeSiteChannel: state => state.channels.find(site => site.id === state.activeSiteId),
        siteImageModelNames: id => channels.find(site => site.id === id)?.models || [],
        siteTextModelNames: () => [],
        saveQueueRef: { current: Promise.resolve() },
        saveAutoPendingRef: { current: false },
        saveAutoActiveRef: { current: false },
        IDe: state => state.imageModel,
        textRequestConfig: () => ({ textModel: "default::global-text" }),
        isRunningHubSite: site => site?.provider === "runninghub",
        bg: "reverse prompt",
        ...extra,
    });
    for (const name of [
        "ES", "$S", "pr", "v5", "yx", "Nxe", "siteModelRefs", "CS", "bxe", "ODe",
        "imageNodeConfig", "bd", "xxe", "cPe", "vke", "Q0", "X0", "NX",
        "defaultImageModelParams", "normalizeImageModelParams",
        "canonicalImageModel", "imageGenerationDefaultsKey", "imageGenerationDefaultsFor",
        "imageNodeDraftPatch", "switchImageNodeSite", "useImageSiteSync", "Zke",
        "n4e", "ZM", "Qa", "Hke", "vLocalAsset", "CX", "Ey",
    ]) {
        if (name === "imageNodeConfig" && !source.includes(`function ${name}(`)) continue;
        vm.runInContext(functionSource(name), scope);
    }
    return scope;
}

const metadata = {
    generationType: "generation", model: "runninghub::gpt-image-2", quality: "2k", size: "16:9",
    gptImageQuality: "xhigh",
    apimartGpt25Variant: "sunburst", apimartOutputFormat: "png", apimartBackground: "transparent",
    localPromptPresetId: "custom-preset", count: 1,
};
const node = { id: "generated", type: "image", width: 640, height: 360, metadata: { ...metadata, content: "blob:generated" } };
const plain = value => JSON.parse(JSON.stringify(value));

test("restored image panels and request configs retain the saved provider rather than the active site", () => {
    const scope = runtime();
    for (const active of channels.map(site => site.id)) {
        const defaults = config(active);
        const before = JSON.stringify(defaults);
        for (const name of ["vke", "cPe", "Q0"]) {
            const restored = scope[name](defaults, plain(node), "image");
            for (const key of Object.keys(metadata).filter(key => !["generationType", "count"].includes(key))) {
                assert.equal(restored[key], metadata[key], `${active} ${name} ${key}`);
            }
            assert.equal(restored.provider, "runninghub");
            assert.equal(restored.activeSiteId, "runninghub");
            assert.equal(restored.apiKey, "rh-latest");
            assert.ok(restored.imageModels.includes(metadata.model));
        }
        assert.equal(JSON.stringify(defaults), before, "restoring one node must not mutate global defaults");
    }
});

test("same-name models keep their own saved sites and unknown models never become the default", () => {
    const scope = runtime();
    for (const site of channels) {
        const model = `${site.id}::nano-banana-pro`;
        const restored = scope.Q0(config(), { ...node, metadata: { model, quality: "1k", content: "blob:generated" } }, "image");
        assert.equal(restored.model, model);
        assert.equal(restored.apiKey, site.apiKey);
    }
    for (const model of ["missing-site::nano-banana-pro", "tudou::removed-image-model"]) {
        const restored = scope.Q0(config(), { ...node, metadata: { model, content: "blob:generated" } }, "image");
        assert.equal(restored.model, model);
        assert.equal(scope.xxe(restored, model), false, "do not silently generate on another route");
    }
    assert.equal(scope.ODe(config(), "text", "tudou::old-text"), "default::global-text");
});

test("generation metadata keeps every image parameter but never credentials", () => {
    const scope = runtime();
    const saved = scope.X0("generation", { ...config("runninghub"), ...metadata }, 1, []);
    for (const key of Object.keys(metadata)) assert.equal(saved[key], metadata[key], key);
    assert.equal(Object.hasOwn(saved, "apiKey"), false);
    assert.equal(Object.hasOwn(saved, "channels"), false);
    assert.equal(Object.hasOwn(saved, "baseUrl"), false);
});

test("new nodes keep current defaults while saved nodes use fresh keys from their original site", () => {
    const scope = runtime();
    const defaults = config("tudou");
    assert.equal(scope.imageNodeConfig(defaults, {}), defaults);
    assert.equal(scope.Q0(defaults, { metadata: {} }, "image").model, "tudou::nano-banana-pro");
    const updated = {
        ...defaults,
        channels: channels.map(site => site.id === "runninghub" ? { ...site, apiKey: "rh-rotated" } : site),
    };
    const restored = scope.Q0(updated, node, "image");
    assert.equal(restored.apiKey, "rh-rotated");
    assert.equal(restored.baseUrl, channels.find(site => site.id === "runninghub").baseUrl);
    assert.equal(restored.activeSiteId, "runninghub");
    assert.equal(defaults.activeSiteId, "tudou");
    assert.equal(node.metadata.model, "runninghub::gpt-image-2");
});

test("ungenerated image panels follow the active site and preserve compatible model names", () => {
    const scope = runtime();
    const ungenerated = { ...node, metadata: { ...metadata } };
    for (const name of ["vke", "cPe", "Q0"]) {
        const routed = scope[name](config("apimart"), plain(ungenerated), "image");
        assert.equal(routed.model, "apimart::gpt-image-2", name);
        assert.equal(routed.provider, "apimart", name);
        assert.equal(routed.activeSiteId, "apimart", name);
        assert.equal(routed.apiKey, "mart-latest", name);
        assert.ok(routed.imageModels.includes("apimart::gpt-image-2"), name);
    }
});

test("duplicated generated image panels follow the active site while originals keep history", () => {
    const scope = runtime();
    const original = {
        ...node,
        metadata: { ...metadata, model: "default::gpt-image-2", content: "blob:custom-history" },
    };
    const duplicate = {
        ...original,
        metadata: { ...original.metadata, followActiveImageSite: true },
    };

    for (const active of ["apimart", "runninghub", "default"]) {
        const routedDuplicate = scope.Q0(config(active), duplicate, "image");
        assert.equal(routedDuplicate.activeSiteId, active);
        assert.equal(routedDuplicate.provider, channels.find(site => site.id === active).provider);
        assert.equal(routedDuplicate.apiKey, channels.find(site => site.id === active).apiKey);
        assert.equal(routedDuplicate.model, `${active}::gpt-image-2`);
    }

    const routedOriginal = scope.Q0(config("apimart"), original, "image");
    assert.equal(routedOriginal.activeSiteId, "default");
    assert.equal(routedOriginal.provider, "custom");
    assert.equal(routedOriginal.apiKey, "custom-latest");
    assert.equal(routedOriginal.model, "default::gpt-image-2");
    assert.equal(original.metadata.followActiveImageSite, undefined);
});

test("ungenerated Mart image panels switch to the active site controls with the active site", () => {
    const scope = runtime();
    const ungenerated = { ...node, metadata: { ...metadata, model: "apimart::gpt-image-2", generationStartedAt: "2026-09-20T13:00:00Z" } };
    for (const name of ["vke", "cPe", "Q0"]) {
        const routed = scope[name](config("default"), plain(ungenerated), "image");
        assert.equal(routed.model, "default::gpt-image-2", name);
        assert.equal(routed.provider, "custom", name);
        assert.equal(routed.activeSiteId, "default", name);
        assert.equal(routed.apiKey, "custom-latest", name);
    }
});

test("ungenerated image panels fall back to the active site's image model when unsupported", () => {
    const scope = runtime();
    // This test's 土豆 has no GPT Image 2.6.
    const ungenerated = { ...node, metadata: { ...metadata, model: "apimart::gpt-image-2.6" } };
    const routed = scope.Q0(config("tudou"), ungenerated, "image");
    assert.equal(routed.model, "tudou::nano-banana-pro");
    assert.equal(routed.provider, "tudou");
    assert.equal(routed.apiKey, "tudou-latest");
});

test("explicit site switches update generated panels and requests without rewriting image history", () => {
    const scope = runtime();
    const original = { ...node, metadata: { ...metadata, model: "apimart::gpt-image-2", content: "blob:generated" } };
    const history = plain(original.metadata);
    let current = original;
    for (const active of ["default", "apimart", "runninghub", "default"]) {
        current = scope.switchImageNodeSite(current, config(active));
        for (const name of ["cPe", "vke", "Q0"]) {
            const routed = scope[name](config(active), current, "image");
            assert.equal(routed.model, `${active}::gpt-image-2`, name);
            assert.equal(routed.activeSiteId, active, name);
            assert.equal(routed.apiKey, channels.find(site => site.id === active).apiKey, name);
        }
        const { imageGenerationDraft, ...saved } = plain(current.metadata);
        assert.deepEqual(saved, history);
        assert.ok(imageGenerationDraft);
        assert.doesNotMatch(JSON.stringify(imageGenerationDraft), /apiKey|baseUrl|channels/);
    }
    assert.deepEqual(original.metadata, history);
});

test("editing next generation parameters leaves generated image parameters intact", () => {
    const scope = runtime();
    const changed = scope.Zke(node, { model: "apimart::gpt-image-2", gptImageQuality: "fixed", size: "1:1" });
    assert.equal(changed.metadata.model, metadata.model);
    assert.equal(changed.metadata.gptImageQuality, metadata.gptImageQuality);
    assert.equal(changed.metadata.size, metadata.size);
    const request = scope.Q0(config("apimart"), changed, "image");
    assert.equal(request.model, "apimart::gpt-image-2");
    assert.equal(request.gptImageQuality, "fixed");
    assert.equal(request.size, "1:1");
    assert.equal(scope.X0("generation", request, 1, []).imageGenerationDraft, undefined);
});

test("site subscription updates the live request node and ignores key-only updates", () => {
    let listener, cleanup;
    const ref = { current: [plain(node), { id: "text", type: "text", metadata: { model: "old-text" } }] };
    let rendered;
    const scope = runtime({
        c: { useCallback: callback => callback, useLayoutEffect: effect => { cleanup = effect(); } },
        Xr: { subscribe: callback => { listener = callback; return () => { listener = null; }; } },
    });
    scope.useImageSiteSync(next => { rendered = next; }, ref);
    listener({ config: config("apimart") }, { config: config("runninghub") });
    assert.equal(rendered, ref.current);
    assert.equal(scope.Q0(config("apimart"), ref.current[0], "image").model, "apimart::gpt-image-2");
    assert.equal(ref.current[1].metadata.model, "old-text");
    const before = ref.current;
    listener({ config: config("apimart") }, { config: config("apimart") });
    assert.equal(ref.current, before);
    cleanup();
    assert.equal(listener, null);
    assert.match(source, /useImageSiteSync\(_,vn\)/, "the real canvas installs the subscription");
});

test("image model picker stays below its trigger after selecting GPT models", () => {
    const start = source.indexOf('className:"canvas-model-menu');
    assert.notEqual(start, -1);
    const menu = source.slice(start, source.indexOf("children:d.length", start));
    // The side is chosen once when the menu opens and never flips while it is open.
    assert.match(menu, /position:"popper",align:"start",side:lwSide,sideOffset:7,avoidCollisions:!1/);
    assert.match(source, /x&&lwSetSide\(lwModelMenuSide\(lwTrigger\.current,d\)\),i\(x\)/);
    assert.match(source, /onPointerDown:x=>\{x\.stopPropagation\(\),lwTrigger\.current=x\.currentTarget\}/);
});

test("image model picker opens upward only when it would not fit below", () => {
    const start = source.indexOf("function lwModelMenuSide");
    assert.notEqual(start, -1);
    const side = new Function("window", `${source.slice(start, source.indexOf("\n", start))};return lwModelMenuSide;`);
    const trigger = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom }) });
    const groups = [{ name: "Google", models: ["a", "b"] }, { name: "OpenAI", models: ["c"] }];
    const at = (height) => side({ innerHeight: height });
    assert.equal(at(1150)(trigger(790, 822), groups), "bottom", "plenty of room below");
    assert.equal(at(900)(trigger(790, 822), groups), "top", "squeezed below, more room above");
    assert.equal(at(900)(trigger(40, 72), groups), "bottom", "near the top of the screen");
    assert.equal(at(300)(trigger(140, 172), groups), "bottom", "neither side fits: keep the larger one");
    assert.equal(at(900)(null, groups), "bottom", "keyboard open without a pointer");
});

test("image model order stays in the site catalog order before and after generation and reopening", () => {
    const scope = runtime();
    for (const site of channels) {
        const defaults = config(site.id);
        const expected = site.models.map(model => `${site.id}::${model}`);
        for (const selected of expected) {
            for (const content of ["", "blob:generated", "生成图/图片1.png"]) {
                const current = { type: "image", metadata: { model: selected, content } };
                for (const name of ["vke", "cPe", "Q0"]) {
                    const resolved = scope[name](defaults, current, "image");
                    const picker = scope.imageNodeConfig(resolved, { model: resolved.model });
                    assert.deepEqual(
                        Array.from(orderModelReferences(picker.imageModels)), expected,
                        `${name}: ${selected}, ${content || "ungenerated"}`,
                    );
                    assert.equal(resolved.model, selected, "selection must not change with display order");
                }
            }
        }
    }
});

test("historical models absent from the catalog remain available without moving supported models", () => {
    const scope = runtime();
    const defaults = config("apimart");
    const expected = defaults.imageModels;
    for (const saved of ["apimart::retired-model", "missing-site::gpt-image-2"]) {
        const restored = scope.imageNodeConfig(defaults, { model: saved, content: "blob:generated" });
        assert.deepEqual(plain(restored.imageModels), [...expected, saved]);
        assert.equal(restored.model, saved);
    }
});

test("local project save and reopen preserve actual generated model and parameters", async () => {
    const files = new Map();
    const image = new Blob(["original image bytes"], { type: "image/png" });
    const folder = {
        async getFileHandle(path) {
            return {
                async createWritable() {
                    return { async write(value) { files.set(path, value); }, async close() {} };
                },
                async getFile() { return files.get(path); },
            };
        },
    };
    const savedNode = {
        ...node,
        metadata: { ...metadata, imageGenerationDraft: { model: "apimart::gpt-image-2", gptImageQuality: "fixed" }, generationPanelWidth: 820, generationPanelHeight: 350, content: "blob:old-session", generatedAt: "2026-09-17T08:30:00Z", naturalWidth: 640, naturalHeight: 360 },
    };
    const scope = runtime({
        Zo: { current: { root: folder, generatedAssets: folder, uploadedAssets: folder, nextGeneratedImageNumber: 1 } },
        vn: { current: [savedNode] }, Jr: { current: [] }, Ao: { current: { x: 1, y: 2, k: 1 } },
        Y: { title: "Round trip" }, Te: "blank", It: false, ne: [], te: null,
        e: { success() {}, error(message) { throw new Error(message); } },
        Sp: async () => image,
        mf: async (blob, kind, name) => {
            files.set(name, blob);
            return `${kind === "generated" ? "\u751f\u6210\u56fe" : "\u4e0a\u4f20\u56fe"}/${name}`;
        },
        storeCanvasImageWithoutDecode: async blob => {
            assert.equal(await blob.text(), "original image bytes");
            return { url: "blob:reopened-session", storageKey: "image:new", width: 640, height: 360, bytes: blob.size, mimeType: blob.type };
        },
    });
    function callback(name, end) {
        const start = source.indexOf(`${name}=c.useCallback`);
        const finish = source.indexOf(end, start);
        assert.ok(start >= 0 && finish > start);
        return vm.runInContext(`(${source.slice(start + name.length + 1, finish)})`, scope);
    }
    scope.Cp = callback("Cp", ",zs=c.useCallback");
    const save = callback("zs", ",Th=c.useCallback");
    assert.equal(await save(false), true);
    const json = files.get("project.json");
    assert.doesNotMatch(json, /apiKey|apiKeys|cloudinary|rh-latest|custom-latest/);
    const project = JSON.parse(json);
    for (const [key, value] of Object.entries(metadata)) assert.equal(project.nodes[0].metadata[key], value);
    const open = callback("Ep", ",sv=c.useCallback");
    const reopened = await open(project);
    assert.equal(project.nodes[0].metadata.generationPanelWidth, 820);
    assert.equal(project.nodes[0].metadata.generationPanelHeight, 350);
    assert.equal(reopened[0].metadata.generationPanelWidth, 820);
    assert.equal(reopened[0].metadata.generationPanelHeight, 350);
    assert.equal(reopened[0].metadata.content, "blob:reopened-session");
    assert.equal(reopened[0].metadata.imageGenerationDraft, undefined, "reopening shows the actual image history, not an unsubmitted draft");
    for (const [key, value] of Object.entries(metadata)) assert.equal(reopened[0].metadata[key], value);
    const restored = scope.Q0(config("tudou"), reopened[0], "image");
    assert.equal(restored.model, metadata.model);
    assert.equal(restored.apimartGpt25Variant, "sunburst");
    assert.equal(restored.gptImageQuality, "xhigh");
});

test("image retry delegates restoration to the same complete node config as the panel", () => {
    const start = source.indexOf("const Tf=c.useCallback(async O=>");
    const finish = source.indexOf("const Ht=Ca(O.id", start);
    assert.match(source.slice(start, finish), /Q0\(N,\{\.\.\.O,metadata:le\},"image"\)/);
});

test("an image generated on the removed Soon site regenerates on the active site's Nano Banana Pro", () => {
    const scope = runtime();
    const soonNode = { ...node, metadata: { model: "soon::nano-banana-pro", quality: "2k", size: "1:1", content: "blob:generated" } };
    for (const active of ["tudou", "apimart", "runninghub", "grsai"]) {
        const site = channels.find(item => item.id === active);
        for (const name of ["vke", "cPe", "Q0"]) {
            const restored = scope[name](config(active), plain(soonNode), "image");
            assert.equal(restored.activeSiteId, active, `${active} ${name}`);
            assert.equal(restored.model, `${active}::nano-banana-pro`, `${active} ${name}`);
            assert.equal(restored.apiKey, site.apiKey, `${active} ${name}`);
        }
        const request = scope.Q0(config(active), plain(soonNode), "image");
        assert.equal(scope.xxe(request, request.model), true, `${active} is ready to generate`);
    }
    // Other unknown sites still never move silently to another route.
    const other = scope.Q0(config("tudou"), { ...node, metadata: { model: "missing-site::nano-banana-pro", content: "blob:generated" } }, "image");
    assert.equal(scope.xxe(other, other.model), false);
});

test("generated image nodes on disabled sites fall back to an active visible image site instead of emptying the picker", () => {
    const disabled = new Set(["tudou", "grsai"]);
    const isSiteVisible = id => !disabled.has(String(id || ""));
    const scope = runtime({
        siteVisible: isSiteVisible,
        orderSiteChannels: list => list.filter(ch => isSiteVisible(ch?.id)),
    });
    const tudouNode = { ...node, metadata: { model: "tudou::nano-banana-pro", quality: "2k", size: "1:1", content: "blob:generated" } };
    const defaults = config("apimart");
    for (const name of ["vke", "cPe", "Q0"]) {
        const restored = scope[name](defaults, plain(tudouNode), "image");
        assert.equal(restored.activeSiteId, "apimart", `${name} moves to active visible site`);
        assert.equal(restored.model, "apimart::nano-banana-pro", `${name} selects active site model`);
        const visibleRefs = (restored.imageModels || []).filter(ref => {
            const sep = ref.indexOf("::");
            return sep < 0 || isSiteVisible(ref.slice(0, sep));
        });
        assert.ok(visibleRefs.length > 0, `${name} keeps visible image models non-empty`);
    }
    const grsaiImage = scope.imageNodeConfig(defaults, { model: "grsai::nano-banana-pro", content: "blob:generated" });
    assert.equal(grsaiImage.activeSiteId, "apimart");
    assert.equal(grsaiImage.model, "apimart::nano-banana-pro");
});

test("imageNodeConfig falls back to the first visible image site when activeSiteId is disabled or text-only", () => {
    const disabled = new Set(["tudou", "grsai"]);
    const textOnlyChannels = [
        ...channels,
        { id: "textonly", name: "Text only", provider: "textonly", baseUrl: "https://text.example", apiKey: "text-latest", models: ["gemini-4-hydrogen"] },
    ];
    const isSiteVisible = id => !disabled.has(String(id || ""));
    const scope = runtime({
        siteVisible: isSiteVisible,
        orderSiteChannels: list => list.filter(ch => isSiteVisible(ch?.id)),
        siteImageModelNames: id => textOnlyChannels.find(site => site.id === id && site.id !== "textonly")?.models || [],
    });

    for (const badActive of ["tudou", "textonly"]) {
        const badConfig = { ...config("apimart"), channels: textOnlyChannels, activeSiteId: badActive, model: `${badActive}::nano-banana-pro`, imageModel: `${badActive}::nano-banana-pro` };
        const emptyMeta = scope.imageNodeConfig(badConfig, {});
        assert.equal(emptyMeta.activeSiteId, "default", `${badActive} empty metadata falls back to first visible image site`);
        assert.ok(emptyMeta.imageModels.length > 0);
        const withSaved = scope.imageNodeConfig(badConfig, { model: "tudou::nano-banana-pro", content: "blob:generated" });
        assert.equal(withSaved.activeSiteId, "default", `${badActive} disabled saved node falls back to first visible image site`);
        assert.equal(withSaved.model, "default::nano-banana-pro");
    }
});

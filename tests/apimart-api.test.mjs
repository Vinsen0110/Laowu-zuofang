import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
    apiMartFixedQuality,
    apiMartGptImageQuality,
    APIMART_BACKEND_MODEL,
    APIMART_IMAGE_MODELS,
    APIMART_NANO21_FIXED_BACKEND_MODEL,
    APIMART_NANO21_UPLOAD_MAX_BYTES,
    APIMART_GPT_FIXED_BACKEND_MODEL,
    APIMART_GPT_FIXED_QUALITY,
    APIMART_GPT_OFFICIAL_BACKEND_MODEL,
    APIMART_GPT26_DEFAULT_BACKEND_MODEL,
    APIMART_GPT26_SUNBURST_BACKEND_MODEL,
    APIMART_GPT26_FIXED_BACKEND_MODEL,
    APIMART_ORIGIN,
    APIMART_REFERENCE_MAX_EDGE,
    APIMART_SITE_NAME,
    APIMART_TEXT_MODELS,
    APIMART_UPLOAD_MAX_BYTES,
    apiMartGptBackground,
    apiMartGptOutputFormat,
    apiMartImagePrice,
    apiMartImageRequestSpec,
    fetchApiMartTokenBalance,
    fetchApiMartUserBalance,
    prepareApiMartReferenceBlob,
    readReferenceImageDimensions,
    runApiMartImageGeneration,
    uploadApiMartReferenceBlob,
    validateApiMartNano21ReferenceBytes,
} from "../apimart-api.js";

// These tests cover the admin view, where GPT Image 2.6 "official" mode is available.
globalThis.__lwGptOfficial = true;

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");

function jsonResponse(payload, status = 200) {
    return new Response(JSON.stringify(payload), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

test("APIMart keeps the shared canvas name but requests the standard backend model", () => {
    assert.equal(APIMART_SITE_NAME, "Mart");
    const spec = apiMartImageRequestSpec(
        { model: "apimart::nano-banana-pro", size: "16:9", quality: "2k" },
        "draw a poster",
        ["https://cdn.example/reference.png"],
    );

    assert.equal(APIMART_BACKEND_MODEL, "gemini-3-pro-image-preview");
    assert.equal(spec.endpoint, "/images/generations");
    assert.deepEqual(spec.body, {
        model: "gemini-3-pro-image-preview",
        prompt: "draw a poster",
        size: "16:9",
        resolution: "2K",
        n: 1,
        response_format: "url",
        image_urls: ["https://cdn.example/reference.png"],
    });
    assert.throws(
        () => apiMartImageRequestSpec(
            { model: "nano-banana-pro", size: "1:1", quality: "1k" },
            "draw",
            Array.from({ length: 15 }, (_, index) => `https://cdn.example/${index}.png`),
        ),
        /最多支持 14 张参考图/,
    );
});

test("APIMart Nano Banana Pro uses the discounted displayed dollar prices", () => {
    for (const quality of ["auto", "1k", "2k"]) {
        assert.equal(apiMartImagePrice({ quality }), 0.02);
    }
    assert.equal(apiMartImagePrice({ quality: "4k" }), 0.03);
});

test("APIMart Nano Banana 2.1 uses only the Ext contract and remains distinct from Pro", () => {
    // 2.1 is no longer offered (2026-12-10); its request code stays for saved records.
    assert.deepEqual(APIMART_IMAGE_MODELS, ["nano-banana-3", "nano-banana-pro", "gpt-image-2.6", "muse-image-2", "seedream-5.5"]);
    const references = ["https://cdn.example/reference.png", "data:image/png;base64,AQID"];
    const spec = apiMartImageRequestSpec({
        model: "apimart::nano-banana-2.1", size: "1920x1080", quality: "2k", count: "4",
        gptImageQuality: "high", apimartBackground: "transparent", apimartOutputFormat: "jpeg",
    }, "  edit the poster  ", references);
    assert.equal(APIMART_NANO21_FIXED_BACKEND_MODEL, "gemini-nano-banana-2.1-ext");
    assert.deepEqual(spec, {
        endpoint: "/images/generations",
        body: {
            model: "gemini-nano-banana-2.1-ext", prompt: "edit the poster", size: "16:9",
            resolution: "2K", n: 1, image_urls: references,
        },
    });
    const defaultSpec = apiMartImageRequestSpec({ model: "nano-banana-2.1" }, "draw");
    assert.equal(defaultSpec.body.size, "auto");
    assert.equal(defaultSpec.body.resolution, "1K");
    assert.equal("image_urls" in defaultSpec.body, false);
    for (const [size, expected] of [["16x9", "16:9"], ["1024x1024", "1:1"], ["4096x3072", "4:3"]]) {
        assert.equal(apiMartImageRequestSpec({ model: "nano-banana-2.1", size }, "draw").body.size, expected);
    }
    for (const [quality, price] of [["auto", 0.012], ["1k", 0.012], ["2k", 0.014], ["4k", 0.018]]) {
        assert.equal(apiMartImagePrice({ model: "apimart::nano-banana-2.1", quality }), price);
    }
    assert.equal(apiMartImagePrice({ model: "nano-banana-pro", quality: "1k" }), 0.02);
    assert.equal(apiMartImagePrice({ model: "nano-banana-pro", quality: "2k" }), 0.02);
    assert.equal(apiMartImagePrice({ model: "nano-banana-pro", quality: "4k" }), 0.03);
});

test("APIMart Nano Banana 2.1 rejects unsupported inputs before submission", () => {
    const config = { model: "nano-banana-2.1", apiKey: "test-key" };
    for (const size of ["2:1", "9:21", "2048x1024", "1200x700", "0x1080", "custom"]) {
        assert.throws(() => apiMartImageRequestSpec({ ...config, size }, "draw"), /不支持尺寸比例/);
    }
    assert.throws(() => apiMartImageRequestSpec({ ...config, quality: "8k" }, "draw"), /不支持分辨率/);
    assert.throws(() => apiMartImageRequestSpec(config, "  "), /请输入提示词/);
    for (const reference of ["blob:local", "file:///tmp/image.png", "AQID", "data:image/png;base64,", null]) {
        assert.throws(() => apiMartImageRequestSpec(config, "draw", [reference]), /参考图必须/);
    }
    assert.throws(() => apiMartImageRequestSpec(config, "draw", Array(15).fill("https://cdn.example/r.png")), /本应用.*最多可选择 14/);
    assert.doesNotThrow(() => validateApiMartNano21ReferenceBytes(config, [20_000_000, 20_000_000, 10_000_000]));
    assert.throws(() => validateApiMartNano21ReferenceBytes(config, [20_000_000, 20_000_000, 10_000_001]), /总大小不能超过 50 MB/);
    assert.throws(() => validateApiMartNano21ReferenceBytes(config, [NaN]), /大小无效/);
    assert.doesNotThrow(() => validateApiMartNano21ReferenceBytes({ model: "nano-banana-pro" }, [60_000_000]));
});

test("APIMart Nano Banana 2.1 reuses one submission and returns all asynchronous result URLs", async () => {
    const calls = [];
    const responses = [
        { data: [{ task_id: "nano-21-task", status: "pending" }] },
        { data: { id: "internal-record", status: "processing", progress: 60 } },
        { data: { status: "completed", result: { images: [{ url: ["https://cdn.example/one.png", "https://cdn.example/two.png"] }] } } },
    ];
    let clock = 0;
    const urls = await runApiMartImageGeneration({ model: "apimart::nano-banana-2.1", apiKey: "test-key", quality: "4k" }, "draw", [], {
        fetchImpl: async (url, init) => {
            calls.push({ url: String(url), init });
            return jsonResponse(responses.shift());
        },
        sleep: async () => {}, now: () => (clock += 1000),
    });
    assert.deepEqual(urls, ["https://cdn.example/one.png", "https://cdn.example/two.png"]);
    assert.equal(calls.filter(({ init }) => init.method === "POST").length, 1);
    assert.deepEqual(JSON.parse(calls[0].init.body), {
        model: "gemini-nano-banana-2.1-ext", prompt: "draw", size: "auto", resolution: "4K", n: 1,
    });
    assert.deepEqual(calls.slice(1).map(({ url }) => url), Array(2).fill(`${APIMART_ORIGIN}/v1/tasks/nano-21-task?language=zh`));
});

test("APIMart Nano Banana 2.1 compresses above decimal 20 MB and exposes prepared upload sizes", async () => {
    const original = { size: APIMART_NANO21_UPLOAD_MAX_BYTES + 1, type: "image/png" };
    assert.ok(original.size < APIMART_UPLOAD_MAX_BYTES);
    const compressed = new Blob([Uint8Array.from([1, 2, 3])], { type: "image/webp" });
    let prepared;
    const uploaded = await uploadApiMartReferenceBlob({ model: "nano-banana-2.1", apiKey: "test-key" }, original, {
        decodeImage: async () => ({ image: {}, width: 4096, height: 4096, dispose() {} }),
        encodeImage: async () => compressed,
        onPrepared: (blob) => { prepared = blob; },
        fetchImpl: async (url, init) => {
            assert.equal(init.body.get("file").size, compressed.size);
            return jsonResponse({ data: { url: "https://cdn.example/upload.webp" } });
        },
    });
    assert.equal(uploaded, "https://cdn.example/upload.webp");
    assert.equal(prepared, compressed);
    assert.equal(original.size, APIMART_NANO21_UPLOAD_MAX_BYTES + 1);
});

test("APIMart GPT Image 2 uses fixed mode without quality and official mode for auto and quality tiers", () => {
    const fixed = apiMartImageRequestSpec(
        {
            model: "apimart::gpt-image-2",
            size: "16:9",
            quality: "2k",
            gptImageQuality: APIMART_GPT_FIXED_QUALITY,
        },
        "draw a product photo",
        ["https://cdn.example/reference.png"],
    );
    assert.deepEqual(fixed.body, {
        model: APIMART_GPT_FIXED_BACKEND_MODEL,
        prompt: "draw a product photo",
        size: "16:9",
        resolution: "2k",
        n: 1,
        image_urls: ["https://cdn.example/reference.png"],
    });
    assert.equal("quality" in fixed.body, false);

    for (const quality of ["auto", "low", "medium", "high"]) {
        const official = apiMartImageRequestSpec(
            {
                model: "gpt-image-2",
                size: "5:4",
                quality: "4k",
                gptImageQuality: quality,
            },
            "draw it",
        );
        assert.equal(official.body.model, APIMART_GPT_OFFICIAL_BACKEND_MODEL);
        assert.equal(official.body.quality, quality);
        assert.equal(official.body.resolution, "4k");
        assert.equal(official.body.output_format, "png");
        assert.equal(official.body.background, "auto");
    }

    const transparent = apiMartImageRequestSpec(
        {
            model: "gpt-image-2",
            size: "16:9",
            quality: "2k",
            gptImageQuality: "medium",
            apimartOutputFormat: "jpeg",
            apimartBackground: "transparent",
        },
        "separate the elements",
    );
    assert.equal(transparent.body.output_format, "png");
    assert.equal(transparent.body.background, "transparent");
    assert.equal(apiMartGptOutputFormat({ apimartOutputFormat: "webp", apimartBackground: "transparent" }), "webp");
    assert.equal(apiMartGptBackground({ apimartBackground: "opaque" }), "opaque");

    assert.equal(apiMartImagePrice({ model: "gpt-image-2", quality: "1k", gptImageQuality: "fixed" }), 0.0085);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2", quality: "2k", gptImageQuality: "fixed" }), 0.014);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2", quality: "4k", gptImageQuality: "fixed" }), 0.021);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2", size: "1:1", quality: "2k", gptImageQuality: "low" }), null);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2", size: "16:9", quality: "2k", gptImageQuality: "medium" }), null);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2", size: "auto", quality: "4k", gptImageQuality: "high" }), null);
});

test("APIMart GPT Image 2.6 sends the selected backend variant with its extended quality tiers", () => {
    for (const quality of ["auto", "low", "medium", "high", "xhigh", "max"]) {
        const spec = apiMartImageRequestSpec(
            {
                model: "gpt-image-2.6",
                size: "16:9",
                quality: "2k",
                gptImageQuality: quality,
            },
            "draw it",
        );
        assert.equal(spec.body.model, APIMART_GPT26_DEFAULT_BACKEND_MODEL);
        assert.equal(spec.body.quality, quality);
        assert.equal(spec.body.resolution, "2k");
    }
    const sunburst = apiMartImageRequestSpec(
        { model: "gpt-image-2.6", apimartGpt25Variant: "sunburst", quality: "2k", gptImageQuality: "xhigh" },
        "edit it",
    );
    assert.equal(sunburst.body.model, APIMART_GPT26_SUNBURST_BACKEND_MODEL);
});

test("APIMart GPT Image 2.6 fixed mode uses ext with the selected version and fixed price", () => {
    const spec = apiMartImageRequestSpec(
        {
            model: "gpt-image-2.6",
            apimartGpt25Variant: "sunburst",
            gptImageQuality: "fixed",
            quality: "2k",
            size: "auto",
        },
        "edit it",
    );
    assert.equal(spec.body.model, APIMART_GPT26_FIXED_BACKEND_MODEL);
    assert.equal(spec.body.version, "sunburst");
    assert.equal(spec.body.resolution, "2k");
    assert.equal(spec.body.size, "auto");
    assert.equal("quality" in spec.body, false);
    assert.equal("output_format" in spec.body, false);
    assert.equal("background" in spec.body, false);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2.6", gptImageQuality: "fixed", quality: "1k" }), 0.0085);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2.6", gptImageQuality: "fixed", quality: "2k" }), 0.03);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2.6", gptImageQuality: "fixed", quality: "4k" }), 0.04);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2.6", gptImageQuality: "high", quality: "2k" }), null);
});

test("APIMart submits once and always polls the original task id", async () => {
    const calls = [];
    const responses = [
        { data: [{ task_id: "task-original", status: "pending" }] },
        { data: { id: "internal-record", status: "processing" } },
        {
            data: {
                id: "another-record",
                status: "completed",
                result: { images: [{ url: ["https://cdn.example/result.png"] }] },
            },
        },
    ];
    let clock = 0;
    const urls = await runApiMartImageGeneration(
        {
            baseUrl: APIMART_ORIGIN,
            apiKey: "apimart-key",
            model: "nano-banana-pro",
            size: "1:1",
            quality: "4k",
        },
        "draw it",
        [],
        {
            fetchImpl: async (url, init) => {
                calls.push({ url: String(url), init });
                return jsonResponse(responses.shift());
            },
            sleep: async () => {},
            now: () => (clock += 1_000),
        },
    );

    assert.deepEqual(urls, ["https://cdn.example/result.png"]);
    assert.equal(calls.filter(({ init }) => init.method === "POST").length, 1);
    assert.equal(calls[0].url, `${APIMART_ORIGIN}/v1/images/generations`);
    assert.deepEqual(JSON.parse(calls[0].init.body), {
        model: "gemini-3-pro-image-preview",
        prompt: "draw it",
        size: "1:1",
        resolution: "4K",
        n: 1,
        response_format: "url",
    });
    assert.equal(calls[1].url, `${APIMART_ORIGIN}/v1/tasks/task-original?language=zh`);
    assert.equal(calls[2].url, `${APIMART_ORIGIN}/v1/tasks/task-original?language=zh`);
});

test("APIMart upload keeps small originals and compresses only an oversized request copy", async () => {
    const small = new Blob([Uint8Array.from([1, 2, 3])], { type: "image/png" });
    assert.equal(await prepareApiMartReferenceBlob(small), small);

    const original = { size: APIMART_UPLOAD_MAX_BYTES + 1, type: "image/png" };
    const compressed = new Blob([Uint8Array.from([1, 2])], { type: "image/webp" });
    const prepared = await prepareApiMartReferenceBlob(original, {
        decodeImage: async () => ({ image: {}, width: 4096, height: 4096, dispose() {} }),
        encodeImage: async () => compressed,
    });
    assert.equal(prepared, compressed);
    assert.equal(original.size, APIMART_UPLOAD_MAX_BYTES + 1);

    const calls = [];
    const uploadedUrl = await uploadApiMartReferenceBlob(
        { baseUrl: APIMART_ORIGIN, apiKey: "apimart-key" },
        small,
        {
            fetchImpl: async (url, init) => {
                calls.push({ url: String(url), init });
                return jsonResponse({ data: { url: "https://cdn.example/upload.png" } });
            },
        },
    );
    assert.equal(uploadedUrl, "https://cdn.example/upload.png");
    assert.equal(calls[0].url, `${APIMART_ORIGIN}/v1/uploads/images`);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.headers.Authorization, "Bearer apimart-key");
    assert.deepEqual(Array.from(calls[0].init.body.keys()), ["file"]);
});

test("APIMart sends a redrawn copy of a reference over 4 MB, at full size first, so a slow line still gets it up", async () => {
    const big = new Blob([new Uint8Array(6 * 1024 * 1024)], { type: "image/png" });
    const sizes = [];
    const sent = [];
    const url = await uploadApiMartReferenceBlob({ baseUrl: APIMART_ORIGIN, apiKey: "k" }, big, {
        decodeImage: async () => ({ image: {}, width: 4096, height: 2304, dispose() {} }),
        encodeImage: async (_image, width, height, quality) => {
            sizes.push([width, height, quality]);
            return new Blob([new Uint8Array(3 * 1024 * 1024)], { type: "image/webp" });
        },
        onPrepared: (blob) => sent.push(blob),
        fetchImpl: async () => jsonResponse({ url: "https://cdn.example/r.webp" }),
    });
    assert.equal(url, "https://cdn.example/r.webp");
    assert.deepEqual(sizes, [[4096, 2304, 0.92]]);
    assert.equal(sent[0].type, "image/webp");

    // A redraw that comes out bigger is thrown away: the original goes.
    const kept = [];
    await uploadApiMartReferenceBlob({ baseUrl: APIMART_ORIGIN, apiKey: "k" }, big, {
        decodeImage: async () => ({ image: {}, width: 4096, height: 2304, dispose() {} }),
        encodeImage: async () => new Blob([new Uint8Array(7 * 1024 * 1024)], { type: "image/webp" }),
        onPrepared: (blob) => kept.push(blob),
        fetchImpl: async () => jsonResponse({ url: "https://cdn.example/r.png" }),
    });
    assert.equal(kept[0], big);
});

test("APIMart downscales 8K reference images to <= 4096px before upload and steps down to 2048px on invalid-content retry", async () => {
    const pngBlob = (width, height) => {
        const bytes = new Uint8Array(32);
        bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
        bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
        const view = new DataView(bytes.buffer);
        view.setUint32(16, width, false);
        view.setUint32(20, height, false);
        return new Blob([bytes], { type: "image/png" });
    };
    const jpegBlob = (width, height) => {
        const bytes = new Uint8Array([
            0xff, 0xd8,
            0xff, 0xe0, 0x00, 0x04, 0x00, 0x00,
            0xff, 0xc0, 0x00, 0x0b, 0x08,
            (height >> 8) & 0xff, height & 0xff,
            (width >> 8) & 0xff, width & 0xff,
            0x03, 0x01, 0x11, 0x00,
            0xff, 0xd9,
        ]);
        return new Blob([bytes], { type: "image/jpeg" });
    };
    const webpVp8xBlob = (width, height) => {
        const bytes = new Uint8Array(32);
        bytes.set([0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50], 0);
        bytes.set([0x56, 0x50, 0x38, 0x58], 12);
        const w = width - 1;
        const h = height - 1;
        bytes[24] = w & 0xff;
        bytes[25] = (w >> 8) & 0xff;
        bytes[26] = (w >> 16) & 0xff;
        bytes[27] = h & 0xff;
        bytes[28] = (h >> 8) & 0xff;
        bytes[29] = (h >> 16) & 0xff;
        return new Blob([bytes], { type: "image/webp" });
    };

    assert.equal(APIMART_REFERENCE_MAX_EDGE, 4096);
    assert.deepEqual(await readReferenceImageDimensions(pngBlob(8192, 8192)), { width: 8192, height: 8192 });
    assert.deepEqual(await readReferenceImageDimensions(jpegBlob(22528, 2816)), { width: 22528, height: 2816 });
    assert.deepEqual(await readReferenceImageDimensions(webpVp8xBlob(8192, 4608)), { width: 8192, height: 4608 });

    // A 4K image within 20 MB stays untouched.
    const fourK = pngBlob(4096, 4096);
    assert.equal(await prepareApiMartReferenceBlob(fourK), fourK);

    // An 8K image under 20 MB is still downscaled to 4096px before the first upload.
    const eightK = pngBlob(8192, 8192);
    const seen8k = [];
    const shrunk8k = new Blob([Uint8Array.from([7, 8])], { type: "image/webp" });
    const prepared8k = await prepareApiMartReferenceBlob(eightK, {
        decodeImage: async () => ({ image: {}, width: 8192, height: 8192, dispose() {} }),
        encodeImage: async (_image, width, height) => {
            seen8k.push([width, height]);
            return shrunk8k;
        },
    });
    assert.equal(prepared8k, shrunk8k);
    assert.deepEqual(seen8k, [[4096, 4096]]);

    // An 8:1 8K JPEG (22528x2816 > WebP 16383px limit) scales straight down to 4096x512.
    const seenWide = [];
    await prepareApiMartReferenceBlob(jpegBlob(22528, 2816), {
        decodeImage: async () => ({ image: {}, width: 22528, height: 2816, dispose() {} }),
        encodeImage: async (_image, width, height) => {
            seenWide.push([width, height]);
            return shrunk8k;
        },
    });
    assert.deepEqual(seenWide, [[4096, 512]]);

    // If a 4096x4096 image is still refused with "invalid image content", retry steps it down to 2048x2048.
    const retryDims = [];
    let attempt = 0;
    const retriedUrl = await uploadApiMartReferenceBlob({ baseUrl: APIMART_ORIGIN, apiKey: "apimart-key" }, fourK, {
        decodeImage: async () => ({ image: {}, width: 4096, height: 4096, dispose() {} }),
        encodeImage: async (_image, width, height) => {
            retryDims.push([width, height]);
            return shrunk8k;
        },
        fetchImpl: async () => {
            attempt += 1;
            if (attempt === 1) return jsonResponse({ error: { message: "invalid image content" } }, 400);
            return jsonResponse({ data: { url: "https://cdn.example/retry-2k.webp" } });
        },
    });
    assert.equal(retriedUrl, "https://cdn.example/retry-2k.webp");
    assert.deepEqual(retryDims, [[2048, 2048]]);
});

test("APIMart token and user balances use their documented endpoints", async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url: String(url), init });
        return jsonResponse({ data: { remain_balance: calls.length === 1 ? 12.34 : 56.78 } });
    };

    assert.equal(await fetchApiMartTokenBalance(
        { baseUrl: APIMART_ORIGIN, apiKey: "apimart-key" },
        { fetchImpl },
    ), 12.34);
    assert.equal(await fetchApiMartUserBalance(
        { baseUrl: APIMART_ORIGIN, apiKey: "apimart-key" },
        { fetchImpl },
    ), 56.78);
    assert.equal(calls[0].url, `${APIMART_ORIGIN}/v1/balance`);
    assert.equal(calls[1].url, `${APIMART_ORIGIN}/v1/user/balance`);
    assert.equal(calls[0].init.headers.Authorization, "Bearer apimart-key");
});

test("compiled app keeps APIMart isolated from the existing sites", () => {
    assert.match(bundle, /provider:"apimart",models:APIMART_SITE_MODELS/);
    assert.match(
        bundle,
        /e\?\.provider==="apimart"\?"apimart":""/,
        "APIMart must survive provider normalization",
    );
    assert.match(bundle, /apiKey:u\?\.apiKey\|\|"",apiKeys:u\?\.apiKeys,activeKeyId:u\?\.activeKeyId,apiFormat:"openai",provider:"apimart"/);
    assert.match(bundle, /isApiMartSite\(r\).*runApiMartImageGeneration\(r,t,\[\]/);
    assert.match(bundle, /isApiMartSite\(a\).*apiMartReferenceSource/);
    assert.match(bundle, /u=isApiMartSite\(e\)\|\|isApiMartSite\(r\).*u\?apiMartImagePrice\(e\)/);
    assert.match(bundle, /isApiMartSite\(K\).*fetchApiMartTokenBalance\(K\)/);
    assert.match(bundle, /isApiMartSite\(le\).*fetchApiMartUserBalance\(le\)/);
    assert.deepEqual(APIMART_TEXT_MODELS, ["gemini-3.8-flash", "gemini-4-hydrogen", "gemini-4-argon", "gpt-6.2-sol", "deepseek-v4.1-flash"]);
});

test("APIMart settings have no billing panel", () => {
    assert.doesNotMatch(bundle, /g\?\.provider==="apimart"\?\[/);
    assert.doesNotMatch(bundle, /Nano Banana Pro \\u56FA\\u5B9A\\u6263\\u8D39/);
    assert.doesNotMatch(bundle, /api-billing-panel|children:"密钥计费组"/, "no site has a billing-group panel");
    assert.doesNotMatch(
        bundle,
        /g\?\.provider==="apimart"\|\|g\?\.provider==="grsai"/,
        "APIMart must not share the Grsai account-balance credential form",
    );
});

test("APIMart GPT Image 2 exposes isolated fixed and official controls", () => {
    // Users only get "fixed"; account-ui adds "official" to this shared list for admins.
    assert.match(bundle, /APIMART_GPT_MODE_OPTIONS=\(globalThis\.__lwGptModeOptions=\[\{value:"fixed",label:"固定"\}\]\)/);
    assert.match(bundle, /APIMART_GPT25_VARIANT_OPTIONS=\[\{value:"flare",label:"Flare"\},\{value:"sunburst",label:"Sunburst"\}\]/);
    assert.match(bundle, /APIMART_GPT_OFFICIAL_QUALITY_OPTIONS=\[\{value:"auto",label:"Auto"\},\.\.\.GPT_IMAGE_QUALITY_OPTIONS\]/);
    assert.match(bundle, /APIMART_GPT_OUTPUT_FORMAT_OPTIONS=\[\{value:"png",label:"PNG"\},\{value:"jpeg",label:"JPEG"\},\{value:"webp",label:"WebP"\}\]/);
    assert.match(bundle, /APIMART_GPT_BACKGROUND_OPTIONS=\[\{value:"auto",label:"自动"\},\{value:"opaque",label:"不透明"\},\{value:"transparent",label:"透明"\}\]/);
    assert.match(bundle, /\(!e\?\.model&&!e\?\.imageModel\|\|pr\(e\?\.model\|\|e\?\.imageModel\)==="gpt-image-2\.6"\?\["fixed","auto","low","medium","high","xhigh","max"\]:\["fixed","low","medium","high"\]\)\.includes\(r\)/);
    assert.match(bundle, /isApiMartGptImageConfig\?y\.jsxs\(y\.Fragment/);
    assert.match(bundle, /\(apiMartModeValue==="official"\)\?y\.jsxs\(y\.Fragment/);
    assert.match(bundle, /options:APIMART_GPT_OUTPUT_FORMAT_OPTIONS\.map/);
    assert.match(bundle, /apiMartBackgroundValue==="transparent"&&\$\.value==="jpeg"\?\{disabled:!0\}/);
    assert.match(bundle, /\$==="transparent"&&apiMartOutputValue==="jpeg"\?\{apimartOutputFormat:"png"\}/);
    assert.match(bundle, /gptImageQuality:"fixed"/);
    assert.match(bundle, /hideCredits=isApiMartGptImageModel&&apiMartModeValue!=="fixed"/);
    assert.match(bundle, /isApiMartGptImageModel&&apiMartModeValue==="official"&&"is-apimart-official"/);
    assert.match(bundle, /value:apiMartModeValue,items:APIMART_GPT_MODE_OPTIONS/);
    assert.match(bundle, /value:apiMart25VariantValue,items:APIMART_GPT25_VARIANT_OPTIONS/);
    assert.match(bundle, /widthClass:"w-\[72px\]"/);
    assert.match(bundle, /value:apiMartOutputValue,items:apiMartOutputOptions/);
    assert.match(bundle, /value:apiMartBackgroundValue,items:APIMART_GPT_BACKGROUND_OPTIONS/);
    assert.match(bundle, /disabled:!!g\.disabled,title:g\.title/);
    assert.match(bundle, /s\?null:n==null\?y\.jsx\("span"/);
    const modeOptions = bundle.match(/APIMART_GPT_MODE_OPTIONS=\(globalThis\.__lwGptModeOptions=(\[[^\]]+\])/)?.[1] || "";
    assert.doesNotMatch(modeOptions, /value:"auto"/);
});

test("APIMart official output settings survive generation, retry, and project restore", () => {
    assert.match(bundle, /function X0\([^)]*\).*apimartOutputFormat:t\.apimartOutputFormat,apimartBackground:t\.apimartBackground/);
    assert.match(bundle, /normalizeImageModelParams\(e\).*apimartGpt25Variant:u/);
    assert.match(bundle, /imageModelParamsFromConfig\(e\).*apimartGpt25Variant:e\.apimartGpt25Variant/);
    for (const functionName of ["Q0", "vke", "cPe"]) {
        const start = bundle.indexOf(`function ${functionName}(`);
        assert.notEqual(start, -1, `${functionName} must exist`);
        const body = bundle.slice(start, start + 1800);
        assert.match(body, /apimartOutputFormat:t\??\.metadata\?\.apimartOutputFormat\|\|e\.apimartOutputFormat\|\|an\.apimartOutputFormat/);
        assert.match(body, /apimartBackground:t\??\.metadata\?\.apimartBackground\|\|e\.apimartBackground\|\|an\.apimartBackground/);
        assert.match(body, /apimartGpt25Variant:t\??\.metadata\?\.apimartGpt25Variant\|\|e\.apimartGpt25Variant\|\|an\.apimartGpt25Variant/);
    }
    assert.match(bundle, /projectImageModelParams\(e\).*apimartOutputFormat:t\.apimartOutputFormat,apimartBackground:t\.apimartBackground/);
});

test("Mart GPT 2.6 fixed mode sends the chosen quality (auto sends none) without changing the price", () => {
    const fixed = (apimartFixedQuality) => ({ model: "apimart::gpt-image-2.6", gptImageQuality: "fixed", quality: "2k", size: "1:1", apimartFixedQuality });
    for (const q of ["low", "medium", "high", "xhigh", "max"]) {
        const spec = apiMartImageRequestSpec(fixed(q), "draw");
        assert.equal(spec.body.model, "gpt-image-2.6-ext");
        assert.equal(spec.body.quality, q);
        assert.equal(apiMartImagePrice(fixed(q)), 0.03);
    }
    for (const q of [undefined, "auto", "ultra"]) {
        assert.equal(apiMartFixedQuality(fixed(q)), "auto");
        assert.equal("quality" in apiMartImageRequestSpec(fixed(q), "draw").body, false);
    }
    // Regular users are forced to fixed mode and still get their quality.
    const user = apiMartImageRequestSpec({ ...fixed("high"), gptImageQuality: "max", allowOfficial: false }, "draw");
    assert.equal(user.body.model, "gpt-image-2.6-ext");
    assert.equal(user.body.quality, "high");
});

test("Mart GPT 2.6 fixed mode shows a quality picker in the node toolbar and settings, kept with the node", () => {
    assert.match(bundle, /isApiMartGpt25&&apiMartModeValue==="fixed"\?y\.jsx\(n\$,\{value:apiMartFixedQuality\(t\),items:GPT_IMAGE_25_QUALITY_OPTIONS,[^}]*\}\),widthClass:"w-\[68px\]",onOpenChange:f,onChange:C=>a\(e\.id,\{apimartFixedQuality:C\}\)\}\)/);
    assert.match(bundle, /isApiMartGpt25&&apiMartModeValue==="fixed"\?y\.jsx\(ur\.Item,\{label:"\\u8D28\\u91CF"[^]*?value:apiMartFixedQuality\(a\),options:GPT_IMAGE_25_QUALITY_OPTIONS,onChange:\$=>h\(\{apimartFixedQuality:\$\}\)/);
    assert.match(bundle, /apimartGpt25Variant:"flare",apimartFixedQuality:"auto"/);
    assert.match(bundle, /apimartGpt25Variant:u,apimartFixedQuality:apiMartFixedQuality\(e\)/);
    assert.equal((bundle.match(/apimartGpt25Variant:/g) || []).length, (bundle.match(/apimartFixedQuality:/g) || []).length);
    // Official 2.6 keeps Auto / XHigh / Max when params are normalized, as 2.5 did.
    assert.match(bundle, /pr\(e\?\.model\|\|e\?\.imageModel\)==="gpt-image-2\.6"\?\["fixed","auto","low","medium","high","xhigh","max"\]/);
});

test("GPT Image 2.6 official mode is admin-only", () => {
    const config = { provider: "apimart", model: "apimart::gpt-image-2.6", gptImageQuality: "high" };
    assert.equal(apiMartGptImageQuality(config), "high");
    globalThis.__lwGptOfficial = false;
    try {
        assert.equal(apiMartGptImageQuality(config), "fixed");
        assert.equal(apiMartGptImageQuality({ ...config, allowOfficial: true }), "high");
    } finally {
        globalThis.__lwGptOfficial = true;
    }
});

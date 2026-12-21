import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
    TUDOU_REFERENCE_MAX_EDGE,
    TUDOU_UPLOAD_MAX_BYTES,
    fitTudouReference,
    isTudouUploadUrl,
    readReferenceImageDimensions,
    tudouReferenceSource,
} from "../tudou-reference-upload.js";

// Node has Blob but no FileReader; enough of one for readAsDataURL.
globalThis.FileReader ??= class {
    readAsDataURL(blob) {
        blob.arrayBuffer().then((buffer) => {
            this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString("base64")}`;
            this.onload?.();
        }, () => this.onerror?.());
    }
};

const MB = 1024 * 1024;
const png = (bytes) => new Blob([new Uint8Array(bytes)], { type: "image/png" });

function fakeCodec(sizeFor) {
    const calls = [];
    return {
        calls,
        decodeImage: async () => ({ image: "img", width: 4000, height: 3000, dispose() {} }),
        encodeImage: async (_image, width, height, quality) => {
            calls.push([width, height, quality]);
            return new Blob([new Uint8Array(sizeFor(width, height, quality))], { type: "image/webp" });
        },
    };
}

test("a reference within the limit is sent untouched", async () => {
    const original = png(1000);
    const codec = fakeCodec(() => 10);
    assert.equal(await fitTudouReference(original, TUDOU_UPLOAD_MAX_BYTES, codec), original);
    assert.deepEqual(codec.calls, []);
});

test("an oversized reference is re-encoded at full size first, and shrunk only when still too big", async () => {
    const big = { size: 20 * MB, type: "image/png" };
    const fullSize = fakeCodec((w, h, q) => (q <= 0.92 ? 14 * MB : 16 * MB));
    const copy = await fitTudouReference(big, 15 * MB, fullSize);
    assert.equal(copy.size, 14 * MB);
    assert.deepEqual(fullSize.calls, [[4000, 3000, 0.95], [4000, 3000, 0.92]]);

    const shrink = fakeCodec((w) => (w >= 4000 ? 16 * MB : 15 * MB));
    await fitTudouReference(big, 15 * MB, shrink);
    assert.equal(shrink.calls.at(-1)[0], 3400);
    assert.ok(shrink.calls.every(([w]) => w <= 4000));
});

test("GPT 2.6 references are uploaded through this site once and the 土豆 link is reused", async () => {
    const uploads = [];
    const fetchImpl = async (url, init) => {
        if (url === "/api/account/tudou-upload") {
            uploads.push(init.headers["Content-Type"]);
            return Response.json({ url: "https://img-cdn.ai-tudou.net/i/2026/11/22/abc.png" });
        }
        throw new Error("unexpected " + url);
    };
    const reference = { storageKey: "k1" };
    const options = { nano: false, readStoredBlob: async () => png(2048), fetchImpl };
    assert.equal(await tudouReferenceSource(reference, options), "https://img-cdn.ai-tudou.net/i/2026/11/22/abc.png");
    assert.equal(await tudouReferenceSource(reference, options), "https://img-cdn.ai-tudou.net/i/2026/11/22/abc.png");
    assert.deepEqual(uploads, ["image/png"]);
    // An existing 土豆 link goes straight through.
    assert.equal(await tudouReferenceSource({ url: "https://img-cdn.ai-tudou.net/i/x.png" }, { fetchImpl }), "https://img-cdn.ai-tudou.net/i/x.png");
});

test("Nano Banana references are uploaded too: every 土豆 model gets a 土豆 link, never a data URL", async () => {
    const sent = [];
    const fetchImpl = async (url, init) => {
        sent.push(String(url));
        return Response.json({ url: "https://img-cdn.ai-tudou.net/i/2026/12/08/nano.png" });
    };
    const link = await tudouReferenceSource({ storageKey: "nano-k" }, { nano: true, count: 3, readStoredBlob: async () => png(7), fetchImpl });
    assert.equal(link, "https://img-cdn.ai-tudou.net/i/2026/12/08/nano.png");
    assert.deepEqual(sent, ["/api/account/tudou-upload"]);
});

test("only 土豆's upload host counts as a 土豆 link", () => {
    assert.equal(isTudouUploadUrl("https://img-cdn.ai-tudou.net/i/a.png"), true);
    assert.equal(isTudouUploadUrl("https://res.cloudinary.com/x/image/upload/a.png"), false);
    assert.equal(isTudouUploadUrl("http://img-cdn.ai-tudou.net/i/a.png"), false);
});

test("the canvas sends 土豆 references through tudouReferenceSource, not Cloudinary", async () => {
    const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
    assert.match(bundle, /import\{tudouReferenceSource,tudouInlineReferences\}from"\.\.\/tudou-reference-upload\.js\?v=/);
    // 香蕉 3 going native (transparent / layers / thinking) sends the pictures inline instead: tudou-nano3-native.test.mjs.
    assert.match(bundle, /withTudouReferenceAspectRatio\(a,n\),nativeOptions=tudouNano3NativeOptions\(h\);if\(nativeOptions\)\{[^]*?nativeOptions\)\}const g=await Promise\.all\(n\.map\(v=>tudouReferenceSource\(v,\{signal:o\?\.signal/);
    assert.match(bundle, /lwReferencesReady\(o\);return await submitTudouGptImages\(h,l,g,i,o\?\.signal,o\?\.onProgress\)/);
    assert.doesNotMatch(bundle, /cloudinary|tudou-reference-images|inlineTudouGeminiReferences/i);
});

test("8K references (> 4096px) are downscaled to <= 4096px even when file size is below 15 MB", async () => {
    const pngWithSize = (width, height) => {
        const bytes = new Uint8Array(32);
        bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
        bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
        const view = new DataView(bytes.buffer);
        view.setUint32(16, width, false);
        view.setUint32(20, height, false);
        return new Blob([bytes], { type: "image/png" });
    };

    assert.equal(TUDOU_REFERENCE_MAX_EDGE, 4096);
    assert.deepEqual(await readReferenceImageDimensions(pngWithSize(8192, 8192)), { width: 8192, height: 8192 });

    const fourK = pngWithSize(4096, 4096);
    const keep4k = fakeCodec(() => 10);
    assert.equal(await fitTudouReference(fourK, TUDOU_UPLOAD_MAX_BYTES, keep4k), fourK);
    assert.deepEqual(keep4k.calls, []);

    const eightK = pngWithSize(8192, 8192);
    const calls8k = [];
    const copy8k = await fitTudouReference(eightK, TUDOU_UPLOAD_MAX_BYTES, {
        decodeImage: async () => ({ image: "img", width: 8192, height: 8192, dispose() {} }),
        encodeImage: async (_image, width, height, quality) => {
            calls8k.push([width, height, quality]);
            return new Blob([new Uint8Array(512)], { type: "image/webp" });
        },
    });
    assert.notEqual(copy8k, eightK);
    assert.deepEqual(calls8k, [[4096, 4096, 0.95]]);

    const ultraWide = { size: 22 * MB, type: "image/png" };
    const callsWide = [];
    await fitTudouReference(ultraWide, TUDOU_UPLOAD_MAX_BYTES, {
        decodeImage: async () => ({ image: "img", width: 22528, height: 2816, dispose() {} }),
        encodeImage: async (_image, width, height, quality) => {
            callsWide.push([width, height, quality]);
            return new Blob([new Uint8Array(512)], { type: "image/webp" });
        },
    });
    assert.deepEqual(callsWide, [[4096, 512, 0.95]]);
});

test("土豆 text-model references also use 土豆 upload links instead of Cloudinary", async () => {
    const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
    const start = bundle.indexOf("async function prepareTextReferenceDataUrl(");
    const body = bundle.slice(start, bundle.indexOf("\n}\n", start));
    assert.ok(body.indexOf("if(isTudouSite(t))return tudouReferenceSource({dataUrl:e},{signal:n});") > 0);
});

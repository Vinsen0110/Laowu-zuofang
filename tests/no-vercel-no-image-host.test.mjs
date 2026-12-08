import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";

// 2026-12-08: Vercel, the proxy help page, every image host (Cloudinary, 腾讯云 COS) and the
// 土豆 direct connection were removed. 土豆 now goes through the relay like every channel.
const root = new URL("../", import.meta.url);
const read = (file) => readFile(new URL(file, root), "utf8");

test("Vercel, the help page, the image hosts and the 土豆 direct connection are gone", () => {
    for (const file of [
        "vercel.json", "api", "previews", "proxy-help.html", "CLOUDINARY-SETUP.md",
        "cloudinary-reference-upload.js", "tudou-reference-images.js",
        "account/cos.js", "account/tudou-cos.js", "account/direct.js",
    ]) {
        assert.equal(existsSync(new URL(file, root)), false, file);
    }
});

test("no Vercel or Neon packages", async () => {
    const pkg = JSON.parse(await read("package.json"));
    assert.deepEqual(Object.keys(pkg.dependencies), ["pg"]);
    assert.doesNotMatch(await read("account/alerts.js"), /@vercel/);
    assert.doesNotMatch(await read("account/db.js"), /neon/i);
});

test("no running file mentions an image host or COS", async () => {
    for (const file of ["assets/index-B2KJ37fm.js", "index.html", "admin.html", "account-ui.js", "local-preview-server.mjs",
        "tudou-reference-upload.js", "account/http.js", "account/relay.js", "account/channels.js"]) {
        const text = await read(file);
        assert.doesNotMatch(text, /cloudinary|getCos|saveCos|deliveryCos|\/admin\/cos|tudou-cos|图床/i, file);
    }
});

test("the server no longer forwards /api/tudou/*; 土豆 calls go through /api/account/relay", async () => {
    const server = await read("local-preview-server.mjs");
    assert.doesNotMatch(server, /proxyTudouApi|"\/api\/tudou\/"/);
    assert.match(server, /requestUrl\.pathname === "\/api\/tudou-image"/);
    const bundle = await read("assets/index-B2KJ37fm.js");
    assert.match(bundle, /const lwKey="lw-balance",/);
    assert.doesNotMatch(bundle, /__lwTudouKey|__lwDirectCharge|lwTudouDirect|tudouGeminiStreamImages/);
});

test("model icons stay cached in the browser after their first load", async () => {
    const server = await read("local-preview-server.mjs");
    assert.match(server, /const isIconAsset = pathname === "\/icons" \|\| pathname\.startsWith\("\/icons\/"\);/);
    assert.match(server, /isIconAsset \|\| versioned\s*\? "public, max-age=31536000, immutable"/);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");

test("a node with no model name no longer crashes the canvas (12-23, 12-24 $S(undefined).indexOf)", () => {
    const start = bundle.indexOf("function $S(e){");
    const end = bundle.indexOf("function defaultImageModelParams(", start);
    assert.ok(start > 0 && end > start);
    const { $S, pr } = new Function("VR", `${bundle.slice(start, end)}; return { $S, pr };`)("::");
    for (const empty of [undefined, null, 0, {}]) {
        assert.equal($S(empty), null);
        assert.equal(pr(empty), empty);
    }
    assert.deepEqual($S("apimart::gemini-3.8-flash"), { channelId: "apimart", model: "gemini-3.8-flash" });
    assert.equal(pr("gemini-3.8-flash"), "gemini-3.8-flash");
    // textRequestConfig still falls back to the config's model, then the channel's first one.
    assert.match(bundle, /pick=\$S\(preferred\)\?\.model\|\|pr\(preferred\),o=\(allowed\.includes\(pick\)\?pick:""\)\|\|\$S\(t\.textModel\)\?\.model\|\|pr\(t\.textModel\)\|\|allowed\[0\]/);
});

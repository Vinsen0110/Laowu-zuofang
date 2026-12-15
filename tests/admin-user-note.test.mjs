// 2026-12-13（用户要求）：管理后台可以给用户写备注（比如「表弟」「群里小王」）。
// 备注只有管理员能写、能看、能搜；用户自己的 /me、登录、注册返回里都没有它。
// 后台把备注当大字名字，第二行显示「昵称 xxx，邮箱，ID n」；充值框和搜索都能按备注找人。
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import { openMemoryDatabase } from "../account/db.js";
import { handleAccountRequest } from "../account/http.js";
import { listUsers, register, setAdminNote } from "../account/service.js";

process.env.LW_ADMIN_EMAILS = "note-boss@test.com";
const db = await openMemoryDatabase();
test.after(() => db.close());

function call(path, { method = "GET", body, cookie } = {}) {
    const headers = new Headers({ "Content-Type": "application/json" });
    if (cookie) headers.set("Cookie", cookie);
    return handleAccountRequest(new Request(`http://127.0.0.1:4173/api/account${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
    }), { db });
}
async function signIn(email) {
    const res = await call("/login", { method: "POST", body: { email, password: "password123" } });
    assert.equal(res.status, 200);
    return (res.headers.get("set-cookie") || "").split(";")[0];
}

test("only the admin writes a user note; it is cleaned, searchable, and never reaches the user", async () => {
    await register(db, { email: "note-boss@test.com", password: "password123" });
    const cousin = await register(db, { email: "cousin@test.com", password: "password123" });
    const boss = await signIn("note-boss@test.com");
    const mine = await signIn("cousin@test.com");

    let res = await call("/admin/user-note", { method: "POST", cookie: mine, body: { userId: cousin.id, note: "我自己" } });
    assert.equal(res.status, 403, "a user cannot write notes");

    res = await call("/admin/user-note", { method: "POST", cookie: boss, body: { userId: cousin.id, note: "  表弟<b>\n  " } });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { note: "表弟b" });

    res = await call("/admin/users?q=" + encodeURIComponent("表弟"), { cookie: boss });
    const { items } = await res.json();
    assert.equal(items.length, 1);
    assert.equal(items[0].email, "cousin@test.com");
    assert.equal(items[0].adminNote, "表弟b");

    // the user's own account never carries the note
    const me = await (await call("/me", { cookie: mine })).text();
    assert.doesNotMatch(me, /adminNote|admin_note|表弟/);
    const again = await call("/login", { method: "POST", body: { email: "cousin@test.com", password: "password123" } });
    assert.doesNotMatch(await again.text(), /adminNote|admin_note|表弟/);

    // at most 30 characters, counted as characters (an emoji is not cut in half)
    assert.equal((await setAdminNote(db, cousin.id, "😀".repeat(40))).note, "😀".repeat(30));
    assert.equal((await setAdminNote(db, cousin.id, "")).note, "", "an empty note clears it");
    assert.equal((await listUsers(db, { search: "表弟" })).length, 0);

    res = await call("/admin/user-note", { method: "POST", cookie: boss, body: { userId: 999999, note: "x" } });
    assert.equal(res.status, 404);
    res = await call("/admin/user-note", { method: "POST", cookie: boss, body: { note: "x" } });
    assert.equal(res.status, 404, "no user id: not found, not a server error");
});

test("the admin page shows the note as the name and finds users by it", async () => {
    const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
    // the drawer has a note form posting to the admin endpoint, capped like the server
    assert.match(html, /<form class="dr-block" data-note="\$\{u\.id\}" autocomplete="off">/);
    assert.match(html, /<input id="dr-unote" name="note" maxlength="30" placeholder="只有你看得到，比如 表弟、群里小王"/);
    assert.match(html, /api\("\/admin\/user-note", \{ userId: Number\(form\.dataset\.note\), note: form\.note\.value \}\)/);
    assert.match(html, /placeholder="搜索邮箱、备注或昵称"/);

    // run the page's own naming and lookup helpers
    const pick = (re) => {
        const m = html.match(re);
        assert.ok(m, `admin.html still has ${re}`);
        return m[0];
    };
    const code = [
        pick(/const nick = \(u\) => [^\n]+/),
        pick(/const displayName = \(u\) => [^\n]+/),
        pick(/const subLine = \(u\) => [^\n]+/),
        pick(/function findUser\(who\) \{[\s\S]*?\n {2}\}/),
        "globalThis.out = { nick, displayName, subLine, findUser };",
    ].join("\n");
    const allUsers = [
        { id: 3, username: "cousin@test.com", customName: "小明", adminNote: "表弟" },
        { id: 2, username: "wang@test.com", customName: "", adminNote: "" },
        { id: 1, username: "li@test.com", customName: "小明", adminNote: "" },
    ];
    const ctx = { allUsers };
    vm.runInNewContext(code, ctx);
    const { displayName, subLine, findUser } = ctx.out;
    assert.equal(displayName(allUsers[0]), "表弟", "the note wins over the nickname");
    assert.equal(displayName(allUsers[1]), "wang", "no note, no nickname: the email name");
    assert.equal(subLine(allUsers[0]), "昵称 小明，cousin@test.com，ID 3");
    assert.equal(subLine(allUsers[2]), "li@test.com，ID 1", "no note: the line stays as before");
    assert.equal(findUser("表弟")?.id, 3, "the top-up box finds a user by note");
    assert.equal(findUser("小明"), null, "two users share this nickname: ask for the email");
    assert.equal(findUser("wang")?.id, 2);
});

// v1.4 (2026-12-13) shipped the note with the canvas bundle left alone (no update popup); later
// releases carry their own version, so only the bundle is checked here.
test("the update notes point at the bundle the page loads (note release)", async () => {
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
    const block = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
    const loaded = html.match(/\.\/assets\/(index-B2KJ37fm\.js\?v=[^"]+)"/)[1];
    assert.equal(block.for, loaded);
});

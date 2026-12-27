/** 雲端檔案：誰看得到、創辦人的永久規則、私密、會員中心沒回答、讀檔案的網址。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { LockerView } from "../src/shared.ts";
import { start } from "./locker-world.ts";

const VIEW_AS = (id: string) => ({ "x-view-as": id });

test("上傳一張照片：馬上看得到、有自己的分享網址；同一張再傳一次不會多一份", async () => {
  const w = await start();
  const r = await w.put("partner", "合照.png", {}, "同一張照片");
  assert.equal(r.status, 200);
  const f = r.body.items[0]!;
  assert.deepEqual([f.name, f.kind, f.level, f.source, f.folder], ["合照.png", "image", "public", "upload", ""]);
  assert.match(f.code, /^\d{4}-[a-z0-9]{3,}$/);
  const again = await w.put("partner", "換了名字.png", {}, "同一張照片");
  assert.deepEqual([again.body.items.length, again.body.had[0]?.id, again.body.had[0]?.name], [0, f.id, "合照.png"]);
  const me = (await w.as("partner").get("/locker/me")).body;
  assert.deepEqual([me.can, me.view.files.length, me.view.locker.mine, me.view.locker.edit, me.codeOk, me.termsOk], ["ok", 1, true, true, false, false]);
  assert.ok(me.view.locker.bytes > 0);
  // 換掉的檔案、別人上傳的指紋不能拿來用。
  assert.equal((await w.as("president").post("/locker/files", { items: [{ hash: w.one("SELECT hash FROM locker_files").hash, name: "偷拿.png" }] })).status, 400);
});

test("六種「誰看得到」：每一種人看到的都不一樣", async () => {
  const w = await start();
  const of: Record<string, string> = {};
  for (const level of ["public", "link", "team", "private"]) of[level] = (await w.add("partner", `${level}.pdf`, { level })).id;
  of.custom = (await w.add("partner", "custom.pdf", { level: "custom", rule: { people: ["consumer"] } })).id;
  of.center = (await w.add("partner", "center.pdf", { level: "custom", rule: { sameCenter: true } })).id;
  // 一般會員不能選「白金以上」：畫面送來也不理，用預設的公開。
  assert.equal((await w.add("partner", "p.pdf", { level: "platinum" })).level, "public");
  // [公開, 有連結, 團隊, 私密, 指定的人, 同中心]：直接打開檔案頁
  const want: Record<string, number[]> = {
    partner: [200, 200, 200, 200, 200, 200],
    newbie: [200, 200, 200, 403, 403, 403], // 下線、別的中心
    president: [200, 200, 200, 403, 403, 200], // 上線、同中心、翡翠
    reviewer: [200, 200, 200, 403, 403, 403], // 白金以上
    sound: [200, 200, 403, 403, 403, 200], // 金章、同中心、不是團隊
    consumer: [200, 200, 403, 403, 200, 403],
    outsider: [200, 200, 403, 403, 403, 403],
    super: [200, 200, 200, 403, 403, 200], // 示範的超級管理員剛好同中心
    guest: [200, 200, 401, 401, 401, 401],
  };
  for (const [who, codes] of Object.entries(want)) {
    const got = [];
    for (const k of ["public", "link", "team", "private", "custom", "center"]) got.push(await w.see(who, of[k]!));
    assert.deepEqual(got, codes, who);
  }
  // 清單裡：「有連結的人」只有拿到網址的才看得到，不列給外人。
  assert.deepEqual(await w.list("guest", "partner"), ["p.pdf", "public.pdf"]);
  assert.deepEqual(await w.list("consumer", "partner"), ["custom.pdf", "p.pdf", "public.pdf"]);
  assert.deepEqual(await w.list("newbie", "partner"), ["link.pdf", "p.pdf", "public.pdf", "team.pdf"]);
  // 條件的內容只有主人讀得到。
  assert.equal((await w.as("partner").get(`/locker/rule?file=${of.custom}`)).body.people[0].name, "消費者範例");
  assert.equal((await w.as("consumer").get(`/locker/rule?file=${of.custom}`)).status, 403);
});

test("【永久】寰宇系統創辦人：不管怎麼傳、畫面送什麼，一律「寰宇白金以上」，誰都不能改", async () => {
  const w = await start();
  for (const level of ["public", "private", "link", undefined]) assert.equal((await w.add("founder", `${level}.pdf`, level ? { level } : {})).level, "platinum");
  const link = await w.as("founder").post("/locker/links", { url: "https://example.com/a", level: "public" });
  assert.equal(link.body.items[0].level, "platinum");
  const chat = await w.add("founder", "聊天傳的.pdf", { chat: true });
  assert.equal(chat.level, "platinum");
  // 本人和超級管理員都不能改，預設也不能設。
  for (const who of ["founder", "super"]) {
    const r = await w.as(who).post("/locker/level", { owner: "founder", files: [chat.id], level: "public" });
    assert.deepEqual([r.status, r.body.error.code], [403, "level_fixed"], who);
  }
  assert.equal((await w.as("founder").put("/locker/settings", { new: { line: { level: "public" } } })).status, 403);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM locker_files WHERE owner_id = 'founder' AND level <> 'platinum'").n, 0);
  // 白金以上看得到；聊天傳的還放在「聊天檔案」裡時，不列給別人看。
  const names = await w.list("reviewer", "founder");
  assert.ok(names.includes("public.pdf") && !names.includes("聊天傳的.pdf"));
  assert.ok((await w.list("founder", "founder")).includes("聊天傳的.pdf"));
  assert.ok(!(await w.list("super", "founder", VIEW_AS("founder"))).includes("聊天傳的.pdf"));
  assert.deepEqual(await w.list("sound", "founder"), []);
  // 他看得到每一位的（私密除外）、容量不限。
  await w.add("newbie", "x.pdf").catch(() => null);
  const mine = (await w.as("founder").get("/locker/me")).body.view.locker;
  assert.deepEqual([mine.fixed, mine.quota.gb, mine.quota.from], ["platinum", 0, "founder"]);
});

test("私密：超級管理員、創辦人都看不到、動不到，用他的身分看也一樣", async () => {
  const w = await start();
  const [secret, open] = [await w.add("partner", "私密.pdf", { level: "private" }), await w.add("partner", "公開.pdf")];
  for (const who of ["super", "founder"]) {
    const r = await w.as(who).get(`/locker/files/${secret.id}`);
    assert.deepEqual([r.status, r.body.error.code], [403, "locked"], who);
    assert.doesNotMatch(JSON.stringify(r.body), /私密\.pdf/);
    assert.deepEqual(await w.list(who, "partner"), ["公開.pdf"]);
  }
  assert.equal(await w.see("super", secret.id, VIEW_AS("partner")), 403);
  assert.deepEqual(await w.list("super", "partner", VIEW_AS("partner")), ["公開.pdf"]);
  // 超級管理員可以替主人整理看得到的，看不到的不會被一起動到。
  const s = w.as("super");
  assert.equal((await s.post("/locker/delete", { owner: "partner", files: [secret.id, open.id] })).body.n, 1);
  assert.equal((await s.put(`/locker/files/${secret.id}`, { name: "改名" })).status, 403);
  assert.equal(w.one("SELECT deleted_at FROM locker_files WHERE id = ?", secret.id).deleted_at, null);
  assert.deepEqual((await s.get("/locker/bin?owner=partner")).body.items.map((f: { name: string }) => f.name), ["公開.pdf"]);
  // 別人不能整理。
  assert.equal((await w.as("president").post("/locker/delete", { owner: "partner", files: [open.id] })).status, 403);
});

test("會員中心沒回答：說「暫時不知道」，不說沒有權限、不讓人用錯的權限存", async () => {
  const w = await start();
  const team = await w.add("partner", "團隊.pdf", { level: "team" });
  w.env.MEMORY!.notes.clear();
  w.down();
  const me = (await w.as("partner").get("/locker/me")).body;
  assert.deepEqual([me.can, me.view.locker.quota.from, me.view.files.length], ["unknown", "unknown", 1]);
  const other = await w.as("newbie").get(`/locker/files/${team.id}`);
  assert.equal(other.status, 503, "不可以說他沒有權限");
  const of = (await w.as("sound").get("/locker/of/partner")).body as LockerView;
  assert.equal(of.unsure, true);
  // 存檔要先知道他是不是創辦人：不知道就請他等一下。
  const hash = await w.upload("partner", "等一下.pdf", "等一下");
  assert.equal((await w.as("partner").post("/locker/files", { items: [{ hash, name: "等一下.pdf" }] })).status, 503);
});

test("沒有資格的人：說清楚要到哪一級，不能存；以前存的還看得到", async () => {
  const w = await start();
  const r = await w.put("consumer", "x.pdf");
  assert.deepEqual([r.status, (r.body as unknown as { error: { code: string } }).error.code], [403, "no_rank"]);
  const me = (await w.as("consumer").get("/locker/me")).body;
  assert.equal(me.can, "no");
  assert.ok(me.minRank);
  assert.equal(me.view, null);
  assert.equal((await w.as("guest").get("/locker/me")).status, 401);
  // 個別給容量就可以用。
  assert.equal((await w.as("super").put("/admin/locker/quota", { member: "consumer", gb: 1, note: "示範" })).status, 200);
  assert.equal((await w.put("consumer", "x.pdf")).status, 200);
});

test("讀檔案的網址：GET、HEAD、拖時間軸、下載；改過的、過期的打不開", async () => {
  const w = await start();
  const f = await w.add("partner", "影片.mp4", {}, "0123456789");
  const page = (await w.as("guest").get(`/locker/files/${f.id}`)).body;
  assert.match(page.url, /^\/api\/v2\/locker\/raw\?k=/);
  // 影片只有上傳的人可以下載；文件看得到就能下載。
  assert.equal(page.download, null);
  assert.ok((await w.as("partner").get(`/locker/files/${f.id}`)).body.download);
  const g = w.as("guest");
  const all = await g.raw(page.url);
  assert.deepEqual([all.status, all.headers.get("content-type"), await all.text()], [200, "video/mp4", "0123456789"]);
  const head = await g.raw(page.url, { method: "HEAD" });
  assert.deepEqual([head.status, head.headers.get("content-length"), await head.text()], [200, "10", ""]);
  const part = await g.raw(page.url, { headers: { range: "bytes=2-4" } });
  assert.deepEqual([part.status, part.headers.get("content-range"), await part.text()], [206, "bytes 2-4/10", "234"]);
  assert.equal((await g.raw(page.url.replace(/&s=.*/, "&s=wrong"))).status, 403);
  assert.equal((await g.raw(page.url.replace(/&e=\d+/, "&e=1000"))).status, 403);
  assert.equal((await g.raw(page.url.replace(/k=[^&]+/, `k=${encodeURIComponent("backup/db/secret.sql")}`))).status, 403);
  // 不是照片影片的一律當下載，檔名是中文也對。
  const doc = await w.add("partner", "講義.html", {}, "<script>alert(1)</script>");
  const res = await g.raw((await g.get(`/locker/files/${doc.id}`)).body.url);
  assert.match(res.headers.get("content-disposition") ?? "", /^attachment; filename\*=UTF-8''%E8%AC%9B%E7%BE%A9/);
  assert.equal(res.headers.get("content-type"), "application/octet-stream");
});

test("容量：超過就說滿了；別人的個別容量、取消、復原", async () => {
  const w = await start();
  const s = w.as("super");
  const give = (gb: number | null) => s.put("/admin/locker/quota", { member: "partner", gb, note: "示範" });
  const first = await give(0.00001);
  const full = await w.put("partner", "大.pdf", {}, "x".repeat(20_000));
  assert.deepEqual([full.status, (full.body as unknown as { error: { code: string } }).error.code], [409, "full"]);
  assert.equal((await s.post(`/undo/${first.body.undo.id}`)).status, 200);
  assert.equal((await w.put("partner", "大.pdf", {}, "x".repeat(20_000))).status, 200);
  await give(0);
  assert.deepEqual((await w.as("partner").get("/locker/me")).body.view.locker.quota, { from: "given", gb: 0 });
  assert.equal((await s.put("/admin/locker/quota", { member: "founder", gb: 1 })).status, 400);
  assert.equal((await w.as("partner").put("/admin/locker/quota", { member: "partner", gb: 0 })).status, 403);
  const st = (await s.get("/admin/locker/stats")).body;
  assert.deepEqual([st.rows[0].person.id, st.rows[0].n, st.rows[0].files, st.rows[0].note, st.rows[0].line], ["partner", 1, 1, "示範", false]);
  const ex = (await s.get("/admin/locker/exceptions")).body;
  assert.deepEqual([ex.founders.map((x: { id: string }) => x.id), ex.given.map((x: { person: { id: string }; gb: number }) => [x.person.id, x.gb])], [["founder"], [["partner", 0]]]);
  const page = (await s.get("/admin/locker")).body;
  assert.ok(page.ranks.length > 5 && page.used.files === 1);
  assert.equal((await s.put("/admin/locker", { ver: page.ver, fileMaxMb: 1 })).status, 200);
  w.env.MEMORY!.versionsAt = 0;
  assert.equal((await w.put("partner", "太大.pdf", {}, "x".repeat(1_100_000))).status, 413);
});

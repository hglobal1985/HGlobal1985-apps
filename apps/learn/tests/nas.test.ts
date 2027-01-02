/** NAS 上的微信影片：登記、標籤、資料夾、封面、播放網址，兩邊的簽名要對得起來。 */
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
// 真的用 NAS 那一支程式來送、來收，才知道兩邊合不合。
import { scan, VER } from "../../nas/lib.mjs";
import { NAS_VER } from "../src/shared.ts";
import { gone, handler, push, send } from "../../nas/server.mjs";
import { edit, fileName } from "../../nas/edits.mjs";
import { trash } from "../../nas/trash.mjs";
import { net } from "../src/kernel/net.ts";
import { topicsFor } from "../src/domains/reels/films.ts";
import { nasUrl } from "../src/domains/media/nas.ts";
import { start } from "./locker-world.ts";

const KEY = "test-nas-secret";
const SITE = "https://learn.test";
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(40).fill(1)]);
async function shelf() {
  const root = await mkdtemp(join(tmpdir(), "nas-"));
  const put = async (path: string, data: string | Uint8Array) => (await mkdir(join(root, path, ".."), { recursive: true }), writeFile(join(root, path), data));
  const film = async (dir: string, name: string, id: string, tags: string[], more = {}) => {
    await put(`${dir}/${name}.mp4`, `影片內容${id}`);
    await put(`${dir}/${name}-cover.jpg`, JPG);
    await put(`${dir}/${name}.json`, JSON.stringify({ 中文欄位: { 標題: name.slice(17), 說明文字: `${name}的說明`, 標籤: tags, 原作者: "測試帳號", 讚: "48", 彈幕: 0, ...more }, video: { id, account: "微信測試", publishedAt: "2021-03-08T07:22:48+08:00", duration: 89, file: { width: 1080, height: 1264 } } }));
  };
  return { root, put, film };
}
async function world(url = "https://films.test") {
  const w = await start({ env: { NAS_SECRET: KEY, NAS_URL: url } });
  const fetcher = (u: URL, init: RequestInit) => w.as("guest").raw(u.pathname, init);
  const sync = async (films: Awaited<ReturnType<typeof scan>>, done: Record<string, string> = {}) => push({ key: KEY, site: SITE, fetcher }, films, done, { shrink: async () => JPG, wait: 0 });
  const files = async (who: string) => (await w.as(who).get("/depot/files?q=")).body.items.filter((f: any) => f.from === "own");
  const lose = async (films: Awaited<ReturnType<typeof scan>>, done: Record<string, string>, missed: Map<string, number>) => gone({ key: KEY, site: SITE, fetcher }, films, done, missed);
  const ask = (back: string[], now?: object) => send({ key: KEY, site: SITE, fetcher }, "POST", "/api/v3/depot/nas/todo", JSON.stringify({ back, now }));
  return { ...w, sync, files, lose, ask };
}

test("整個資料夾登記進來：每一層資料夾、封面、標籤、日期都對；預設公開，也不通知人", async () => {
  const [s, w] = [await shelf(), await world()];
  await s.film("微信測試甲/未分類/2023-07", "2021-03-08 07.22 第一支", "111", ["#女神節", "#成功之夜"]);
  await s.film("微信測試乙", "2022-01-02 10.00 第二支", "222", ["#女神節"]);
  await s.put("微信測試乙/2023-05-07 10.00 沒有資料檔.mp4", "只有影片");
  const films = await scan(s.root);
  assert.equal(films.size, 3);
  assert.equal(await w.sync(films), 3);
  const list = await w.files("super");
  const one = list.find((f: any) => f.name === "第一支.mp4");
  assert.ok(one.pic.src && one.level === "public" && one.seconds === 89);
  assert.equal(one.at, "2021-03-07T23:22:48.000Z");
  assert.ok(list.some((f: any) => f.name === "沒有資料檔.mp4" && f.at === "2023-05-07T02:00:00.000Z"));
  const home = (await w.as("super").get("/depot")).body;
  assert.deepEqual(home.folders.map((f: any) => [f.name, f.n]).sort(), [["2023-07", 1], ["微信", 3], ["微信測試乙", 2], ["微信測試甲", 1], ["未分類", 1]].sort());
  const names = new Map(home.tags.map((t: any) => [t.name, t]));
  assert.deepEqual([(names.get("微信") as any).n, (names.get("女神節") as any).n], [3, 2]);
  assert.ok(one.tags.includes((names.get("成功之夜") as any).no), "本來就有的分類直接用，不多一個");
  assert.equal(home.tags.filter((t: any) => t.name === "成功之夜").length, 1);
  assert.equal((await w.files("partner")).length, 3);
  assert.equal((await w.files("guest")).length, 3, "沒登入的人也看得到");
  await w.due();
  assert.equal(w.all("SELECT id FROM notices WHERE type = 'brand_new'").length, 0);
});

test("再送一次不會變兩支；管理員改過的名字、標籤不會被蓋掉；簽名不對、過期的不收", async () => {
  const [s, w] = [await shelf(), await world()];
  await s.film("甲", "2021-03-08 07.22 第一支", "111", ["#女神節"]);
  const films = await scan(s.root);
  await w.sync(films);
  const [f] = await w.files("super");
  const r = await w.as("super").put(`/locker/files/${f.id}`, { owner: "depot", name: "我改的名字.mp4" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await w.as("super").post("/depot/tags", { files: [f.id], drop: f.tags });
  await w.sync(films);
  const again = await w.files("super");
  assert.deepEqual([again.length, again[0].name, again[0].tags], [1, "我改的名字.mp4", []]);
  const bad = { body: JSON.stringify({ items: [] }), method: "POST" };
  assert.equal((await w.as("super").raw("/api/v3/depot/nas", bad)).status, 401);
  assert.equal((await w.as("guest").raw("/api/v3/depot/nas", { ...bad, headers: { "x-nas-at": "1", "x-nas-sign": "a".repeat(64) } })).status, 401);
  const done: Record<string, string> = {};
  await w.sync(films, done);
  assert.equal(await w.sync(films, done), 0, "送過的不再送");
});

test("NAS 改了標題、說明、標籤會跟著變；管理員改過的名字、自己加減過的標籤不動", async () => {
  const [s, w] = [await shelf(), await world()];
  await s.film("甲", "2021-03-08 07.22 第一支", "111", ["#女神節", "#舊的"]);
  await s.film("甲", "2021-03-08 07.22 第二支", "222", ["#女神節", "#舊的"]);
  await w.sync(await scan(s.root));
  const at = async () => new Map((await w.files("super")).map((f: any) => [f.code ?? f.id, f]));
  const find = async (name: string) => (await w.files("super")).find((f: any) => f.name === name);
  const no = async (name: string) => (await w.as("super").get("/depot")).body.tags.find((t: any) => t.name === name)?.no;
  const two = await find("第二支.mp4");
  await w.as("super").put(`/locker/files/${two.id}`, { owner: "depot", name: "我改的.mp4" });
  await w.as("super").post("/depot/tags", { files: [two.id], drop: [await no("女神節")] });
  const change = (name: string, id: string) => s.film("甲", `2021-03-08 07.22 ${name}`, id, ["#女神節", "#新的"], { 標題: `${name}改標題`, 說明文字: "新的說明" });
  await change("第一支", "111");
  await change("第二支", "222");
  await w.sync(await scan(s.root));
  const one = await find("第一支改標題.mp4");
  assert.ok(one, "沒有人改過名字的跟著換");
  const mine = (await at()).size === 2 ? await find("我改的.mp4") : null;
  assert.ok(mine, "管理員改過的名字不動，也沒有變成三支");
  const [root, lady, fresh, old] = [await no("微信"), await no("女神節"), await no("新的"), await no("舊的")];
  assert.deepEqual([...one.tags].sort(), [root, lady, fresh].sort());
  assert.deepEqual([...mine.tags].sort(), [root, fresh].sort(), "管理員拿掉的不會跑回來");
  assert.ok(!one.tags.includes(old));
  assert.match(w.all("SELECT body FROM locker_files WHERE src_ref = 'nas:111'")[0].body, /^新的說明/);
});

test("NAS 刪掉的：連續兩輪沒看到才下架；放回來就回來，標籤還在；不進回收桶、也不會被清掉", async () => {
  const [s, w] = [await shelf(), await world()];
  await s.film("甲", "2021-03-08 07.22 第一支", "111", ["#女神節"]);
  await s.film("甲", "2021-03-08 07.22 第二支", "222", []);
  const [done, missed] = [{} as Record<string, string>, new Map<string, number>()];
  await w.sync(await scan(s.root), done);
  await rm(join(s.root, "甲/2021-03-08 07.22 第一支.mp4"));
  const less = await scan(s.root);
  assert.deepEqual(await w.lose(less, done, missed), { n: 0, hold: 0 }, "第一輪可能只是還沒同步好");
  assert.equal((await w.files("super")).length, 2);
  assert.deepEqual(await w.lose(less, done, missed), { n: 1, hold: 0 });
  assert.deepEqual((await w.files("super")).map((f: any) => f.name), ["第二支.mp4"]);
  assert.equal((await w.as("super").get("/locker/bin?owner=depot")).body.items.length, 0);
  assert.equal((await w.as("super").get("/admin/reel-films")).body.gone.off, 1);
  await w.sync(less, done);
  assert.equal((await w.files("super")).length, 1);
  await s.film("甲", "2021-03-08 07.22 第一支", "111", ["#女神節"]);
  await w.sync(await scan(s.root), done);
  const back = (await w.files("super")).find((f: any) => f.name === "第一支.mp4");
  assert.equal(back.tags.length, 2);
  // 管理員自己刪的，NAS 再送也不會跑回來。
  await w.as("super").post("/locker/delete", { owner: "depot", files: [back.id] });
  await w.sync(await scan(s.root), {});
  assert.equal((await w.files("super")).length, 1);
});

test("NAS 一次不見太多：先不下架，後台同意了才下架；簽名不對的不收", async () => {
  const [s, w] = [await shelf(), await world()];
  for (let i = 0; i < 16; i++) await s.film("甲", `2021-03-08 07.22 第${i}支`, `v${i}`, []);
  const [done, missed] = [{} as Record<string, string>, new Map<string, number>()];
  await w.sync(await scan(s.root), done);
  const none: Awaited<ReturnType<typeof scan>> = new Map();
  await w.lose(none, done, missed);
  assert.deepEqual(await w.lose(none, done, missed), { n: 0, hold: 16 });
  const ask = async () => (await w.as("super").get("/admin/reel-films")).body.gone.ask;
  assert.deepEqual(await ask(), { n: 16, total: 16 });
  assert.equal((await w.files("super")).length, 16, "還在");
  assert.equal((await w.as("partner").post("/admin/nas/gone", { n: 16 })).status, 403);
  assert.equal((await w.as("super").post("/admin/nas/gone", { n: 3 })).status, 409);
  const yes = await w.as("super").post("/admin/nas/gone", { n: 16 });
  await w.as("super").post(`/undo/${yes.body.undo.id}`, {});
  assert.deepEqual(await w.lose(none, done, missed), { n: 0, hold: 16 }, "復原了就不下架");
  await w.as("super").post("/admin/nas/gone", { n: 16 });
  assert.equal(await ask(), null);
  assert.deepEqual(await w.lose(none, done, missed), { n: 16, hold: 0 });
  assert.equal((await w.files("super")).length, 0);
  assert.equal((await w.as("guest").raw("/api/v3/depot/nas/gone", { method: "POST", body: JSON.stringify({ ids: ["v1"] }) })).status, 401);
});

test("在行動大學刪掉：NAS 三個檔一起搬進「垃圾桶」，不會真的刪；拿回來就搬回原位；永久刪掉也不會又跑回來", async () => {
  const [s, w] = [await shelf(), await world()];
  for (const [n, id] of [["第一支", "111"], ["第二支", "222"]] as const) await s.film("甲/2023", `2021-03-08 07.22 ${n}`, id, []);
  const [done, kept] = [{} as Record<string, string>, {} as Record<string, [string, string][]>];
  const round = async () => {
    const films = await scan(s.root);
    const t = await trash(s.root, films, done, kept, { ask: w.ask });
    await w.sync(films, done);
    return t;
  };
  const ls = async (d: string) => (await readdir(join(s.root, d)).catch(() => [])).filter((x) => x.includes("第一支")).length;
  const names = async () => (await w.files("super")).map((f: any) => f.name).sort();
  await round();
  const one = (await w.files("super")).find((f: any) => f.name === "第一支.mp4");
  const bin = () => w.as("super").post("/locker/delete", { owner: "depot", files: [one.id] });
  await bin();
  assert.deepEqual(await round(), { put: 1, back: 0, lost: [] });
  assert.deepEqual([await ls("甲/2023"), await ls("垃圾桶/甲/2023")], [0, 3]);
  assert.deepEqual(await round(), { put: 0, back: 0, lost: [] }, "搬過的不再搬，垃圾桶裡的也不會又登記");
  assert.deepEqual(await names(), ["第二支.mp4"]);
  // 從回收桶拿回來
  await w.as("super").post("/locker/restore", { owner: "depot", files: [one.id] });
  assert.equal((await round()).back, 1);
  await round();
  assert.deepEqual([await ls("甲/2023"), await ls("垃圾桶/甲/2023"), await names()], [3, 0, ["第一支.mp4", "第二支.mp4"]]);
  // 在 NAS 上自己搬出來
  await bin();
  await round();
  for (const f of await readdir(join(s.root, "垃圾桶/甲/2023"))) await rename(join(s.root, "垃圾桶/甲/2023", f), join(s.root, "甲/2023", f));
  await round();
  assert.deepEqual([await ls("甲/2023"), await names()], [3, ["第一支.mp4", "第二支.mp4"]]);
  // 還沒搬就永久刪掉
  await bin();
  assert.equal((await w.as("super").post("/depot/purge", { files: [one.id] })).body.n, 1);
  assert.equal((await round()).put, 1);
  await round();
  assert.deepEqual([await ls("垃圾桶/甲/2023"), await names()], [3, ["第二支.mp4"]]);
  // 刪掉以後又被重新下載一份：不會自己跑回來。
  await s.film("甲/2023", "2021-03-08 07.22 第一支", "111", []);
  await round();
  assert.deepEqual([await ls("垃圾桶/甲/2023"), await names()], [3, ["第二支.mp4"]]);
  for (const f of (await readdir(join(s.root, "甲/2023"))).filter((x) => x.includes("第一支"))) await rm(join(s.root, "甲/2023", f));
  // 他清掉垃圾桶以後又出現同一支：一樣不會跑回來，再放進垃圾桶。
  await rm(join(s.root, "垃圾桶"), { recursive: true });
  assert.deepEqual(await round(), { put: 0, back: 0, lost: [] });
  await s.film("甲/2023", "2021-03-08 07.22 第一支", "111", []);
  assert.deepEqual(await round(), { put: 1, back: 0, lost: [] });
  assert.deepEqual(await names(), ["第二支.mp4"]);
  // 垃圾桶清掉以後才在行動大學按「拿回來」：檔案真的沒有了，說清楚，不留播不出來的。
  const two = (await w.files("super"))[0];
  await w.as("super").post("/locker/delete", { owner: "depot", files: [two.id] });
  await round();
  await rm(join(s.root, "垃圾桶"), { recursive: true });
  await round();
  await w.as("super").post("/locker/restore", { owner: "depot", files: [two.id] });
  assert.deepEqual((await round()).lost, ["222"]);
});

test("在行動大學改名字、說明、標籤：NAS 的檔名和資料檔跟著改；繁星捕手重寫了資料檔也不會改回去；之後在 NAS 改又會回來", async () => {
  const [s, w] = [await shelf(), await world()];
  await s.film("甲", "2021-03-08 07.22 第一支", "111", ["#女神節", "#舊的"], { 說明文字: "原本的說明" });
  await s.film("甲", "2021-03-08 07.22 第二支", "222", ["#女神節"]);
  const [done, kept] = [{} as Record<string, string>, {} as Record<string, [string, string][]>];
  /** 一輪；回這次改了幾支。 */
  const round = async () => {
    let films = await scan(s.root);
    let list: any[] = [];
    await trash(s.root, films, done, kept, { ask: async (back) => { const got = await w.ask(back); list = got.edits; return got; } });
    const n = await edit(films, list);
    films = await scan(s.root, films);
    await w.sync(films, done);
    return n;
  };
  const ls = async () => (await readdir(join(s.root, "甲"))).sort();
  const json = async (name: string) => JSON.parse(await readFile(join(s.root, `甲/${name}.json`), "utf8"));
  const find = async (name: string) => (await w.files("super")).find((f: any) => f.name === name);
  const no = async (name: string) => (await w.as("super").get("/depot")).body.tags.find((t: any) => t.name === name)?.no;
  await round();
  assert.equal(await round(), 0, "沒有人改就什麼都不動");
  const one = await find("第一支.mp4");
  assert.equal(one.film, true);
  const { tag } = (await w.as("super").post("/depot/tags/new", { kind: "cat", name: "健康飲食" })).body;
  await w.as("super").put(`/locker/files/${one.id}`, { owner: "depot", name: "早餐/怎麼吃？.mp4" });
  await w.as("super").put(`/locker/files/${one.id}`, { owner: "depot", caption: "我寫的說明" });
  await w.as("super").post("/depot/tags", { files: [one.id], add: [tag.no], drop: [await no("舊的")] });
  const before = await json("2021-03-08 07.22 第一支");
  assert.equal(await round(), 1);
  const name = "2021-03-08 07.22 早餐 怎麼吃？";
  assert.deepEqual((await ls()).filter((x) => x.includes("早餐")), [`${name}-cover.jpg`, `${name}.json`, `${name}.mp4`]);
  assert.equal((await ls()).length, 6, "沒有留下舊的、也沒有暫存檔");
  const after = await json(name);
  assert.deepEqual([after.中文欄位.標題, after.中文欄位.說明文字, after.中文欄位.標籤], ["早餐 怎麼吃？", "我寫的說明", ["#女神節", "#健康飲食"]]);
  assert.deepEqual(after.video, before.video, "其他欄位原封不動");
  assert.equal(await round(), 0, "改好就停，不會一直改");
  assert.equal(w.all("SELECT 1 FROM nas_edits").length, 0);
  const look = async () => { const f = (await w.as("super").get(`/locker/files/${one.id}`)).body; return [f.file.name, f.caption, f.tags]; };
  const mine = ["早餐 怎麼吃？.mp4", "我寫的說明", ["女神節", "健康飲食"]];
  assert.deepEqual(await look(), mine);

  // 繁星捕手重寫資料檔：照行動大學的，再寫回去。
  await writeFile(join(s.root, `甲/${name}.json`), JSON.stringify(before));
  await round();
  assert.deepEqual(await look(), mine);
  assert.equal(await round(), 1);
  assert.equal((await json(name)).中文欄位.標題, "早餐 怎麼吃？");
  assert.equal(await round(), 0);

  // 之後在 NAS 改：又跟著 NAS。
  const now = await json(name);
  now.中文欄位.標題 = "NAS 改的";
  now.中文欄位.標籤 = ["#女神節"];
  await writeFile(join(s.root, `甲/${name}.json`), JSON.stringify(now));
  await round();
  assert.deepEqual(await look(), ["NAS 改的.mp4", "我寫的說明", ["女神節"]]);
  assert.ok(!(await find("NAS 改的.mp4")).tags.includes(tag.no));
  assert.equal(await round(), 0);

  // 復原也會寫回去；沒有改到的那一支一直沒事。
  const r = await w.as("super").put(`/locker/files/${one.id}`, { owner: "depot", name: "手滑.mp4" });
  await round();
  await w.as("super").post(`/undo/${r.body.undo.id}`, {});
  await round();
  assert.equal((await json("2021-03-08 07.22 NAS 改的")).中文欄位.標題, "NAS 改的");
  assert.deepEqual((await json("2021-03-08 07.22 第二支")).中文欄位.行動大學改過, undefined);
});

test("標題當檔名：日期留著、硬碟不收的符號換掉、太長的切短、不會變成隱藏檔", () => {
  assert.equal(fileName("2021-03-08 07.22 舊的", "甲/乙: 丙?"), "2021-03-08 07.22 甲／乙： 丙？");
  assert.equal(fileName("舊的", ".藏起來..."), "藏起來");
  assert.equal(fileName("舊的", "???".replace(/\?/g, " ")), "舊的");
  const long = fileName("2021-03-08 07.22 舊的", "健".repeat(200));
  assert.ok(Buffer.byteLength(`${long}-cover.jpg`) <= 255 && long.length > 70);
});

test("播放：網站轉去 NAS，NAS 認得簽名、可以只拿一段；改過、過期、沒簽名的都打不開", async () => {
  const s = await shelf();
  await s.film("甲", "2021-03-08 07.22 第一支", "111", []);
  const films = await scan(s.root);
  const server = createServer(handler({ key: KEY, root: s.root, films: () => films, site: SITE })).listen(0);
  const home = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const real = net.fetch;
  try {
    const w = await world(home);
    net.fetch = (u, init) => (u.startsWith(home) ? fetch(u, init) : real(u, init));
    await w.sync(films);
    const [f] = await w.files("super");
    await w.as("super").post("/locker/level", { owner: "depot", files: [f.id], level: "private" });
    assert.equal((await w.as("partner").post(`/depot/files/${f.id}/open`, { play: true })).status, 404, "改成只有管理員就打不開");
    const got = await w.as("super").post(`/depot/files/${f.id}/open`, { play: true });
    const to = (await w.as("super").raw(got.body.url, { redirect: "manual" })).headers.get("location")!;
    assert.ok(to.startsWith(`${home}/v/111.mp4?`), to);
    const all = await fetch(to, { headers: { origin: SITE } });
    assert.deepEqual([all.status, await all.text(), all.headers.get("access-control-allow-origin")], [200, "影片內容111", SITE]);
    const part = await fetch(to, { headers: { range: "bytes=0-5" } });
    assert.deepEqual([part.status, await part.text(), part.headers.get("content-range")], [206, "影片", "bytes 0-5/15"]);
    assert.equal((await fetch(to, { headers: { range: "bytes=99-" } })).status, 416);
    assert.equal((await fetch(to.replace("111.mp4", "222.mp4"))).status, 403);
    assert.equal((await fetch(to.replace("d=0", "d=1"))).status, 403);
    assert.equal((await fetch(`${home}/v/111.mp4`)).status, 403);
    assert.equal((await fetch(`${home}/`)).status, 404);
    const old = await nasUrl({ NAS_URL: home, NAS_SECRET: KEY } as never, "nas/111.mp4", Date.now() - 4 * 3_600_000);
    assert.equal((await fetch(old!)).status, 403, "過期了");
  } finally {
    net.fetch = real;
    server.close();
  }
});

test("NAS 影片庫：同步時報告現況、拿到後台的設定；只有超級管理員看得到、按得到「馬上同步」", async () => {
  const s = await shelf();
  let woke = 0;
  const server = createServer(handler({ key: KEY, root: s.root, films: () => new Map(), site: SITE, wake: () => void woke++ })).listen(0);
  await new Promise((r) => server.once("listening", r));
  const home = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const w = await world(home);
  const was = net.fetch;
  net.fetch = (u, init) => (String(u).startsWith(home) ? fetch(u, init) : was(u, init));
  try {
    const page = async () => (await w.as("super").get("/admin/nas")).body;
    assert.deepEqual([(await page()).state, (await page()).pulse], ["ok", null]);
    assert.deepEqual(await w.ask([]), { trash: [], edits: [], every: 10, most: 5000, lines: 100 });
    assert.equal((await page()).pulse.ver, 0, "舊版的小程式沒有報告，看得出是舊的");
    const now = { ver: VER, films: 7, bytes: 900, bin: 2, free: 30, total: 100, plays: 9, out: 800, peak: 3, busy: 1, 多的: "不收" };
    await w.as("super").put("/admin/settings/nas", { change: { every: 30, most: 999_999, lines: 0 } });
    await page(); // 沒登入的請求，改過的設定最多晚五秒；登入的人一來就是新的
    assert.deepEqual(await w.ask([], now), { trash: [], edits: [], every: 30, most: 100_000, lines: 0 });
    const { at, ...got } = (await page()).pulse;
    const { 多的: _, ...want } = now;
    assert.ok(at);
    assert.deepEqual(got, want);
    assert.equal(w.all("SELECT 1 FROM nas_pulse").length, 1, "只留最新的一份");
    assert.equal((await w.as("super").post("/admin/nas/sync", {})).status, 200);
    assert.equal(woke, 1);
    assert.equal((await fetch(`${home}/sync`, { method: "POST" })).status, 403, "沒有簽名的不理");
    for (const who of ["partner", "president"]) assert.deepEqual([(await w.as(who).get("/admin/nas")).status, (await w.as(who).post("/admin/nas/sync", {})).status], [403, 403]);
    server.close();
    server.closeAllConnections();
    assert.equal((await page()).state, "bad");
    assert.equal((await w.as("super").post("/admin/nas/sync", {})).status, 409);
  } finally {
    net.fetch = was;
    server.close();
  }
  assert.equal(VER, NAS_VER, "兩邊的版次要一樣");
});

test("自動分類：先看標籤，標籤分不出來才看標題和說明", () => {
  const words = { food: ["紐崔萊"], beauty: ["雅姿"], tech: [], biz: [], give: ["公益"], home: [], cook: [], demo: [] };
  assert.deepEqual(topicsFor(words, ["微信", "紐崔萊"], "雅姿口紅"), ["food"]);
  assert.deepEqual(topicsFor(words, ["微信", "女神節"], "雅姿口紅"), ["beauty"]);
  assert.deepEqual(topicsFor(words, ["微信"], "早安"), []);
});

test("短影音：開放以後才出現；NAS 沒回應就不放；後台可以一次改很多支、復原、不放", async () => {
  const real = net.fetch;
  let up = true;
  try {
    const [s, w] = [await shelf(), await world()];
    // 這一行要放在整套網站準備好以後：它也會換掉對外連線。
    net.fetch = async (u) => (u.endsWith("/ok") ? new Response(null, { status: up ? 204 : 502 }) : new Response(null, { status: 404 }));
    for (let i = 0; i < 12; i++) await s.film(`帳號${i % 3}/2023-07`, `2021-03-08 07.22 第${i}支`, `v${i}`, [i % 2 ? "#公益" : "#女神節"]);
    await w.as("super").put("/admin/settings/nas", { change: { see: "private" } });
    await w.as("super").get("/admin/nas"); // 登入的人一來，改過的設定就是新的
    await w.sync(await scan(s.root));
    const wx = async (who: string, tab: string) => {
      const out: any[] = [];
      let cursor = "";
      for (let n = 0; n < 6; n++) {
        const b = (await w.as(who).get(`/reels/feed?tab=${tab}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`)).body;
        out.push(...b.items.filter((x: any) => x.target?.kind === "file"));
        if (!(cursor = b.cursor ?? "")) break;
      }
      return out;
    };
    const page = async (q = "") => (await w.as("super").get(`/admin/reel-films${q}`)).body;
    assert.equal((await wx("super", "give")).length, 0, "還沒開放：誰的短影音都沒有");
    const p = await page();
    assert.deepEqual([p.total, p.counts.give, p.counts.none, p.live], [12, 6, 6, 0]);
    const top = (await w.as("super").get("/depot")).body.folders.find((f: any) => f.name === "微信");
    assert.equal((await w.as("super").post("/locker/level", { owner: "depot", folders: [top.id], level: "custom", rule: { members: true } })).status, 200);
    // 一般會員第一次先拿舊的、背後重算；NAS 有沒有回應也是背後先問好。
    await wx("partner", "give");
    await w.drain();
    const give = await wx("partner", "give");
    assert.ok(give.length >= 6);
    const one = give[0];
    assert.ok(one.source.url.startsWith("https://films.test/v/v") && one.poster && one.owner.name === "微信" && one.start === 0 && one.end === 89, JSON.stringify(one));
    assert.ok((await wx("partner", "for")).length > 0, "推薦裡也有");
    assert.equal((await wx("guest", "give")).length, 0, "沒登入的看不到給會員的");
    assert.equal((await wx("partner", "beauty")).length, 0);
    const r = await w.as("super").post("/admin/reel-films", { all: { shelf: "none", q: "" }, to: ["beauty"] });
    assert.equal(r.body.n, 6);
    assert.deepEqual([(await page()).counts.beauty, (await page("?shelf=beauty")).items[0].how], [6, "pick"]);
    await w.as("super").post(`/undo/${r.body.undo.id}`, {});
    assert.equal((await page()).counts.none, 6);
    await w.as("super").post("/admin/reel-films", { ids: [one.target.id], to: "off" });
    assert.equal((await page()).counts.off, 1);
    await wx("partner", "give");
    await w.drain();
    assert.ok(!(await wx("partner", "give")).some((x) => x.target.id === one.target.id), "不放的不出現");
    assert.equal((await w.as("partner").get("/admin/reel-films")).status, 403);
    const shared = (await w.as("partner").get(`/reels/feed?open=${encodeURIComponent(`/reel/${give[1].target.id}`)}`)).body;
    if (give[1].target.id !== one.target.id) assert.equal(shared.items[0].target.id, give[1].target.id, "分享的網址打開就是那一支");
    assert.equal((await w.as("partner").post("/like", { kind: "file", id: give[1].target.id, on: true })).body.n, 1);
    const file = async () => (await w.as("partner").get(`/locker/files/${give[1].target.id}`)).body;
    assert.equal((await file()).nas, "on");
    const url = (await file()).url;
    assert.equal((await w.as("partner").raw(url, { redirect: "manual" })).status, 302);
    up = false;
    w.env.MEMORY!.notes.clear();
    assert.equal((await wx("partner", "give")).length, 0, "家裡斷網：整批不放");
    const lost = (await w.as("partner").get(`/reels/feed?open=${encodeURIComponent(`/reel/${give[1].target.id}`)}`)).body;
    assert.ok(!("lost" in lost) && lost.items.length > 0 && !lost.items.some((x: any) => x.target?.kind === "file"), "分享的那一支：什麼都不說，直接看別支");
    assert.equal((await file()).nas, "rest", "檔案頁：播放先灰色");
    assert.equal((await w.as("partner").raw(url, { redirect: "manual" })).status, 503, "不要讓播放器空等");
    const save = await w.as("super").post(`/depot/files/${give[1].target.id}/open`, {});
    assert.deepEqual([save.status, save.body.error.message], [503, "這支影片正在休息，晚一點再來看"]);
  } finally {
    net.fetch = real;
  }
});

test("下載：預設白金以上、單一檔案可以改、後台可以改預設；播放網址不能改成下載；NAS 記號只給超級管理員", async () => {
  const [s, w] = [await shelf(), await world()];
  const many = Array.from({ length: 16 }, (_, i) => `#標籤${i}`);
  await s.film("甲", "2021-03-08 07.22 第一支", "111", many);
  await s.put("甲/筆記.txt", "不是影片");
  await s.put("甲/照片.jpg", JPG);
  await s.put("甲/手機拍的.MOV", "影片內容mov");
  const films = await scan(s.root);
  assert.equal(films.size, 2, "只收影片檔");
  const real = net.fetch;
  net.fetch = async () => new Response(null, { status: 204 });
  try {
    await w.sync(films);
    const pick = async (who: string) => (await w.files(who)).find((x: any) => x.name === "第一支.mp4");
    const f = await pick("super");
    assert.equal(f.tags.length, 17, "標籤不限幾個，另外加「微信」");
    assert.deepEqual([f.nas, f.save], [true, undefined]);
    for (const who of ["guest", "partner", "president"]) assert.equal((await pick(who)).nas, undefined, who);
    assert.equal((await w.as("super").get("/depot/files?q=")).body.nas, 2);
    assert.equal((await w.as("partner").get("/depot/files?q=")).body.nas, undefined);
    const page = async (who: string) => (await w.as(who).get(`/locker/files/${f.id}`)).body;
    assert.ok((await page("partner")).download, "白金以上可以下載");
    for (const who of ["guest", "newbie"]) {
      const p = await page(who);
      assert.ok(p.url && p.download === null && p.save && !p.fromNas, `${who}：看得到、不能下載`);
      assert.equal((await pick(who)).save.title, p.save.title);
      assert.equal((await w.as(who).raw(p.url, { redirect: "manual" })).status, 302, "播放照常");
      assert.equal((await w.as(who).raw(`${p.url}&dl=1`, { redirect: "manual" })).status, 403, "播放網址不能自己改成下載");
      assert.equal((await w.as(who).post(`/depot/files/${f.id}/open`, {})).status, who === "guest" ? 401 : 403);
    }
    assert.ok((await page("super")).download && (await page("super")).fromNas);
    // 單一檔案改成事業經營者就能下載。
    assert.equal((await w.as("newbie").post("/depot/save", { files: [f.id], who: "partner" })).status, 403);
    const set = await w.as("super").post("/depot/save", { files: [f.id], who: "partner" });
    assert.deepEqual([set.status, set.body.n], [200, 1], JSON.stringify(set.body));
    assert.equal((await pick("super")).saveWho, "partner");
    const ok = await page("newbie");
    assert.ok(ok.download && !ok.save);
    const to = await w.as("newbie").raw(ok.download, { redirect: "manual" });
    assert.ok(to.status === 302 && to.headers.get("location")!.includes("d=1"), to.headers.get("location") ?? String(to.status));
    await w.as("super").post(`/undo/${set.body.undo.id}`, {});
    assert.equal((await page("newbie")).download, null);
    assert.equal((await w.as("super").post("/depot/save", { files: [f.id], who: "亂填" })).status, 400);
    // 後台改預設：沒有另外設定的跟著變。
    await w.as("super").put("/admin/settings/nas", { change: { saveWho: "partner" } });
    await w.as("super").get("/admin/nas");
    assert.ok((await page("newbie")).download);
  } finally {
    net.fetch = real;
  }
});

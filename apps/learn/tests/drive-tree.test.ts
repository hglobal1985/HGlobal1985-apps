/** 雲端資料夾：不論幾層都讀得到、讀不到的要說、剛開共用時會再讀一次（杜杜龍 2026-12-27）。 */
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { blankSync, type FoundList, type SyncDone } from "../src/shared.ts";
import { pause } from "../src/domains/imports/drive-tree.ts";
import { net } from "../src/kernel/net.ts";
import { world } from "./world.ts";

const [real, wait] = [net.fetch, pause.ms];
after(() => void ((net.fetch = real), (pause.ms = wait)));
const DIR = "application/vnd.google-apps.folder";
const LINK = "application/vnd.google-apps.shortcut";
type F = { id: string; name: string; mimeType: string; size?: string; shortcutDetails?: { targetId: string; targetMimeType: string } };
const dir = (id: string, name: string): F => ({ id, name, mimeType: DIR });
const pdf = (id: string, name: string): F => ({ id, name, mimeType: "application/pdf", size: "2048" });
const TOP = "demoFolder000001";
let store: Record<string, F[] | number>;
let asked: string[];
let waits: number;
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });
beforeEach(() => {
  [asked, waits] = [[], 0];
  pause.ms = async () => void waits++;
  net.fetch = (async (input: string) => {
    const u = new URL(input);
    if (u.pathname === "/drive/v3/files") {
      const id = /'([^']+)' in parents/.exec(u.searchParams.get("q")!)![1]!;
      asked.push(id);
      const got = store[id];
      return typeof got === "number" ? json({ error: { message: got === 403 ? "forbidden" : "File not found" } }, got) : json({ files: got ?? [] });
    }
    return u.searchParams.get("fields") === "name" ? json({ name: "示範資料夾" }) : json({}, 404);
  }) as typeof net.fetch;
});
const env = { GOOGLE_DRIVE_API_KEY: "k" };
const url = `https://drive.google.com/drive/folders/${TOP}?usp=drive_link`;

test("五層都讀得到，每個檔案記得在哪一個資料夾；捷徑指回上一層不會一直繞", async () => {
  store = {
    [TOP]: [pdf("fileTop001", "最外面.pdf"), dir("dirLevel01", "第一層"), dir("dirOther01", "旁邊")],
    dirLevel01: [dir("dirLevel02", "第二層")],
    dirLevel02: [dir("dirLevel03", "第三層"), { id: "loop000001", name: "回最上面", mimeType: LINK, shortcutDetails: { targetId: TOP, targetMimeType: DIR } }],
    dirLevel03: [dir("dirLevel04", "第四層"), pdf("fileThree1", "第三層的.pdf")],
    dirLevel04: [dir("dirLevel05", "第五層")],
    dirLevel05: [pdf("fileFive01", "最裡面.pdf")],
    dirOther01: [pdf("fileSide01", "旁邊的.pdf")],
  };
  const w = await world({ env });
  const got = (await w.as("super").post("/imports/read", { url, course: "c-new" })).body as FoundList;
  assert.deepEqual(got.items.map((x) => [x.title, x.at!.length]), [["最外面", 1], ["第三層的", 3], ["最裡面", 5], ["旁邊的", 1]]);
  assert.deepEqual(got.dirs!.map((d) => [d.name, d.up]), [["最外層的檔案", ""], ["第一層", ""], ["第二層", "dirLevel01"], ["第三層", "dirLevel02"], ["第四層", "dirLevel03"], ["第五層", "dirLevel04"], ["旁邊", ""]]);
  assert.deepEqual([got.note, waits, asked.length], ["", 0, 7]);

  // 整個資料夾不要：規則記得，這次不加，以後自動檢查也不加。
  const s = w.as("super");
  const out = (await s.post("/imports/syncs", { url, course: "c-new", label: "雲端", block: "", rule: { ...blankSync(), skipDirs: ["dirLevel01"] }, every: 7, weekday: null, skip: [] })).body as SyncDone;
  assert.equal(out.added, 2);
  assert.deepEqual(out.item.rule.skipDirs, ["dirLevel01"]);
  store.dirLevel05 = [...(store.dirLevel05 as F[]), pdf("fileFive02", "後來才放的.pdf")];
  assert.equal(((await s.post(`/imports/syncs/${out.item.id}/run`, {})).body as SyncDone).added, 0);
});
test("剛開共用、裡面還沒開到：等一下再讀一次；還是讀不到就說出是哪一個，其他的照讀", async () => {
  store = { [TOP]: [pdf("fileTop001", "最外面.pdf"), dir("dirLate001", "慢一點才開"), dir("dirShut001", "沒有開放"), dir("dirNone001", "空的")], dirLate001: 404, dirShut001: 404 };
  pause.ms = async () => void (waits++, (store.dirLate001 = [pdf("fileLate01", "裡面的.pdf")]));
  const w = await world({ env });
  const got = (await w.as("super").post("/imports/read", { url })).body as FoundList;
  assert.deepEqual(got.items.map((x) => x.title), ["最外面", "裡面的"]);
  assert.deepEqual(got.dirs!.map((d) => [d.name, d.state]), [["最外層的檔案", "ok"], ["慢一點才開", "ok"], ["沒有開放", "shut"], ["空的", "empty"]]);
  assert.match(got.note, /有 1 個資料夾讀不到（共用沒有開放）：「沒有開放」/);
  assert.equal(waits, 1, "只再讀一次，不會一直試");
});
test("只有一層的和以前一樣；最外層沒有開放就說原因；Google 太忙最多問三次", async () => {
  store = { [TOP]: [pdf("fileTop001", "最外面.pdf")] };
  const s = (await world({ env })).as("super");
  const got = (await s.post("/imports/read", { url })).body as FoundList;
  assert.deepEqual([got.dirs, got.items[0]!.at], [undefined, undefined]);
  store = { [TOP]: 404 };
  assert.equal((await s.post("/imports/read", { url })).status, 404);
  [store, asked] = [{ [TOP]: 429 }, []];
  assert.equal((await s.post("/imports/read", { url })).status, 502);
  assert.equal(asked.length, 3);
});
test("太多了：只列前面的，說清楚還有；沒讀到的資料夾不可以說它是空的", async () => {
  const many = Array.from({ length: 1000 }, (_, i) => pdf(`fileMany${String(i).padStart(4, "0")}`, `第 ${i} 份.pdf`));
  store = { [TOP]: [dir("dirMany001", "很多")], dirMany001: [...many, dir("dirLater01", "還沒讀到")], dirLater01: [pdf("fileLater1", "後面的.pdf")] };
  const got = (await (await world({ env })).as("super").post("/imports/read", { url })).body as FoundList;
  assert.deepEqual([got.items.length, got.dirs!.map((d) => d.name), waits], [1000, ["很多"], 0]);
  assert.match(got.note, /先列出前 1000 個檔案/);
});

/** 開場短影音的後台：上傳檢查、新增、換掉、收起、排順序、刪除和復原、改完短影音馬上知道。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkMp4 } from "../src/domains/media/mp4.ts";
import { clipsOf } from "../src/domains/reels/index.ts";
import { asSystem } from "../src/domains/imports/system.ts";
import { Job } from "../src/kernel/jobs.ts";
import { sweepOpeners } from "../src/domains/media/openers.ts";
import type { OpenerBoard } from "../src/shared.ts";
import { type World, world } from "./world.ts";

const box = (name: string, size = 16): number[] => [0, 0, 0, size, ...name.split("").map((x) => x.charCodeAt(0)), ...Array<number>(size - 8).fill(7)];
const mp4 = (...names: string[]) => new Uint8Array(names.flatMap((n) => box(n)));
const good = (n = 1) => new Uint8Array([...mp4("ftyp", "moov", "mdat"), ...Array<number>(n).fill(n)]);
const jpg = (n = 1) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0xff, 0xc0, 0, 17, 8, 2, 0x20, 1, 0x30, 3, n]);
const put = (w: World, who: string, q: string, body: Uint8Array) => w.as(who as "super").raw(`/api/v3/admin/openers/file?${q}`, { method: "POST", body: body as unknown as BodyInit, headers: { "content-type": "application/octet-stream" } });
const send = async (w: World, q: string, body: Uint8Array): Promise<string> => ((await (await put(w, "super", q, body)).json()) as { key: string }).key;
async function made(w: World, target: string, title: string, n: number, more: object = {}) {
  const q = `kind=series&target=${target}`;
  const [file, cover] = [await send(w, q, good(n)), await send(w, q, jpg(n))];
  return w.as("super").post("/admin/openers", { kind: "series", target, title, file, cover, seconds: 50.04, width: 1280, height: 720, source: "示範.mp4 第 36:10", ...more });
}
const card = async (w: World, id: string) => ((await w.as("super").get("/admin/openers")).body as OpenerBoard).items.find((x) => x.id === id)!;

test("看檔案開頭：播放資訊要在最前面", () => {
  assert.equal(checkMp4(mp4("ftyp", "moov", "mdat")), "ok");
  assert.equal(checkMp4(mp4("ftyp", "free", "moov", "mdat")), "ok");
  assert.equal(checkMp4(mp4("ftyp", "mdat", "moov")), "slow");
  assert.equal(checkMp4(mp4("ftyp", "mdat")), "slow");
  assert.equal(checkMp4(jpg()), "not_mp4");
  assert.equal(checkMp4(new Uint8Array(3)), "not_mp4");
});
test("只有超級管理員能放；沒有剪好的、不是影片的不收", async () => {
  const w = await world();
  assert.equal((await w.as("partner").get("/admin/openers")).status, 403);
  assert.equal((await put(w, "secretary", "kind=series&target=s-night", good())).status, 403);
  assert.equal((await put(w, "super", "kind=series&target=nope", good())).status, 404);
  assert.equal((await put(w, "super", "kind=series&target=s-night", mp4("ftyp", "mdat", "moov"))).status, 400);
  assert.equal((await put(w, "super", "kind=series&target=s-night", new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]))).status, 400);
  const r = await w.as("super").post("/admin/openers", { kind: "series", target: "s-night", title: "x", file: "clip/s-night/abc.mp4", cover: "clip/s-night/abc.jpg", seconds: 50 });
  assert.equal(r.status, 400, "沒有真的傳過的檔案不能放");
});
test("放進大卡、換掉、收起、排順序、刪除、復原；短影音馬上跟著變", async () => {
  const w = await world();
  const one = await made(w, "s-night", "開場 12 月", 1);
  assert.equal(one.status, 200);
  await made(w, "s-night", "", 2);
  let x = await card(w, "s-night");
  assert.deepEqual(x.clips.map((k) => [k.title, k.seconds, k.hidden]), [["開場 12 月", 50, false], ["代表短片 2", 50, false]]);
  assert.equal(Math.round(x.clips[0]!.ratio! * 100), 178);
  const live = () => clipsOf(asSystem(new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5))).then((l) => l.map((k) => k.title));
  assert.deepEqual(await live(), ["開場 12 月", "代表短片 2"]);
  const [a, b] = x.clips;
  await w.as("super").put("/admin/openers/order", { kind: "series", target: "s-night", ids: [b!.id, a!.id] });
  assert.deepEqual(await live(), ["代表短片 2", "開場 12 月"]);
  await w.as("super").put(`/admin/openers/${b!.id}`, { hidden: true });
  assert.deepEqual(await live(), ["開場 12 月"], "收起來的不播");
  await w.as("super").put(`/admin/openers/${a!.id}`, { title: "十二月開場" });
  assert.equal((await w.as("super").put(`/admin/openers/${a!.id}`, { title: " " })).status, 400);
  // 換掉：位置不變，舊的收進回收桶；復原就換回來。
  const swap = await made(w, "s-night", "新的開場", 3, { swap: a!.id });
  x = await card(w, "s-night");
  assert.deepEqual(x.clips.map((k) => k.title), ["代表短片 2", "新的開場"]);
  await w.drain(true);
  assert.equal(w.all("SELECT key FROM file_trash").length, 2);
  await w.as("super").post(`/undo/${swap.body.undo.id}`, {});
  assert.deepEqual((await card(w, "s-night")).clips.map((k) => k.title), ["代表短片 2", "十二月開場"]);
  const trash = w.all<{ key: string }>("SELECT key FROM file_trash").map((r) => r.key);
  assert.equal(trash.length, 2, "換回來以後，換成新的那兩個檔案進回收桶");
  assert.ok(!trash.some((k) => a!.src.includes(encodeURIComponent(k))));
  const gone = await w.as("super").del(`/admin/openers/${a!.id}`);
  assert.deepEqual((await card(w, "s-night")).clips.map((k) => k.title), ["代表短片 2"]);
  await w.as("super").post(`/undo/${gone.body.undo.id}`, {});
  assert.deepEqual((await card(w, "s-night")).clips.map((k) => k.title), ["代表短片 2", "十二月開場"]);
});
test("放進去的回答沒有傳回來、又送一次：還是同一支；換掉的也一樣", async () => {
  const w = await world();
  const q = "kind=series&target=s-night";
  const [file, cover] = [await send(w, q, good(1)), await send(w, q, jpg(1))];
  const body = { kind: "series", target: "s-night", title: "開場", file, cover, seconds: 50, width: 1280, height: 720, source: "示範.mp4（從 1:12 開始）" };
  const a = await w.as("super").post("/admin/openers", body);
  const again = await w.as("super").post("/admin/openers", body);
  assert.deepEqual([again.status, again.body.id, again.body.undo], [200, a.body.id, null]);
  const swap = { ...body, file: await send(w, q, good(2)), cover: await send(w, q, jpg(2)), swap: a.body.id };
  const b = await w.as("super").post("/admin/openers", swap);
  assert.deepEqual([(await w.as("super").post("/admin/openers", swap)).body.id, (await card(w, "s-night")).clips.map((x) => x.id)], [b.body.id, [b.body.id]]);
});
test("一張大卡最多 10 支；系列刪掉後晚上收走", async () => {
  const w = await world();
  for (let i = 1; i <= 10; i++) assert.equal((await made(w, "s-new", `第 ${i} 支`, i)).status, 200);
  const more = await made(w, "s-new", "第十一支", 11);
  assert.deepEqual([more.status, more.body.error.message], [409, "一張大卡最多放 10 支，先刪掉或換掉一支"]);
  const clips = (await card(w, "s-new")).clips;
  assert.equal((await made(w, "s-new", "換上來的", 12, { swap: clips[9]!.id })).status, 200, "滿了還是可以換掉一支");
  w.env.DB.raw.exec("INSERT INTO clips (id, kind, target_id, file_key, created_at, updated_at) VALUES ('cp-x', 'series', 'gone', 'clip/gone/a.mp4', '2026-01-01', '2026-01-01')");
  const r = await sweepOpeners(new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5));
  assert.equal(r.note, "收走 1 支");
  assert.equal(w.one<{ n: number }>("SELECT COUNT(*) n FROM clips").n, 10);
});

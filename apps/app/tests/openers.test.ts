/** 放開場短影音：選好就自動做完，一支影片截兩段、一段一段做、放不下的先講、失敗不擋後面、換一段不重疊。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Cut, Cuts, type Tools } from "@/features/admin/openers/cuts.ts";
import type { Picked } from "@kit/ui";
import { OPENER_SECONDS, type OpenerNew, openerEnd } from "@shared/openers.ts";

type Fake = { long: number; /** 打不開。 */ broken?: boolean; /** 聲音放不進去。 */ mute?: boolean; /** 前後幾秒的聲音；沒寫＝讀不到。 */ loud?: number[] };
/** 假的剪片和假的上傳：記下同時開了幾支、剪了哪幾段、放了什麼。 */
function rig(room: number, files: Record<string, Fake>, more: { swap?: string; fail?: (b: OpenerNew) => boolean; rand?: () => number } = {}) {
  const seen = { open: 0, most: 0, cuts: [] as [number, number][], saved: [] as OpenerNew[], steps: [] as string[], gone: [] as string[], sent: 0 };
  const names = new Map<Blob, string>();
  const tools: Tools = {
    rand: more.rand ?? Math.random,
    open: async (file) => {
      const f = files[names.get(file)!]!;
      if (f.broken) throw new Error("這個瀏覽器打不開這種影片");
      seen.most = Math.max(seen.most, ++seen.open);
      return {
        long: f.long,
        frames: async () => undefined,
        loud: async () => f.loud ?? null,
        cut: async (from, to, { onProgress, signal } = {}) => {
          await new Promise((ok) => setTimeout(ok, 1));
          signal?.throwIfAborted();
          onProgress?.(0.5);
          seen.cuts.push([from, to]);
          return { file: new Blob(["v"], { type: "video/mp4" }), cover: new Blob(["c"], { type: "image/webp" }), width: 1280, height: 720, seconds: to - from, mute: !!f.mute };
        },
        close: () => void seen.open--,
      };
    },
    send: async (path) => (assert.equal(seen.open, 0, "上傳的時候，影片已經放掉了"), { key: `${path.split("target=")[1]}-${++seen.sent}` }),
    save: async (b) => {
      if (more.fail?.(b)) throw new Error("網站忙不過來");
      seen.saved.push(b);
      return { id: `cp${seen.saved.length}` };
    },
  };
  const cuts = new Cuts({ kind: "series", id: "s-1", room, swap: more.swap }, tools);
  const pick = (...list: string[]) => list.map((name): Picked => {
    const file = new Blob([name]);
    names.set(file, name);
    return { file, name, type: "video/mp4", size: 9, uri: `blob:${name}`, forget: () => void seen.gone.push(name) };
  });
  return { cuts, seen, pick, list: () => cuts.items.get() };
}
const brief = (x: Cut) => [x.name, x.part ?? 0, x.state];

test("選好就自動做完：一支截兩段不重疊的 50 秒，標題都是檔名；60 秒以內整支放；短的只截一段", async () => {
  const r = rig(10, { "一月.mp4": { long: 240 }, "片頭.mp4": { long: 48 }, "兩分鐘.mp4": { long: 100 } });
  await r.cuts.add(r.pick("一月.mp4", "片頭.mp4", "兩分鐘.mp4"));
  assert.deepEqual(r.list().map(brief), [["一月.mp4", 1, "done"], ["一月.mp4", 2, "done"], ["片頭.mp4", 0, "done"], ["兩分鐘.mp4", 0, "done"]]);
  const [a, b, whole, one] = r.seen.cuts as [[number, number], [number, number], [number, number], [number, number]];
  const secs = (x: [number, number]) => Math.round((x[1] - x[0]) * 100) / 100;
  assert.ok(b[0] >= a[1] && b[1] <= 240, `兩段：${a}、${b}`);
  assert.deepEqual([secs(a), secs(b), secs(one), whole], [OPENER_SECONDS, OPENER_SECONDS, OPENER_SECONDS, [0, 48]]);
  assert.deepEqual(r.seen.saved.map((x) => x.title), ["一月", "一月", "片頭", "兩分鐘"], "不可以把「第 2 段」給會員看到");
  assert.match(r.seen.saved[0]!.source, /^一月\.mp4（從 \d:\d\d 開始）$/);
  assert.equal(r.seen.saved[2]!.source, "片頭.mp4（整支）");
  assert.equal(r.seen.most, 1, "一次只開一支大檔案");
  assert.equal(r.cuts.busy.get(), false);
  r.cuts.close();
  assert.deepEqual(r.seen.gone, ["一月.mp4", "片頭.mp4", "兩分鐘.mp4"]);
});
test("格數照截出來幾段算：剩一格只截一段；放不下的先講清楚是哪幾支，才開始剪", async () => {
  const files = { "a.mp4": { long: 300 }, "b.mp4": { long: 300 }, "c.mp4": { long: 300 }, "d.mp4": { long: 40 } };
  const r = rig(3, files);
  const run = r.cuts.add(r.pick("a.mp4", "b.mp4", "c.mp4", "d.mp4"));
  while (!r.list().some((x) => x.state === "cut")) await new Promise((ok) => setImmediate(ok));
  assert.deepEqual(r.cuts.over.get(), ["c.mp4", "d.mp4"], "還沒剪第一段就知道");
  await run;
  assert.deepEqual(r.list().map(brief), [["a.mp4", 1, "done"], ["a.mp4", 2, "done"], ["b.mp4", 0, "done"]]);
  assert.equal(r.seen.saved.length, 3);
  assert.deepEqual(r.seen.gone, ["c.mp4", "d.mp4"]);
  // 換掉一支：只換一段，用原本那一支的位置。
  const swap = rig(1, files, { swap: "cp-old" });
  await swap.cuts.add(swap.pick("a.mp4"));
  assert.deepEqual(swap.seen.saved.map((x) => x.swap), ["cp-old"]);
});
test("換一段、自己挑一段：換掉剛剛那一支、不和另一段重疊；改過的名稱留著", async () => {
  const r = rig(10, { "a.mp4": { long: 200 } });
  await r.cuts.add(r.pick("a.mp4"));
  for (let i = 0; i < 30; i++) {
    const [x, other] = [r.list()[i % 2]!, r.list()[1 - (i % 2)]!];
    const id = x.id;
    await r.cuts.redo(x, { title: "改過的名稱" });
    const now = r.list()[i % 2]!;
    assert.ok(Math.abs(now.start - other.start) >= OPENER_SECONDS, `${now.start} 和 ${other.start} 重疊了`);
    assert.deepEqual([r.seen.saved.at(-1)!.swap, r.seen.saved.at(-1)!.title, now.state], [id, "改過的名稱", "done"]);
  }
  await r.cuts.redo(r.list()[0]!, { at: 12.3 });
  assert.deepEqual(r.seen.cuts.at(-1), [12.3, 62.3], "自己挑的：一秒都不移");
});
test("從停頓的地方開始；讀不到聲音照原本隨機到的位置；聲音放不進去照放，標出來", async () => {
  // 前後 8 秒都在講話，中間偏後有一段停頓（第 5～5.6 秒）。
  const loud = Array.from({ length: 160 }, (_, i) => (i >= 100 && i < 112 ? 0.002 : 0.2));
  const r = rig(1, { "a.mp4": { long: 300, loud, mute: true } }, { rand: () => 0.5 });
  await r.cuts.add(r.pick("a.mp4"));
  const x = r.list()[0]!;
  assert.ok(x.start > 126 && x.start < 126.6, `隨機到 125 秒，停頓在 126～126.6 秒，從 ${x.start} 開始`);
  assert.deepEqual(r.seen.cuts, [[x.start, openerEnd(300, x.start)]]);
  assert.equal(x.mute, true);
  assert.match(r.seen.saved[0]!.source, /（從 2:06 開始，沒有聲音）$/);
  const deaf = rig(1, { "a.mp4": { long: 300 } }, { rand: () => 0.5 });
  await deaf.cuts.add(deaf.pick("a.mp4"));
  assert.deepEqual(deaf.seen.cuts, [[125, 175]]);
});
test("一支失敗不擋後面；說得出原因，可以再試一次；換一段失敗時原本那一支還在", async () => {
  let broken = true;
  const files: Record<string, Fake> = { "壞的.mov": { long: 90, broken: true }, "b.mp4": { long: 90 } };
  const r = rig(10, files, { fail: () => !broken });
  await r.cuts.add(r.pick("壞的.mov", "b.mp4"));
  assert.deepEqual(r.list().map(brief), [["壞的.mov", 0, "bad"], ["b.mp4", 0, "done"]]);
  assert.match(r.list()[0]!.why!, /打不開/);
  broken = false;
  await r.cuts.redo(r.list()[1]!);
  assert.deepEqual([r.list()[1]!.state, r.list()[1]!.why, r.list()[1]!.id], ["bad", "原本那一段還在。網站忙不過來", "cp1"]);
  broken = true;
  files["壞的.mov"]!.broken = false;
  await r.cuts.retry(r.list()[0]!);
  await r.cuts.retry(r.list()[1]!);
  assert.deepEqual(r.list().map(brief), [["壞的.mov", 0, "done"], ["b.mp4", 0, "done"]]);
  assert.equal(r.seen.saved.at(-1)!.swap, "cp1");
});
test("做到一半離開：停下來，放好的留著，沒做完的不放", async () => {
  const r = rig(10, { "a.mp4": { long: 300 }, "b.mp4": { long: 300 } });
  const run = r.cuts.add(r.pick("a.mp4", "b.mp4"));
  while (!r.seen.saved.length) await new Promise((ok) => setImmediate(ok));
  assert.equal(r.cuts.left(), 3);
  r.cuts.close();
  await run;
  assert.deepEqual([r.seen.saved.length, r.seen.open, r.list().length], [1, 0, 0]);
});

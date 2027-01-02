/** 「垃圾桶」：在行動大學刪掉的，把影片、封面、資料檔一起搬進去，保留原本的資料夾層次。這支程式永遠不會真的刪檔案。 */
import { access, mkdir, rename } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { TRASH } from "./lib.mjs";

const there = (p) => access(p).then(() => true, () => false);
/** 搬一組檔案；哪一個搬不動，前面搬好的搬回去，三個檔案不可以分開。目的地已經有同名的就不搬。 */
export async function move(pairs) {
  const done = [];
  try {
    for (const [from, to] of pairs) {
      if (await there(to)) throw new Error("那裡已經有同名的檔案");
      await mkdir(dirname(to), { recursive: true });
      await rename(from, to);
      done.push([from, to]);
    }
  } catch (e) {
    for (const [from, to] of done.reverse()) await rename(to, from).catch(() => undefined);
    throw e;
  }
}
/**
 * ask(back)＝問行動大學現在哪些要在垃圾桶裡。kept 記「編號 → 搬了哪些檔案（原本的位置、垃圾桶裡的位置）」，第一個是影片，都從影片資料夾算起；
 * 空的＝他已經從垃圾桶清掉了（還是要記著，又出現同一支時才知道不是他搬出來的）。
 * 回 lost＝行動大學拿回來了、但垃圾桶裡已經被他清掉的。
 */
export async function trash(root, films, done, kept, { ask, save = async () => undefined, now = Date.now() }) {
  const back = [];
  for (const [id, pairs] of Object.entries(kept)) {
    if (!pairs.length || (await there(join(root, pairs[0][1])))) continue;
    // 垃圾桶裡沒有了：外面有就是他自己搬出來的，外面也沒有就是他清掉了。
    if (films.has(id)) back.push(id);
    else kept[id] = [];
  }
  const want = new Set((await ask(back)).trash);
  for (const id of back) delete kept[id];
  const out = { put: 0, back: back.length, lost: [] };
  for (const id of want) {
    const f = films.get(id);
    // 垃圾桶裡已經有一份的，外面那一份是又下載的：不播，也不用再搬一次。
    if (!f || kept[id]?.length) continue;
    const files = [f.file, f.cover, f.json].filter(Boolean).map((p) => relative(root, p));
    const at = (p) => join(TRASH, p);
    // 垃圾桶裡已經有同名的：另外放一個資料夾。
    const used = (await Promise.all(files.map((p) => there(join(root, at(p)))))).some(Boolean);
    const pairs = files.map((p) => [p, used ? join(TRASH, `${id}-${now}`, p) : at(p)]);
    try {
      await move(pairs.map(([a, z]) => [join(root, a), join(root, z)]));
    } catch (e) {
      console.error(`搬不進垃圾桶：${id}`, e.message);
      continue;
    }
    kept[id] = pairs;
    films.delete(id);
    delete done[id];
    out.put++;
    await save(kept, done);
  }
  for (const [id, pairs] of Object.entries(kept)) {
    if (want.has(id)) continue;
    // 在行動大學拿回來了：搬回原本的位置。外面已經有一份就用那一份。
    if (!films.has(id) && !pairs.length) out.lost.push(id);
    else if (!films.has(id)) {
      const left = [];
      for (const [a, z] of pairs) if (await there(join(root, z))) left.push([join(root, z), join(root, a)]);
      const ok = await move(left).then(() => true, (e) => (console.error(`搬不回原本的位置：${id}`, e.message), false));
      if (!ok) continue;
      out.back++;
    }
    delete kept[id];
  }
  await save(kept, done);
  return out;
}

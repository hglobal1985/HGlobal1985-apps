/** 在行動大學改過名字、說明、標籤的：寫回資料檔的「中文欄位」，名字改過的三個檔案一起改檔名（開頭的日期時間留著）。 */
import { readFile, rename, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { move } from "./trash.mjs";

/** 資料檔裡記著「這是行動大學改的」。繁星捕手重寫了資料檔，這一格就會不見，行動大學會再送一次。 */
export const MINE = "行動大學改過";
const STAMP = /^\d{4}-\d{2}-\d{2}[ _]\d{2}\.\d{2}\s*/;
const size = (s) => Buffer.byteLength(s);
/** 標題 → 可以當檔名的字：硬碟不收的符號換成全形；主檔名最多 240 位元組（-cover.jpg 也要放得下）。 */
export function fileName(old, title) {
  const stamp = STAMP.exec(old)?.[0] ?? "";
  const wide = { "\\": "＼", "/": "／", ":": "：", "*": "＊", "?": "？", '"': "＂", "<": "＜", ">": "＞", "|": "｜" };
  const clean = title.normalize("NFC").replace(/[\u0000-\u001f]+/g, " ").replace(/[\\/:*?"<>|]/g, (x) => wide[x]).trim().replace(/^[.#@\s]+/, "");
  let out = "";
  for (const ch of clean) {
    if (size(stamp + out + ch) > 240) break;
    out += ch;
  }
  out = out.replace(/[.\s]+$/, "");
  return out ? stamp + out : old;
}
async function one(f, x, now) {
  // 先改檔名再寫資料檔：中間斷了，行動大學還是覺得不一樣，下一輪會再做一次。
  let json = f.json;
  const old = basename(f.file, extname(f.file)).normalize("NFC");
  const next = x.name && !x.id.startsWith("p-") ? fileName(old, x.title) : old;
  if (next !== old) {
    const at = (tail) => join(dirname(f.file), next + tail);
    const pairs = [[f.file, at(extname(f.file))], [f.json, at(".json")], ...(f.cover ? [[f.cover, at("-cover.jpg")]] : [])];
    // 已經有同名的：檔名不動，標題照樣寫進去。
    await move(pairs).then(() => (json = at(".json")), (e) => console.error(`檔名沒有改：${x.id}`, e.message));
  }
  const had = await readFile(json, "utf8");
  const d = JSON.parse(had.replace(/^\uFEFF/, ""));
  d["中文欄位"] = { ...d["中文欄位"], 標題: x.title, 說明文字: x.caption, 標籤: x.tags.map((t) => `#${t}`), [MINE]: d["中文欄位"]?.[MINE] ?? now };
  const text = JSON.stringify(d, null, 2);
  if (text === had) return;
  // 先寫到旁邊再換過去，不會留下寫到一半的。
  const temp = join(dirname(json), `.${x.id}.tmp`);
  await writeFile(temp, text, { mode: (await stat(json)).mode });
  await rename(temp, json);
}
/** 回改好幾支。一支失敗不影響別支。 */
export async function edit(films, list, now = new Date().toISOString()) {
  let n = 0;
  for (const x of list) {
    const f = films.get(x.id);
    if (!f?.json) continue;
    await one(f, x, now).then(() => n++, (e) => console.error(`改不了：${x.id}`, e.message));
  }
  return n;
}

/**
 * 把打包好的公開檔案放進檔案桶（網站怎麼讀見 src/shell/stored.ts）：
 *   static-old/…   這一版的程式檔（檔名有內容編號）。沒傳過的才傳；留 14 天、至少 10 版，更舊又沒有版本在用的才刪。
 *   static-web/…   字型、PDF 和 Office 閱讀元件、網站圖示。內容不一樣才傳（_list.json 記著每個檔的內容編號）。要換內容，請連檔名一起換。
 * 一定要在新程式上線「之前」放好：網頁一換新，手機馬上會來拿新的程式檔。少一個檔都不可以上線，所以傳完會再核對一次。
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";
import { storedAt } from "../src/shell/stored.ts";
import { each } from "./cloud.mjs";

export const KEEP_DAYS = 14;
export const KEEP_BUILDS = 10;
const LISTS = "static-old/_builds/";
const WEB_LIST = "static-web/_list.json";
const DAY = 86_400_000;

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(join(dir, f.name)) : [join(dir, f.name)]));
/** 文字類的先用最高等級壓好：第一次打開少下載約兩成。壓不太下去的照原樣放。 */
function packed(data, ext) {
  if (!/^(?:js|mjs|css|json|svg|ttf|txt|bcmap)$/.test(ext) || data.length < 1024) return null;
  const br = brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: data.length } });
  return br.length < data.length * 0.95 ? br : null;
}
/** 打包好的資料夾 → 要放進檔案桶的檔。 */
export function toKeep(dist) {
  return walk(dist).flatMap((file) => {
    const at = storedAt(`/${relative(dist, file).split("\\").join("/")}`);
    if (!at) return [];
    const data = readFileSync(file);
    const br = packed(data, at.ext);
    return [{ key: at.key + (br ? ".br" : ""), data: br ?? data, hash: createHash("sha256").update(data).digest("hex").slice(0, 16) }];
  });
}
/** 哪些可以刪（純計算）：最近 14 天的版本和最新的 10 版都留著；沒有任何留著的版本在用、而且傳上去也超過 14 天的檔才刪。 */
export function toDelete(builds, objects, now) {
  const kept = [...builds].sort((a, b) => b.at - a.at).filter((b, i) => i < KEEP_BUILDS || b.at > now - KEEP_DAYS * DAY);
  if (!kept.length) return []; // 一版都讀不到：可能是讀取失敗，什麼都不刪
  const used = new Set(kept.flatMap((b) => [b.key, ...b.files]));
  return objects.filter((o) => o.key.startsWith("static-old/") && !used.has(o.key) && o.at < now - KEEP_DAYS * DAY).map((o) => o.key);
}

/** files＝toKeep 的結果；label＝版本編號。preview＝預覽版：沒有編號的檔不換掉正式站正在用的。 */
export async function keep(bucket, files, label, { preview = false, now = Date.now(), log = console.log } = {}) {
  const old = await bucket.list("static-old/");
  const has = new Set(old.map((o) => o.key));
  const builds = files.filter((f) => f.key.startsWith("static-old/"));
  const libs = files.filter((f) => f.key.startsWith("static-web/"));
  const web = new Set((await bucket.list("static-web/")).map((o) => o.key));
  const known = web.has(WEB_LIST) ? JSON.parse(await bucket.text(WEB_LIST)) : {};
  const add = [...builds.filter((f) => !has.has(f.key)), ...libs.filter((f) => !web.has(f.key) || (!preview && known[f.key] !== f.hash))];
  await each(add, 12, (f) => bucket.put(f.key, f.data));
  const mine = `${LISTS}${new Date(now).toISOString().replace(/[:.]/g, "-")}-${label}.json`;
  // 檔案都傳完，最後才寫「這一版有哪些檔」：傳到一半中斷也不會留下對不上的清單。
  await bucket.put(mine, JSON.stringify({ at: now, files: builds.map((f) => f.key) }), "application/json");
  if (!preview) await bucket.put(WEB_LIST, JSON.stringify(Object.fromEntries(libs.map((f) => [f.key, f.hash]))), "application/json");

  const after = new Map([...(await bucket.list("static-old/")), ...(await bucket.list("static-web/"))].map((o) => [o.key, o.size]));
  const lost = files.filter((f) => !after.has(f.key) || (add.includes(f) && after.get(f.key) !== f.data.length));
  if (lost.length) throw new Error(`有 ${lost.length} 個檔案沒有放好，例如 ${lost[0].key}`);
  log(`程式檔放好了：這一版 ${builds.length} 個、字型和元件 ${libs.length} 個，新傳 ${add.length} 個`);

  const lists = old.filter((o) => o.key.startsWith(LISTS));
  if (lists.length < KEEP_BUILDS) return;
  const read = [{ key: mine, at: now, files: builds.map((f) => f.key) }];
  await each(lists, 8, async (o) => read.push({ key: o.key, ...JSON.parse(await bucket.text(o.key)) }));
  const gone = toDelete(read, old, now);
  await each(gone, 8, (key) => bucket.remove(key));
  if (gone.length) log(`清掉 ${gone.length} 個超過 ${KEEP_DAYS} 天、已經沒有版本在用的舊檔`);
}

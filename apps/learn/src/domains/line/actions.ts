/**
 * 按了卡片上的按鈕。按鈕上的記號（a=u、a=lv…）發出去就改不了，以前發過的都要認得。
 * 按了就生效，不再問一次；按錯了，收回的可以「放回來」、上架的可以「收回」。同一顆連按兩次只做一次。
 */
import { isLevel, monthText } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { parse, row, rows, run, st, write } from "../../kernel/db.ts";
import { binFiles, setLevel, unbinFiles } from "../locker/edit.ts";
import { ownerOf } from "../locker/quota.ts";
import { type LineMessage, say } from "./api.ts";
import { backCard } from "./cards.ts";
import { editorPick } from "./editor.ts";
import { fileUrls, meOf, undoDays } from "./me.ts";
import { type Offer, mayPublish, unitName } from "./poster.ts";
import { publish, pubsIn, takeBack } from "./publish.ts";
import { sharedLine } from "./summary.ts";
import { editorPraise } from "./words.ts";

export const BUSY_TAP = "系統正在忙，請過 3 分鐘再按一次。";
const DAY = 86_400_000;
type Press = { b: Base; origin: string; line: string; q: URLSearchParams };
type Undo = { id: string; line_id: string; member_id: string; kind: "save" | "publish"; label: string; data_json: string; created_at: string; undone_at: string | null };
/** binned＝收回時真的收進回收桶的：放回來只放這幾個，他自己另外刪掉的不動。 */
type Kept = { files?: string[]; binned?: string[] };
const undoRow = ({ b, q }: Press): Promise<Undo | null> => row<Undo>(b.db, "SELECT * FROM line_undos WHERE id = ?", (q.get("id") ?? "").slice(0, 40));
const LIST = "IN (SELECT value FROM json_each(?))";

export async function press(b: Base, origin: string, line: string, data: string): Promise<LineMessage[]> {
  const q = new URLSearchParams(data);
  const p: Press = { b, origin, line, q };
  switch (q.get("a")) {
    case "lv": return who(p);
    case "u": case "u!": return takeBackAll(p);
    case "b": return putBack(p);
    case "p": case "pa": return publishThese(p);
    case "ed": return editorPick(b, origin, line, q);
    case "x": return [say("好的，沒有變動。")];
    default: return [say("這個按鈕已經不能用了。")];
  }
}

/** 這一批要給誰看。 */
async function who(p: Press): Promise<LineMessage[]> {
  const { b, q } = p;
  const rec = await undoRow(p);
  if (rec?.kind !== "save") return [say("找不到這一批檔案，請到雲端檔案裡點檔案設定「誰看得到」。")];
  if (rec.line_id !== p.line) return [say("只有傳這些檔案的 LINE 帳號可以設定。")];
  if (rec.undone_at) return [say("這一批已經收回了，不用設定。")];
  const owner = await ownerOf(b, rec.member_id);
  // 寰宇系統創辦人的固定「寰宇白金以上」，按了什麼都不改。
  if (owner.card.founder) return [say("這一批固定開放給寰宇白金以上，不用設定。")];
  const level = q.get("l");
  if (!isLevel(level) || level === "custom" || level === "platinum") return [say("這個選項請到網頁或 App 設定：打開雲端檔案，點檔案選「誰看得到」。")];
  const files = parse<Kept>(rec.data_json, {}).files ?? [];
  if (!(await setLevel(b, rec.member_id, files, { level }))) return [say("這一批檔案已經刪除了。")];
  const kinds = (await rows<{ kind: string }>(b.db, `SELECT kind FROM locker_files WHERE owner_id = ? AND id ${LIST} AND deleted_at IS NULL`, rec.member_id, JSON.stringify(files))).map((x) => x.kind);
  const urls = level === "private" ? [] : await fileUrls(b, p.origin, { id: rec.member_id, card: owner.card }, files);
  return [say([sharedLine(level, kinds), ...urls].join("\n"))];
}

async function takeBackAll(p: Press): Promise<LineMessage[]> {
  const { b } = p;
  const rec = await undoRow(p);
  if (!rec) return [say("找不到這筆紀錄，可能已經超過保存期限。")];
  if (rec.line_id !== p.line) return [say("只有傳這些檔案的 LINE 帳號可以收回。")];
  if (rec.undone_at) return [say(`「${rec.label}」已經收回過了。`)];
  const days = await undoDays(b);
  if (b.ms - Date.parse(rec.created_at) > days * DAY) {
    const me = await meOf(b, p.origin, p.line);
    return [say(`已經超過 ${days} 天，不能從 LINE 收回了。${rec.kind === "save" ? "請到雲端檔案裡刪除。" : "請到中心頁管理課表或 EDM。"}${me ? `\n${me.space}` : ""}`)];
  }
  if (!(await run(b.db, "UPDATE line_undos SET undone_at = ? WHERE id = ? AND undone_at IS NULL", b.now, rec.id))) return [say(`「${rec.label}」已經收回過了。`)];
  return rec.kind === "save" ? unsave(p, rec) : unpublish(p, rec);
}
async function unsave({ b }: Press, rec: Undo): Promise<LineMessage[]> {
  const binned = await binFiles(b, rec.member_id, parse<Kept>(rec.data_json, {}).files ?? [], rec.member_id);
  if (!binned.length) return [say(`「${rec.label}」之前已經刪除了。`)];
  const list = JSON.stringify(binned);
  const up = await row<{ n: number }>(b.db, `SELECT COUNT(*) AS n FROM line_offers WHERE state = 'done' AND file_id ${LIST}`, list);
  await write(b.db, [
    st(b.db, "UPDATE line_undos SET data_json = json_set(data_json, '$.binned', json(?)) WHERE id = ?", list, rec.id),
    st(b.db, `UPDATE line_offers SET state = 'no' WHERE state = 'offer' AND file_id ${LIST}`, list),
  ]);
  return [backCard([`↩️ 已收回「${rec.label}」`, ...(up?.n ? ["已經上架的課表／EDM 還在，要收回請按上架訊息下面的「收回上架」。"] : [])], { label: "放回來（30天內）", data: `a=b&id=${rec.id}` })];
}
async function putBack(p: Press): Promise<LineMessage[]> {
  const { b } = p;
  const rec = await undoRow(p);
  if (rec?.kind !== "save") return [say("找不到這筆紀錄，可能已經超過保存期限。")];
  if (rec.line_id !== p.line) return [say("只有傳這些檔案的 LINE 帳號可以放回來。")];
  const back = [say(`「${rec.label}」已經在你的雲端檔案裡了。`)];
  if (!rec.undone_at) return back;
  if (b.ms - Date.parse(rec.undone_at) > 30 * DAY) return [say("已經超過 30 天，不能放回來了。")];
  if (!(await run(b.db, "UPDATE line_undos SET undone_at = NULL WHERE id = ? AND undone_at IS NOT NULL", rec.id))) return back;
  const files = parse<Kept>(rec.data_json, {}).binned ?? [];
  await unbinFiles(b, rec.member_id, files);
  await run(b.db, `UPDATE line_offers SET state = 'offer' WHERE state = 'no' AND file_id ${LIST}`, JSON.stringify(files));
  const me = await meOf(b, p.origin, p.line);
  return [say(`✅ 「${rec.label}」已經放回你的雲端檔案。${me ? `\n${me.space}` : ""}`)];
}
async function unpublish({ b }: Press, rec: Undo): Promise<LineMessage[]> {
  const lines: string[] = [];
  let done = 0;
  const { pubs, offers } = pubsIn(rec.data_json);
  for (const x of pubs) {
    const name = await unitName(b, x.unit);
    const ok = await takeBack(b, rec.member_id, x).catch(() => false);
    if (ok) done++;
    const what = x.kind === "schedule" ? `${name} ${monthText(x.ym)}課表` : `${name} EDM`;
    lines.push(ok ? `↩️ 已收回：${what}${x.kind === "schedule" && x.was ? "（換回原本的課表）" : ""}` : `⚠️ ${what}沒有收回：這個月的課表之後又被換過了，請到中心頁處理。`);
  }
  const batch = await row<{ batch: string }>(b.db, `UPDATE line_offers SET state = 'offer' WHERE id ${LIST} AND state = 'done' RETURNING batch`, JSON.stringify(offers));
  return lines.length ? [backCard(lines, done && batch ? { label: "重新上架", data: `a=pa&b=${batch.batch}` } : null)] : [say("已收回。")];
}

/** 上架卡片上的那幾張。 */
async function publishThese(p: Press): Promise<LineMessage[]> {
  const { b, q } = p;
  const [col, key] = q.get("a") === "p" ? ["id", q.get("o")] : ["batch", q.get("b")];
  const [offers, days] = await Promise.all([rows<Offer>(b.db, `SELECT * FROM line_offers WHERE ${col} = ? ORDER BY id LIMIT 10`, (key ?? "").slice(0, 40)), undoDays(b)]);
  const first = offers[0];
  if (!first) return [say("找不到這筆上架資料，可能已經超過保存期限。")];
  if (first.line_id !== p.line) return [say("只有傳這張照片的 LINE 帳號可以上架。")];
  if (b.ms - Date.parse(first.created_at) > days * DAY) return [say(`已經超過 ${days} 天，請到雲端檔案點照片選「上架成課表」或「放到中心 EDM」。`)];
  const todo = offers.filter((f) => f.state === "offer");
  if (!todo.length) return [say(offers.some((f) => f.state === "no") ? "這張照片已經收回，不能上架。" : "已經上架過了。")];
  const me = await meOf(b, p.origin, p.line);
  if (!me?.card) return [say(BUSY_TAP)];
  if (!(await mayPublish(b, me.card, first.unit_id))) return [say(`目前沒有「${await unitName(b, first.unit_id)}」的上架權限。`)];
  return publish(b, { origin: p.origin, line: p.line, member: me.id, offers: todo, greet: editorPraise(me.hello) });
}

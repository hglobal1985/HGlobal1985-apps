/** 把雲端檔案裡的照片上架到中心：課表換掉那個月的、EDM 加進中心頁；都可以收回。 */
import { centerText } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, parse, row, run, st, write } from "../../kernel/db.ts";
import { randomText } from "../../kernel/http.ts";
import { bump } from "../../kernel/versions.ts";
import { newPhoto } from "../albums/photos.ts";
import { copyRead } from "../albums/texts.ts";
import { centerPath } from "../catalog/cards.ts";
import { type OldSchedule, publishSchedule, takeBackSchedule } from "../centers/schedules.ts";
import { dropImages } from "../media/store.ts";
import { type LineMessage, say } from "./api.ts";
import { publishedCard } from "./cards.ts";
import { textFor, undoDays } from "./me.ts";
import { type Offer, offerTitle, unitName } from "./poster.ts";

/** 收回要用的：課表記得換掉之前是哪一張、這次是什麼時候換的；EDM 記得是中心頁的哪一張照片。 */
export type Pub = ({ kind: "schedule"; at: string } & OldSchedule) | { kind: "poster"; unit: string; photo: string; key: string };

/** 上架一張；回收回要用的資料。 */
export async function publishOne(b: Base, by: string, f: Pick<Offer, "kind" | "unit_id" | "month" | "file_id">): Promise<Pub> {
  const x = await row<{ file_key: string | null }>(b.db, "SELECT file_key FROM locker_files WHERE id = ? AND kind = 'image' AND deleted_at IS NULL", f.file_id);
  if (!x?.file_key) throw new Error("照片已經從雲端檔案刪除");
  const data = await (await b.env.MEDIA.get(x.file_key))?.arrayBuffer();
  if (!data) throw new Error("找不到照片檔案");
  if (f.kind === "schedule") {
    const { unit, ym, was } = await publishSchedule(b, by, f.unit_id, f.month, data);
    return { kind: "schedule", unit, ym, was, at: b.now };
  }
  const p = await newPhoto(b, by, data, { kind: "center", target: f.unit_id, use: "edm" });
  await write(b.db, [...p.stmts, copyRead(b, x.file_key, p.key), bump(b.db, "centers")]);
  b.fresh = true;
  return { kind: "poster", unit: f.unit_id, photo: p.id, key: p.key };
}
/** 收回一張。課表之後又被換過的不動，回 false。 */
export async function takeBack(b: Base, by: string, p: Pub): Promise<boolean> {
  if (p.kind === "schedule") {
    const now = await row<{ at: string }>(b.db, "SELECT at FROM center_schedules WHERE unit_id = ? AND ym = ?", p.unit, p.ym);
    if (now?.at !== p.at) return false;
    await takeBackSchedule(b, p);
    return true;
  }
  const [gone] = await write(b.db, [st(b.db, "DELETE FROM photos WHERE id = ?", p.photo), bump(b.db, "centers")]);
  b.fresh = true;
  if (gone) b.after(dropImages(b, [p.key], "deleted", by), "收回 EDM");
  return true;
}

/** 記一筆可以收回的。 */
export function undoStmt(b: Base, o: { line: string; member: string; kind: "save" | "publish"; label: string; data: unknown }): { id: string; stmt: Stmt } {
  const id = randomText(16);
  return { id, stmt: st(b.db, "INSERT INTO line_undos (id, line_id, member_id, kind, label, data_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", id, o.line, o.member, o.kind, o.label.slice(0, 100), JSON.stringify(o.data), b.now) };
}
/** 收回上架要用的：換掉了什麼、是卡片上的哪幾張。 */
export const pubsIn = (json: string): { pubs: Pub[]; offers: string[] } => ({ pubs: [], offers: [], ...parse<object>(json, {}) });

/** 上架這幾張（同一位、同一個中心），回要給他的訊息：中心頁網址＋可以收回的卡片。 */
export async function publish(b: Base, o: { origin: string; line: string; member: string; offers: Offer[]; greet: string; more?: string[] }): Promise<LineMessage[]> {
  const unit = o.offers[0]!.unit_id;
  const [name, days, share, cat] = await Promise.all([unitName(b, unit), undoDays(b), b.settings("share"), b.catalog()]);
  const [pubs, ids, good, bad]: [Pub[], string[], string[], string[]] = [[], [], [], []];
  for (const f of o.offers) {
    // 先搶下這一張：同一顆按鈕連按兩次只上架一次。
    if (!(await run(b.db, "UPDATE line_offers SET state = 'work' WHERE id = ? AND state = 'offer'", f.id))) continue;
    try {
      pubs.push(await publishOne(b, o.member, f));
      ids.push(f.id);
      good.push(offerTitle(f, name));
    } catch (e) {
      await run(b.db, "UPDATE line_offers SET state = 'offer' WHERE id = ?", f.id);
      bad.push(`⚠️ ${offerTitle(f, name)}沒有上架：${e instanceof Error ? e.message : "發生錯誤"}`);
    }
  }
  if (!pubs.length) return [say(bad.join("\n") || "已經上架過了。")];
  const undo = undoStmt(b, { line: o.line, member: o.member, kind: "publish", label: good.length === 1 ? good[0]! : `${good.length} 張課表／EDM`, data: { pubs, offers: ids } });
  await write(b.db, [undo.stmt, st(b.db, "UPDATE line_offers SET state = 'done' WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(ids))]);
  const title = await textFor(b, "edPubTitle", { 中心: name });
  return [say(centerText(share, `${o.origin}${centerPath(cat, unit)}`, name)), publishedCard({ undo: undo.id, days, greet: o.greet, title, lines: [...good.map((t) => `✅ ${t}`), ...bad, ...(o.more ?? [])] })];
}

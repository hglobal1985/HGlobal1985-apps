/**
 * 把某一份備份放回去。順序：先把現在的樣子存一份 → 一份檔案一份檔案放回去 → 那之後的合併、拆回、刪除、停用、強制登出照樣再做一次。
 * 那之後才來的新會員、新登入的手機都不會動；登出過的手機不會又變成登入。
 * 怎麼開始看 README「備份與還原」：沒有按鈕、也沒有網址可以叫，要有 Cloudflare 帳號權限的人才開得了頭。
 */
import { type BackupTable, BEFORE, type RestoreMode } from "../../../../packages/shared/src/backup.ts";
import { type Cell, putRows, type Shape, shapeOf } from "../../../../packages/shared/src/backup-io.ts";
import type { Ctx } from "../env.ts";
import { batch, both, note, row, rows, st } from "../lib/db.ts";
import { goneWork } from "../members/state.ts";
import type { DbName } from "../tables.ts";
import { backedUp, isEmpty, makeBackup } from "./make.ts";
import { replay } from "./replay.ts";
import { mergesOf, namesIn, type Out, without } from "./scrub.ts";
import { backList, dbOf, goneList, type Left, type Manifest, readFile, readManifest, STOP } from "./store.ts";

/** 只放一部分時怎麼分。人的資料一定整組放：名字、代碼、上手、夫妻互相對得起來，只放其中一張會兜不起來。 */
export type RestorePart = "all" | "people" | "org" | "settings";
const ORG = ["units", "unit_names", "ranks", "badge_sets", "badges"];
const SETTINGS = ["fields", "name_merges", "terms", "social_platforms", "apps", "features", "feature_apps", "settings", "admin_keys", "service_keys", "oauth_clients"];
export const partOf = (t: string): Exclude<RestorePart, "all"> => (ORG.includes(t) ? "org" : SETTINGS.includes(t) ? "settings" : "people");
/**
 * 不可以照備份整個換回去的表：
 * add＝只補不見的（紀錄、事件、停用、合併…現在的才對）；login＝登出過的不可以又變成登入；empty＝資料庫是空的才放（沒做完的待辦再做一次會弄亂）。
 */
const CAREFUL: Record<string, "add" | "login" | "empty"> = {
  ...Object.fromEntries(["signed_out", "suspensions", "deletions", "merges", "merge_rows", "events", "notices", "access_log", "consents", "changes", "claims", "invite_uses", "login_marks", "held_rows"].map((t) => [t, "add" as const])),
  logins: "login", oauth_tokens: "login", outbox: "empty",
};

/** 要怎麼做（開頭的人寫的）和做到哪裡。since＝資料已經用別的方法（D1 Time Travel）倒回到什麼時候，要補回那之後的。 */
export type RestoreState = { mode: RestoreMode; part: RestorePart; since?: string; saved?: boolean; empty?: boolean; at?: number; file?: number; added?: number; changed?: number; left?: number };
type Row = { id: string; backup_id: string; by_id: string; state_json: string };

/** 回 true＝做完了；false＝時間到了，下一輪接著做。 */
export async function restoreBackup(c: Ctx, r: Row, left: Left): Promise<boolean> {
  const s = { mode: "missing", part: "all", ...(JSON.parse(r.state_json) as Partial<RestoreState>) } as RestoreState;
  const m = await readManifest(c, r.backup_id);
  if (!m) throw new Error(`找不到 ${r.backup_id} 這一份備份`);
  const since = s.since ?? m.at;
  const save = (say: string) => batch(c.vault, [st("UPDATE restores SET state_json = ?, n = ?, note = ? WHERE id = ?", JSON.stringify(s), (s.added ?? 0) + (s.changed ?? 0), say, r.id)]);
  s.empty ??= await isEmpty(c);
  // 拆回過的帳號，備份裡還是合在一起的：只補不見的，會把他的資料補到別人身上
  if (s.mode === "missing" && !s.since && s.part !== "org" && s.part !== "settings" && !s.empty && (await row(c.vault, "SELECT 1 FROM merges WHERE at <= ?1 AND undone_at > ?1", since))) throw new Error("那之後拆回過合併的帳號，不能只補不見的：請改用整份換回（all），或選拆回以後的那一份");
  if (!s.saved && !s.empty) {
    if (!(await makeBackup(c, BEFORE + r.id, left))) {
      await save("先把現在的樣子存一份");
      return false;
    }
    // 資料庫已經倒回去：刪除以後又回來的人，先把倒回來的舊資料清乾淨，再放他現在的（備份裡那一份）
    if (s.since) await clearOld(c, [...(await backList(c))].filter(([, x]) => x.at > since && x.at <= m.at).map(([id]) => id));
    s.saved = true;
    await save("現在的樣子存好了");
  }
  const mine = new Set(backedUp().filter((x) => s.part === "all" || partOf(x.t) === s.part).map((x) => `${x.db}.${x.t}`));
  const tables = m.tables.filter((t) => mine.has(`${t.db}.${t.t}`));
  const late = [...(await backList(c))].filter(([, x]) => x.at > m.at);
  const back = late.map(([id]) => id);
  const skip = back.length && !s.empty && !s.since ? await oldLives(c, m, back) : null;
  for (s.at ??= 0; s.at < tables.length; s.at++, s.file = 0) {
    const t = tables[s.at]!;
    const shape = await shapeOf(dbOf(c, t.db), t.t);
    for (s.file ??= 0; shape && s.file < t.files.length; s.file++) {
      if (left() < STOP) {
        await save(`放回去 ${Math.round((s.at / tables.length) * 100)}%`);
        return false;
      }
      const { cols, rows: data } = await readFile(c, r.backup_id, t.files[s.file]!.f);
      const did = await putTable(c, t, shape, cols, (skip && without(t, cols, data, skip)?.rows) ?? data, s, since);
      s.added = (s.added ?? 0) + did.added;
      s.changed = (s.changed ?? 0) + did.changed;
      s.left = (s.left ?? 0) + did.left;
    }
  }
  await save("放好了，把那之後的合併、刪除、停用、登出再做一次");
  const more = s.part === "all" || s.part === "people" ? await replay(c, since, { back: s.mode === "all" || !!s.since, empty: !!s.empty, late: skip ? [] : late.filter(([, x]) => !x.all).map(([id]) => id) }) : [];
  const did = [s.added ? `補回 ${s.added} 筆` : "", s.changed ? `換回 ${s.changed} 筆` : ""].filter(Boolean).join("、") || "都還在，沒有東西要放";
  const say = [did, s.left ? `${s.left} 筆放不回去` : "", ...more].filter(Boolean).join("；");
  await batch(c.roster, [note(c, "restore", null, r.by_id || null, null, { backup: r.backup_id, mode: s.mode, part: s.part })]);
  await batch(c.vault, [st("UPDATE restores SET done_at = ?, ok = 1, n = ?, note = ?, state_json = ?, busy = NULL WHERE id = ?", c.at, (s.added ?? 0) + (s.changed ?? 0), say, JSON.stringify(s), r.id)]);
  return true;
}
/** 那一份備份以後，刪除過又回來的人：現在的資料不動，備份裡他以前的（和那時候併進來的）一筆都不放。 */
async function oldLives(c: Ctx, m: Manifest, back: string[]): Promise<Out> {
  const erased = new Set(await goneList(c));
  const joined = (await rows<{ id: string }>(c.vault, "SELECT dropped AS id FROM merges WHERE kept IN (SELECT value FROM json_each(?))", JSON.stringify(back))).filter((x) => erased.has(x.id));
  const gone = new Set([...back, ...joined.map((x) => x.id)]);
  return { gone, shells: new Map(), merges: await mergesOf(c, [...gone]), names: await namesIn(c, m.id, m.tables.find((t) => t.t === "persons")!, gone) };
}
const clearOld = async (c: Ctx, ids: string[]): Promise<unknown> => {
  if (!ids.length) return null;
  const list = JSON.stringify(ids);
  return both(c, "gone", goneWork("vault", ids), [...goneWork("roster", ids), st("DELETE FROM persons WHERE id IN (SELECT value FROM json_each(?1)) OR merged_into IN (SELECT value FROM json_each(?1))", list)]);
};
type Did = { added: number; changed: number; left: number };
async function putTable(c: Ctx, t: BackupTable, shape: Shape, cols: string[], rows: Cell[][], s: RestoreState, since: string): Promise<Did> {
  const db = dbOf(c, t.db as DbName);
  const how = CAREFUL[t.t];
  if (s.empty) return putRows(db, t.t, shape, cols, rows, "missing");
  if (how === "empty") return { added: 0, changed: 0, left: 0 };
  // 紀錄平常是現在的比較新；資料庫已經倒回去的時候，反過來是備份的（before-…）比較新
  if (how !== "login") return putRows(db, t.t, shape, cols, rows, how === "add" ? (s.since ? "all" : "missing") : s.mode);
  // 登入以現在的為準：只補那之後才有的（從 before-… 放回來時），還有「已經登出」
  const at = (name: string) => cols.indexOf(name);
  const [pk, born, ended] = [shape.pk[0]!, at("created_at"), at("ended_at")];
  const did = await putRows(db, t.t, shape, cols, rows.filter((r) => String(r[born]) > since), "missing");
  const out = JSON.stringify(rows.filter((r) => r[ended]).map((r) => [r[at(pk)], r[ended]]));
  const u = await db.prepare(`UPDATE ${t.t} SET ended_at = j.at FROM (SELECT json_extract(value, '$[0]') AS id, json_extract(value, '$[1]') AS at FROM json_each(?)) AS j WHERE ${t.t}.${pk} = j.id AND ${t.t}.ended_at IS NULL`).bind(out).run();
  return { ...did, changed: u.meta.changes };
}

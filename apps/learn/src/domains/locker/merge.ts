/** 合併帳號、刪除帳號以後要收尾的（一般的欄位照 tables.ts 登記的，地基會先改好）。 */
import type { Base } from "../../kernel/base.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { fixCodes } from "./codes.ts";
import { erase } from "./clean.ts";
import { type LockerRule, cleanRule, isChatFolder } from "../../shared.ts";
import { parse } from "../../kernel/db.ts";
import { ownerOf } from "./quota.ts";
import { orDown } from "./page.ts";

/** 「自訂」指定的會員裡有舊帳號的，換成新的。 */
async function renameInRules(b: Base, from: string, to: string): Promise<void> {
  for (const table of ["locker_files", "locker_folders"] as const) {
    const list = await rows<{ id: string; rule_json: string }>(b.db, `SELECT id, rule_json FROM ${table} WHERE rule_json IS NOT NULL AND instr(rule_json, ?) > 0`, from);
    const next = list.map((x) => {
      const rule: LockerRule = cleanRule(parse(x.rule_json, null));
      return [x.id, JSON.stringify({ ...rule, people: [...new Set((rule.people ?? []).map((p) => (p === from ? to : p)))] })];
    });
    if (next.length) await write(b.db, [st(b.db, `UPDATE ${table} SET rule_json = json_extract(j.value, '$[1]') FROM json_each(?) j WHERE ${table}.id = json_extract(j.value, '$[0]')`, JSON.stringify(next))]);
  }
}
/** 兩個「聊天檔案」留一個；同一層同名的資料夾，後搬來的加上「（2）」。 */
async function tidyFolders(b: Base, owner: string): Promise<void> {
  const all = await rows<{ id: string; parent_id: string; name: string }>(b.db, "SELECT id, parent_id, name FROM locker_folders WHERE owner_id = ? ORDER BY created_at, id", owner);
  const [keep, ...extra] = all.filter((f) => isChatFolder(f.id));
  if (keep && extra.length) {
    const ids = JSON.stringify(extra.map((f) => f.id));
    await write(b.db, [
      st(b.db, "UPDATE locker_files SET folder_id = ? WHERE owner_id = ? AND folder_id IN (SELECT value FROM json_each(?))", keep.id, owner, ids),
      st(b.db, "UPDATE locker_folders SET parent_id = ? WHERE owner_id = ? AND parent_id IN (SELECT value FROM json_each(?))", keep.id, owner, ids),
      st(b.db, "DELETE FROM locker_folders WHERE id IN (SELECT value FROM json_each(?))", ids),
    ]);
  }
  const had = new Set<string>();
  const fix: [string, string][] = [];
  for (const f of all.filter((x) => !extra.includes(x))) {
    let name = f.name;
    for (let n = 2; had.has(`${f.parent_id}/${name.toLowerCase()}`); n++) name = `${f.name.slice(0, 26)}（${n}）`;
    had.add(`${f.parent_id}/${name.toLowerCase()}`);
    if (name !== f.name) fix.push([f.id, name]);
  }
  if (fix.length) await write(b.db, [st(b.db, "UPDATE locker_folders SET name = json_extract(j.value, '$[1]'), slug = NULL FROM json_each(?) j WHERE locker_folders.id = json_extract(j.value, '$[0]')", JSON.stringify(fix))]);
}
export async function merged(b: Base, from: string, to: string): Promise<void> {
  await renameInRules(b, from, to);
  await tidyFolders(b, to);
  await fixCodes(b, to);
  // 合併進來的東西，主人現在是創辦人的話，一律「寰宇白金以上」。
  if ((await ownerOf(b, to).catch(orDown))?.card.founder) await write(b.db, [st(b.db, "UPDATE locker_files SET level = 'platinum', rule_json = NULL WHERE owner_id = ? AND level <> 'platinum'", to)]);
}
/** 刪除帳號：他的檔案全部真的刪掉（沒有別人在用的內容會進檔案的回收桶）。 */
export async function gone(b: Base, id: string): Promise<void> {
  for (;;) {
    const list = await rows<{ id: string; file_key: string | null; thumb_key: string | null }>(b.db, "SELECT id, file_key, thumb_key FROM locker_files WHERE owner_id = ? LIMIT 300", id);
    await erase(b, list, id);
    if (list.length < 300) break;
  }
  await write(b.db, [st(b.db, "DELETE FROM locker_folders WHERE owner_id = ?", id), st(b.db, "DELETE FROM locker_codes WHERE owner_id = ?", id)]);
}

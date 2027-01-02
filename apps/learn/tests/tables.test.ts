/** 每一張資料表都要登記；會員編號、檔案鑰匙的欄位一欄都不能漏（漏了：合併帳號會少東西、清檔案會誤刪）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { openD1 } from "../../../packages/devkit/src/index.ts";
import { domains } from "../src/domains/index.ts";
import { App } from "../src/kernel/app.ts";
import type { DbName } from "../src/kernel/tables.ts";
import { FOLDERS } from "./world.ts";

const app = new App({ domains, deps: () => null as never, page: async () => new Response() });
const columns = Object.fromEntries(
  (Object.keys(FOLDERS) as DbName[]).map((name) => {
    const db = openD1({ folders: [FOLDERS[name]] }).raw;
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name).filter((t) => !/^(sqlite_|d1_migrations$)/.test(t));
    return [name, new Map(tables.map((t) => [t, (db.prepare(`SELECT name FROM pragma_table_info('${t}')`).all() as { name: string }[]).map((c) => c.name)]))];
  }),
) as Record<DbName, Map<string, string[]>>;
/** 每個資料庫都有一張的共用表。 */
const SHARED = ["merge_rows"];

test("資料庫裡的每一張表都有人登記，登記的也真的存在", () => {
  for (const [name, tables] of Object.entries(columns)) for (const t of tables.keys()) assert.ok(SHARED.includes(t) || (app.tables[t] && (app.tables[t].db ?? "db") === name), `「${t}」（${name}）沒有登記在 tables.ts`);
  for (const [t, r] of Object.entries(app.tables)) assert.ok(columns[r.db ?? "db"].has(t), `登記了「${t}」，但建表檔裡沒有`);
});
test("登記的欄位真的存在", () => {
  for (const [t, r] of Object.entries(app.tables)) for (const c of [...[r.members, r.units, r.both, r.apart].flatMap((x) => Object.keys(x ?? {})), ...(r.files ?? [])]) assert.ok(columns[r.db ?? "db"].get(t)!.includes(c), `「${t}」沒有「${c}」這一欄`);
});
/** 看起來是會員編號的欄位名稱；看起來像、其實不是的寫在 NOT_PEOPLE。 */
const PERSON = /(^|_)(member_id|by_id|by|sub|owner_id|user_id|sender_id|asker_id|creator_id|author_id|uploader_id|reviewer_id|reviewed_by|hidden_by|pinned_by|edited_by|created_by|updated_by|assigned_by|removed_by|deleted_by|from_id|to_id|peer_id|friend_id|upline_id|spouse_id|who)$/;
const NOT_PEOPLE: Record<string, string> = {
  "chat_line_log.line_user_id": "LINE 給的編號，不是會員編號",
  "courses.download_who": "附件給誰下載的規則（白金以上…），不是某一個人",
  "courses.look_who": "附件給誰在站內預覽的規則，不是某一個人",
  "attachments.look_who": "這一份附件給誰預覽的規則，不是某一個人",
  "attachments.save_who": "這一份附件給誰下載的規則，不是某一個人",
  "locker_files.save_who": "這個檔案給誰下載的規則，不是某一個人",
  "lessons.save_who": "放在附件的影片給誰下載的規則，不是某一個人",
  "lists.sub": "清單的副標題",
  "reel_days.who": "哪一種身分的加總，不是某一個人",
  "reel_hours.who": "哪一種身分的加總，不是某一個人",
};
test("像會員編號的欄位都有登記", () => {
  const miss = Object.entries(columns).flatMap(([, tables]) => [...tables].filter(([t]) => !SHARED.includes(t)).flatMap(([t, cols]) => cols.filter((c) => PERSON.test(c) && !app.tables[t]?.members?.[c] && !NOT_PEOPLE[`${t}.${c}`]).map((c) => `${t}.${c}`)));
  assert.deepEqual(miss, [], "這些欄位像是會員編號，請在 members 登記；真的不是，就寫進這支測試的 NOT_PEOPLE 並說明原因");
});
const NOT_FILES: Record<string, string> = { "notices.group_key": "同一件事的代號", "merge_rows.merge_key": "合併的編號" };
test("檔案鑰匙的欄位（_key 結尾）都有登記", () => {
  const miss = Object.entries(columns).flatMap(([, tables]) => [...tables].flatMap(([t, cols]) => cols.filter((c) => /_key$/.test(c) && !app.tables[t]?.files?.includes(c) && !NOT_FILES[`${t}.${c}`]).map((c) => `${t}.${c}`)));
  assert.deepEqual(miss, [], "這些欄位像是 R2 檔案鑰匙，請在 files 登記；真的不是，就寫進這支測試的 NOT_FILES");
});
test("中心編號的欄位（unit_id 結尾）都有登記：會員中心把兩個中心合在一起時，這裡要跟著換", () => {
  const miss = Object.entries(columns).flatMap(([, tables]) => [...tables].flatMap(([t, cols]) => cols.filter((c) => /(^|_)unit_id$/.test(c) && !(c in (app.tables[t]?.units ?? {}))).map((c) => `${t}.${c}`)));
  assert.deepEqual(miss, [], "這些欄位像是中心編號，請在 units 登記");
});

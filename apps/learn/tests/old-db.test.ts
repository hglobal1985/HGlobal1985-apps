/** 會員刪除帳號時，封存的舊資料庫和舊檔案桶也一起清（別人的、教材的不可以動）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeR2, openD1 } from "../../../packages/devkit/src/index.ts";
import { goneFromOld, OLD_CHAT, OLD_LEARN } from "../src/domains/ops/old-db.ts";
import { world } from "./world.ts";

/** 照清單建出舊資料庫：每一張表都放一筆他的、一筆別人的。 */
function old(lists: Record<string, string>, more: Record<string, string[]> = {}) {
  const db = openD1();
  const cols = new Map<string, Set<string>>(Object.entries(more).map(([t, c]) => [t, new Set(c)]));
  for (const [col, list] of Object.entries(lists)) for (const t of list.split(" ")) cols.set(t, (cols.get(t) ?? new Set()).add(col));
  for (const [t, set] of cols) {
    db.raw.exec(`CREATE TABLE ${t} (${[...set].map((c) => `${c} TEXT`).join(", ")})`);
    for (const who of ["me", "you"]) db.raw.prepare(`INSERT INTO ${t} (${[...set].join(", ")}) VALUES (${[...set].map(() => "?").join(", ")})`).run(...[...set].map(() => who));
  }
  return { db, tables: [...cols.keys()] };
}
test("他的資料全部清掉、別人的留著；別人也在用的檔案不可以刪", async () => {
  const learn = old(OLD_LEARN, {
    recipes: ["author_sub", "author_name"], audit_log: ["target_id", "detail"], lesson_attachments: ["r2_key"],
    locker_items: ["owner_sub", "created_by", "created_name", "r2_key", "thumb_key"], feedback_reports: ["member_sub", "shot_key", "audio_key"],
  });
  const chat = old(OLD_CHAT);
  const raw = learn.db.raw;
  raw.exec("DELETE FROM locker_items; DELETE FROM feedback_reports; DELETE FROM lesson_attachments");
  raw.exec("INSERT INTO locker_items (owner_sub, created_by, created_name, r2_key, thumb_key) VALUES ('me','me','我','mine','mine-t'), ('me','me','我','both',NULL), ('me','me','我','lesson',NULL), ('you','me','我','both',NULL)");
  raw.exec("INSERT INTO feedback_reports (member_sub, shot_key, audio_key) VALUES ('me','shot','')");
  raw.exec("INSERT INTO lesson_attachments (r2_key) VALUES ('lesson')");
  const media = fakeR2();
  for (const k of ["mine", "mine-t", "both", "lesson", "shot"]) await media.put(k, "x");
  const w = await world();
  await goneFromOld({ env: { ...w.env, OLD_DB: learn.db, OLD_CHAT: chat.db, OLD_MEDIA: media } } as never, "me");
  assert.deepEqual((await media.list()).objects.map((o) => o.key).sort(), ["both", "lesson"]);
  for (const [{ db }, lists] of [[learn, OLD_LEARN], [chat, OLD_CHAT]] as const)
    for (const [col, list] of Object.entries(lists))
      for (const t of list.split(" ")) assert.equal((db.raw.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${col} = 'me'`).get() as { n: number }).n, 0, `${t} 還有他的資料`);
  assert.deepEqual({ ...(raw.prepare("SELECT created_name AS n FROM locker_items WHERE owner_sub = 'you'").get() as object) }, { n: "" }, "放在別人那裡的檔案留著，名字拿掉");
  assert.equal((raw.prepare("SELECT author_name AS n FROM recipes WHERE author_sub = 'me'").get() as { n: string }).n, "");
  assert.equal((raw.prepare("SELECT COUNT(*) AS n FROM orders").get() as { n: number }).n, 1);
});
test("沒有綁舊資料庫（本機、演練）什麼都不做", async () => {
  const w = await world();
  await goneFromOld({ env: w.env } as never, "me");
});

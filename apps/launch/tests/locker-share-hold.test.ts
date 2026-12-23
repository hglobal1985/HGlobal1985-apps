import assert from "node:assert/strict";
import { test } from "node:test";
import { ensureShareNos, heldMessageId, holdShareCode, itemIdByShareKey } from "../src/core/locker-share-no.ts";
import { handleApi } from "../src/api.ts";
import { setCentralFetch } from "../src/central.ts";
import type { Env } from "../src/d1.ts";
import { batchReplyText, waitLink } from "../src/line.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("LINE 大檔案：還沒存好就先保留網址編號，存好後同一個網址打開檔案（杜杜龍 2026-12-23）", async () => {
  const db = createTestDb({ firstLesson: false });
  const code = await holdShareCode(db, "m1", "646188365607076674");
  assert.match(code!, /^\d{4}-[23456789fhkmrtwxy]{3}$/);
  assert.equal(await holdShareCode(db, "m1", "646188365607076674"), code, "同一則訊息拿到同一個");
  assert.equal(await itemIdByShareKey(db, "m1", code!), null);
  assert.equal(await heldMessageId(db, "m1", code!.toUpperCase()), "646188365607076674");
  assert.equal(await heldMessageId(db, "m2", code!), null, "別人的不認");
  const add = (id: string, ref: string) => db.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, source, src_ref) VALUES (?, 'm1', '', 'file', ?, 'line', ?)").bind(id, id, ref).run();
  await add("big", "646188365607076674");
  await add("other", "1");
  assert.equal(await itemIdByShareKey(db, "m1", code!), "big", "還沒配號也打得開");
  await ensureShareNos(db, "m1");
  const { results } = await db.prepare("SELECT id, share_code AS c FROM locker_items ORDER BY id").all<{ id: string; c: string }>();
  assert.equal(results[0]!.c, code);
  assert.ok(results[1]!.c && results[1]!.c !== code);
  assert.equal(await itemIdByShareKey(db, "m1", code!), "big");
});

test("LINE 大檔案的回覆直接給會員編號網址；還在存＝等待畫面，存好＝檔案，刪掉＝找不到", async () => {
  const db = createTestDb({ firstLesson: false });
  const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
  setCentralFetch((async (u: string) => {
    if (String(u).endsWith("/members/lookup")) return json({ members: [{ member_id: "hold-1", fields: { public_code: "TW7654321" } }] });
    if (String(u).endsWith("/members/resolve-code")) return json({ member_id: "hold-1" });
    return json({ token: "t", access_token: "t", expires_in: 600 });
  }) as unknown as typeof fetch);
  const env = { DB: db, CENTRAL_SERVICE_SECRET: "s" } as unknown as Env;
  await db.prepare("INSERT INTO line_inbox (message_id, line_user_id, kind, file_name, file_size) VALUES ('998877', 'U1', 'file', '大簡報.pptx', 45949548)").run();
  const row = { kind: "file", status: "pending", error: "", file_name: "大簡報.pptx", text: "", message_id: "998877" };
  const link = await waitLink(env, db, "https://learn.test", "hold-1", row);
  assert.match(link, /^https:\/\/learn\.test\/TW7654321\/\d{4}-\w{3}$/);
  assert.ok(batchReplyText([row], "你的Line雲端頻道", "https://learn.test/x", false, link).endsWith(`\n${link}`));
  const no = link.split("/").pop()!;
  const get = async (path: string) => {
    const r = await handleApi(new Request(`https://learn.test/api/v2${path}`), env);
    return { status: r.status, data: (await r.json()) as { id?: string; wait?: string; status?: string } };
  };
  const byNo = () => get(`/locker/by-no?code=TW7654321&no=${no}`);
  assert.deepEqual((await byNo()).data, { id: "", wait: "998877" });
  assert.equal((await get("/locker/line-wait/998877")).data.status, "saving");
  await db.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, source, src_ref) VALUES ('f9', 'hold-1', '', 'file', '大簡報', 'line', '998877')").run();
  await db.prepare("UPDATE line_inbox SET status = 'done' WHERE message_id = '998877'").run();
  assert.equal((await byNo()).data.id, "f9");
  await db.prepare("DELETE FROM locker_items WHERE id = 'f9'").run();
  assert.equal((await get("/locker/line-wait/998877")).data.status, "missing");
  assert.equal(await waitLink(env, db, "https://learn.test", null, row), "https://learn.test/f/L998877", "查不到會員編號用舊網址");
});

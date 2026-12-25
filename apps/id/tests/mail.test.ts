/** 寄信用的信箱查詢：自己填的優先、沒有的不列、前台轉不過來、留下誰被查過（不寫信箱）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { rowsOf, world } from "./world.ts";

test("mail/find：自己填的優先，再來是登入信箱；停用的、沒有的不列", async () => {
  const w = await world();
  w.logins([{ member: "partner", provider: "line", email: "line@example.com" }, { member: "super", provider: "google", email: "super@example.com" }, { member: "newbie", provider: "google", email: "off@example.com" }]);
  w.vault.raw.exec("INSERT INTO private_values (member_id, key, value, updated_at) VALUES ('partner', 'contact_email', 'me@example.com', '2026-01-01')");
  w.roster.raw.exec("UPDATE persons SET state = 'off' WHERE id = 'newbie'");
  const r = await w.call<{ emails: Record<string, string> }>("mail/find", { members: ["partner", "super", "newbie", "consumer", "沒有這個人"] });
  assert.deepEqual(r.data.emails, { partner: "me@example.com", super: "super@example.com" });
  const log = rowsOf<{ member_id: string; app: string; what: string; why: string }>(w.vault, "SELECT * FROM access_log ORDER BY member_id");
  assert.deepEqual(log.map((x) => [x.member_id, x.app, x.what]), [["partner", "learn", "email"], ["super", "learn", "email"]]);
  assert.ok(!JSON.stringify(log).includes("@"), "紀錄裡不可以有信箱");
  assert.deepEqual((await w.call("mail/find", {})).data, { emails: {} });
});

test("line/find：用 LINE 登入的才有編號；停用的不列，紀錄裡不寫編號", async () => {
  const w = await world();
  w.logins([{ member: "partner", provider: "line", email: "line@example.com" }, { member: "super", provider: "google", email: "super@example.com" }, { member: "newbie", provider: "line", email: "n@example.com" }]);
  w.roster.raw.exec("UPDATE persons SET state = 'off' WHERE id = 'newbie'");
  const subject = rowsOf<{ subject: string }>(w.vault, "SELECT subject FROM identities WHERE member_id = 'partner'")[0]!.subject;
  assert.deepEqual((await w.call("line/find", { members: ["partner", "super", "newbie"] })).data, { ids: { partner: [subject] } });
  const log = rowsOf<{ member_id: string; what: string }>(w.vault, "SELECT * FROM access_log");
  assert.deepEqual(log.map((x) => [x.member_id, x.what]), [["partner", "line"]]);
  assert.ok(!JSON.stringify(log).includes(subject));
});

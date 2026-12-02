import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/env.ts";
import { injectOg, ogDescription } from "../src/og.ts";
import { createTestDb, memR2 } from "./sqlite-d1.ts";

test("繳交流程：先通知組長，組長確認後才通知老師；沒有組長就直接通知老師；預覽卡說明格式；主辦單位", async () => {
  const env: Env = { DB: createTestDb(), FILES: memR2(), DEV_LOGIN: "on" };
  const call = async <T = unknown>(who: string, method: string, path: string, body?: unknown) => {
    const r = await handleApi(new Request("https://x/api" + path, { method, headers: { authorization: `Bearer dev:${who}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env);
    return { status: r.status, data: (await r.json().catch(() => null)) as T };
  };
  const notices = async (who: string) => (await call<{ title: string }[]>(who, "GET", "/notices")).data.map((n) => n.title);
  const id = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "美力之星第二屆", startsOn: "2027-02-01", endsOn: "2027-07-31" })).data.id;
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { status: "open", host: "測試中心" })).status, 200);
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { host: "不存在的中心" })).status, 200, "測試登入不驗證清單（正式環境才會對中央清單驗證）");
  await call("admin1", "PATCH", `/activities/${id}`, { host: "測試中心" });
  const gid = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/groups`, {})).data.id;
  for (const s of ["amy", "bob", "cat"]) {
    await call(s, "POST", "/join/1");
    await call("admin1", "POST", `/activities/${id}/people/${s}`, { action: "approve" });
  }
  await call("admin1", "POST", `/activities/${id}/people/amy`, { action: "group", groupId: gid });
  await call("admin1", "POST", `/activities/${id}/people/bob`, { action: "group", groupId: gid });
  await call("admin1", "POST", `/activities/${id}/people/amy`, { action: "leader" });
  const lid = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/lessons`, { title: "第一堂" })).data.id;
  await call("admin1", "POST", `/lessons/${lid}/items`, { name: "作業一", mode: "pass", points: 5, kinds: ["text"] });
  const iid = (await call<{ lessons: { items: { id: string }[] }[] }>("admin1", "GET", `/activities/${id}`)).data.lessons[0]!.items[0]!.id;
  const submit = async (who: string) => {
    await call(who, "POST", `/items/${iid}/entries`, { kind: "text", body: "心得" });
    const r = await call<{ error?: { message: string } }>(who, "POST", `/items/${iid}/submit`, {});
    assert.equal(r.status, 200, JSON.stringify(r.data));
  };
  // bob（有組長）送出：組長 amy 收到通知、老師還沒有
  await submit("bob");
  assert.ok((await notices("amy")).includes("組員送出作業"));
  assert.ok(!(await notices("admin1")).includes("有作業待評分"), "組長確認前不通知老師");
  // 組長確認 OK 後才通知老師
  const sid = (await call<{ roster: { memberId: string; submissionId: string }[] }>("amy", "GET", `/items/${iid}`)).data.roster.find((r) => r.memberId === "bob")!.submissionId;
  assert.equal((await call("amy", "POST", `/submissions/${sid}/leader-ok`, {})).status, 200);
  assert.ok((await notices("admin1")).includes("組長已確認，請評分"));
  // cat 沒分組：送出就直接通知老師
  await submit("cat");
  assert.ok((await notices("admin1")).includes("有作業待評分"));
  // 週期顯示單位：沒自己取名的每一堂統一改名（第一堂→第一週），自己取名的不動
  const l2 = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/lessons`, {})).data.id;
  const l3 = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/lessons`, { title: "肌膚諮詢特訓" })).data.id;
  const titles = async () => (await call<{ lessons: { id: string; title: string }[] }>("admin1", "GET", `/activities/${id}`)).data.lessons.map((l) => l.title);
  assert.deepEqual(await titles(), ["第一堂", "第二堂", "肌膚諮詢特訓"]);
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { periodUnit: "年" })).status, 400);
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { periodUnit: "週" })).status, 200);
  assert.deepEqual(await titles(), ["第一週", "第二週", "肌膚諮詢特訓"]);
  void l2; void l3;
  // 預覽卡說明：課程名稱 | 日期 | 主辦單位
  assert.equal(await ogDescription(env, "/join/1/1"), "美力之星第二屆 | 2027/2/1~2027/7/31 | 測試中心");
  assert.equal(await ogDescription(env, "/join/1"), "美力之星第二屆 | 2027/2/1~2027/7/31 | 測試中心");
  assert.equal(await ogDescription(env, "/join/9"), null);
  const html = injectOg("<html><head><title>舊</title></head></html>", "https://h", "https://h/join/1", "A | B");
  assert.ok(html.includes("<title>寰宇行動大學回家作業</title>") && html.includes('og:description" content="A | B"') && html.includes("https://h/icon-512.png"));
});

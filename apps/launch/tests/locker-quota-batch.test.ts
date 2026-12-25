import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { setCentralFetch } from "../src/central.ts";
import { clearFounderMemo } from "../src/core/founder.ts";
import { clearQuotaMemo, quotaFor, quotasFor } from "../src/core/locker-quota.ts";
import { addLockerFile, uploadRoom } from "../src/core/locker.ts";
import { setTranscript, transcribeQuota } from "../src/core/locker-transcribe.ts";
import type { Env } from "../src/d1.ts";
import { quotaStatsText } from "../src/line-quota.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-25：後台打開一次「會員空間統計」，以前每位會員要問會員中心 4 次，會拖慢全站查名字和獎銜。
// 現在整批問（每 100 位一次）；會員中心沒回答＝「暫時不知道」，不可以說成獎銜不能用。
const ISS = "https://id.hglobal1985.com";
const ok = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers });

/** 假的會員中心：mode＝正常／斷線／太多次；asked＝被查了幾次、每次幾位。 */
function fakeCentral(known: (id: string) => boolean = () => true) {
  const s = { mode: "ok" as "ok" | "down" | "limit" | "broken" | "no-join", asked: [] as number[] };
  setCentralFetch(async (url, init) => {
    const path = url.replace(ISS, "").split("?")[0];
    if (path === "/v1/service/token") return ok({ access_token: `svc-${Math.random()}`, expires_in: 600 });
    if (path === "/v1/apps/learn/members/lookup") {
      const { member_ids: ids, fields } = JSON.parse(String(init?.body)) as { member_ids: string[]; fields: string[] };
      s.asked.push(ids.length);
      if (s.mode === "broken") return new Response('{"members":[{"member_', { status: 200 });
      if (s.mode === "no-join" && fields.includes("join_date")) return ok({ error: { code: "field_not_allowed" } }, 403);
      if (s.mode === "down") return ok({ error: { code: "internal" } }, 503);
      if (s.mode === "limit") return ok({ error: { code: "rate_limited" } }, 429, { "retry-after": "30" });
      return ok({ members: ids.filter(known).map((id) => ({ member_id: id, rank_label: "白金", fields: { rank: "Platinum", join_date: "2020-01-01" } })) });
    }
    return ok({ error: { code: "not_found" } }, 404);
  });
  return s;
}
const addLockers = async (env: Env, ids: string[]) => {
  for (const [i, id] of ids.entries()) await env.DB.prepare("INSERT INTO lockers (owner_sub, owner_name, slug, center_label, link_token, invite_token) VALUES (?, ?, ?, '', ?, ?)").bind(id, `會員${i}`, `m-${i}`, `l${i}`, `v${i}`).run();
};
const newEnv = (): Env => ({ DB: createTestDb(), DEMO_LOGIN: "on", CENTRAL_SERVICE_SECRET: "s" });
const fresh = () => (clearQuotaMemo(), clearFounderMemo());

test("會員空間統計：150 位會員只問會員中心 2 次（每 100 位一次），再打開一次不用再問", async () => {
  fresh();
  const env = newEnv();
  const ids = Array.from({ length: 150 }, (_, i) => `q_${i}`);
  await addLockers(env, ids);
  await env.DB.prepare("INSERT INTO locker_quota_overrides (member_sub, gb, note) VALUES ('q_3', 77, '特別開放')").run();
  const central = fakeCentral();
  const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const token = (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub: "demo-admin" })).data.token;
  central.asked.length = 0;
  type Rows = { rows: { ownerSub: string; quotaGb?: number; quotaSource?: string; quotaNote?: string }[] };
  const first = await call<Rows>("GET", "/admin/locker/stats", token);
  assert.equal(first.status, 200);
  assert.equal(first.data.rows.length, 150);
  assert.deepEqual(central.asked, [100, 49], "整批問；有特殊指定的那一位不用問");
  const one = first.data.rows.find((r) => r.ownerSub === "q_7")!;
  assert.equal(one.quotaSource, "tier");
  assert.equal(one.quotaGb, (await quotaFor(env, env.DB, "q_7")).gb, "和一位一位算的結果相同");
  assert.deepEqual([first.data.rows.find((r) => r.ownerSub === "q_3")!.quotaGb, first.data.rows.find((r) => r.ownerSub === "q_3")!.quotaSource, first.data.rows.find((r) => r.ownerSub === "q_3")!.quotaNote], [77, "override", "特別開放"]);
  await call<Rows>("GET", "/admin/locker/stats", token);
  assert.equal(central.asked.length, 2, "10 分鐘內再打開直接用記憶體");
});

test("會員中心沒有這位會員：是「獎銜沒有對應一級」，而且不會每次都重問", async () => {
  fresh();
  const env = newEnv();
  const central = fakeCentral((id) => !id.startsWith("gone_"));
  const q = await quotasFor(env, env.DB, ["gone_1", "here_1"]);
  assert.equal(q.get("gone_1")!.source, "none");
  assert.equal(q.get("here_1")!.source, "tier");
  await quotasFor(env, env.DB, ["gone_1", "here_1"]);
  assert.equal(central.asked.length, 1);
});

for (const mode of ["down", "limit"] as const)
  test(`會員中心${mode === "down" ? "斷線" : "說太多次了"}：容量是「暫時不知道」，不會改成一位一位問，也不會說成獎銜不能用`, async () => {
    fresh();
    const env = newEnv();
    const p = mode === "down" ? "d" : "r";
    const ids = Array.from({ length: 60 }, (_, i) => `${p}_${i}`);
    await addLockers(env, ids);
    const central = fakeCentral();
    central.mode = mode;
    const q = await quotasFor(env, env.DB, ids);
    assert.ok([...q.values()].every((x) => x.source === "unknown"));
    assert.ok(central.asked.length <= 3, `只有整批重問，實際 ${central.asked.length} 次`);

    // 存檔、上傳：請他稍後再試（503），不是「你的獎銜…不能存檔」。
    const env2 = { ...env, MEDIA: { put: async () => undefined, get: async () => null, delete: async () => undefined } as unknown as NonNullable<Env["MEDIA"]> };
    const err = (e: unknown) => (e as { status?: number; code?: string }).status === 503 && (e as { code?: string }).code === "identity_busy";
    await assert.rejects(() => uploadRoom(env2, env.DB, `${p}_1`, 10), err);
    await assert.rejects(() => addLockerFile(env2, env.DB, { owner: `${p}_1`, by: `${p}_1`, name: "a.txt", mime: "text/plain", data: new Uint8Array([1]).buffer, album: "" } as unknown as Parameters<typeof addLockerFile>[2]), err);

    // 逐字稿：不知道，不是沒有額度；按下去請他稍後再試。
    const t = await transcribeQuota(env, env.DB, `${p}_1`);
    assert.equal(t.unsure, true);
    await assert.rejects(() => setTranscript(env, env.DB, { id: "it", owner_sub: `${p}_1`, created_by: `${p}_1`, kind: "video", mime: "video/mp4", bytes: 10, r2_key: "k", duration_sec: 60 }, `${p}_1`, true), err);

    // LINE「容量統計」：不亂報不限或不能用。
    const text = await quotaStatsText(env, env.DB, `${p}_1`, "小明");
    assert.match(text, /總容量暫時查不到/);
    assert.doesNotMatch(text, /不限|不能使用/);

    // 會員中心恢復後就正常（中間不記住「不知道」）。
    if (mode === "down") {
      central.mode = "ok";
      assert.equal((await quotaFor(env, env.DB, `${p}_1`)).source, "tier");
    }
  });

test("會員中心的回答讀到一半斷線：是「暫時不知道」，不是「沒有這些會員」", async () => {
  fresh();
  const env = newEnv();
  const central = fakeCentral();
  central.mode = "broken";
  const q = await quotasFor(env, env.DB, ["b_1", "b_2"]);
  assert.deepEqual([...q.values()].map((x) => x.source), ["unknown", "unknown"]);
  central.mode = "ok";
  assert.equal((await quotaFor(env, env.DB, "b_1")).source, "tier", "沒有把「不知道」記起來");
});

test("會員中心沒有開放加入日期：照獎銜給容量、年資當 0，不會一直是「不知道」，也不會每次重問", async () => {
  fresh();
  const env = newEnv();
  const central = fakeCentral();
  central.mode = "no-join";
  const q = await quotaFor(env, env.DB, "n_1");
  assert.deepEqual([q.source, q.gb, q.level], ["tier", 10, 0]);
  const asked = central.asked.length;
  clearQuotaMemo();
  assert.equal((await quotaFor(env, env.DB, "n_1")).source, "tier");
  assert.equal(central.asked.length, asked);
});

test("創辦人與特殊指定：會員中心斷線也不受影響", async () => {
  fresh();
  const env = newEnv();
  await env.DB.prepare("INSERT OR REPLACE INTO ui_settings (key, value) VALUES ('founders', '[\"f_1\"]')").run();
  await env.DB.prepare("INSERT INTO locker_quota_overrides (member_sub, gb, note) VALUES ('o_1', 30, '')").run();
  const central = fakeCentral();
  central.mode = "down";
  const q = await quotasFor(env, env.DB, ["f_1", "o_1"]);
  assert.deepEqual([q.get("f_1")!.source, q.get("f_1")!.gb, q.get("o_1")!.source, q.get("o_1")!.gb], ["override", 0, "override", 30]);
  assert.deepEqual(await quotaFor(env, env.DB, "o_1"), { gb: 30, source: "override" });
  assert.equal(central.asked.length, 0, "這兩種不用問會員中心");
  const text = await quotaStatsText(env, env.DB, "o_1", "");
  assert.match(text, /總容量30GB/, "特殊指定的容量照樣顯示");
  assert.match(text, /🏅 獎銜\n暫時查不到/);
  clearFounderMemo();
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { diversify, type ReelMeta } from "../src/core/reels.ts";
import { setAspectFetch, setMuxAspect } from "../src/core/reels-tune.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-22：直式影片要完整顯示——YouTube 用 shorts 網址的 oEmbed 判斷寬高比，查到存快取。
test("短影音：影片寬高比（YouTube oEmbed、Mux 資產），查到一次就存著", async () => {
  let calls = 0;
  setAspectFetch(async (u) => {
    calls++;
    return new Response(JSON.stringify(/vvvvvvvvvvv/.test(u) ? { width: 113, height: 200 } : { width: 200, height: 113 }), { status: 200 });
  });
  setMuxAspect(async () => 9 / 16);
  const env: Env = { DB: createTestDb() };
  const db = env.DB;
  await db.prepare("INSERT INTO courses (id, title, category, status, zone) VALUES ('ac1', '課', '事業', 'published', 'hglobal')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, title, position, media_type, media_ref) VALUES ('al1', 'ac1', '直', 1, 'youtube', 'vvvvvvvvvvv'), ('al2', 'ac1', '橫', 2, 'youtube', 'hhhhhhhhhhh')").run();
  const feed = async () => ((await (await handleApi(new Request("https://learn.test/api/v2/reels/feed"), env)).json()) as { items: { id: string; ratio: number | null }[] }).items;
  const a = await feed();
  assert.ok((a.find((x) => x.id === "al1")?.ratio ?? 9) < 1, "直式");
  assert.ok((a.find((x) => x.id === "al2")?.ratio ?? 0) > 1, "橫式");
  assert.equal(calls, 2);
  await feed();
  assert.equal(calls, 2, "第二次直接用快取");
  setAspectFetch(async () => new Response("", { status: 404 }));
});

// 杜杜龍 2026-12-22 回報：直式影片用一般影片上傳（不是 Shorts）時 oEmbed 回 16:9，被錯切成方形——有金鑰改用 Data API 的 player 尺寸；舊的 16:9 快取重查一次。
test("短影音：YouTube 寬高比優先用 Data API，舊的 16:9 快取重查一次", async () => {
  const urls: string[] = [];
  setAspectFetch(async (u) => {
    urls.push(u);
    if (u.includes("googleapis.com")) return new Response(JSON.stringify({ items: [{ id: "ppppppppppp", player: { embedWidth: "563", embedHeight: "1000" } }] }), { status: 200 });
    return new Response(JSON.stringify({ width: 200, height: 113 }), { status: 200 });
  });
  const env: Env = { DB: createTestDb(), YOUTUBE_API_KEY: "k" };
  const db = env.DB;
  await db.prepare("INSERT INTO courses (id, title, category, status, zone) VALUES ('pc1', '課', '事業', 'published', 'hglobal')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, title, position, media_type, media_ref) VALUES ('pl1', 'pc1', '直', 1, 'youtube', 'ppppppppppp')").run();
  await db.prepare("INSERT INTO media_aspects (ref, ratio) VALUES ('ppppppppppp', ?)").bind(16 / 9).run();
  const feed = async () => ((await (await handleApi(new Request("https://learn.test/api/v2/reels/feed"), env)).json()) as { items: { id: string; ratio: number | null }[] }).items;
  const a = await feed();
  assert.ok((a.find((x) => x.id === "pl1")?.ratio ?? 9) < 1, "直式（Data API）");
  assert.equal(urls.filter((u) => u.includes("googleapis.com")).length, 1);
  await feed();
  assert.equal(urls.length, 1, "重查過一次就不再查");
  setAspectFetch(async () => new Response("", { status: 404 }));
});

// 杜杜龍 2026-12-22：後台「短影音播放頻率」——專區→系列→課程→區塊各自的倍數，相乘；0＝不出現。
test("短影音播放頻率：0＝不出現、樹狀清單有影片數與預估佔比、只有超級管理員能改", async () => {
  setAspectFetch(async () => new Response("", { status: 404 }));
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const db = env.DB;
  const call = async <T>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  await db.prepare("INSERT INTO courses (id, title, category, status, zone) VALUES ('tc1', '課一', '事業', 'published', 'hglobal'), ('tc2', '課二', '事業', 'published', 'amway_brand')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, title, position, kind, media_type, media_ref) VALUES ('tb1', 'tc1', '區塊甲', 1, 'section', 'demo', ''), ('tl1', 'tc1', '一', 2, 'material', 'youtube', 'aaaaaaaaaaa'), ('tl2', 'tc1', '二', 3, 'material', 'youtube', 'bbbbbbbbbbb'), ('tl3', 'tc2', '三', 1, 'material', 'youtube', 'ccccccccccc')").run();
  const admin = (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub: "demo-admin" })).data.token;
  const student = (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub: "demo-student" })).data.token;
  assert.equal((await call("GET", "/admin/reels-tune", student)).status, 403);
  type N = { scope: string; key: string; count: number; share: number; w: number | null; children?: N[] };
  const tree = (await call<{ tree: N[] }>("GET", "/admin/reels-tune", admin)).data.tree;
  const hg = tree.find((z) => z.key === "hglobal")!;
  assert.equal(hg.count, 2);
  assert.equal(hg.share, 50, "兩個有影片的專區各半");
  assert.equal(hg.children?.[0]?.children?.[0]?.scope ?? hg.children?.[0]?.scope, hg.children?.[0]?.children?.[0]?.scope ?? "course");
  const ids = async () => (await call<{ items: { id: string }[] }>("GET", "/reels/feed")).data.items.map((x) => x.id).sort();
  assert.deepEqual(await ids(), ["tl1", "tl2", "tl3"]);
  const saved = await call<{ tree: N[] }>("PUT", "/admin/reels-tune", admin, {
    weights: [
      { scope: "block", key: "tb1", w: 0 },
      { scope: "zone", key: "amway_brand", w: 2 },
      { scope: "nope", key: "x", w: 1 },
    ],
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(await ids(), ["tl3"], "區塊設成不出現，底下的影片都不出現");
  const z = saved.data.tree.find((x) => x.key === "amway_brand")!;
  assert.equal(z.w, 2);
  assert.equal(z.share, 100);
  assert.equal(saved.data.tree.find((x) => x.key === "hglobal")!.count, 2, "後台清單仍列出不出現的");
  // 排除名單（杜杜龍 2026-12-22）：可以排除單一教材；樹的最底層是教材
  const one = await call<{ tree: N[] }>("PUT", "/admin/reels-tune", admin, { weights: [{ scope: "lesson", key: "tl1", w: 0 }] });
  assert.deepEqual(await ids(), ["tl2", "tl3"], "只排除那一支教材");
  const flat: N[] = [];
  const walk = (ns: N[]) => ns.forEach((n) => (flat.push(n), n.children && walk(n.children)));
  walk(one.data.tree);
  assert.equal(flat.find((n) => n.scope === "lesson" && n.key === "tl1")?.w, 0);
  assert.ok(flat.some((n) => n.scope === "lesson" && n.key === "tl3"), "沒有區塊的教材直接掛在課程下面");
});

test("短影音播放頻率：專區倍數 2＝輪到兩次", () => {
  const meta = new Map<string, ReelMeta>();
  const ranked: string[] = [];
  for (let i = 0; i < 30; i++)
    for (const z of ["hglobal", "amway_brand"]) {
      const id = `${z}-${i}`;
      ranked.push(id);
      meta.set(id, { course: id, series: "", zone: z });
    }
  let x = 1;
  const rand = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const out = diversify(ranked, meta, new Set(), { mixWindow: 10, maxSameCourse: 1, maxSameSeries: 2, zoneRotate: 1, randomPct: 60 }, rand, 30, new Map([["hglobal", 2]]));
  const n = out.filter((id) => id.startsWith("hglobal")).length;
  assert.equal(n, 20);
});

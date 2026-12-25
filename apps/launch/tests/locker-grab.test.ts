import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { setCentralFetch } from "../src/central.ts";
import { isSphUrl } from "../src/contract.ts";
import { originOf } from "../src/core/catcher.ts";
import { runGrab, setGrabFetch, sphTitle, tickGrab } from "../src/core/locker-grab.ts";
import { clearQuotaMemo } from "../src/core/locker-quota.ts";
import type { Env } from "../src/d1.ts";
import { setLineBatchQuiet, setLineFetch } from "../src/line.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-22：雲頻道貼上視頻號連結 → 背景請繁星捕手下載成 MP4 → 同一個項目換成影片。
type R2Bucket = NonNullable<Env["MEDIA"]>;
function memR2(): R2Bucket & { _keys(): string[] } {
  const m = new Map<string, Uint8Array>();
  return {
    put: async (k: string, v: ArrayBuffer | Uint8Array) => void m.set(k, new Uint8Array(v as ArrayBuffer)),
    get: async (k: string, o?: { range?: { offset: number; length: number } }) => {
      const x = m.get(k);
      if (!x) return null;
      return { size: x.byteLength, body: new Response((o?.range ? x.slice(o.range.offset, o.range.offset + o.range.length) : x) as unknown as BodyInit).body };
    },
    head: async (k: string) => (m.has(k) ? { size: m.get(k)!.byteLength } : null),
    delete: async (k: string) => void m.delete(k),
    list: async () => ({ objects: [...m.keys()].map((key) => ({ key, size: 1 })), truncated: false }),
    _keys: () => [...m.keys()],
  } as unknown as R2Bucket & { _keys(): string[] };
}
const SPH = "https://weixin.qq.com/sph/AYJYSJdPZJ";
const KEY = "secret-xyz";
const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, ...Array.from({ length: 80 }, (_, i) => i)]);

async function setup() {
  const sent: { type: string; itemId: string }[] = [];
  const bucket = memR2();
  const env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: bucket, CATCHER_API_KEY: KEY, PUSH_JOBS: { send: async (b: unknown) => void sent.push(b as never) }, LINE_CHANNEL_SECRET: "s", LINE_CHANNEL_ACCESS_TOKEN: "tok", LINE_BOT_ID: "@t" } as unknown as Env;
  const call = async <T = Record<string, unknown>,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const token = await login("demo-president");
  await call("GET", "/locker/mine", token);
  const row = (id: string) => env.DB.prepare("SELECT * FROM locker_items WHERE id = ?").bind(id).first<Record<string, string | number | null>>();
  return { env, bucket, sent, call, login, token, row };
}
/** 假的繁星捕手：fail＝工作失敗的原因；full＝排隊滿了。 */
function catcher(o: { fail?: string; full?: boolean; type?: string; info?: unknown } = {}) {
  let polls = 0;
  setGrabFetch((async (u: string, init: RequestInit) => {
    const url = new URL(u);
    if (url.hostname !== "download.starry.phd") return new Response("", { status: 404 });
    assert.equal((init.headers as Record<string, string>).authorization, `Bearer ${KEY}`);
    if (url.pathname === "/api/info" && o.info) return Response.json(o.info);
    if (url.pathname === "/api/info") return Response.json({ title: "直播媽祖大典，一起來看→＃莆田#大愛\n來源：央視", thumbnail: "" });
    if (url.pathname === "/api/jobs") {
      assert.deepEqual(JSON.parse(String(init.body)), { url: SPH, kind: "video" });
      return o.full ? Response.json({ error: "額滿" }, { status: 429 }) : Response.json({ id: "j1", status: "queued" }, { status: 202 });
    }
    if (url.pathname === "/api/jobs/j1") return Response.json(++polls < 2 ? { id: "j1", status: "downloading", progress: 40 } : o.fail ? { id: "j1", status: "error", error: o.fail } : { id: "j1", status: "finished" });
    return new Response(mp4, { headers: { "content-type": o.type ?? "video/mp4", "content-length": String(mp4.byteLength) } });
  }) as unknown as typeof fetch);
}

test("只認視頻號的影片連結；標題去掉標籤", () => {
  assert.ok(isSphUrl(SPH));
  for (const u of ["https://weixin.qq.com/r/abc", "https://mp.weixin.qq.com/s/abcd", "https://weixin.qq.com.evil.tw/sph/AYJYSJdPZJ", "javascript:1", "", null]) assert.ok(!isSphUrl(u), String(u));
  assert.equal(sphTitle("直播媽祖大典，一起來看→＃莆田#大愛\n來源"), "直播媽祖大典，一起來看→");
});

test("貼上視頻號連結：先存成連結，背景下載後同一個項目變成影片；再貼一次算重複；金鑰不外露", async () => {
  const t = await setup();
  catcher();
  try {
    const add = await t.call<{ id: string }>("POST", "/locker/links", t.token, { owner: "demo-president", url: SPH, level: "team" });
    assert.equal(add.status, 200);
    const id = add.data.id;
    assert.deepEqual(t.sent, [{ type: "sph", itemId: id }]);
    type Page = { item: { kind: string; name: string; grab?: string; downloadUrl: string | null; level: string } };
    const before = (await t.call<Page>("GET", `/locker/item/${id}`, t.token)).data.item;
    assert.deepEqual([before.kind, before.name, before.grab], ["link", "視頻號影片", "doing"]);
    assert.equal((await t.call<{ doing: boolean }>("GET", `/locker/items/${id}/grab`)).data.doing, true);
    assert.equal(await runGrab(t.env, t.env.DB, id), "done");
    assert.equal(await runGrab(t.env, t.env.DB, id), "skip", "做過的不再做");
    const res = await t.call<Page>("GET", `/locker/item/${id}`, t.token);
    const it = res.data.item;
    assert.deepEqual([it.kind, it.name, it.grab, it.level], ["video", "直播媽祖大典，一起來看→.mp4", undefined, "team"]);
    assert.ok(it.downloadUrl);
    const r = (await t.row(id))!;
    assert.equal(r.bytes, mp4.byteLength, "算進這位會員的空間");
    assert.ok(t.bucket._keys().includes(String(r.r2_key)));
    assert.equal(r.ftype, "video");
    assert.ok(!JSON.stringify([res.data, r]).includes(KEY), "金鑰不可以出現在資料或回應裡");
    const again = await t.call<{ message?: string; error?: unknown }>("POST", "/locker/links", t.token, { owner: "demo-president", url: SPH, level: "team" });
    assert.match(JSON.stringify(again.data), /已經存過/);
  } finally {
    setGrabFetch(null);
  }
});

test("沒有下載成功：維持連結、寫明原因，主人可以重新下載；排隊滿了不算失敗；下載中被刪掉不留檔案", async () => {
  const t = await setup();
  try {
    catcher({ fail: "該內容不支援下載" });
    const id = (await t.call<{ id: string }>("POST", "/locker/links", t.token, { owner: "demo-president", url: SPH, name: "媽祖" })).data.id;
    assert.equal(await runGrab(t.env, t.env.DB, id), "fail");
    let r = (await t.row(id))!;
    assert.deepEqual([r.kind, r.grab, r.preview_at, r.shot_try], ["link", "fail", null, 0]);
    assert.match(String(r.grab_note), /該內容不支援下載/);
    const other = await t.login("demo-silver");
    assert.equal((await t.call("POST", `/locker/items/${id}/grab`, other)).status, 403, "別人不能按");
    assert.equal((await t.call("POST", `/locker/items/${id}/grab`, t.token)).status, 200);
    // 排隊滿了：放回去等，不扣次數
    catcher({ full: true });
    assert.equal(await runGrab(t.env, t.env.DB, id), "wait");
    r = (await t.row(id))!;
    assert.deepEqual([r.grab, r.grab_tries], ["wait", 0]);
    // 圖文內容不是影片
    catcher({ type: "image/jpeg" });
    assert.equal(await runGrab(t.env, t.env.DB, id), "fail");
    assert.match(String((await t.row(id))!.grab_note), /不是影片/);
    // 漏接的由排程再叫一次
    await t.env.DB.prepare("UPDATE locker_items SET grab = 'wait', grab_at = '2026-01-01T00:00:00.000Z' WHERE id = ?").bind(id).run();
    assert.equal(await tickGrab(t.env), 1);
    // 自己取的名稱保留；下載途中換了網址就不套用，檔案也不留
    catcher();
    const real = t.env.DB.prepare.bind(t.env.DB);
    (t.env.DB as { prepare: unknown }).prepare = (sql: string) => (sql.includes("SET kind = 'video'") ? real(sql.replace("locker_items.url = ?2", "locker_items.url = ?2 || 'x'")) : real(sql));
    const n = t.bucket._keys().length;
    assert.equal(await runGrab(t.env, t.env.DB, id), "skip");
    assert.equal(t.bucket._keys().length, n, "沒用到的影片要刪掉");
    (t.env.DB as { prepare: unknown }).prepare = real;
    await t.env.DB.prepare("UPDATE locker_items SET grab = 'wait' WHERE id = ?").bind(id).run();
    assert.equal(await runGrab(t.env, t.env.DB, id), "done");
    assert.equal((await t.row(id))!.name, "媽祖.mp4");
  } finally {
    setGrabFetch(null);
  }
});

test("影片下載好了、會員中心剛好沒有回答：照樣存成影片，不會丟掉重新下載", async () => {
  const t = await setup();
  catcher();
  clearQuotaMemo();
  setCentralFetch(async (url) => (url.endsWith("/v1/service/token") ? Response.json({ access_token: "svc", expires_in: 600 }) : Response.json({ error: { code: "internal" } }, { status: 503 })));
  try {
    await t.env.DB.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, url, grab, source, created_by) VALUES ('sph1', 'm_1', '', 'link', '視頻號影片', ?, 'wait', 'upload', 'm_1')").bind(SPH).run();
    assert.equal(await runGrab({ ...t.env, CENTRAL_SERVICE_SECRET: "s" }, t.env.DB, "sph1"), "done");
    assert.equal((await t.row("sph1"))!.kind, "video");
  } finally {
    setGrabFetch(null);
  }
});

test("LINE 傳來視頻號連結：只回覆一次，說明正在下載；一般連結不下載", async () => {
  const t = await setup();
  const replies: string[] = [];
  setLineBatchQuiet(20);
  setLineFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes("/message/reply")) replies.push(String(init?.body));
    return new Response("{}");
  }) as typeof fetch);
  try {
    await t.env.DB.prepare("INSERT INTO line_binds (line_user_id, member_sub, line_name) VALUES ('U1', 'demo-president', '測試')").run();
    const hook = async (id: string, text: string) => {
      const raw = JSON.stringify({ destination: "x", events: [{ type: "message", replyToken: `rt-${id}`, source: { type: "user", userId: "U1" }, message: { id, type: "text", text } }] });
      const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("s"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)))));
      await handleApi(new Request("https://learn.test/api/v2/line/webhook", { method: "POST", headers: { "content-type": "application/json", "x-line-signature": sig }, body: raw }), t.env);
    };
    await hook("900000000001", `這支很好看 ${SPH}`);
    assert.equal(t.sent.length, 1);
    assert.equal(replies.length, 1);
    assert.match(replies[0]!, /視頻號影片正在下載成 MP4/);
    await hook("900000000002", "https://test.tw/abc");
    assert.equal(t.sent.length, 1, "一般連結不下載");
  } finally {
    setLineFetch(null);
  }
});

/** 繁星捕手真正的回應格式（2026-12-22 實測，網址換成假的）。 */
const INFO = {
  "title": "生意明明很火爆，店鋪卻突然關了門，這家小鋪的規矩有點奇怪。 原來，小鋪不僅要過國家的安全線，還要過自己的內控線， 內控標準達不到，照樣按下暫停鍵！ 關鍵這還不是段子，是真事！點選影片👇看看是誰這麼“軸”？ 《生意爆火卻閉店？這家店的選擇誰懂》 #安利 #安利一下 #薄荷香蒜 #原料溯源",
  "caption": "生意明明很火爆，店鋪卻突然關了門，這家小鋪的規矩有點奇怪。\n原來，小鋪不僅要過國家的安全線，還要過自己的內控線，\n內控標準達不到，照樣按下暫停鍵！\n關鍵這還不是段子，是真事！點選影片👇看看是誰這麼“軸”？\n\n《生意爆火卻閉店？這家店的選擇誰懂》\n#安利 #安利一下 #薄荷香蒜 #原料溯源",
  "channel": "安利",
  "published_at": "2026-12-11T07:00:04+08:00",
  "thumbnail": "",
  "youtube": {
    "tags": [
      "安利",
      "安利一下",
      "薄荷香蒜",
      "原料溯源"
    ]
  },
  "fields": [
    {
      "basic": true,
      "key": "authorInfo.nickname",
      "label": "原作者",
      "value": "安利"
    },
    {
      "basic": true,
      "key": "feedInfo.createtime",
      "label": "原發布時間",
      "value": "2026-12-11 07:00:04"
    },
    {
      "basic": true,
      "key": "feedInfo.favCountFmt",
      "label": "讚",
      "value": "3069"
    },
    {
      "basic": true,
      "key": "feedInfo.likeCountFmt",
      "label": "愛心",
      "value": "4659"
    },
    {
      "basic": true,
      "key": "feedInfo.forwardCountFmt",
      "label": "轉發",
      "value": "5161"
    },
    {
      "basic": true,
      "key": "feedInfo.commentCountFmt",
      "label": "留言",
      "value": "146"
    },
    {
      "basic": true,
      "key": "feedInfo.mediaType",
      "label": "內容類型",
      "value": "影片"
    },
    {
      "basic": true,
      "key": "feedInfo.isHardAd",
      "label": "廣告",
      "value": "否"
    },
    {
      "basic": false,
      "key": "authorInfo.headImgUrl",
      "label": "作者頭像",
      "value": "https://example.com/x"
    },
    {
      "basic": false,
      "key": "feedInfo.scalingInfo.version",
      "label": "畫面縮放版本",
      "value": "v2.0.1"
    },
    {
      "basic": false,
      "key": "sceneInfo.commentScene",
      "label": "留言場景碼",
      "value": "39"
    },
    {
      "basic": false,
      "key": "versions.1",
      "label": "採用的畫質",
      "value": "1024×576・H.264・461 kbps・5.1 MB（H.264）"
    }
  ]
};

test("標題：優先《》裡的字（獨立一行的優先），找不到用第一句，不含標籤", () => {
  assert.equal(sphTitle(INFO.caption), "生意爆火卻閉店？這家店的選擇誰懂");
  assert.equal(sphTitle("依照《食品安全法》規定。\n《一杯水的旅行》\n#安利"), "一杯水的旅行");
  assert.equal(sphTitle("一起讀《一杯水的旅行》吧"), "一杯水的旅行");
  assert.equal(sphTitle("11月1日，首次面向全球直播大典。通讚的歷史使命→＃莆田#大愛\n來源：央視"), "11月1日，首次面向全球直播大典");
  assert.equal(sphTitle("#安利 #雅姿\n你今天喝水了嗎?喝對了嗎"), "你今天喝水了嗎？");
  assert.equal(sphTitle("#安利"), "");
});

test("原始資料只收一般欄位，技術資料一律不收", () => {
  const o = originOf(SPH, INFO)!;
  assert.deepEqual([o.from, o.url, o.author, o.publishedAt], ["微信視頻號", SPH, "安利", "2026-12-11 07:00:04"]);
  assert.deepEqual(o.tags, ["安利", "安利一下", "薄荷香蒜", "原料溯源"]);
  assert.deepEqual(o.counts, [["讚", "3069"], ["愛心", "4659"], ["轉發", "5161"], ["留言", "146"]]);
  assert.deepEqual(o.extra, [["廣告", "否"]]);
  assert.doesNotMatch(JSON.stringify(o), /頭像|縮放|場景|畫質|H\.264|example\.com/);
  assert.equal(originOf(SPH, {}), null, "什麼都沒讀到");
});

test("下載好之後：標題、說明、拍攝日期寫進同一個檔案，資訊分頁與搜尋都找得到；以前下載的打開資訊時補上", async () => {
  const t = await setup();
  catcher({ info: INFO });
  type Facts = { origin?: { caption?: string; author?: string } };
  try {
    const id = (await t.call<{ id: string }>("POST", "/locker/links", t.token, { owner: "demo-president", url: SPH, level: "public" })).data.id;
    assert.equal(await runGrab(t.env, t.env.DB, id), "done");
    let r = (await t.row(id))!;
    assert.deepEqual([r.name, r.taken_at], ["生意爆火卻閉店？這家店的選擇誰懂.mp4", "2026-12-11"]);
    const f = (await t.call<Facts>("GET", `/locker/item/${id}/facts`)).data;
    assert.deepEqual([f.origin?.author, f.origin?.caption], ["安利", INFO.caption]);
    const hit = await t.call("GET", `/locker/search?owner=demo-president&scope=own&q=${encodeURIComponent("內控線")}`, t.token);
    assert.ok(JSON.stringify(hit.data).includes(id), "用說明裡的字搜尋得到");

    // 以前下載的（還沒有原始資料、名稱是整段說明切 60 字）
    const old = [...INFO.title.split("#")[0]!].slice(0, 60).join("").trim();
    const back = (name: string) => t.env.DB.prepare("UPDATE locker_items SET src_meta = '', body = '', taken_at = NULL, name = ? WHERE id = ?").bind(name, id).run();
    await back(`${old}.mp4`);
    assert.equal((await t.call<Facts>("GET", `/locker/item/${id}/facts`)).data.origin?.author, "安利");
    r = (await t.row(id))!;
    assert.deepEqual([r.name, r.taken_at, r.body !== ""], ["生意爆火卻閉店？這家店的選擇誰懂.mp4", "2026-12-11", true]);
    // 會員自己取的名稱不改
    await back("我的影片.mp4");
    await t.call("GET", `/locker/item/${id}/facts`);
    assert.equal((await t.row(id))!.name, "我的影片.mp4");
    // 讀不到：記下來，不會每次打開都再問一次
    await back("我的影片.mp4");
    catcher({ info: {} });
    assert.equal((await t.call<Facts>("GET", `/locker/item/${id}/facts`)).data.origin, undefined);
    assert.equal((await t.row(id))!.src_meta, "{}");
    // 私密檔案：別人看不到資訊
    await t.env.DB.prepare("UPDATE locker_items SET level = 'private' WHERE id = ?").bind(id).run();
    assert.ok((await t.call("GET", `/locker/item/${id}/facts`)).status >= 401);
  } finally {
    setGrabFetch(null);
  }
});

test("視頻號的 #標籤 自動變成行動大學的標籤、說明放進摘要、全部轉成繁體中文", async () => {
  const t = await setup();
  const db = t.env.DB;
  await db.batch([
    db.prepare("INSERT INTO brand_logos (id, name, sort_order) VALUES ('bnutri', '紐崔萊 Nutrilite', 1)"),
    db.prepare("INSERT OR IGNORE INTO file_cats (id, name) VALUES ('cjk000001', '營養')"),
  ]);
  // 對方給的是簡體：說明、作者、標籤都要轉
  const caption = "喝水这件事，你做对了吗？\n《一杯水的健康》\n#纽崔莱 #营养 #家庭净水";
  catcher({ info: { ...INFO, title: caption, caption, channel: "莆田新闻", youtube: { tags: ["纽崔莱", "nutrilite", "营养", "家庭净水", "👍"] } } });
  type Page = { item: { name: string }; sourceSummary?: string; tags?: { id: string; name: string }[] };
  const names = (p: Page) => (p.tags ?? []).map((x) => x.name).sort();
  try {
    const id = (await t.call<{ id: string }>("POST", "/locker/links", t.token, { owner: "demo-president", url: SPH, level: "public" })).data.id;
    assert.equal(await runGrab(t.env, db, id), "done");
    const page = async () => (await t.call<Page>("GET", `/locker/item/${id}`, t.token)).data;
    let p = await page();
    assert.equal(p.item.name, "一杯水的健康.mp4");
    assert.equal(p.sourceSummary, "喝水這件事，你做對了嗎？\n《一杯水的健康》\n#紐崔萊 #營養 #家庭淨水");
    assert.deepEqual(names(p), ["家庭淨水", "營養", "紐崔萊 Nutrilite"].sort(), "先對現有的品牌與分類，沒有才新增");
    assert.equal((await t.call<{ origin: { author: string } }>("GET", `/locker/item/${id}/facts`)).data.origin.author, "莆田新聞");
    assert.equal(await db.prepare("SELECT 1 AS x FROM keywords WHERE kind = 'category' AND value = '家庭淨水'").first(), null, "不塞進課程分類詞庫");

    // 自己拿掉的標籤不會又被加回來
    await t.call("PUT", `/locker/items/${id}`, t.token, { brands: ["bnutri"] });
    await t.call("GET", `/locker/item/${id}/facts`);
    p = await page();
    assert.deepEqual(names(p), ["紐崔萊 Nutrilite"]);

    // 摘要可以改、可以清空；別人不能改；搜尋跟著變
    const other = await t.login("demo-silver");
    assert.equal((await t.call("PUT", `/locker/items/${id}`, other, { sourceSummary: "亂改" })).status, 403);
    assert.equal((await t.call("PUT", `/locker/items/${id}`, t.token, { sourceSummary: "我改過的摘要" })).status, 200);
    assert.equal((await page()).sourceSummary, "我改過的摘要");
    assert.match(String((await t.row(id))!.body), /我改過的摘要/);
    await t.call("PUT", `/locker/items/${id}`, t.token, { sourceSummary: "" });
    assert.equal((await page()).sourceSummary, undefined);
  } finally {
    setGrabFetch(null);
  }
});

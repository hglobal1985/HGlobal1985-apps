import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { extractUrls, isLockerAudio, lockerKindOf } from "../src/contract.ts";
import { setLockerFetch } from "../src/core/locker.ts";
import type { Env } from "../src/d1.ts";
import { setLineBatchQuiet, setLineFetch } from "../src/line.ts";
import { parseMemberNumber, setBindResolver } from "../src/core/chat-bind.ts";
import { setWechatFetch } from "../src/wechat.ts";
import { sameElsewhere } from "../src/core/locker.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-11：Line儲存櫃——LINE 收訊、綁定、存檔、瀏覽權限、共同協作者、資料夾。
type R2Bucket = NonNullable<Env["MEDIA"]>;
function memR2(): R2Bucket & { _keys(): string[] } {
  const m = new Map<string, { body: Uint8Array; httpMetadata?: { contentType?: string } }>();
  return {
    put: async (k: string, v: ArrayBuffer | Uint8Array, o?: { httpMetadata?: { contentType?: string } }) => void m.set(k, { body: new Uint8Array(v as ArrayBuffer), httpMetadata: o?.httpMetadata }),
    get: async (k: string, o?: { range?: { offset: number; length: number } }) => {
      const x = m.get(k);
      if (!x) return null;
      const b = o?.range ? x.body.slice(o.range.offset, o.range.offset + o.range.length) : x.body;
      return { ...x, size: x.body.byteLength, body: new Response(b as unknown as BodyInit).body };
    },
    head: async (k: string) => (m.has(k) ? { size: m.get(k)!.body.byteLength, httpMetadata: m.get(k)!.httpMetadata } : null),
    delete: async (k: string) => void m.delete(k),
    list: async () => ({ objects: [...m.keys()].map((key) => ({ key, size: 1 })), truncated: false }),
    _keys: () => [...m.keys()],
  } as unknown as R2Bucket & { _keys(): string[] };
}
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 60 }, (_, i) => i)]);
const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, ...Array.from({ length: 80 }, (_, i) => i)]);
const pdf = new TextEncoder().encode("%PDF-1.4 test file");
const SECRET = "test-channel-secret";

async function sign(raw: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)))));
}

test("小工具：檔案分類與從文字找網址", () => {
  // 音檔分類（杜杜龍 2026-12-12）：資料上是檔案，畫面依類型／副檔名分到「音檔」
  for (const n of ["a.mp3", "b.M4A", "c.wav", "d.flac", "e.ogg", "f.opus", "g.aac", "h.wma", "i.amr", "j.aiff", "k.caf"]) assert.equal(isLockerAudio({ kind: "file", mime: "", name: n }), true, n);
  assert.equal(isLockerAudio({ kind: "file", mime: "audio/x-m4a", name: "錄音" }), true);
  assert.equal(isLockerAudio({ kind: "file", mime: "application/pdf", name: "a.pdf" }), false);
  assert.equal(isLockerAudio({ kind: "video", mime: "video/mp4", name: "a.mp4" }), false);
  assert.equal(lockerKindOf("image/jpeg", "a.jpg"), "image");
  assert.equal(lockerKindOf("", "影片.MOV"), "video");
  assert.equal(lockerKindOf("application/pdf", "講義.pdf"), "file");
  assert.equal(lockerKindOf("audio/mp4", "語音.m4a"), "file", "不是照片也不是影片的都算檔案");
  assert.deepEqual(extractUrls("看這個 https://example.com/a?b=1。還有 http://test.tw/x，謝謝 https://example.com/a?b=1"), ["https://example.com/a?b=1", "http://test.tw/x"]);
  assert.deepEqual(extractUrls("沒有網址的文字"), []);
});

test("Line儲存櫃：收訊、綁定、存檔、瀏覽權限、共同協作者、資料夾", async () => {
  const bucket = memR2();
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: bucket, LINE_CHANNEL_SECRET: SECRET, LINE_CHANNEL_ACCESS_TOKEN: "tok", LINE_BOT_ID: "@testbot" };
  const replies: string[] = [];
  const pushes: string[] = [];
  const jpeg2 = new Uint8Array([...jpeg, 99, 98, 97]);
  const content: Record<string, { type: string; body: Uint8Array }> = { m1: { type: "image/jpeg", body: jpeg }, m3: { type: "video/mp4", body: mp4 }, m4: { type: "application/pdf", body: pdf }, m9: { type: "image/jpeg", body: jpeg2 }, m30b: { type: "image/jpeg", body: jpeg }, m31b: { type: "application/pdf", body: pdf }, m30: { type: "image/jpeg", body: jpeg }, m31: { type: "application/pdf", body: pdf } };
  setLineBatchQuiet(20);
  setLineFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    if (u.includes("/message/reply")) return (replies.push((JSON.parse(String(init?.body)) as { messages: { text: string }[] }).messages[0]!.text), new Response("{}"));
    if (u.includes("/message/push") || u.includes("/multicast") || u.includes("/broadcast")) return (pushes.push(u), new Response("{}"));
    if (u.includes("/profile/")) return new Response(JSON.stringify({ displayName: "小明的LINE" }));
    const mm = /message\/(\w+)\/content(\/preview)?$/.exec(u);
    if (mm) {
      if (mm[2]) return new Response(jpeg as unknown as BodyInit, { headers: { "content-type": "image/jpeg" } });
      const c = content[mm[1]!];
      return c ? new Response(c.body as unknown as BodyInit, { headers: { "content-type": c.type, "content-length": String(c.body.byteLength) } }) : new Response("", { status: 404 });
    }
    return new Response("", { status: 404 });
  }) as typeof fetch);
  setLockerFetch((async () => new Response("<html><head><title>測試網頁標題</title></head></html>", { headers: { "content-type": "text/html" } })) as typeof fetch);
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown; bytes?: Uint8Array; headers?: Record<string, string> } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { ...(opts.bytes ? {} : { "content-type": "application/json" }), ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...(opts.headers ?? {}) }, body: (opts.bytes as unknown as BodyInit) ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)) }), env);
    const text = await res.text();
    return { status: res.status, data: (text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text) as T };
  };
  const hook = async (events: unknown[], sig?: string) => {
    const raw = JSON.stringify({ destination: "x", events });
    const res = await handleApi(new Request("https://learn.test/api/v2/line/webhook", { method: "POST", headers: { "content-type": "application/json", "x-line-signature": sig ?? (await sign(raw)) }, body: raw }), env);
    return res.status;
  };
  const msg = (userId: string, id: string, m: Record<string, unknown>) => ({ type: "message", replyToken: `rt-${id}`, source: { type: "user", userId }, message: { id, ...m } });
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const [admin, student, silver, desk, president] = await Promise.all(["demo-admin", "demo-student", "demo-silver", "demo-desk", "demo-president"].map(login));
  // 這個測試沿用「白金以上才有儲存櫃」的門檻（正式預設已改成 15% 以上，杜杜龍 2026-12-12）。
  await call("PUT", "/admin/ui-config", { token: admin, body: { app: { lockerMinRank: "Platinum" } } });
  type Item = { id: string; kind: string; name: string; url: string; thumbUrl: string | null; downloadUrl: string | null; needCompress?: boolean; folderId: string; by: string };
  type View = { locker: { ownerSub: string; ownerName: string; visibility: string; bytes: number; counts: Record<string, number>; can: { edit: boolean; manage: boolean }; members?: { sub: string }[]; linkToken?: string }; folders: { id: string; name: string; count: number }[]; items: Item[]; deepItems?: (Item & { folderName?: string })[]; crumbs: { id: string }[] };
  type Mine = { configured: boolean; eligible: boolean; lines: { lineName: string }[]; locker: View["locker"] | null; collab: { ownerSub: string }[]; target: string; addFriendUrl: string | null };

  // 簽章
  assert.equal(await hook([], "bad"), 401, "簽章不對要擋");
  assert.equal(await hook([]), 200, "LINE 後台按「驗證」送空的事件");

  // 加好友 → 回覆綁定連結
  assert.equal(await hook([{ type: "follow", replyToken: "rt-f", source: { type: "user", userId: "U1" } }]), 200);
  assert.match(replies.at(-1)!, /line-bind\?c=\w+&openExternalBrowser=1/, "加好友回覆綁定連結，用外部瀏覽器開");
  const code = /line-bind\?c=(\w+)/.exec(replies.at(-1)!)![1]!;

  // 還沒綁定就傳照片：先保留，不重複洗版
  const before = replies.length;
  assert.equal(await hook([msg("U1", "m1", { type: "image" }), msg("U1", "m2", { type: "text", text: "參考 https://example.com/page" })]), 200);
  assert.equal(replies.length, before, "60 秒內已經回過綁定連結，不再回");
  assert.equal((await call<{ ok: boolean; lineName: string }>("GET", `/line/bind?c=${code}`)).data.lineName, "小明的LINE");
  assert.equal((await call("POST", "/line/bind", { body: { code } })).status, 401, "要登入才能綁定");

  // 綁定（白金、台北中心）→ 保留的訊息自動存入；資料夾名稱＝會員姓名
  const bound = await call<Mine>("POST", "/line/bind", { token: student, body: { code } });
  assert.equal(bound.status, 200);
  assert.equal(bound.data.eligible, true);
  assert.equal(bound.data.lines.length, 1);
  assert.equal(bound.data.locker?.ownerName, "測試學員");
  assert.equal(bound.data.addFriendUrl, "https://line.me/R/ti/p/%40testbot");
  let v = (await call<View>("GET", "/locker/view?owner=demo-student", { token: student })).data;
  assert.deepEqual(v.items.map((x) => x.kind).sort(), ["image", "link"], "綁定前傳的照片與網址都存進來了");
  assert.equal(v.items.find((x) => x.kind === "link")!.name, "測試網頁標題", "連結名稱＝網頁標題");
  assert.equal(v.items.find((x) => x.kind === "link")!.url, "https://example.com/page");
  assert.equal(v.locker.can.manage, true);

  // 影片（有預覽圖、標記待壓縮）、PDF 檔案、純文字（不存）
  await hook([msg("U1", "m3", { type: "video" })]);
  await hook([msg("U1", "m4", { type: "file", fileName: "講義.pdf", fileSize: pdf.byteLength })]);
  // 打字聊天、問問題：回固定說明、不存（杜杜龍 2026-12-12）
  const chatBefore = (await call<View>("GET", "/locker/view?owner=demo-student", { token: student })).data.items.length;
  await hook([msg("U1", "m5a", { type: "text", text: "哈囉" })]);
  assert.equal(replies.at(-1), "這個LINE是機器人，沒有真人服務，無法回答你問題，請你聯絡你的上手領導人。");
  await hook([msg("U1", "m5b", { type: "text", text: "請問這個要怎麼把照片分享給下線看呢？我試了好幾次都找不到按鈕" })]);
  assert.match(replies.at(-1)!, /^這個LINE是機器人/);
  assert.equal((await call<View>("GET", "/locker/view?owner=demo-student", { token: student })).data.items.length, chatBefore, "聊天不存");
  // 最前面打「存：」就存成文字檔（檔名＝文字開頭），回覆「文字已存進」；驗完刪掉，後面的數量照舊
  await hook([msg("U1", "m5", { type: "text", text: "存：哈囉" })]);
  const note = (await call<View>("GET", "/locker/view?owner=demo-student", { token: student })).data.items.find((x) => x.name === "哈囉.txt")!;
  assert.ok(note && replies.some((r) => /✅ 文字已存進/.test(r)), "純文字存成文字檔");
  assert.equal((await call("DELETE", `/locker/items/${note.id}`, { token: student })).status, 200);
  await hook([msg("U1", "m1", { type: "image" })]); // LINE 重送同一則
  v = (await call<View>("GET", "/locker/view?owner=demo-student", { token: student })).data;
  assert.deepEqual(v.locker.counts, { image: 1, video: 1, link: 1, file: 1 }, "四種各一個，重送的不會存兩次");
  const video = v.items.find((x) => x.kind === "video")!;
  assert.ok(video.thumbUrl, "影片有 LINE 的預覽圖");
  assert.equal(v.items.find((x) => x.kind === "file")!.name, "講義.pdf");
  assert.equal(pushes.length, 0, "只用免費的回覆訊息，不用會扣額度的推播");

  // 每則都依結果回覆；重複的照片、檔案、連結不再存，回覆告知
  assert.ok(replies.some((r) => /✅ 影片已存進/.test(r)) && replies.some((r) => /✅ 檔案「講義.pdf」已存進/.test(r)), "分開傳的各回一則");
  await hook([msg("U1", "m30", { type: "image" })]);
  assert.match(replies.at(-1)!, /已經存過了/, "同一張照片再傳一次");
  await hook([msg("U1", "m31", { type: "file", fileName: "講義.pdf", fileSize: pdf.byteLength })]);
  assert.match(replies.at(-1)!, /已經存過了/, "同一個檔案再傳一次");
  await hook([msg("U1", "m32", { type: "text", text: "https://example.com/page" })]);
  assert.match(replies.at(-1)!, /連結已經存過了/);
  assert.equal((await call<View>("GET", "/locker/view?owner=demo-student", { token: student })).data.items.length, 4, "重複的都沒有存");

  // 會員編號網址（/TW9475831/LINE）：測試環境沒接會員中心，查不到就回空的；確認編號只記「確認過了」
  assert.deepEqual((await call<{ owner: string | null; choose: unknown[] }>("GET", "/locker/by-code?code=TW9475831&path=a/b")).data, { owner: null, folderId: "", choose: [] });
  assert.equal((await call<Mine & { codeOk?: boolean }>("POST", "/locker/code-ok", { token: student })).data.codeOk, true);

  assert.match(replies.at(-1)!, /^學員寶貝 .+！\n\n/, "回覆前面有稱呼（去掉姓氏＋寶貝）與問候");
  // 同一批傳送的只回一次，一則回覆交代全部結果（杜杜龍 2026-12-12）
  const nBefore = replies.length;
  await hook([msg("U1", "m30b", { type: "image" }), msg("U1", "m31b", { type: "file", fileName: "講義.pdf", fileSize: pdf.byteLength }), msg("U1", "m42", { type: "text", text: "https://example.com/page" })]);
  assert.equal(replies.length, nBefore + 1, "三則同一批只回一次");
  assert.match(replies.at(-1)!, /ℹ️ 1 張照片、1 個檔案、1 則連結已經存過了/);

  // 讀取網址：簽過名才讀得到；影片支援分段；檔案一律下載、不讓瀏覽器執行
  const img = v.items.find((x) => x.kind === "image")!;
  const get = (u: string, headers?: Record<string, string>) => handleApi(new Request(`https://learn.test${u}`, { headers }), env);
  assert.equal((await get(img.url)).status, 200);
  assert.equal((await get(img.url.replace(/s=[\w-]+/, "s=xxxx"))).status, 404, "改過簽名讀不到");
  const part = await get(video.url, { range: "bytes=0-9" });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), `bytes 0-9/${mp4.byteLength}`);
  const file = await get(v.items.find((x) => x.kind === "file")!.url);
  assert.match(file.headers.get("content-disposition") ?? "", /attachment/);
  assert.equal(file.headers.get("content-type"), "application/octet-stream");

  // 「我」頁狀態；銀章不能擁有儲存櫃
  const mine = (await call<Mine>("GET", "/locker/mine", { token: student })).data;
  assert.equal(mine.configured, true);
  assert.equal(mine.locker?.counts.image, 1);
  const sMine = (await call<Mine>("GET", "/locker/mine", { token: silver })).data;
  assert.equal(sMine.eligible, false);
  assert.equal(sMine.locker, null);

  // 瀏覽權限＝固定規則（杜杜龍 2026-12-12，取代主人自己選的 5 種）：主人、協作者、白金以上、超級管理員看得到全部；
  // 其他登入會員只看得到「公開給所有會員」的；訪客看不到；放進「我的清單」的檔案，拿到連結的人（含訪客）都看得到。
  assert.equal((await call("GET", "/locker/view?owner=demo-student")).status, 403, "訪客看不到儲存櫃");
  // 同中心的所有會員看得到整個儲存櫃（杜杜龍 2026-12-12）
  assert.equal((await call<View & { locker: { publicOnly?: boolean } }>("GET", "/locker/view?owner=demo-student", { token: desk })).data.locker.publicOnly, undefined, "同中心看得到全部");
  await env.DB.prepare("UPDATE lockers SET center_key = 'other-center' WHERE owner_sub = 'demo-student'").run(); // 下面測不同中心
  let dv = (await call<View & { locker: { publicOnly?: boolean } }>("GET", "/locker/view?owner=demo-student", { token: desk })).data;
  assert.equal(dv.locker.publicOnly, true, "金章（不到白金）只看得到公開的");
  assert.equal(dv.items.length, 0, "還沒有公開的檔案");
  assert.equal(dv.locker.can.edit, false);
  assert.ok((await call<View>("GET", "/locker/view?owner=demo-student", { token: president })).data.items.length > 0, "白金以上看得到全部");
  assert.ok((await call<View>("GET", "/locker/view?owner=demo-student", { token: admin })).data.items.length > 0, "超級管理員看得到全部");
  assert.equal((await call("GET", `/locker/item/${img.id}`, { token: desk })).status, 403, "沒公開的單一檔案也看不到");
  // 一鍵公開給所有會員
  assert.equal((await call("PUT", `/locker/items/${img.id}`, { token: desk, body: { public: true } })).status, 403, "別人不能改");
  assert.equal((await call("PUT", `/locker/items/${img.id}`, { token: student, body: { public: true } })).status, 200);
  dv = (await call<View>("GET", "/locker/view?owner=demo-student", { token: desk })).data;
  assert.deepEqual(dv.items.map((x) => x.id), [img.id], "只列出公開的那一個");
  const page = await call<{ item: Item; canOpenLocker: boolean; ownerName: string }>("GET", `/locker/item/${img.id}`, { token: desk });
  assert.equal(page.status, 200);
  assert.equal(page.data.canOpenLocker, false, "不能逛整個儲存櫃");
  assert.equal((await call("GET", `/locker/item/${img.id}`)).status, 403, "公開給所有會員＝要登入，訪客看不到");
  // 完全公開（訪客也能看；杜杜龍 2026-12-12）：public＝2，沒登入也看得到；改回 1 又要登入。
  assert.equal((await call("PUT", `/locker/items/${img.id}`, { token: student, body: { public: 2 } })).status, 200);
  const guest = await call<{ item: Item & { everyone?: boolean; shareNo?: string } }>("GET", `/locker/item/${img.id}`);
  assert.equal(guest.status, 200, "完全公開的檔案訪客看得到");
  assert.equal(guest.data.item.everyone, true);
  assert.match(guest.data.item.shareNo ?? "", /^\d{4}-[23456789fhkmrtwxy]{3}$/, "檔案網址編號＝年份-3 個亂碼");
  assert.equal((await call("PUT", `/locker/items/${img.id}`, { token: student, body: { public: 1 } })).status, 200);
  assert.equal((await call("GET", `/locker/item/${img.id}`)).status, 403, "改回所有會員＝訪客又看不到");
  // 檔案頁留言板（杜杜龍 2026-12-12）：看得到檔案的人才能留言；每一則都通知上傳者；回覆通知被回覆的人；主人可以刪任何留言。
  type Cm = { id: string; body: string; mine: boolean; canDelete?: boolean; parentId?: string };
  const noticesOf = async (sub: string, type: string) => (await env.DB.prepare("SELECT title, link FROM notifications WHERE recipient_sub = ? AND type = ?").bind(sub, type).all<{ title: string; link: string }>()).results;
  assert.equal((await call("POST", `/locker/items/${img.id}/comments`, { body: { body: "訪客想留言" }, headers: { "x-guest-id": "guest-aaaaaaaaaaaaaaaa" } })).status, 403, "公開給會員的檔案，訪客不能留言");
  const c1 = await call<Cm[]>("POST", `/locker/items/${img.id}/comments`, { token: desk, body: { body: "拍得真好" } });
  assert.equal(c1.status, 200);
  assert.equal(c1.data.length, 1);
  assert.equal(c1.data[0]!.mine, true);
  const ownerNotes = await noticesOf("demo-student", "locker_comment");
  assert.equal(ownerNotes.length, 1, "留言通知上傳者");
  assert.match(ownerNotes[0]!.link, new RegExp(`^/f/${img.id}\\?focus=`));
  const r1 = await call<Cm[]>("POST", `/locker/items/${img.id}/comments`, { token: student, body: { body: "謝謝", parentId: c1.data[0]!.id } });
  assert.equal(r1.status, 200);
  assert.equal((await noticesOf("demo-student", "locker_comment")).length, 1, "自己留言不通知自己");
  assert.equal((await noticesOf("demo-desk", "comment")).length, 1, "回覆通知被回覆的人");
  const reply = r1.data.find((x) => x.parentId)!;
  assert.equal((await call("DELETE", `/locker/comments/${reply.id}`, { token: desk })).status, 403, "不能刪別人的留言");
  assert.equal((await call("PATCH", `/locker/comments/${c1.data[0]!.id}`, { token: desk, body: { body: "拍得真好！" } })).status, 200, "可以編輯自己的");
  assert.equal((await call<{ likes: number }>("POST", `/locker/comments/${c1.data[0]!.id}/like`, { token: student, body: { like: true } })).data.likes, 1);
  assert.equal((await call("DELETE", `/locker/comments/${c1.data[0]!.id}`, { token: student })).status, 200, "主人可以刪任何留言");
  assert.equal((await call<Cm[]>("GET", `/locker/items/${img.id}/comments`, { token: desk })).data.length, 0, "主留言刪掉，回覆一起刪");
  await call("PUT", `/locker/items/${img.id}`, { token: student, body: { public: 2 } });
  const g = await call<Cm[]>("POST", `/locker/items/${img.id}/comments`, { body: { body: "訪客來了", guestName: "小明" }, headers: { "x-guest-id": "guest-aaaaaaaaaaaaaaaa" } });
  assert.equal(g.status, 200, "完全公開的檔案訪客也能留言");
  assert.equal((await noticesOf("demo-student", "locker_comment")).length, 2);
  await call("PUT", `/locker/items/${img.id}`, { token: student, body: { public: 1 } });
  // 放進我的清單：拿到連結的人（含訪客）都看得到那個檔案
  await env.DB.prepare("INSERT INTO my_lists (id, owner_sub, title, slug, number) VALUES ('L1', 'demo-student', '清單', 'l1', 'TW1')").run().catch(async () => void (await env.DB.prepare("INSERT INTO my_lists (id, owner_sub, title) VALUES ('L1', 'demo-student', '清單')").run()));
  await env.DB.prepare("INSERT INTO my_list_items (id, list_id, kind, ref) VALUES ('LI1', 'L1', 'locker', ?)").bind(video.id).run();
  assert.equal((await call("GET", `/locker/item/${video.id}`)).status, 200, "清單裡的檔案訪客也看得到");
  assert.equal((await call("GET", `/locker/item/${video.id}`, { token: desk })).status, 200);
  await env.DB.prepare("DELETE FROM my_list_items WHERE id = 'LI1'").run();
  assert.equal((await call("GET", `/locker/item/${video.id}`, { token: desk })).status, 403, "從清單拿掉就看不到了");

  // 「檔案與相簿」：Line儲存櫃底下每位會員一個資料夾；只看得到公開內容的人，數量只算公開的；一個公開的都沒有＝鎖頭
  type Albums = { customs?: { id: string; kind: string; title: string; parent?: string; count: number; locked: boolean }[] };
  const root = (await call<Albums>("GET", "/albums", { token: admin })).data.customs!.find((c) => c.kind === "album" && c.title === "Line儲存櫃")!;
  assert.ok(root, "自動有「Line儲存櫃」相簿");
  const mineFolder = (await call<Albums>("GET", "/albums", { token: student })).data.customs!.find((c) => c.id === "locker:demo-student")!;
  assert.equal(mineFolder.parent, root.id);
  assert.equal(mineFolder.title, "測試學員");
  assert.equal(mineFolder.count, 4);
  const deskFolder = (await call<Albums>("GET", "/albums", { token: desk })).data.customs!.find((c) => c.id === "locker:demo-student")!;
  assert.deepEqual([deskFolder.count, deskFolder.locked], [1, false], "金章只看到 1 個公開的");
  await call("PUT", `/locker/items/${img.id}`, { token: student, body: { public: false } });
  assert.equal((await call<Albums>("GET", "/albums", { token: desk })).data.customs?.some((c) => c.id === "locker:demo-student") ?? false, false, "沒有公開內容：不列出來");

  // 資料夾：新增、同名擋下、搬檔案、刪資料夾（檔案回上一層）
  const mk = (body: Record<string, unknown>, token = student) => call<{ id: string }>("POST", "/locker/folders", { token, body: { owner: "demo-student", ...body } });
  assert.equal((await mk({ name: "活動" }, silver)).status, 403, "不是協作者不能新增");
  const f1 = (await mk({ name: "活動" })).data.id;
  assert.equal((await mk({ name: "活動" })).status, 409);
  const f2 = (await mk({ name: "12月", parentId: f1 })).data.id;
  assert.equal((await call("PUT", `/locker/folders/${f1}`, { token: student, body: { parentId: f2 } })).status, 400, "不能搬進自己底下");
  assert.equal((await call("PUT", `/locker/items/${img.id}`, { token: student, body: { folderId: f2, name: "合照.jpg" } })).status, 200);
  v = (await call<View>("GET", "/locker/view?owner=demo-student", { token: student })).data;
  assert.equal(v.folders.find((f) => f.id === f1)!.count, 1, "資料夾數量含底下各層");
  // 分類標籤要列出子資料夾裡的（不論幾層，杜杜龍 2026-12-12）：最上層與第一層都帶得到第二層裡的照片；它自己那一層不重複列
  assert.ok(v.deepItems?.some((x) => x.id === img.id && x.folderName === "12月") && !v.items.some((x) => x.id === img.id), "最上層帶出兩層底下的照片");
  const mid = (await call<View>("GET", `/locker/view?owner=demo-student&folder=${f1}`, { token: student })).data;
  assert.deepEqual(mid.deepItems?.map((x) => x.id), [img.id], "中間那層只帶自己底下的");
  const inner = (await call<View>("GET", `/locker/view?owner=demo-student&folder=${f2}`, { token: student })).data;
  assert.deepEqual(inner.crumbs.map((c) => c.id), [f1, f2]);
  assert.equal(inner.items[0]!.name, "合照.jpg");
  assert.deepEqual(inner.deepItems, [], "最底層沒有更下面的");
  assert.equal((await call("DELETE", `/locker/folders/${f2}`, { token: student })).status, 200);
  assert.equal((await call<View>("GET", `/locker/view?owner=demo-student&folder=${f1}`, { token: student })).data.items.length, 1, "刪資料夾，檔案回上一層");

  // 全部資料夾（搬檔案選目的地用）；儲存櫃的檔案可以加入「我的清單」，刪掉後顯示已下架
  assert.deepEqual((await call<{ folders: { id: string; name: string }[] }>("GET", "/locker/folders?owner=demo-student", { token: student })).data.folders.map((f) => f.name), ["活動"]);
  const list = await call<{ id: string }>("POST", "/my-lists", { token: desk, body: { title: "收藏" } });
  assert.equal(list.status, 200, JSON.stringify(list.data));
  assert.equal((await call("PUT", `/my-lists/${list.data.id}/item`, { token: desk, body: { kind: "locker", ref: img.id } })).status, 200);
  const inList = (await call<{ items: { kind: string; title: string; subtitle: string; missing: boolean }[] }>("GET", `/my-lists/${list.data.id}`, { token: desk })).data.items[0]!;
  assert.equal(inList.title, "合照.jpg");
  assert.match(inList.subtitle, /測試學員的 Line儲存櫃・照片/);
  assert.equal(inList.missing, false);

  // 共同協作者：邀請連結加入（任何獎銜）；協作者可以上傳，不能改權限；他的 LINE 傳進主人的儲存櫃
  assert.equal((await call("POST", "/locker/invite", { token: silver, body: { owner: "demo-student" } })).status, 403);
  const t = (await call<{ token: string }>("POST", "/locker/invite", { token: student, body: { owner: "demo-student" } })).data.token;
  assert.equal((await call<{ ok: boolean; ownerName: string }>("GET", `/locker/join?t=${t}`)).data.ownerName, "測試學員");
  assert.equal((await call("POST", "/locker/join", { token: silver, body: { t } })).status, 200);
  assert.deepEqual((await call<Mine>("GET", "/locker/mine", { token: silver })).data.collab, [{ ownerSub: "demo-student", ownerName: "測試學員" }]);
  assert.equal((await call("POST", "/locker/links", { token: silver, body: { owner: "demo-student", url: "https://test.tw/abc", name: "協作者加的" } })).status, 200);
  assert.equal((await call("POST", "/locker/links", { token: silver, body: { owner: "demo-student", url: "javascript:alert(1)" } })).status, 400, "只收 http/https");
  await hook([msg("U2", "m8", { type: "text", text: "嗨" })]);
  const code2 = /line-bind\?c=(\w+)/.exec(replies.at(-1)!)![1]!;
  await call("POST", "/line/bind", { token: silver, body: { code: code2 } });
  await hook([msg("U2", "m9", { type: "image" })]);
  v = (await call<View>("GET", "/locker/view?owner=demo-student", { token: student })).data;
  assert.equal(v.locker.counts.image, 2, "協作者用 LINE 傳的照片進了主人的儲存櫃");
  assert.equal(v.locker.members?.length, 1);
  assert.ok(v.items.some((x) => x.by === "測試學員（銀章）"));
  // 別的會員也存過一樣的：列出本名
  await env.DB.prepare("INSERT INTO lockers (owner_sub, owner_name) VALUES ('demo-x', '王小明')").run();
  await env.DB.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, url, source) VALUES ('xlink1', 'demo-x', '', 'link', 'x', 'https://example.com/page', 'upload')").run();
  const myLink = v.items.find((x) => x.url === "https://example.com/page")!.id;
  assert.deepEqual(await sameElsewhere(env.DB, myLink), ["王小明"]);
  await env.DB.prepare("DELETE FROM locker_items WHERE id = 'xlink1'").run();
  await env.DB.prepare("DELETE FROM lockers WHERE owner_sub = 'demo-x'").run();
  // 沒資格、也不是協作者的人傳 LINE：不收，回覆原因
  await hook([msg("U3", "m10", { type: "text", text: "嗨" })]);
  await call("POST", "/line/bind", { token: desk, body: { code: /line-bind\?c=(\w+)/.exec(replies.at(-1)!)![1]! } });
  await new Promise((r) => setTimeout(r, 5));
  await hook([msg("U3", "m11", { type: "text", text: "https://example.com/z" })]);
  assert.match(replies.at(-1)!, /白金/, "回覆只開放白金以上");
  // 移除協作者
  assert.equal((await call("DELETE", "/locker/members/demo-silver?owner=demo-student", { token: student })).status, 200);
  assert.equal((await call("POST", "/locker/links", { token: silver, body: { owner: "demo-student", url: "https://test.tw/x" } })).status, 403);

  // 在行動大學直接上傳、刪除（雲端儲存一起清掉）
  const up = await call<{ id: string }>("PUT", "/locker/upload?owner=demo-student&name=" + encodeURIComponent("手動.jpg") + "&type=image/jpeg", { token: student, bytes: new Uint8Array([...jpeg, 1, 2, 3, 4]), headers: { "content-length": String(jpeg.byteLength + 4) } });
  assert.equal(up.status, 200);
  const keysBefore = bucket._keys().length;
  assert.equal((await call("DELETE", `/locker/items/${up.data.id}`, { token: silver })).status, 403);
  assert.equal((await call("DELETE", `/locker/items/${up.data.id}`, { token: student })).status, 200);
  assert.equal(bucket._keys().length, keysBefore - 1, "檔案從雲端儲存刪掉");

  // 後台統計
  assert.equal((await call("GET", "/admin/locker/stats", { token: student })).status, 403);
  const stats = (await call<{ rows: { ownerSub: string; bytes: number; counts: Record<string, number>; lineBound: boolean }[]; totalBytes: number }>("GET", "/admin/locker/stats", { token: admin })).data;
  assert.equal(stats.rows[0]!.ownerSub, "demo-student");
  assert.equal(stats.rows[0]!.lineBound, true);
  assert.ok(stats.totalBytes > 0);

  // 綁定改成傳會員編號＋在行動大學按「是我」（杜杜龍 2026-12-12）：傳編號只送出申請，別人知道編號也綁不上去
  setBindResolver(async (_e, code) => (code === "TW9475831" ? ["demo-president"] : code === "TW1234567" ? ["demo-silver", "demo-desk"] : []));
  await hook([msg("U9", "m20", { type: "text", text: "TW0000000" })]);
  assert.match(replies.at(-1)!, /找不到這個會員編號/);
  await hook([msg("U9", "m21", { type: "text", text: "1234567" })]);
  assert.match(replies.at(-1)!, /夫妻共用.*-1 或 -2/, "夫妻共用編號要加 -1／-2");
  await hook([msg("U9", "m22", { type: "text", text: " 9475831 " })]);
  assert.match(replies.at(-1)!, /已收到綁定申請/, "沒打國碼也認得");
  let me = (await call<Mine & { bindRequests: { id: string; chat: string }[] }>("GET", "/locker/mine", { token: president })).data;
  assert.equal(me.lines.length, 0, "還沒按「是我」不會綁定");
  assert.equal(me.bindRequests.length, 1);
  assert.equal(me.bindRequests[0]!.chat, "line");
  assert.equal((await call("POST", `/locker/bind-requests/${me.bindRequests[0]!.id}`, { token: student, body: { accept: true } })).status, 404, "別人不能幫我按是我");
  const ok1 = await call<Mine & { bindRequests: { id: string; chat: string }[] }>("POST", `/locker/bind-requests/${me.bindRequests[0]!.id}`, { token: president, body: { accept: true } });
  assert.equal(ok1.status, 200, JSON.stringify(ok1.data));
  me = ok1.data;
  assert.equal(me.lines.length, 1, "按「是我」就綁定");
  assert.equal(me.bindRequests.length, 0);
  await hook([msg("U9", "m23", { type: "text", text: "TW9475831" })]);
  assert.match(replies.at(-1)!, /已經綁定好了/);
  await hook([msg("U8", "m24", { type: "text", text: "tw9475831" })]);
  me = (await call<Mine & { bindRequests: { id: string; chat: string }[] }>("GET", "/locker/mine", { token: president })).data;
  me = (await call<Mine & { bindRequests: { id: string; chat: string }[] }>("POST", `/locker/bind-requests/${me.bindRequests[0]!.id}`, { token: president, body: { accept: false } })).data;
  assert.equal(me.lines.length, 1, "按「不是我」不綁定");
  assert.equal(me.bindRequests.length, 0, "申請刪掉");
  await hook([msg("U8", "m25", { type: "text", text: "TW1234567-2" })]);
  assert.match(replies.at(-1)!, /已收到綁定申請/);
  assert.equal((await env.DB.prepare("SELECT member_sub FROM locker_bind_requests WHERE chat_user_id = 'U8'").first<{ member_sub: string }>())?.member_sub, "demo-silver", "-2＝排序後第二位（和網址的 -1／-2 一致）");
  setBindResolver(null);

  // 解除綁定
  assert.equal((await call<Mine>("DELETE", "/line/bind", { token: student })).data.lines.length, 0);
  setLineFetch(null);
  setLockerFetch(null);
});

test("Line儲存櫃搜尋：檔名、文字內容、日期；範圍預設只搜這個儲存櫃、可切全網站並記住；看不到的儲存櫃不會出現", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: memR2() };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const token = (await call<{ token: string }>("POST", "/auth/demo", { body: { sub: "demo-desk" } })).data.token;
  const db = env.DB;
  for (const [o, n, v] of [["demo-desk", "小學生", "public"], ["other-open", "公開人", "public"], ["other-closed", "不公開人", "private"]] as const) await db.prepare("INSERT INTO lockers (owner_sub, owner_name, visibility) VALUES (?, ?, ?)").bind(o, n, v).run();
  await db.prepare("INSERT INTO locker_folders (id, owner_sub, parent_id, name) VALUES ('f1', 'demo-desk', '', '成交百寶箱'), ('f2', 'demo-desk', 'f1', '紐崔萊')").run();
  const add = (id: string, owner: string, folder: string, kind: string, name: string, extra: { url?: string; body?: string; at?: string } = {}) =>
    db.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, url, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(id, owner, folder, kind, name, extra.url ?? null, extra.body ?? "", extra.at ?? "2026-12-01T02:00:00.000Z").run();
  await add("a1", "demo-desk", "f2", "link", "紐崔萊蛋白素介紹", { url: "https://example.com/protein" });
  await add("a2", "demo-desk", "", "file", "筆記.txt", { body: "今天學到 100%_有效 的跟進方法，記得明天打電話", at: "2026-12-11T18:30:00.000Z" }); // 台灣時間 12/12
  await add("b1", "other-open", "", "link", "紐崔萊早餐食譜", { url: "https://example.com/b" });
  await add("c1", "other-closed", "", "link", "紐崔萊秘密", { url: "https://example.com/c" });
  type S = { scope: string; items: { id: string; ownerName: string; folderName: string; snippet?: string }[]; folders: { id: string; name: string }[] };
  const find = async (q: string, scope = "", t: string | undefined = token) => (await call<S>("GET", `/locker/search?owner=demo-desk&q=${encodeURIComponent(q)}${scope ? `&scope=${scope}` : ""}`, { token: t })).data;

  let r = await find("紐崔萊");
  assert.equal(r.scope, "own", "預設只搜這個儲存櫃");
  assert.deepEqual(r.items.map((x) => x.id), ["a1"]);
  assert.equal(r.items[0]!.folderName, "紐崔萊");
  assert.deepEqual(r.folders.map((f) => f.id), ["f2"], "資料夾名稱符合也列出");
  r = await find("跟進");
  assert.deepEqual(r.items.map((x) => x.id), ["a2"], "找得到文字檔內容");
  assert.match(r.items[0]!.snippet ?? "", /跟進方法/);
  assert.deepEqual((await find("100%_")).items.map((x) => x.id), ["a2"], "% 和 _ 當成一般字");
  assert.deepEqual((await find("%")).items.map((x) => x.id), ["a2"]);
  assert.deepEqual((await find("2026-12-12")).items.map((x) => x.id), ["a2"], "日期用台灣時間");
  assert.deepEqual((await find("12/12")).items.map((x) => x.id), ["a2"]);
  assert.deepEqual((await find("2026/12")).items.map((x) => x.id).sort(), ["a1", "a2"]);
  assert.deepEqual((await find("紐崔萊 protein")).items.map((x) => x.id), ["a1"], "多個字要全部符合");
  assert.deepEqual((await find("")).items, [], "沒有搜尋字不列東西");

  // 全網站：別人的儲存櫃只找得到「公開給所有會員」的檔案（金章不是白金以上）
  r = await find("紐崔萊", "all");
  assert.deepEqual(r.items.map((x) => x.id).sort(), ["a1"], "別人沒公開的不出現");
  await db.prepare("UPDATE locker_items SET public = 1 WHERE id = 'b1'").run();
  r = await find("紐崔萊", "all");
  assert.deepEqual(r.items.map((x) => x.id).sort(), ["a1", "b1"], "公開的才出現");
  assert.equal(r.items.find((x) => x.id === "b1")!.ownerName, "公開人");
  assert.equal((await find("紐崔萊")).scope, "own", "沒按儲存就不會改掉記住的範圍");
  assert.equal((await call("PUT", "/locker/search-scope", { token, body: { scope: "all" } })).status, 200);
  assert.equal((await find("紐崔萊")).scope, "all", "記住的範圍");
  assert.equal((await call("PUT", "/locker/search-scope", { token, body: { scope: "x" } })).status, 400);
  assert.equal((await call("PUT", "/locker/search-scope", { body: { scope: "all" } })).status, 401, "訪客不能存");
  // 訪客看不到儲存櫃，也不能搜尋
  assert.equal((await call("GET", "/locker/search?owner=demo-desk&q=x")).status, 403);
  assert.equal((await call("GET", "/locker/search?owner=nobody&q=x", { token })).status, 404);
});

test("Line儲存櫃海報辨識：只辨識 LINE 傳來的照片、可用開關關掉、搜尋找得到、中心管理者可放到中心 EDM", async () => {
  const { runAiBatch } = await import("../src/ai-batch.ts");
  const { saveSearchSettings } = await import("../src/search-settings.ts");
  const bucket = memR2();
  let aiCalls = 0;
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: bucket, AI: { run: async () => (aiCalls++, { response: JSON.stringify({ text: "新竹中心 創業說明會\n12月20日 晚上7:30\n主講：王大明 鑽石", event_date: null }) }) } as unknown as Env["AI"] };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const [admin, desk] = await Promise.all([login("demo-admin"), login("demo-desk")]);
  const db = env.DB;
  await db.prepare("INSERT INTO lockers (owner_sub, owner_name, visibility) VALUES ('demo-desk', '櫃檯', 'public')").run();
  for (const [id, source] of [["p1", "line"], ["p2", "upload"]] as const) {
    await bucket.put(`locker/demo-desk/${id}.jpg`, jpeg as never, { httpMetadata: { contentType: "image/jpeg" } });
    await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, r2_key, mime, bytes, source, created_at) VALUES (?, 'demo-desk', 'image', ?, ?, 'image/jpeg', 64, ?, '2026-12-10T02:00:00.000Z')").bind(id, `${id}.jpg`, `locker/demo-desk/${id}.jpg`, source).run();
  }
  // 開關關掉：不辨識
  await saveSearchSettings(db, { aiOnEdm: false, photoOcrEnabled: false, aiOnScene: false, aiOnLocker: false });
  await runAiBatch(env, db, { budgetSec: 30 });
  assert.equal(aiCalls, 0, "開關關掉就不辨識");
  await saveSearchSettings(db, { aiOnLocker: true });
  const r = await runAiBatch(env, db, { budgetSec: 30 });
  assert.equal(r.done, 1);
  assert.equal(aiCalls, 1, "只辨識 LINE 傳來的那一張");
  const row = await db.prepare("SELECT ocr_status AS s, ocr_text AS t, event_date AS d FROM locker_items WHERE id = 'p1'").first<{ s: string; t: string; d: string | null }>();
  assert.equal(row!.s, "done");
  assert.match(row!.t, /創業說明會/);
  assert.equal(row!.d, "2026-12-20", "年份取離上傳日最近的");
  assert.equal((await db.prepare("SELECT ocr_status AS s FROM locker_items WHERE id = 'p2'").first<{ s: string }>())!.s, "", "在行動大學上傳的不辨識");
  // 搜尋找得到海報文字與活動日期；清單帶活動日期
  type S = { items: { id: string; eventDate?: string; snippet?: string }[] };
  const find = async (q: string) => (await call<S>("GET", `/locker/search?owner=demo-desk&q=${encodeURIComponent(q)}`, { token: desk })).data.items;
  assert.deepEqual((await find("創業說明會")).map((x) => x.id), ["p1"]);
  assert.equal((await find("王大明"))[0]!.eventDate, "2026-12-20");
  assert.deepEqual((await find("12/20")).map((x) => x.id), ["p1"], "用活動日期也找得到");
  // 放到中心 EDM：超級管理員可以；沒有中心管理權限的人不行；不是照片不行
  assert.equal((await call("POST", "/locker/items/p1/to-edm", { token: desk, body: { center: "台北中心" } })).status, 403);
  const put = await call<{ id: string; center: string }>("POST", "/locker/items/p1/to-edm", { token: admin, body: { center: "台北中心" } });
  assert.equal(put.status, 200);
  const cm = await db.prepare("SELECT scope, owner_kind AS k, ocr_text AS t, event_date AS d, ocr_status AS s, r2_key FROM cover_media WHERE id = ?").bind(put.data.id).first<{ scope: string; k: string; t: string; d: string; s: string; r2_key: string }>();
  assert.deepEqual([cm!.scope, cm!.k, cm!.d, cm!.s], ["edm", "center", "2026-12-20", "done"]);
  assert.match(cm!.t, /創業說明會/);
  assert.ok(bucket._keys().includes(cm!.r2_key) && cm!.r2_key !== "locker/demo-desk/p1.jpg", "是複製一份，不是共用原檔");
  assert.equal(aiCalls <= 2, true, "已辨識的文字直接帶過去");
  await db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, url) VALUES ('l1', 'demo-desk', 'link', '連結', 'https://example.com')").run();
  assert.equal((await call("POST", "/locker/items/l1/to-edm", { token: admin, body: { center: "台北中心" } })).status, 400);
});

test("LINE 一定要回覆：不支援的訊息、大檔先回處理中、失敗附錯誤代碼", async () => {
  const bucket = memR2();
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: bucket, LINE_CHANNEL_SECRET: SECRET, LINE_CHANNEL_ACCESS_TOKEN: "tok", LINE_BOT_ID: "@testbot" };
  const replies: string[] = [];
  let contentCalls = 0;
  setLineBatchQuiet(20);
  setLineFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    if (u.includes("/message/reply")) return (replies.push((JSON.parse(String(init?.body)) as { messages: { text: string }[] }).messages[0]!.text), new Response("{}"));
    if (u.includes("/profile/")) return new Response(JSON.stringify({ displayName: "測試" }));
    if (/message\/\w+\/content$/.test(u)) return (contentCalls++, new Response("", { status: 404 })); // LINE 已經不保留
    return new Response("", { status: 404 });
  }) as typeof fetch);
  const hook = async (events: unknown[]) => {
    const raw = JSON.stringify({ destination: "x", events });
    return (await handleApi(new Request("https://learn.test/api/v2/line/webhook", { method: "POST", headers: { "content-type": "application/json", "x-line-signature": await sign(raw) }, body: raw }), env)).status;
  };
  const msg = (id: string, m: Record<string, unknown>) => ({ type: "message", replyToken: `rt-${id}`, source: { type: "user", userId: "U1" }, message: { id, ...m } });
  await env.DB.prepare("INSERT INTO line_binds (line_user_id, member_sub, line_name) VALUES ('U1', 'demo-president', '測試')").run();
  // 貼圖：不收，但要回覆
  assert.equal(await hook([msg("900000111111", { type: "sticker" })]), 200);
  assert.match(replies.at(-1)!, /貼圖.*不會存/s);
  assert.match(replies.at(-1)!, /LK-E06-111111（這種訊息不支援）/);
  // 大音檔（98MB）：不在當下處理，先回「已收到…處理中」，留給排程
  assert.equal(await hook([msg("900000222222", { type: "file", fileName: "演講錄音.mp3", fileSize: 98226287 })]), 200);
  assert.match(replies.at(-1)!, /已收到音檔「演講錄音\.mp3」/);
  assert.match(replies.at(-1)!, /10 分鐘內/);
  assert.equal(contentCalls, 0, "大檔不在收到當下下載");
  assert.equal((await env.DB.prepare("SELECT status FROM line_inbox WHERE message_id = '900000222222'").first<{ status: string }>())!.status, "pending");
  // 存不成功：回覆原因與可複製的錯誤代碼
  await env.DB.prepare("UPDATE line_inbox SET replied = 1").run();
  assert.equal(await hook([msg("900000333333", { type: "audio" })]), 200);
  assert.match(replies.at(-1)!, /沒有存成功/);
  assert.match(replies.at(-1)!, /錯誤代碼：LK-E02-333333（LINE 已經不保留這個檔案）\n可長按複製給管理員/);
  setLineFetch(null);
});

test("Line儲存櫃容量：依獎銜分級、特殊指定優先；使用規則要先看過", async () => {
  const { quotaFor, clearQuotaMemo } = await import("../src/core/locker-quota.ts");
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: memR2() };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const [admin, president, desk] = await Promise.all([login("demo-admin"), login("demo-president"), login("demo-desk")]);
  clearQuotaMemo();
  // 預設分級：15% 以上 2GB、白金以上 10GB、鑽石 20GB、皇冠大使不限
  const p = await quotaFor(env, env.DB, "demo-president");
  const d = await quotaFor(env, env.DB, "demo-desk");
  assert.equal(d.source, "tier");
  assert.equal(d.gb, 2, "金章（15% 以上、不到白金）2GB");
  assert.ok(p.gb === 10 || p.gb === 20 || p.gb === 0, "白金以上至少 10GB");
  // 特殊指定優先；只有超級管理員能設
  assert.equal((await call("PUT", "/admin/locker/quota", { token: desk, body: { sub: "demo-desk", gb: 50 } })).status, 403);
  assert.equal((await call("PUT", "/admin/locker/quota", { token: admin, body: { sub: "demo-desk", gb: 50, note: "特別開放" } })).status, 200);
  assert.deepEqual(await quotaFor(env, env.DB, "demo-desk"), { gb: 50, source: "override" });
  assert.equal((await call("PUT", "/admin/locker/quota", { token: admin, body: { sub: "demo-desk", gb: null } })).status, 200);
  assert.equal((await quotaFor(env, env.DB, "demo-desk")).source, "tier", "取消特殊指定＝回到依獎銜");
  // 後台改分級
  await call("PUT", "/admin/ui-config", { token: admin, body: { app: { lockerTiers: [{ rank: "Percent_15", gb: 5 }] } } });
  clearQuotaMemo();
  assert.equal((await quotaFor(env, env.DB, "demo-desk")).gb, 5);
  // 使用規則：沒看過＝termsOk false；按了之後 true
  type Mine = { termsOk?: boolean; locker: unknown };
  assert.equal((await call<Mine>("GET", "/locker/mine", { token: president })).data.termsOk, false);
  assert.equal((await call("POST", "/locker/terms", { token: president })).status, 200);
  assert.equal((await call<Mine>("GET", "/locker/mine", { token: president })).data.termsOk, true);
});

test("會員編號綁定：哪些文字算會員編號", () => {
  assert.deepEqual(parseMemberNumber("TW9475831"), { country: "TW", digits: "9475831", part: 0 });
  assert.deepEqual(parseMemberNumber(" tw 9475831-1 "), { country: "TW", digits: "9475831", part: 1 });
  assert.deepEqual(parseMemberNumber("９４７５８３１"), { country: "", digits: "9475831", part: 0 }, "全形數字也認");
  assert.equal(parseMemberNumber("我的編號 9475831"), null);
  assert.equal(parseMemberNumber("1234"), null, "太短不算");
  assert.equal(parseMemberNumber("TW9475831-3"), null);
});

test("微信儲存櫃：簽章驗證、只開放名單上的人、傳會員編號按是我綁定、照片與連結存進同一個儲存櫃（來源標微信）、客服訊息回報", async () => {
  const bucket = memR2();
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: bucket, WECHAT_APPID: "wxapp", WECHAT_SECRET: "wxsecret", WECHAT_TOKEN: "wxtoken" };
  const sent: string[] = [];
  let tokenCalls = 0;
  setLineBatchQuiet(20);
  setWechatFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    if (u.includes("/cgi-bin/token")) return (tokenCalls++, new Response(JSON.stringify({ access_token: "AT", expires_in: 7200 }), { headers: { "content-type": "application/json" } }));
    if (u.includes("/message/custom/send")) return (sent.push((JSON.parse(String(init?.body)) as { text: { content: string } }).text.content), new Response("{\"errcode\":0}", { headers: { "content-type": "application/json" } }));
    if (u.includes("/qrcode/create")) return new Response(JSON.stringify({ ticket: "t", url: "http://weixin.qq.com/q/abc" }), { headers: { "content-type": "application/json" } });
    if (u.startsWith("https://pic.test/")) return new Response(jpeg as unknown as BodyInit, { headers: { "content-type": "image/jpeg" } });
    return new Response("", { status: 404 });
  }) as typeof fetch);
  setLockerFetch((async () => new Response("<html><head><title>微信網頁</title></head></html>", { headers: { "content-type": "text/html" } })) as typeof fetch);
  setBindResolver(async (_e, code) => (code === "TW7777777" ? ["demo-president"] : code === "TW8888888" ? ["demo-student"] : []));
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    const text = await res.text();
    return { status: res.status, data: (text.startsWith("{") ? JSON.parse(text) : text) as T };
  };
  const sig = async (ts: string, nonce: string, token = "wxtoken") => [...new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode([token, ts, nonce].sort().join(""))))].map((b) => b.toString(16).padStart(2, "0")).join("");
  let n = 0;
  const wx = async (fields: Record<string, string>, badSig = false) => {
    const ts = String(1700000000 + ++n);
    const s = await sig(ts, "nn", badSig ? "wrong" : "wxtoken");
    const xml = `<xml><ToUserName><![CDATA[gh_test]]></ToUserName><FromUserName><![CDATA[${fields.from ?? "OPEN1"}]]></FromUserName><CreateTime>${ts}</CreateTime>${Object.entries(fields).filter(([k]) => k !== "from").map(([k, v]) => `<${k}><![CDATA[${v}]]></${k}>`).join("")}</xml>`;
    const res = await handleApi(new Request(`https://learn.test/api/v2/wechat/webhook?signature=${s}&timestamp=${ts}&nonce=nn`, { method: "POST", headers: { "content-type": "text/xml" }, body: xml }), env);
    const body = await res.text();
    return { status: res.status, text: /<Content><!\[CDATA\[([\s\S]*?)\]\]><\/Content>/.exec(body)?.[1] ?? body };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const [admin, president, student] = await Promise.all(["demo-admin", "demo-president", "demo-student"].map(login));

  // 測試號頁面按「提交」：簽章對才回 echostr
  const ts = "1700000000";
  assert.equal((await call("GET", `/wechat/webhook?signature=${await sig(ts, "x")}&timestamp=${ts}&nonce=x&echostr=hello`)).data, "hello");
  assert.equal((await call("GET", `/wechat/webhook?signature=bad&timestamp=${ts}&nonce=x&echostr=hello`)).status, 401);
  assert.equal((await wx({ MsgType: "text", Content: "嗨" }, true)).status, 401, "收訊簽章不對要擋");

  // 加好友：說明用會員編號綁定
  assert.match((await wx({ MsgType: "event", Event: "subscribe" })).text, /會員編號/);
  // 不在名單上的會員：傳編號會被擋
  assert.match((await wx({ MsgType: "text", Content: "TW7777777", MsgId: "1" })).text, /只開放給受邀/);
  // 加進名單（超級管理員）
  assert.equal((await call("POST", "/admin/locker/wechat/members", { token: student, body: { sub: "demo-president", name: "測試會長" } })).status, 403);
  assert.equal((await call("POST", "/admin/locker/wechat/members", { token: admin, body: { sub: "demo-president", name: "測試會長" } })).status, 200);
  const adm = (await call<{ configured: boolean; webhookUrl: string; members: { sub: string; bound: boolean }[] }>("GET", "/admin/locker/wechat", { token: admin })).data;
  assert.equal(adm.configured, true);
  assert.equal(adm.webhookUrl, "https://learn.test/api/v2/wechat/webhook");
  assert.deepEqual(adm.members.map((m) => [m.sub, m.bound]), [["demo-president", false]]);
  // 名單外的人「我」頁沒有微信；名單上的人有（含 QR 碼）
  assert.equal((await call<{ wechat?: unknown }>("GET", "/locker/mine", { token: student })).data.wechat, undefined);
  type M = { lines: unknown[]; wechat?: { binds: { name: string }[]; qrUrl: string | null }; bindRequests: { id: string; chat: string }[] };
  assert.equal((await call<M>("GET", "/locker/mine", { token: president })).data.wechat?.qrUrl, "http://weixin.qq.com/q/abc");

  // 還沒綁定就傳照片：先保留、回覆綁定說明
  assert.match((await wx({ MsgType: "image", PicUrl: "https://pic.test/1.jpg", MediaId: "M1", MsgId: "2" })).text, /還沒有綁定.*會員編號/s);
  assert.match((await wx({ MsgType: "text", Content: "TW7777777", MsgId: "3" })).text, /已收到綁定申請/);
  let me = (await call<M>("GET", "/locker/mine", { token: president })).data;
  assert.equal(me.bindRequests[0]!.chat, "wechat");
  me = (await call<M>("POST", `/locker/bind-requests/${me.bindRequests[0]!.id}`, { token: president, body: { accept: true } })).data;
  assert.equal(me.wechat!.binds.length, 1, "微信綁定好了");
  assert.equal(me.lines.length, 0, "LINE 綁定清單不含微信");
  assert.match(sent.at(-1)!, /綁定完成/, "微信主動告知綁好了");
  // 綁定前保留的照片已存進儲存櫃，來源標微信
  type V = { items: { name: string; source: string; kind: string; url: string }[] };
  let v = (await call<V>("GET", "/locker/view?owner=demo-president", { token: president })).data;
  assert.equal(v.items.filter((i) => i.kind === "image").length, 1);
  assert.equal(v.items[0]!.source, "wechat");
  assert.match(v.items[0]!.name, /^微信照片_/);

  // 綁好後傳連結：背景存好，用客服訊息回報結果
  const r = await wx({ MsgType: "link", Title: "好文章", Url: "https://example.com/wx", MsgId: "4" });
  assert.equal(r.text, "success", "存檔的回報不用被動回覆");
  v = (await call<V>("GET", "/locker/view?owner=demo-president", { token: president })).data;
  assert.ok(v.items.some((i) => i.url === "https://example.com/wx" && i.source === "wechat"));
  assert.match(sent.at(-1)!, /已存進你的/);
  // 微信重送同一則：不重複處理
  const before = sent.length;
  await wx({ MsgType: "link", Title: "好文章", Url: "https://example.com/wx", MsgId: "4" });
  assert.equal(sent.length, before);
  // 聊天文字：回機器人說明
  assert.match((await wx({ MsgType: "text", Content: "你好", MsgId: "5" })).text, /這個微信是機器人/);
  // 檔案：微信收不到，請改用 LINE
  assert.match((await wx({ MsgType: "file", MsgId: "6" })).text, /改用 LINE/);
  assert.ok(tokenCalls <= 2, "連線憑證存起來重複用");
  // 從名單移除：之後傳的不收
  assert.equal((await call("DELETE", "/admin/locker/wechat/members/demo-president", { token: admin })).status, 200);
  assert.match((await wx({ MsgType: "link", Title: "x", Url: "https://example.com/y", MsgId: "7" })).text, /只開放給受邀/);
  // 解除微信綁定不影響 LINE
  await call("POST", "/admin/locker/wechat/members", { token: admin, body: { sub: "demo-president", name: "測試會長" } });
  assert.equal((await call<M>("DELETE", "/wechat/bind", { token: president })).data.wechat!.binds.length, 0);
  setWechatFetch(null);
  setLockerFetch(null);
  setBindResolver(null);
});

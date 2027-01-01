/** 圖片、縮圖、下載、聲音：舊網址一個字都不能變，圖一定出得來，沒有權限拿不到檔案。 */
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { fakeImages } from "../../../packages/devkit/src/index.ts";
import { audioUrl } from "../src/domains/media/audio.ts";
import { encodePng, imageSize, realImage, shrinkPixels } from "../src/domains/media/image.ts";
import { muxPlay, muxShotUrl } from "../src/domains/media/mux.ts";
import { net } from "../src/kernel/net.ts";
import { readRange } from "../src/domains/media/range.ts";
import { NoBrowser } from "../src/domains/media/shots.ts";
import { camera } from "../src/domains/media/frames.ts";
import { sameStill, stillSec, stillSrc } from "../src/shared.ts";
import { ORIGIN, type World, world } from "./world.ts";

const png = (w = 40, h = 30): Uint8Array => encodePng({ data: new Uint8ClampedArray(w * h * 4).fill(120), width: w, height: h });
const put = (w: World, key: string, type = "image/jpeg", bytes: Uint8Array = png()) => w.env.MEDIA.put(key, bytes, { httpMetadata: { contentType: type } });
const start = async () => {
  const IMAGES = fakeImages();
  const w = await world({ env: { IMAGES } });
  return Object.assign(w, { IMAGES });
};
const pub = (key: string, more = "") => `/api/v2/media/pub?k=${encodeURIComponent(key)}&v=1${more}`;

test("看檔案開頭就知道格式和寬高；縮小、包成 PNG 都對", () => {
  const b = png(64, 48);
  assert.equal(realImage(b), "png");
  assert.deepEqual(imageSize(b), { width: 64, height: 48 });
  assert.equal(realImage(new TextEncoder().encode("這不是圖片，只是一段文字")), null);
  const half = shrinkPixels({ data: new Uint8ClampedArray(8 * 8 * 4).fill(200), width: 8, height: 8 }, 4, 4);
  assert.deepEqual([half.width, half.height, half.data[0], half.data.length], [4, 4, 200, 64]);
});
test("公開圖片：原圖、縮圖、存好的縮圖；亂寫的網址拿不到", async () => {
  const w = await start();
  await put(w, "cover/c-night/a.jpg");
  const g = w.as("guest");
  const full = await g.raw(pub("cover/c-night/a.jpg"));
  assert.deepEqual([full.status, full.headers.get("content-type"), full.headers.get("cache-control")], [200, "image/jpeg", "public, max-age=31536000, immutable"]);
  const small = await g.raw(pub("cover/c-night/a.jpg", "&w=320&r=3"));
  assert.deepEqual([small.status, small.headers.get("content-type"), small.headers.get("x-thumb")], [200, "image/webp", "made"]);
  await w.drain();
  assert.equal((await g.raw(pub("cover/c-night/a.jpg", "&w=320&r=3"))).headers.get("x-thumb"), "stored", "第二次直接拿存好的");
  assert.equal(w.IMAGES.made.length, 1);
  assert.equal(w.one("SELECT n FROM thumb_use WHERE kind = 'cover'").n, 1);
  const face = await g.raw(pub("cover/c-night/a.jpg", "&w=160"));
  await face.arrayBuffer();
  assert.deepEqual({ ...w.IMAGES.made[1] }, { width: 160, height: 160, fit: "cover", gravity: "face", format: "image/webp", quality: 60 }, "頭像是正方形、對準臉");
  assert.equal((await g.raw(pub("cover/c-night/a.jpg", "&w=333"))).headers.get("content-type"), "image/jpeg", "沒有這種寬度就給原圖");
  for (const bad of ["audio/secret.mp3", "cover/../../x", "files/a/b.pdf", "cover/c-night/none.jpg", ""]) assert.equal((await g.raw(pub(bad))).status, 404, bad);
  assert.equal((await g.raw(pub("cover/c-night/a.jpg"), { method: "HEAD" })).status, 200, "只問檔頭也要可以");
});
test("搬家前做好的縮圖繼續用，改了畫質才重做", async () => {
  const w = await start();
  await put(w, "cover/c-night/a.jpg");
  await put(w, "thumbs/cover/c-night/a.jpg/1-320-webp-old1", "image/webp");
  w.env.DB.raw.exec(`INSERT INTO settings (key, value_json, ver, updated_at, by_id) VALUES ('thumbs', '{"kept":{"format":"webp","quality":60,"sig":"old1"}}', 1, '', '')`);
  assert.equal((await w.as("guest").raw(pub("cover/c-night/a.jpg", "&w=320"))).headers.get("x-thumb"), "stored");
  assert.equal(w.IMAGES.made.length, 0);
});
test("這個月的縮圖額度用完、縮圖壞掉：給原圖，而且不會被快取一年", async () => {
  const w = await start();
  w.env.DB.raw.exec(`INSERT INTO settings (key, value_json, ver, updated_at, by_id) VALUES ('thumbs', '{"monthly":1}', 1, '', '')`);
  await put(w, "cover/c-night/a.jpg");
  await put(w, "cover/c-night/b.jpg");
  const g = w.as("guest");
  assert.equal((await g.raw(pub("cover/c-night/a.jpg", "&w=320"))).headers.get("x-thumb"), "made");
  const no = await g.raw(pub("cover/c-night/b.jpg", "&w=320"));
  assert.deepEqual([no.status, no.headers.get("x-thumb"), no.headers.get("cache-control")], [200, "quota", "public, max-age=600"]);
  const w2 = await world({ env: { IMAGES: { input: () => { throw new Error("縮圖服務壞了"); } } as never } });
  await put(w2, "cover/c-night/a.jpg");
  const back = await w2.as("guest").raw(pub("cover/c-night/a.jpg", "&w=320"));
  assert.deepEqual([back.status, back.headers.get("x-thumb"), back.headers.get("cache-control")], [200, "fallback", "public, max-age=300"]);
});
test("分享預覽：LINE 看不懂的格式轉成 JPEG，轉不了就給網站圖", async () => {
  const w = await start();
  await put(w, "cover/c-night/a.webp", "image/webp");
  assert.equal((await w.as("guest").raw(pub("cover/c-night/a.webp", "&og=1"))).headers.get("content-type"), "image/jpeg");
  const w2 = await world();
  await put(w2, "cover/c-night/a.webp", "image/webp");
  const r = await w2.as("guest").raw(pub("cover/c-night/a.webp", "&og=1"));
  assert.deepEqual([r.status, r.headers.get("location")], [302, `${ORIGIN}/share-card.jpg?v=1`]);
});
test("分段讀檔", () => {
  assert.deepEqual(readRange("bytes=0-9", 100), { from: 0, to: 9 });
  assert.deepEqual(readRange("bytes=90-", 100), { from: 90, to: 99 });
  assert.deepEqual(readRange("bytes=-10", 100), { from: 90, to: 99 });
  assert.equal(readRange("bytes=100-", 100), "bad");
  assert.equal(readRange("items=1-2", 100), null);
});
test("下載：看得到才拿得到；連結只能用一次，同一個網路可以續傳；播放的連結可以重複讀", async () => {
  const w = await start();
  const file = w.one("SELECT a.id, a.file_key FROM attachments a JOIN lessons l ON l.id = a.lesson_id WHERE a.kind = 'file' AND l.course_id = 'c-night' LIMIT 1");
  await put(w, file.file_key, "application/pdf", new TextEncoder().encode("0123456789"));
  assert.equal((await w.as("guest").post(`/materials/${file.id}/open`)).status, 401);
  const r = await w.as("partner").post(`/materials/${file.id}/open`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.url, /^\/api\/v2\/media\/dl\?t=[\w-]{30,}$/);
  const g = w.as("guest");
  const head = await g.raw(r.body.url, { method: "HEAD" });
  assert.equal(head.status, 200, "只問檔頭不算用掉");
  const one = await g.raw(r.body.url);
  assert.deepEqual([one.status, await one.text(), one.headers.get("content-disposition")?.startsWith("attachment; filename*=UTF-8''")], [200, "0123456789", true]);
  assert.equal((await g.raw(r.body.url)).status, 410, "用過就失效");
  const more = await g.raw(r.body.url, { headers: { range: "bytes=5-" } });
  assert.deepEqual([more.status, await more.text(), more.headers.get("content-range")], [206, "56789", "bytes 5-9/10"]);
  assert.equal((await g.raw(r.body.url, { headers: { range: "bytes=5-", "cf-connecting-ip": "9.9.9.9" } })).status, 410, "換一個網路就不行");
  await w.drain();
  assert.equal(w.all("SELECT * FROM downloads").length, 1);
  const play = await w.as("partner").post(`/materials/${file.id}/open`, { play: true });
  for (let i = 0; i < 2; i++) assert.equal((await g.raw(play.body.url)).status, 200);
  await w.drain();
  assert.equal(w.all("SELECT * FROM downloads").length, 1, "在畫面裡看不算下載");
});
test("別人放上來的檔案在我們的網址打開：網頁檔一律變成下載，圖片裡的程式不會跑；PDF、影片照常看", async () => {
  const w = await start();
  const file = w.one("SELECT a.id, a.file_key FROM attachments a JOIN lessons l ON l.id = a.lesson_id WHERE a.kind = 'file' AND l.course_id = 'c-night' LIMIT 1");
  await put(w, file.file_key, "text/html", new TextEncoder().encode("<b>0123456789</b>"));
  const { body } = await w.as("partner").post(`/materials/${file.id}/open`, { play: true });
  const look = async (type: string) => {
    w.env.DB.raw.prepare("UPDATE download_tickets SET type = ?").run(type);
    const { headers } = await w.as("guest").raw(body.url);
    return { type: headers.get("content-type"), how: headers.get("content-disposition")?.split(";")[0], safe: headers.get("content-security-policy") };
  };
  for (const type of ["text/html", "text/html; charset=utf-8", "application/xhtml+xml", "text/xml", "text/javascript"]) assert.deepEqual(await look(type), { type: "application/octet-stream", how: "attachment", safe: "sandbox" }, type);
  assert.deepEqual(await look("image/svg+xml"), { type: "image/svg+xml", how: "inline", safe: "sandbox" });
  assert.deepEqual(await look("video/mp4"), { type: "video/mp4", how: "inline", safe: "sandbox" });
  assert.deepEqual(await look("application/pdf"), { type: "application/pdf", how: "inline", safe: null }, "瀏覽器的 PDF 閱讀器遇到 sandbox 會打不開");
  assert.equal((await look("application/pdf, text/html")).safe, "sandbox", "寫了兩種的不算 PDF");
  await put(w, "cover/c-night/a.svg", "image/svg+xml");
  assert.equal((await w.as("guest").raw(pub("cover/c-night/a.svg"))).headers.get("content-security-policy"), "sandbox");
});
test("短片第二次從機房快取拿：檔頭和第一次一模一樣", async () => {
  const w = await start();
  await put(w, "clip/c-night/a.mp4", "video/mp4");
  const box = new Map<string, Response>();
  const g = globalThis as { caches?: unknown };
  const had = Object.getOwnPropertyDescriptor(g, "caches");
  Object.defineProperty(g, "caches", { configurable: true, writable: true, value: { default: { match: async (r: Request) => box.get(r.url)?.clone(), put: async (url: string, r: Response) => void box.set(url, r) } } });
  try {
    const look = async () => {
      const res = await w.as("guest").raw("/api/v3/media/clip?k=clip%2Fc-night%2Fa.mp4");
      await w.drain();
      return ["content-type", "content-security-policy", "x-content-type-options", "cache-control", "accept-ranges", "content-length"].map((h) => res.headers.get(h));
    };
    const first = await look();
    assert.equal(box.size, 1, "放進快取了");
    assert.deepEqual(await look(), first);
    assert.deepEqual(first.slice(0, 3), ["video/mp4", "sandbox", "nosniff"]);
  } finally {
    if (had) Object.defineProperty(g, "caches", had);
    else delete g.caches;
  }
});
test("下載：鎖住的課、每天次數上限", async () => {
  const w = await start();
  w.env.DB.raw.exec("INSERT INTO attachments (id, lesson_id, name, kind, type, file_key, created_at) SELECT 'f-lock', id, '講義.pdf', 'file', 'pdf', 'materials/lock.pdf', '' FROM lessons WHERE course_id = 'c-class' LIMIT 1; UPDATE versions SET n = n + 1");
  const r = await w.as("partner").post("/materials/f-lock/open");
  assert.equal(r.status, 403);
  assert.ok(r.body.error.message.length > 3);
  const w2 = await start();
  w2.env.DB.raw.exec(`INSERT INTO settings (key, value_json, ver, updated_at, by_id) VALUES ('downloads', '{"dailyCount":1}', 1, '', '')`);
  const f = w2.one("SELECT a.id, a.file_key FROM attachments a JOIN lessons l ON l.id = a.lesson_id WHERE a.kind = 'file' AND l.course_id = 'c-night' LIMIT 1");
  await put(w2, f.file_key, "application/pdf");
  const a = await w2.as("partner").post(`/materials/${f.id}/open`);
  await (await w2.as("guest").raw(a.body.url)).arrayBuffer();
  await w2.drain();
  assert.equal((await w2.as("partner").post(`/materials/${f.id}/open`)).status, 429);
  assert.equal((await w2.as("super").post(`/materials/${f.id}/open`)).status, 200, "總部不限");
});
test("聲音檔：簽過的網址才能播，改一個字就不行", async () => {
  const w = await world({ env: { MEDIA_URL_SECRET: "test" } });
  await put(w, "audio/demo/a.mp3", "audio/mpeg", new TextEncoder().encode("abcdef"));
  const url = (await audioUrl(w.env, "audio/demo/a.mp3"))!;
  const g = w.as("guest");
  const r = await g.raw(url, { headers: { range: "bytes=-2" } });
  assert.deepEqual([r.status, await r.text()], [206, "ef"]);
  assert.equal((await g.raw(url.replace("a.mp3", "b.mp3"))).status, 403);
  assert.equal(await audioUrl(w.env, "files/secret.pdf"), null, "別的檔案不可以用這條路");
  assert.equal((await g.raw("/api/v2/media/file?k=x")).status, 410);
});
test("Mux：簽名網址，剪一段的參數要簽在裡面", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  const env = { MUX_SIGNING_KEY_ID: "k1", MUX_SIGNING_PRIVATE_KEY: Buffer.from(privateKey).toString("base64") } as never;
  const read = (u: string | null) => JSON.parse(Buffer.from(new URL(u!).searchParams.get("token")!.split(".")[1]!, "base64url").toString());
  const url = await muxPlay(env, "abc", { from: 10.7, to: 60.2, max: "720p" });
  assert.match(url!, /^https:\/\/stream\.mux\.com\/abc\.m3u8\?token=/);
  const t = read(url);
  assert.deepEqual([t.sub, t.aud, t.asset_start_time, t.asset_end_time, t.max_resolution], ["abc", "v", 10, 61, "720p"]);
  assert.equal(read(await muxPlay(env, "abc")).asset_start_time, undefined);
  assert.equal(read(await muxShotUrl(env, "abc", 12.3456)).time, "12.346");
  assert.equal(await muxPlay({} as never, "abc"), null, "沒設定金鑰就沒有網址");
});
test("上傳圖片：同一張只存一份；不是圖片擋下來；換掉的圖沒人用才進回收桶，滿 30 天才刪", async () => {
  const w = await start();
  const up = (who: string, body: BodyInit) => w.as(who).raw("/api/v3/images/cover?for=c-night", { method: "POST", body, headers: { "content-type": "image/png" } });
  assert.equal((await up("newbie", png() as BodyInit)).status, 403, "不能編課、也沒上台過的人不能上傳");
  assert.equal((await up("super", "這不是圖片，只是文字而已喔")).status, 400);
  const a = await (await up("super", png() as BodyInit)).json();
  assert.match(a.key, /^cover\/c-night\/\w+\.jpg$/);
  assert.deepEqual(await (await up("super", png() as BodyInit)).json().then((x: { key: string }) => x.key), a.key);
  assert.equal(w.all("SELECT * FROM images").length, 1);
  // 七天沒人用 → 回收桶；又被拿去用 → 不刪
  const { sweepNew, purgeTrash } = await import("../src/domains/media/store.ts");
  const { Job } = await import("../src/kernel/jobs.ts");
  const job = () => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
  w.env.DB.raw.exec("UPDATE images SET at = '2020-01-01T00:00:00.000Z'");
  assert.equal((await sweepNew(job())).note, "沒用到的 1 張");
  w.env.DB.raw.exec(`UPDATE courses SET cover_key = '${a.key}' WHERE id = 'c-night'; UPDATE file_trash SET purge_at = '2020-01-01T00:00:00.000Z'`);
  assert.equal((await purgeTrash(job())).note, "刪掉 0 個");
  assert.ok(await w.env.MEDIA.head(a.key), "還有人用，不可以刪");
  w.env.DB.raw.exec(`UPDATE courses SET cover_key = NULL; INSERT INTO file_trash (key, at, purge_at) VALUES ('${a.key}', '', '2020-01-01T00:00:00.000Z')`);
  await put(w, `thumbs/${a.key}/0-320-webp-x`);
  assert.equal((await purgeTrash(job())).note, "刪掉 1 個");
  assert.deepEqual((w.env.MEDIA as unknown as { keys(): string[] }).keys(), [], "縮圖也一起刪");
});
test("固定縮圖：抓哪一格；失敗往後延，最多五次", async () => {
  const x = { type: "youtube", ref: "v", start: null, end: null, thumbSec: null, aiSec: null };
  assert.deepEqual([stillSec(x), stillSec({ ...x, start: 100 }), stillSec({ ...x, start: 10, end: 20 }), stillSec({ ...x, start: 10, end: 90, aiSec: 50 }), stillSec({ ...x, start: 10, end: 40, aiSec: 50 }), stillSec({ ...x, thumbSec: 7.5, aiSec: 3 })], [20, 120, 15, 50, 30, 7.5]);
  assert.equal(stillSrc({ ...x, type: "gj" }), null);
  assert.ok(sameStill("youtube:v@20.0", "youtube:v@20") && !sameStill("youtube:v@20", "youtube:v@21") && !sameStill(null, null));
  const w = await start();
  const { dueStills } = await import("../src/domains/media/stills.ts");
  const { Job } = await import("../src/kernel/jobs.ts");
  const job = () => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
  const real = camera.shoot;
  try {
    w.env.DB.raw.exec("UPDATE lessons SET still_due = '2020-01-01T00:00:00.000Z' WHERE id = 'l-n1'");
    camera.shoot = async () => { throw new Error("擋住了"); };
    await dueStills(job());
    assert.deepEqual(w.one("SELECT still_tries, still_due > '2021' later FROM lessons WHERE id = 'l-n1'"), { still_tries: 1, later: 1 });
    w.env.DB.raw.exec("UPDATE lessons SET still_due = '2020-01-01T00:00:00.000Z', still_tries = 4 WHERE id = 'l-n1'");
    await dueStills(job());
    assert.deepEqual(w.one("SELECT still_tries, still_due FROM lessons WHERE id = 'l-n1'"), { still_tries: 5, still_due: null }, "第五次失敗就停");
    w.env.DB.raw.exec("UPDATE lessons SET still_due = '2020-01-01T00:00:00.000Z', still_tries = 0 WHERE id = 'l-n1'");
    camera.shoot = async () => { throw new NoBrowser("免費時數快用完了"); };
    assert.equal((await dueStills(job())).note, "抓到 0 張、失敗 0 張");
    assert.deepEqual(w.one("SELECT still_tries, still_due < '2021' due FROM lessons WHERE id = 'l-n1'"), { still_tries: 0, due: 1 }, "瀏覽器停了不算失敗，留著下次抓");
    camera.shoot = async () => png();
    assert.equal((await dueStills(job())).note, "抓到 1 張、失敗 0 張");
    const l = w.one("SELECT still_key, still_src, still_due FROM lessons WHERE id = 'l-n1'");
    assert.match(l.still_key, /^lesson\/l-n1\//);
    assert.equal(l.still_due, null);
  } finally {
    camera.shoot = real;
  }
});
test("指定的那一格：選好就先抓，發布馬上換好；先發布的抓到自己換；抓不到會說原因", async () => {
  const w = await start();
  const me = w.as("super");
  const real = camera.shoot;
  const ask = async (sec: number, more = {}) => (await me.post("/studio/frames", { media: "yt:demoVideo01", sec, ...more })).body as { state: string; tries: number; pic?: string; why?: string };
  const pick = async (sec: number | null, was: number | null) => (await me.post("/studio/courses/c-night/publish", { edits: { "l:l-n1.thumbSec": [was, sec] } })).body as { course: { doc: { lessons: Record<string, { sys: { still: string; stillSrc: string } }> } } };
  const now = () => w.one("SELECT still_key, still_src, still_due, still_tries FROM lessons WHERE id = 'l-n1'") as { still_key: string; still_src: string; still_due: string | null; still_tries: number };
  let shots = 0;
  try {
    camera.shoot = async () => (shots++, png());
    assert.equal((await ask(33)).state, "wait");
    await w.drain(true);
    const got = await ask(33);
    assert.equal(got.state, "done");
    assert.ok(got.pic!.includes("lesson%2F"));
    const { course } = await pick(33, null);
    assert.equal(course.doc.lessons["l-n1"]!.sys.stillSrc, "youtube:demoVideo01@33", "發布的回答裡就是新的那一格");
    assert.deepEqual([now().still_due, shots], [null, 1], "不用再抓一次");

    // 還沒抓好就發布：先等著，抓好自己換上去
    await pick(44, 33);
    assert.ok(now().still_due && now().still_src.endsWith("@33"));
    await w.drain(true);
    assert.deepEqual([now().still_src, now().still_due], ["youtube:demoVideo01@44", null]);

    // 一直抓不到：五次以後停下來，說得出原因；自己再選一次才重來
    camera.shoot = async () => { throw new Error("影片沒有這麼長"); };
    await pick(9999, 44);
    await w.drain(true);
    for (let i = 0; i < 4; i++) {
      w.env.DB.raw.exec("UPDATE jobs SET run_at = '2020-01-01T00:00:00.000Z' WHERE kind = 'media.frame'"); // 不用真的等
      w.jobs.sent.push({ job: "frame:yt:demoVideo01@9999" } as never);
      await w.drain(true);
    }
    assert.deepEqual(await ask(9999), { state: "fail", tries: 5, why: "影片沒有這麼長" });
    assert.deepEqual([now().still_due, now().still_tries], [null, 5]);
    assert.equal((await ask(9999, { again: true })).state, "wait");
  } finally {
    camera.shoot = real;
  }
  assert.equal((await w.as("newbie").post("/studio/frames", { media: "yt:demoVideo01", sec: 1 })).status, 403);
  assert.equal((await me.post("/studio/frames", { media: "r2:x", sec: 1 })).status, 400);
});
test("乾淨世界的封面由我們轉送，沒用過的影片沒有", async () => {
  const w = await start();
  const id = "1gabcdefghijklmnopqrst";
  w.env.DB.raw.exec(`INSERT INTO media (id, type, ref, poster) VALUES ('gj:${id}', 'gj', '${id}', 'https://x.cloudokyo.cloud/a.jpg')`);
  const real = net.fetch;
  try {
    net.fetch = async () => new Response(png() as BodyInit, { headers: { "content-type": "image/png" } });
    assert.equal((await w.as("guest").raw(`/api/v2/gj/${id}.jpg`)).status, 200);
    assert.equal((await w.as("guest").raw(`/api/v2/gj/${id}.jpg?og=1`)).headers.get("content-type"), "image/jpeg");
    assert.equal((await w.as("guest").raw("/api/v2/gj/1gzzzzzzzzzzzzzzzzzzzz.jpg")).status, 404);
  } finally {
    net.fetch = real;
  }
});

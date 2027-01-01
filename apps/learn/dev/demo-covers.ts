/** 本機示範：幾張封面、人物照，還有沒有人在用的照片和檔案。圖用程式畫的漸層，不用另外放檔案。 */
import { crc32, deflateSync } from "node:zlib";
import type { Env } from "../src/kernel/env.ts";

export type Rgb = [number, number, number];
/** 一張 PNG：左上到右下的漸層，中間一個圓，看得出裁切有沒有歪。 */
export function pic(width: number, height: number, from: Rgb, to: Rgb): Uint8Array {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  const r = Math.min(width, height) / 4;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const t = (x / width + y / height) / 2;
      const dot = (x - width / 2) ** 2 + (y - height / 2) ** 2 < r * r ? 60 : 0;
      for (let k = 0; k < 3; k++) rows[y * (width * 3 + 1) + 1 + x * 3 + k] = Math.min(255, from[k]! + (to[k]! - from[k]!) * t + dot);
    }
  const part = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(rows)), part("IEND", Buffer.alloc(0))]);
}
const [GREEN, GOLD, WINE, SEA, SAND]: Rgb[] = [[14, 92, 56], [214, 168, 60], [128, 32, 52], [24, 86, 140], [190, 170, 140]];

export async function seedCovers(env: Env): Promise<void> {
  const now = Date.now();
  const ago = (days: number) => new Date(now - days * 86_400_000).toISOString();
  const put = async (key: string, bytes: Uint8Array, type = "image/png") => {
    await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: type } });
    return key;
  };
  const run = (sql: string, ...v: (string | number | null)[]) => env.DB.prepare(sql).bind(...v).run();
  await run("UPDATE courses SET edm_key = ?, cover_key = ? WHERE id = 'c-free'", await put("edm/c-free/demo1.png", pic(600, 900, GREEN!, GOLD!)), await put("cover/c-free/demo1.png", pic(640, 360, GREEN!, GOLD!)));
  await run("UPDATE lessons SET cover_key = ? WHERE id = 'l-n4'", await put("lesson/c-night/demo2.png", pic(640, 360, SEA!, GREEN!)));
  await run("INSERT INTO person_photos (id, person_id, cover_key, orig_key, updated_at) VALUES ('demo-face', 'p3', ?, ?, ?)", await put("lesson/p3/demo3.png", pic(400, 400, WINE!, SAND!)), await put("lesson/p3/demo4.png", pic(600, 800, WINE!, SAND!)), ago(3));
  await run("INSERT INTO person_photos (id, person_id, cover_key, updated_at, hidden) VALUES ('demo-shy', 'p3', ?, ?, 1)", await put("hide/p3/demo5.png", pic(400, 400, SEA!, GOLD!)), ago(2));
  // 一門課很多張海報、系列也有兩張：看封面怎麼輪播；新人第一課有一支影片只放附件
  const [wide, tall, ...more] = await Promise.all([
    put("cover/c-class/demo10.png", pic(640, 360, GOLD!, WINE!)),
    ...[[GREEN, SAND], [SEA, GOLD], [WINE, SAND], [GOLD, GREEN], [SAND, SEA]].map(([a, b], i) => put(`edm/c-class/demo1${i + 1}.png`, pic(500, 707, a!, b!))),
  ]);
  await run("UPDATE courses SET cover_key = ?, edm_key = ?, posters_json = ?, about = '兩天一夜，從怎麼帶人開始，一步一步練習。' WHERE id = 'c-class'", wide!, tall!, JSON.stringify(more));
  await run("UPDATE series SET edm_key = ?, posters_json = ? WHERE id = 's-new'", tall!, JSON.stringify(more.slice(0, 2)));
  await run("INSERT INTO lessons (id, course_id, block_id, pos, title, play_id, media_id, minutes, as_file, created_at) SELECT 'l-new3', 'c-new', 'bk-new', 9, '器材示範短片', 'l-new3', 'yt:demoVideo09', 4, 1, created_at FROM courses WHERE id = 'c-new'");
  const loose: [string, string, number, Uint8Array?][] = [
    ["cover/c-old/demo5.png", "pic", 12, pic(640, 360, WINE!, GOLD!)], ["edm/c-old/demo6.png", "pic", 20, pic(500, 700, SEA!, GOLD!)], ["album/demo/demo7.png", "pic", 41, pic(480, 480, SAND!, GREEN!)],
    ["file/c-old/demo8.pdf", "file", 33], ["audio/c-old/demo9.mp3", "file", 60],
  ];
  for (const [key, kind, days, bytes] of loose) {
    await put(key, bytes ?? new Uint8Array(180_000), key.endsWith("pdf") ? "application/pdf" : key.endsWith("mp3") ? "audio/mpeg" : "image/png");
    await run("INSERT INTO loose_files (key, kind, bytes, at) VALUES (?, ?, ?, ?)", key, kind, (bytes?.length ?? 180_000) * 9, ago(days));
  }
  for (const [key, left] of [["cover/c-old/demo10.png", 26], ["series/s-old/demo11.png", 4]] as const) {
    const bytes = pic(640, 360, GOLD!, SEA!);
    await put(key, bytes);
    await run("INSERT INTO file_trash (key, bytes, reason, at, purge_at) VALUES (?, ?, 'replaced', ?, ?)", key, bytes.length * 9, ago(30 - left), new Date(now + left * 86_400_000).toISOString());
  }
  // AI 挑的封面：一支挑好了、一支沒挑成；還有一支怎麼抓都抓不到畫面。
  const cands = [];
  for (const [i, [from, to, why]] of ([[SEA, SAND, "人在正中間，表情自然"], [GREEN, SAND, "字卡很清楚"], [WINE, SEA, "畫面清晰"], [GOLD, GREEN, ""], [SAND, WINE, ""]] as [Rgb, Rgb, string][]).entries())
    cands.push({ key: await put(`aipick/lesson-l-n1/demo${i}.png`, pic(480, 270, from, to)), sec: 42.5 + i * 130, score: 91 - i * 12.4, ...(why ? { why } : {}) });
  const pick = (id: string, status: string, list: object[], note: string, days: number) =>
    run("INSERT INTO cover_picks (target, basis, status, picks_json, tries, note, at) SELECT 'lesson:' || l.id, m.type || ':' || m.ref || ':' || COALESCE(l.start_sec, '') || ':' || COALESCE(l.end_sec, ''), ?, ?, 2, ?, ? FROM lessons l JOIN media m ON m.id = l.media_id WHERE l.id = ?", status, JSON.stringify(list), note, ago(days), id);
  await pick("l-n1", "done", cands, "看了 10 格，AI 評了 5 格", 0.1);
  await pick("l-n2", "fail", [], "YouTube 不給看畫面", 2);
  await run("UPDATE lessons SET still_tries = 5, still_due = NULL WHERE id = 'l-n2'");
  await run("UPDATE versions SET n = n + 1 WHERE k = 'catalog'");
}

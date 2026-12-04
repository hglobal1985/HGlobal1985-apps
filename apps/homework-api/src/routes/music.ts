/**
 * 遊戲背景音樂（杜杜龍 2026-12-02）：音檔存 R2（music/<id>），D1 `music_tracks` 只存清單。
 * - 所有登入的人都能讀清單與音檔（App 隨機播放，音量固定原曲的 20%，這個比例寫在 App 的 lib/sound.ts）。
 * - 只有超級管理員能新增、刪除（後端驗證，前端藏按鈕不算權限）。
 */
import type { MusicTrack } from "../contract.ts";
import type { Env } from "../env.ts";
import { type Row, fail, now, on, rid, superAdmin } from "../core.ts";

export const MUSIC_MAX_BYTES = 20 * 1024 * 1024;
const TYPES = /^audio\/(mp4|x-m4a|m4a|aac|mpeg|mp3|ogg|webm|wav|x-wav|flac)$/;

const view = (r: Row): MusicTrack => ({ id: String(r.id), title: String(r.title), size: Number(r.size) });

/** 音樂清單（登入者與訪客共用；杜杜龍 2026-12-04：還沒登入的訪客也要有背景音樂，所以另開不需登入的 /public/music）。 */
export async function musicList(env: Env): Promise<{ tracks: MusicTrack[] }> {
  return { tracks: (await env.DB.prepare("SELECT id, title, size FROM music_tracks ORDER BY created_at, id").all<Row>()).results.map(view) };
}

/** 音檔本體（支援分段讀取，瀏覽器的音樂播放器需要）。 */
export async function musicFile(env: Env, id: string, req: Request, scope: "private" | "public" = "private"): Promise<Response> {
  const t = await env.DB.prepare("SELECT r2_key, content_type, size FROM music_tracks WHERE id = ?").bind(id).first<Row>();
  if (!t) fail(404, "找不到這首音樂");
  const size = Number(t!.size);
  const headers: Record<string, string> = { "content-type": String(t!.content_type), "accept-ranges": "bytes", "cache-control": `${scope}, max-age=3600`, "x-content-type-options": "nosniff" };
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range) {
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || end < start) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    const obj = await env.FILES.get(String(t!.r2_key), { range: { offset: start, length: end - start + 1 } });
    if (!obj) fail(404, "音檔已不存在");
    return new Response(obj!.body, { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  const obj = await env.FILES.get(String(t!.r2_key));
  if (!obj) fail(404, "音檔已不存在");
  return new Response(obj!.body, { headers: { ...headers, "content-length": String(size) } });
}

on("GET", "/music", async (c) => musicList(c.env));
on("GET", "/music/:id/file", async (c, [id], req) => musicFile(c.env, id!, req));

/** 新增音樂（超級管理員）：POST /admin/music?title=名稱，內容是音檔本身。 */
on("POST", "/admin/music", async (c, _p, req) => {
  if (!(await superAdmin(c))) fail(403, "只有超級管理員可以新增音樂");
  const type = (req.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (!TYPES.test(type)) fail(400, "請選擇音樂檔（m4a、mp3、aac、ogg、wav）");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length) fail(400, "檔案是空的");
  if (bytes.length > MUSIC_MAX_BYTES) fail(413, "音樂檔太大（上限 20 MB）");
  const title = (new URL(req.url).searchParams.get("title") ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 60) || "未命名音樂";
  const id = rid(12);
  const key = `music/${id}`;
  await c.env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });
  await c.env.DB.prepare("INSERT INTO music_tracks (id, title, r2_key, content_type, size, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, title, key, type, bytes.length, c.sub, now()).run();
  return { track: { id, title, size: bytes.length } satisfies MusicTrack };
});

on("DELETE", "/admin/music/:id", async (c, [id]) => {
  if (!(await superAdmin(c))) fail(403, "只有超級管理員可以刪除音樂");
  const t = await c.env.DB.prepare("SELECT r2_key FROM music_tracks WHERE id = ?").bind(id).first<Row>();
  if (!t) fail(404, "找不到這首音樂");
  await c.env.DB.prepare("DELETE FROM music_tracks WHERE id = ?").bind(id).run();
  await c.env.FILES.delete(String(t!.r2_key));
  return { ok: true };
});

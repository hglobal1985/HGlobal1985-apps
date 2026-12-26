/** 舊網址（/api/v2）：分享出去的、手機快取裡的都是這幾個，一個字都不可以改。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { row } from "../../kernel/db.ts";
import { type Routes, get } from "../../kernel/router.ts";
import { playAudio } from "./audio.ts";
import { playSmall } from "./clip.ts";
import { download } from "./dl.ts";
import { net } from "../../kernel/net.ts";
import { noFile, pub } from "./pub.ts";
import { makeJpeg } from "./thumbs.ts";

/** 乾淨世界影片的封面：由我們轉送，網址固定。只有站內用過的影片才有。 */
async function gjPoster(c: Ctx): Promise<Response> {
  const id = /^(\w{20,40})\.jpg$/.exec(c.params.file ?? "")?.[1];
  const m = id && (await row<{ poster: string | null }>(c.db, "SELECT poster FROM media WHERE id = ?", `gj:${id}`));
  const res = m && m.poster ? await net.fetch(m.poster, { signal: AbortSignal.timeout(8000) }).catch(() => null) : null;
  if (!res?.ok) return noFile();
  const type = res.headers.get("content-type") ?? "image/jpeg";
  if (!/^image\//i.test(type)) return void (await res.body?.cancel().catch(() => undefined)), noFile();
  const headers = { "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff", "content-security-policy": "sandbox" };
  if (c.q("og") !== "1" || type === "image/jpeg") return new Response(res.body, { headers: { ...headers, "content-type": type } });
  const jpeg = await makeJpeg(c.env, await res.arrayBuffer()).catch(() => null);
  return jpeg ? new Response(jpeg, { headers: { ...headers, "content-type": "image/jpeg" } }) : noFile();
}
export const compat: Routes = [
  get("/media/pub", "open", pub),
  get("/media/album", "open", (c) => playSmall(c, /^album\/[\w-]+\/[\w.-]+$/)),
  get("/media/dl", "open", download),
  get("/media/audio", "open", playAudio),
  // 更早以前只靠亂數保護的下載網址，轉傳出去別人也能下載，早就停用了。
  get("/media/file", "open", () => new Response("這個下載網址已停用。請回到行動大學，在課程頁重新按「下載」。", { status: 410, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } })),
  get("/gj/:file", "open", gjPoster),
];

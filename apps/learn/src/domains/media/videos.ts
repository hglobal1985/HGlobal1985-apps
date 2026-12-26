/** 一支影片的基本資料（標題、長度、比例、日期、還在不在）：YouTube、乾淨世界、Mux 同一種格式，記在 media 表。 */
import { type MediaInfo, isYoutubeId, twDay, videoLink } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, st } from "../../kernel/db.ts";
import type { Env } from "../../kernel/env.ts";
import { fail } from "../../kernel/http.ts";
import { GJ_GONE, gjExpand, gjFind } from "./ganjing.ts";
import { muxApi, muxReady } from "./mux.ts";
import { net, netJson } from "../../kernel/net.ts";

/** on＝發布或上傳日期；dead＝不能播的原因。 */
export type Found = MediaInfo & { on: string | null };

/** PT1H2M3S → 秒。 */
export function isoSeconds(d: string | undefined): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d ?? "");
  return m ? Number(m[1] ?? 0) * 86_400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0) : 0;
}
type YtItem = { id: string; snippet?: { publishedAt?: string; title?: string; liveBroadcastContent?: string }; contentDetails?: { duration?: string }; status?: { embeddable?: boolean; privacyStatus?: string }; player?: { embedWidth?: string; embedHeight?: string } };
export const YT_GONE = "YouTube 找不到這支影片（可能已刪除或設為私人）";
const yt = (id: string, more: Partial<Found>): Found => ({ id: `yt:${id}`, type: "youtube", ref: id, seconds: 0, ratio: null, title: "", poster: null, hls: null, dead: null, on: null, ...more });

/** YouTube 官方資料（一次 50 支只花 1 點額度）。null＝確定沒有這支；沒有在結果裡＝這次沒問到。 */
export async function youtubeFind(env: Env, ids: readonly string[]): Promise<Map<string, Found | null>> {
  const out = new Map<string, Found | null>();
  const list = [...new Set(ids)].filter(isYoutubeId);
  const key = env.YOUTUBE_API_KEY?.trim();
  for (let i = 0; key && i < list.length; i += 50) {
    const part = list.slice(i, i + 50);
    // maxHeight 是為了讓它回影片真正的寬高（直式還是橫式）。
    const got = await netJson<{ items?: YtItem[] }>(`https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status,player&maxHeight=720&id=${part.join(",")}&key=${encodeURIComponent(key)}`);
    if (!got?.items) continue;
    for (const id of part) out.set(id, null);
    for (const x of got.items) {
      const [w, h] = [Number(x.player?.embedWidth), Number(x.player?.embedHeight)];
      const at = Date.parse(x.snippet?.publishedAt ?? "");
      out.set(x.id, yt(x.id, { title: x.snippet?.title ?? "", seconds: isoSeconds(x.contentDetails?.duration), ratio: w > 0 && h > 0 ? w / h : null, on: Number.isNaN(at) ? null : twDay(at), dead: x.status?.embeddable === false ? "這支影片在 YouTube 設定成不能在別的網站播放" : null }));
    }
  }
  return out;
}
/** 沒有官方金鑰、或官方資料這次沒回時的備用：公開的 oEmbed 拿標題和比例，影片頁拿長度和日期。 */
async function youtubePage(id: string): Promise<Found | null | undefined> {
  const watch = `https://www.youtube.com/watch?v=${id}`;
  const [o, page] = await Promise.all([
    net.fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`, { signal: AbortSignal.timeout(8000) }).catch(() => null),
    net.fetch(watch, { headers: { "accept-language": "zh-TW,zh;q=0.9", "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", cookie: "SOCS=CAI" }, signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.text() : ""), () => ""),
  ]);
  if (!o) return undefined;
  if (o.status === 404 || o.status === 400) return null;
  const j = o.ok ? ((await o.json().catch(() => null)) as { title?: string; width?: number; height?: number } | null) : null;
  if (!j) return undefined;
  return yt(id, { title: j.title ?? "", ratio: j.width && j.height ? j.width / j.height : null, seconds: Number(/"lengthSeconds":"(\d+)"/.exec(page)?.[1] ?? 0), on: /"(?:publishDate|uploadDate)":"(\d{4}-\d{2}-\d{2})/.exec(page)?.[1] ?? null });
}
/** Mux 的播放編號 → 這支影片。 */
export async function muxFind(env: Env, ref: string): Promise<Found | null | undefined> {
  if (!muxReady(env)) return undefined;
  const a = await muxApi(env, "GET", `/video/v1/playback-ids/${encodeURIComponent(ref)}`);
  if (a.status === 404) return null;
  const asset = (a.json as { data?: { object?: { id?: string } } } | null)?.data?.object?.id;
  if (!asset) return undefined;
  const v = ((await muxApi(env, "GET", `/video/v1/assets/${encodeURIComponent(asset)}`)).json as { data?: { duration?: number; aspect_ratio?: string; created_at?: string | number; status?: string; meta?: { title?: string }; passthrough?: string } } | null)?.data;
  if (!v) return undefined;
  const [w, h] = (v.aspect_ratio ?? "").split(":").map(Number);
  const at = Number(v.created_at) * 1000;
  return { id: `mux:${ref}`, type: "mux", ref, seconds: Math.round(v.duration ?? 0), ratio: w && h ? w / h : null, title: v.meta?.title ?? v.passthrough ?? "", poster: null, hls: null, on: at ? twDay(at) : null, dead: v.status === "errored" ? "這支影片在 Mux 處理失敗，請重新上傳" : null };
}

/** 貼上的影片網址 → 這支影片的資料；不是影片網址回 null。壞掉、連不上直接說明原因。 */
export async function findVideo(b: Base, input: string): Promise<Found | null> {
  let link = videoLink(input);
  if (link?.type === "gj-short") {
    const to = (await gjExpand(link.ref)) ?? fail(502, "video_down", "乾淨世界現在連不上，請稍後再試");
    link = videoLink(to);
  }
  if (!link || (link.type !== "youtube" && link.type !== "gj")) return null;
  const { ref } = link;
  const got = link.type === "gj" ? (await gjFind([ref])).get(ref) : ((await youtubeFind(b.env, [ref])).get(ref) ?? (await youtubePage(ref)));
  if (got === undefined) return fail(502, "video_down", link.type === "gj" ? "乾淨世界現在連不上，請稍後再試" : "YouTube 現在連不上，請稍後再試");
  if (!got) return fail(404, "video_gone", link.type === "gj" ? GJ_GONE : YT_GONE);
  if (got.dead) return fail(400, "video_blocked", got.dead);
  return got;
}
/** 記進 media 表；已經有的只補新知道的。整份清單（幾百支）也是一句做完。 */
export const saveMedia = (b: Base, ...list: Found[]): Stmt =>
  st(
    b.db,
    `INSERT INTO media (id, type, ref, seconds, ratio, title, hls, poster, checked_at, dead_at, dead_why, created_at)
     SELECT v ->> 'id', v ->> 'type', v ->> 'ref', v ->> 'seconds', v ->> 'ratio', v ->> 'title', v ->> 'hls', v ->> 'poster', ?1, CASE WHEN v ->> 'dead' IS NULL THEN NULL ELSE ?1 END, COALESCE(v ->> 'dead', ''), ?1 FROM (SELECT value v FROM json_each(?2)) WHERE true
     ON CONFLICT(id) DO UPDATE SET seconds = COALESCE(NULLIF(excluded.seconds, 0), seconds), ratio = COALESCE(excluded.ratio, ratio), title = COALESCE(NULLIF(excluded.title, ''), title), hls = COALESCE(excluded.hls, hls), poster = COALESCE(excluded.poster, poster),
       checked_at = excluded.checked_at, dead_at = CASE WHEN excluded.dead_at IS NULL THEN NULL ELSE COALESCE(dead_at, excluded.dead_at) END, dead_why = excluded.dead_why`,
    b.now, JSON.stringify(list),
  );

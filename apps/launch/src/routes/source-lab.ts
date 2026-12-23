/**
 * 影片來源測試（杜杜龍 2026-12-23，短期測試用）：貼乾淨世界、Odysee（或拿來比對的 YouTube、Google 雲端硬碟）網址，查出影片資料給測試頁播放。
 * 只查不存：不寫資料庫、不會變成教材。決定全面使用或不使用後，整個檔案連同 app/admin/source-lab.tsx 一起移除。
 */
import type { Env } from "../d1.ts";
import { fail, requireSuperAdmin } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import { OUTSIDE_NAME } from "../contract/outside-video.ts";
import { signText } from "../core/locker.ts";
import { glossaryFixer } from "../core/glossary.ts";
import { driveMedia, findOutsideRef, GJ_VTT, parseVtt, readOutsideVideo } from "../core/outside-video.ts";
import { toTraditional } from "../core/tr-review.ts";
import type { LessonCaptions } from "../contract/transcribe.ts";

const driveSig = (env: Env, id: string, exp: number) => signText(env, `source-lab|${id}|${exp}`);

export const sourceLabRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/admin\/source-lab$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const ref = (await findOutsideRef(ctx.url.searchParams.get("url") ?? "").catch(() => fail(502, "outside_down", "乾淨世界現在連不上，請稍後再試"))) ?? fail(400, "bad_url", "請貼乾淨世界、Odysee、YouTube 或 Google 雲端硬碟「單一影片」的網址（不是頻道、播放清單、資料夾或首頁）");
      const video = await readOutsideVideo(ref, undefined, { youtube: ctx.env.YOUTUBE_API_KEY, drive: ctx.env.GOOGLE_DRIVE_API_KEY }).catch(() => fail(502, "outside_down", `${OUTSIDE_NAME[ref.source]}現在連不上，請稍後再試`));
      if (!video) return fail(404, "not_found", ref.source === "drive" ? "讀不到這個檔案：請確認是影片，而且共用設為「知道連結的任何人可檢視」" : "找不到這支影片：可能已刪除、設為私人，或這個網址不是影片");
      if (video.captions) video.captions.url = `/admin/source-lab/captions?u=${encodeURIComponent(video.captions.url)}`;
      if (!video.file) return video;
      const exp = Math.floor(Date.now() / 1000) + 86400;
      return { ...video, file: `${video.file}?e=${exp}&s=${await driveSig(ctx.env, video.id, exp)}` };
    },
  ],
  [
    "GET",
    /^\/admin\/source-lab\/captions$/,
    async (ctx): Promise<LessonCaptions> => {
      // 乾淨世界的字幕檔 → 和課程教材一樣的字幕格式，播放器就會套用每個人自己的「字幕設定」；簡體轉繁體、詞庫的錯字修正也一起套用。
      requireSuperAdmin(ctx);
      const url = ctx.url.searchParams.get("u") ?? "";
      if (!GJ_VTT.test(url)) return fail(400, "bad_url", "這不是乾淨世界的字幕檔");
      const [res, trad, fix] = await Promise.all([fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null), toTraditional(), glossaryFixer(ctx.db)]);
      if (!res?.ok) return fail(502, "outside_down", "乾淨世界的字幕現在讀不到，請稍後再試");
      const vtt = (await res.text()).slice(0, 2_000_000);
      const tidy = /[\u3040-\u30ff]/.test(vtt) ? fix : (t: string) => fix(trad(t)); // 有假名＝日文，漢字不轉
      return { enabled: true, defaultOn: true, size: 2, cues: parseVtt(vtt).map((c) => ({ ...c, t: tidy(c.t) })) };
    },
  ],
  [
    "GET",
    /^\/source-lab\/drive\/([\w-]{20,80})$/,
    async (ctx, [id]) => {
      // 影片元件沒辦法帶登入憑證，所以查影片時（已確認是超級管理員）發一個簽過名、一天後失效的網址；沒有簽名不轉送。
      const exp = Number(ctx.url.searchParams.get("e"));
      const sig = await driveSig(ctx.env, id!, exp);
      const key = ctx.env.GOOGLE_DRIVE_API_KEY;
      if (!key || !sig || sig !== ctx.url.searchParams.get("s") || !(exp > Date.now() / 1000)) return new Response("Not found", { status: 404 });
      const r = await driveMedia(id!, key, ctx.req.headers.get("range")).catch(() => null);
      if (!r || (!r.ok && r.status !== 416)) return void r?.body?.cancel(), new Response("Drive unavailable", { status: 502 });
      const headers = new Headers({ "accept-ranges": "bytes", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" });
      const type = r.headers.get("content-type") ?? "";
      headers.set("content-type", type.startsWith("video/") ? type : "video/mp4");
      for (const h of ["content-length", "content-range"]) if (r.headers.get(h)) headers.set(h, r.headers.get(h)!);
      return new Response(r.body, { status: r.status, headers });
    },
  ],
];

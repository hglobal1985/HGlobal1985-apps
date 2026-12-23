/**
 * 影片來源測試（杜杜龍 2026-12-23，短期測試用）：貼乾淨世界或 Odysee 網址，查出影片資料給測試頁播放。
 * 只查不存：不寫資料庫、不會變成教材。決定全面使用或不使用後，整個檔案連同 app/admin/source-lab.tsx 一起移除。
 */
import { fail, requireSuperAdmin } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import { outsideRef, readOutsideVideo } from "../core/outside-video.ts";

export const sourceLabRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/admin\/source-lab$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const ref = outsideRef(ctx.url.searchParams.get("url") ?? "") ?? fail(400, "bad_url", "請貼乾淨世界或 Odysee「單一影片」的網址（不是頻道或首頁）");
      const video = await readOutsideVideo(ref).catch(() => fail(502, "outside_down", `${ref.source === "odysee" ? "Odysee" : "乾淨世界"}現在連不上，請稍後再試`));
      return video ?? fail(404, "not_found", "找不到這支影片：可能已刪除、設為私人，或這個網址不是影片");
    },
  ],
];

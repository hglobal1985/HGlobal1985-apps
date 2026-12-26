/** 從 Mux 影片庫挑影片：帳號裡的影片一頁 50 支，標出哪幾支已經放在課程裡（只有超級管理員）。 */
import type { MuxItem, MuxPage } from "../../shared.ts";
import { fail } from "../../kernel/http.ts";
import { type Routes, get } from "../../kernel/router.ts";
import { muxList, muxReady } from "./mux.ts";

export const muxRoutes: Routes = [
  get("/admin/mux", "super", async (c): Promise<MuxPage> => {
    if (!muxReady(c.env)) return { ready: false, items: [], next: null };
    const [got, cat] = await Promise.all([muxList(c.env, c.q("after")), c.catalog()]);
    if (!got) return fail(502, "mux", "連不到 Mux，請稍後再試");
    const used = new Map<string, MuxItem["used"]>();
    for (const l of cat.lessons.values()) if (l.media?.type === "mux") used.set(l.media.ref, [...(used.get(l.media.ref) ?? []), { title: `${l.course.title}・${l.title}`, path: l.no ? `${l.course.path}?${l.no}` : l.course.path }]);
    const items = got.videos.map(({ ref, title, seconds, at, pic, ready }): MuxItem => ({
      ref, title: title || "沒有名稱", seconds, at, pic, used: (ref && used.get(ref)) || [],
      ...(!ready ? { why: "Mux 還在處理" } : !ref ? { why: "這支是公開影片，要先在 Mux 加上「簽名」的播放編號" } : {}),
    }));
    return { ready: true, items, next: got.next };
  }),
];

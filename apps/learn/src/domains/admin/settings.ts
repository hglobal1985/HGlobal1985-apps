/** 一般的設定頁共用的讀、存、修改紀錄、還原。別區自己有頁面的設定不用登記在這裡。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { fail, notFound } from "../../kernel/http.ts";
import type { Routes } from "../../kernel/router.ts";
import { get, post, put } from "../../kernel/router.ts";
import { backToSetting, loadSetting, saveSetting, settingLog } from "../../kernel/setting.ts";
import { type SettingKey, canPage, pageOf } from "../../shared.ts";

/** 一頁管哪幾項設定；page＝那一頁的代碼（誰可以用照那一頁）。第一項就是 GET、PUT 讀寫的那一項。 */
const GROUPS: Record<string, { page: string; keys: SettingKey[]; label?: string }> = {
  audience: { page: "audience", keys: ["audience", "topics"] },
  share: { page: "share", keys: ["share"], label: "已改分享文字" },
  quotes: { page: "quotes", keys: ["quotes"], label: "已改學習金句" },
  music: { page: "music", keys: ["music"], label: "已改背景音樂" },
  "center-tabs": { page: "center-tabs", keys: ["center_tabs"], label: "已改中心頁分頁" },
  albums: { page: "albums", keys: ["album"], label: "已改相簿設定" },
  "list-limits": { page: "list-limits", keys: ["lists"], label: "已改清單份數" },
  "me-tiles": { page: "me-tiles", keys: ["me_tiles"], label: "已改「我的」的格子" },
  heads: { page: "heads", keys: ["heads"], label: "已改找課的標題列" },
  tasks: { page: "tasks", keys: ["tasks"], label: "已改三件小事" },
  search: { page: "search", keys: ["search"], label: "已改搜尋設定" },
  switches: { page: "switches", keys: ["flags", "learn", "downloads"] },
  rank: { page: "rank", keys: ["rank"], label: "已改排行榜" },
  speech: { page: "speech.set", keys: ["speech"], label: "已改逐字稿設定" },
  "yt-audio": { page: "yt-audio", keys: ["ytAudio"], label: "已改取得聲音的設定" },
  chat: { page: "chat", keys: ["chat"], label: "已改會後會中心" },
  notices: { page: "notices", keys: ["notices"], label: "已改通知設定" },
  line: { page: "line", keys: ["line"], label: "已改官方 LINE" },
  locker: { page: "locker", keys: ["locker"], label: "已改雲端檔案" },
  channel: { page: "channel", keys: ["channel"], label: "已改頻道的排法" },
  "schedule-remind": { page: "schedule-remind", keys: ["schedule_remind"], label: "已改課表提醒" },
};
/** 這一項設定在哪一頁改；沒有自己的頁就空白。 */
export const settingPath = (key: string): string => pageOf(Object.values(GROUPS).find((g) => (g.keys as string[]).includes(key))?.page ?? "")?.path ?? "";
function groupOf(c: Ctx) {
  const g = Object.hasOwn(GROUPS, c.params["group"]!) ? GROUPS[c.params["group"]!]! : notFound("這一項設定");
  if (!canPage(c.me, g.page)) return fail(403, "forbidden", "這一頁不是你的職務在用");
  return g;
}

export const settingRoutes: Routes = [
  get("/admin/settings/:group", "page:today", async (c) => loadSetting(c, groupOf(c).keys[0]!)),
  put("/admin/settings/:group", "page:today", async (c) => {
    const g = groupOf(c);
    if (g.keys.length > 1) return fail(400, "bad", "這一頁有自己的儲存方式");
    const b = await c.body<{ change?: unknown; ver?: number; text?: string }>();
    return saveSetting(c, g.keys[0]!, b.change, b.ver, g.label, typeof b.text === "string" && b.text.trim() ? b.text.trim().slice(0, 200) : g.label);
  }),
  get("/admin/settings/:group/log", "page:today", async (c) => ({ items: await settingLog(c, groupOf(c).keys) })),
  post("/admin/settings/:group/back", "page:today", async (c) => {
    const { id } = await c.body<{ id?: string }>();
    return { undo: await backToSetting(c, groupOf(c).keys, String(id ?? "")) };
  }),
];

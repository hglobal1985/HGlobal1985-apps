/** 一般的設定頁共用的讀、存、修改紀錄、還原。別區自己有頁面的設定不用登記在這裡。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { fail, notFound } from "../../kernel/http.ts";
import type { Routes } from "../../kernel/router.ts";
import { get, post, put } from "../../kernel/router.ts";
import { backToSetting, loadSetting, saveSetting, settingLog } from "../../kernel/setting.ts";
import { type SettingKey, canPage, pageOf } from "../../shared.ts";

/** 一頁管哪幾項設定；page＝那一頁的代碼（誰可以用照那一頁）。第一項就是 GET、PUT 讀寫的那一項。own＝那一頁自己讀、自己存，這裡只給修改紀錄和還原。 */
const GROUPS: Record<string, { page: string; keys: SettingKey[]; label?: string; own?: true }> = {
  audience: { page: "audience", keys: ["audience", "topics"] },
  share: { page: "share", keys: ["share"], label: "已改分享文字" },
  quotes: { page: "quotes", keys: ["quotes"], label: "已改學習金句" },
  music: { page: "music", keys: ["music"], label: "已改背景音樂" },
  festivals: { page: "festivals", keys: ["festivals"], label: "已改節日佈景" },
  "center-tabs": { page: "center-tabs", keys: ["center_tabs"], label: "已改中心頁分頁" },
  albums: { page: "albums", keys: ["album"], label: "已改相簿設定" },
  "me-tiles": { page: "me-tiles", keys: ["me_tiles"], label: "已改「我的」的格子" },
  heads: { page: "heads", keys: ["heads"], label: "已改找課的標題列" },
  cards: { page: "cards", keys: ["ribbons", "tiles"] },
  tasks: { page: "tasks", keys: ["tasks"], label: "已改三件小事" },
  search: { page: "search", keys: ["search"], label: "已改搜尋設定" },
  switches: { page: "switches", keys: ["flags", "learn", "downloads", "screen"] },
  rank: { page: "rank", keys: ["rank"], label: "已改排行榜" },
  "reels-settings": { page: "reels-settings", keys: ["reels"], label: "已改短影音設定" },
  nas: { page: "nas", keys: ["nas"], label: "已改 NAS 影片庫的設定" },
  speech: { page: "speech.set", keys: ["speech"], label: "已改逐字稿設定" },
  trims: { page: "trims.set", keys: ["trims"], label: "已改切頭尾的設定" },
  "yt-audio": { page: "yt-audio", keys: ["ytAudio"], label: "已改取得聲音的設定" },
  chat: { page: "chat", keys: ["chat"], own: true },
  notices: { page: "notices", keys: ["notices"], own: true },
  line: { page: "line", keys: ["line"], own: true },
  locker: { page: "locker", keys: ["locker"], own: true },
  channel: { page: "channel", keys: ["channel"], own: true },
  "schedule-remind": { page: "schedule-remind", keys: ["schedule_remind"], own: true },
  "cover-ai": { page: "cover-ai", keys: ["coverAi"], label: "已改 AI 挑封面的設定" },
  posters: { page: "posters", keys: ["posterFields"], label: "已改海報要抓的欄位" },
  covers: { page: "cover-rules", keys: ["thumbs"], label: "已改縮圖設定" },
  previews: { page: "previews", keys: ["docs"], label: "已改讀插圖的設定" },
  ask: { page: "ask", keys: ["ask"], label: "已改問 AI 的設定" },
  spend: { page: "cost", keys: ["spend"], label: "已改會多花錢的開關" },
};
/** 這一項設定在哪一頁改；沒有自己的頁就空白。 */
export const settingPath = (key: string): string => pageOf(Object.values(GROUPS).find((g) => (g.keys as string[]).includes(key))?.page ?? "")?.path ?? "";
function groupOf(c: Ctx) {
  const g = Object.hasOwn(GROUPS, c.params["group"]!) ? GROUPS[c.params["group"]!]! : notFound("這一項設定");
  if (!canPage(c.me, g.page)) return fail(403, "forbidden", "這一頁不是你的職務在用");
  return g;
}
/** 可以從這裡讀、存的；自己有網址的那幾頁不行（它們存的時候還要多檢查）。 */
function openGroup(c: Ctx) {
  const g = groupOf(c);
  return g.own ? notFound("這一項設定") : g;
}

export const settingRoutes: Routes = [
  get("/admin/settings/:group", "page:today", async (c) => loadSetting(c, openGroup(c).keys[0]!)),
  put("/admin/settings/:group", "page:today", async (c) => {
    const g = openGroup(c);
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

/** 逐字稿、重點卡、小測驗、問課程、問 AI 講師、AI 使用次數（負責：4 編）。 */
import { type AiUse, isAiUse } from "../../shared.ts";
import type { Domain } from "../../kernel/domain.ts";
import { rows } from "../../kernel/db.ts";
import { type Routes, get, post, put } from "../../kernel/router.ts";
import type { Watch } from "../../kernel/sources.ts";
import { aiView, saveAi, saveExtra, saveUses, tryAi, undoExtra, usesView } from "./admin.ts";
import { probeClaude } from "./claude.ts";
import { usageDay } from "./gate.ts";
import { readImages } from "./pictures.ts";
import { posterBoard, postersAgain, sortPosters } from "./posters.ts";
import { tables } from "./tables.ts";
import { leftOf } from "./uses.ts";

const routes: Routes = [
  // 按之前先看得到「今天還剩幾次」：?use=askCourse,cards
  get("/ai/left", "guest", async (c) => ({ items: await leftOf(c, { card: c.viewer, guest: c.guest }, [...new Set((c.q("use") ?? "").split(","))].filter((k): k is AiUse => isAiUse(k))) })),
  get("/admin/ai/uses", "page:ai.uses", usesView),
  put("/admin/ai/uses", "page:ai.uses", saveUses),
  put("/admin/ai/uses/extra", "page:ai.uses", saveExtra),
  get("/admin/ai", "page:ai", aiView),
  put("/admin/ai", "page:ai", saveAi),
  post("/admin/ai/test", "page:ai", tryAi),
  get("/admin/posters", "page:posters", posterBoard),
  post("/admin/posters/again", "page:posters", postersAgain),
];
/** 今天第一次用到八成、第一次用完，各提醒一次（一口氣用完的只提醒用完）。 */
const reached = (col: "warn_at" | "full_at"): Watch["run"] => async (b) => (await rows<{ day: string }>(b.db, `SELECT day FROM ai_usage WHERE day = ? AND ${col} NOT IN ('', '-')`, usageDay(b))).map((r) => ({ k: r.day, label: "" }));
const watches: Watch[] = [
  { kind: "ai-80", group: "quota", label: "AI 今天用到八成", desc: "全站每天的 AI 額度用掉八成時", link: "/admin/ai", title: () => "今天的 AI 額度用到八成了", run: reached("warn_at") },
  { kind: "ai-full", group: "quota", label: "AI 今天用完", desc: "全站每天的 AI 額度用完時；隔天早上 8 點自動繼續", link: "/admin/ai", title: () => "今天的 AI 額度用完了，明天早上 8 點自動繼續", run: reached("full_at") },
  {
    kind: "ai-claude", group: "quota", label: "Claude 不能用了", desc: "額度用完或金鑰不對時，會自動改用 Cloudflare 的免費額度", link: "/admin/ai", title: () => "Claude 不能用了，已經自動改用 Cloudflare",
    run: async (b) => {
      const r = await b.settings("ai");
      return r.offAt ? [{ k: r.offAt, label: r.offWhy }] : [];
    },
  },
];

export const ai: Domain = {
  name: "ai",
  routes,
  tables,
  watches,
  undos: { "ai.extra": undoExtra },
  jobs: { "ai.posters": { label: "海報照新的欄位重新整理", lane: "heavy", maxTries: 3, guard: true, run: sortPosters } },
  crons: [
    { name: "ai.claude", label: "Claude 額度恢復了沒", every: "daily@08:20", run: async (j) => ({ note: await probeClaude(j) }) },
    { name: "ai.pictures", label: "讀海報和照片上的字", every: "10m", lane: "heavy", guard: true, minutes: 8, run: (j) => readImages(j) },
  ],
};

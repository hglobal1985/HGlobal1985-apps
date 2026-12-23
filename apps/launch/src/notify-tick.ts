/**
 * 通知專用的每分鐘排程（杜杜龍 2026-12-23「經常沒有跳出來通知」）。每一件各自獨立：前一件失敗不影響後面。
 * 順序：先產生提醒 → 推播 → 寄信 → 每月報告。平常沒事做時只有幾次很小的查詢。
 */
import type { Env } from "./d1.ts";
import { flushEmails } from "./email.ts";
import { monthlyTick } from "./core/monthly-report.ts";
import { dailyDigest } from "./notice-delivery.ts";
import { courseReminders, flushPushes } from "./push.ts";

/** 要和 wrangler.jsonc 的 crons 一樣。 */
export const NOTIFY_CRON = "* * * * *";

export async function notifyTick(env: Env, now = Date.now()): Promise<void> {
  const step = async (name: string, run: () => Promise<unknown>) => {
    try {
      await run();
    } catch (e) {
      console.error(`notify ${name}`, e instanceof Error ? e.message : "error");
    }
  };
  await step("course reminders", () => courseReminders(env, now));
  await step("daily digest", () => dailyDigest(env, now));
  await step("push", () => flushPushes(env, fetch, now));
  await step("email", () => flushEmails(env, now));
  await step("monthly report", () => monthlyTick(env, now));
}

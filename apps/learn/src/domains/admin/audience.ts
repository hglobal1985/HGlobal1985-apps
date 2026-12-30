/**
 * 後台「四種身分看得到什麼」（杜杜龍 2026-12-25）：每一種身分看得到哪些、短影音多推什麼，同一頁、一次儲存。
 * 畫面自己算「會多幾堂少幾堂」（packages/shared/src/audience.ts）；這裡用同一份再算一次，寫進修改紀錄。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { fail } from "../../kernel/http.ts";
import { loadSetting, saveSettings } from "../../kernel/setting.ts";
import { type Audience, type AudienceDoc, type AudiencePage, WATCH_KINDS, type TopicDoc, audienceDiff, cleanAudience, cleanTopics, impactOf } from "../../shared.ts";
import { bookOf } from "./book.ts";

export async function audiencePage(c: Ctx): Promise<AudiencePage> {
  const [a, t, book] = await Promise.all([loadSetting(c, "audience"), loadSetting(c, "topics"), bookOf(c)]);
  return { audience: a.value, topics: t.value, ver: { audience: a.ver, topics: t.ver }, book };
}

export async function saveAudience(c: Ctx) {
  const b = await c.body<{ audience?: unknown; topics?: unknown; ver?: { audience?: number; topics?: number } }>();
  if (!b.audience || !b.topics || !b.ver) return fail(400, "bad", "送出的內容不完整，請重新整理後再試");
  const next: AudienceDoc = { audience: cleanAudience(b.audience), topics: cleanTopics(b.topics) };
  // 關掉的內容種類已經被刪掉了：一起拿掉，不要留著看不到的設定。
  const alive = new Set(next.topics.groups.map((g) => g.id));
  for (const k of WATCH_KINDS) next.audience[k].topics = Object.fromEntries(Object.entries(next.audience[k].topics).filter(([id]) => alive.has(id)));
  const book = await bookOf(c);
  let before: AudienceDoc = next;
  const [list, undo] = await saveSettings(
    c,
    [
      { key: "audience", change: next.audience, ver: b.ver.audience },
      { key: "topics", change: next.topics, ver: b.ver.topics },
    ],
    "已發布",
    ([a, t], [a2, t2]) => audienceDiff(book, (before = { audience: a as Audience, topics: t as TopicDoc }), { audience: a2 as Audience, topics: t2 as TopicDoc }),
  );
  const x = impactOf(book, before, next);
  return { ver: { audience: list[0]!.ver, topics: list[1]!.ver }, undo, impact: Object.fromEntries(WATCH_KINDS.map((k) => [k, { more: x[k].more.length, less: x[k].less.length }])) };
}

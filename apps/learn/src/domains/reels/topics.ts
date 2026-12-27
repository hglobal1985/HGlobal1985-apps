/**
 * 短影音上面照內容分的八類：營養、美容、高科技、事業、公益、日用品、烹飪、產品示範（杜杜龍 2026-12-27）：影片的品牌、分類、關鍵字、名稱、課程名稱、區塊名稱裡，有後台寫的任何一個詞就算。
 * 用哪些詞在後台「短影音設定」改；誰看得到照樣由 gate 決定，這裡不管。
 */
import { type ReelTopicTab, REEL_TOPIC_TABS, cleanTopicWords, norm } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Choice, type Pool, poolOf } from "./pool.ts";

const kept = new WeakMap<Pool, Map<string, string>>();
/** 一支影片可以拿來比對的字：每一份清單算一次就好。 */
function saysOf(pool: Pool): Map<string, string> {
  const had = kept.get(pool);
  if (had) return had;
  const says = new Map(pool.list.map(({ id, l, c }) => {
    const b = l.block;
    return [id, norm([l.title, c.title, b?.title, ...[...c.brands, ...(b?.brands ?? [])].map((x) => x.name), ...c.cats, ...(b?.cats ?? []), ...l.words].join("|"))];
  }));
  kept.set(pool, says);
  return says;
}
export function aboutOf(pool: Pool, words: readonly string[]): (x: Choice) => boolean {
  const says = saysOf(pool);
  const all = words.map(norm).filter(Boolean);
  return (x) => all.some((w) => says.get(x.id)?.includes(w));
}

/** GET /admin/reel-topics?words=營養,美容：後台改詞的時候，馬上看到會挑到幾支、像哪些。 */
export async function topicCount(c: Ctx): Promise<{ n: number; eg: string[] }> {
  const pool = await poolOf(c);
  const had = new Set<string>();
  const list = pool.list.filter(aboutOf(pool, cleanTopicWords((c.q("words") ?? "").split(",")))).filter((x) => !had.has(x.l.play) && !!had.add(x.l.play));
  const step = Math.max(1, Math.floor(list.length / 5));
  return { n: list.length, eg: list.filter((_, i) => i % step === 0).slice(0, 5).map((x) => x.l.title) };
}
export const isTopicTab = (t: string): t is ReelTopicTab => (REEL_TOPIC_TABS as readonly string[]).includes(t);

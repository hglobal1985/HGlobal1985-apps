/** 內容種類（三種身分那一頁）裡的標籤跟著換名字：關鍵字併成同一個、分類改名時用。 */
import type { TopicDoc } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { loadSetting, saveSetting } from "../../kernel/setting.ts";

/** 哪幾色用到這個標籤（回那幾色的編號，復原時只換回這幾色）。 */
export async function topicsWith(c: Ctx, tag: string): Promise<string[]> {
  const { value } = await loadSetting(c, "topics");
  return value.groups.filter((g) => g.tags.includes(tag)).map((g) => g.id);
}
export async function swapTag(c: Ctx, ids: readonly string[], from: string, to: string, say: string): Promise<void> {
  const { value } = await loadSetting(c, "topics");
  const groups: TopicDoc["groups"] = value.groups.map((g) => (ids.includes(g.id) ? { ...g, tags: [...new Set(g.tags.map((t) => (t === from ? to : t)))] } : g));
  await saveSetting(c, "topics", { groups }, undefined, say);
}

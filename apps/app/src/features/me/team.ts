/** 陪伴夥伴共用的：送花、傳一支影片給他。 */
import { api, errorText, refresh } from "@kit/data";
import { flashText, fullUrl } from "@kit/ui";
import { dayDiff, dayText, twDay } from "@shared/time.ts";
import type { MateWho } from "@shared/walk/team.ts";
import type { Tile } from "@shared/walk/tile.ts";

export const TEAM = "/me/team";
/** 「今天學過」「3 天前學過」。 */
export function lastText(day: string): string {
  if (!day) return "還沒開始學";
  const n = dayDiff(day, twDay(Date.now()));
  return n <= 0 ? "今天學過" : n === 1 ? "昨天學過" : n <= 30 ? `${n} 天前學過` : `${dayText(day)}學過`;
}
export async function sendFlower(who: Pick<MateWho, "id" | "name">): Promise<void> {
  try {
    await api("POST", `${TEAM}/${who.id}/flower`);
    flashText(`已送花給${who.name}`);
  } catch (e) {
    flashText(errorText(e), "bad");
  }
  await refresh(TEAM);
}
/** 用聊天傳過去：他看得到是誰傳的，也可以直接回。成功回 true。 */
export async function sendTile(who: Pick<MateWho, "id" | "name">, t: Pick<Tile, "title" | "path">, say: string): Promise<boolean> {
  try {
    const r = await api<{ sent: number }>("POST", "/chat/share", { to: [who.id], items: [{ text: `${say}\n${t.title}\n${fullUrl(t.path)}` }] });
    flashText(r.sent ? `已傳給${who.name}` : "沒有傳出去：他目前不能收你的訊息", r.sent ? "good" : "bad");
    return r.sent > 0;
  } catch (e) {
    flashText(errorText(e), "bad");
    return false;
  }
}

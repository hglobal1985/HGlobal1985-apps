/** 自己挑過獎章樣式的人：他看到的每一個獎章都換成那一版。沒挑過的不用多問伺服器。 */
import { api } from "@kit/data";
import { wearBadges } from "@kit/ui";
import type { BadgeSet } from "@shared/id-api.ts";

export const BADGE_SETS = "/id/badges/sets";
/** 圖有更新時最晚一天換過來。 */
const EVERY_MS = 24 * 3600_000;
let worn = { id: "", at: 0 };

export async function wear(id: string | null | undefined): Promise<void> {
  if (!id) {
    worn = { id: "", at: 0 };
    return wearBadges(null);
  }
  if (worn.id === id && Date.now() - worn.at < EVERY_MS) return;
  try {
    const { sets } = await api<{ sets: BadgeSet[] }>("GET", BADGE_SETS);
    // 那一版後來被拿掉了：用預設的
    wearBadges(sets.find((s) => s.id === id)?.badges ?? null);
    worn = { id, at: Date.now() };
  } catch {
    // 問不到：照手機裡記的，下次再問
  }
}

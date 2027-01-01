/** 「完整版」和「分段」分成兩塊：有完整版的課，還沒分區塊的教材由系統自動收好。只有編輯和發布用得到，所以不放在 full.ts（課程頁也會載）。 */
import { type BlockDoc, type StudioDoc, blankBlock, FULL, groupsOf, orderOf, studioId } from "./studio.ts";

/** 有完整版的課，其他的教材自動收進這一塊（杜杜龍 2027-01-01）。 */
export const PARTS_BLOCK = "分段";
/**
 * 課裡有「完整版」時，還沒分區塊的教材自動放進「分段」：已經有同名的區塊就放在它的最前面，沒有就建一個放在第一個。
 * 沒有完整版、或沒有還沒分區塊的，原封不動回傳。編輯畫面和發布時用同一份，結果才會一樣。
 */
export function autoParts(doc: StudioDoc, newId: () => string = () => studioId("b")): StudioDoc {
  const groups = groupsOf(doc.order);
  const marked = (id: string): boolean => !!doc.lessons[id]?.fullMark;
  if (!groups.some((g) => (g.block === FULL ? g.lessons.length > 0 : g.lessons.some(marked)))) return doc;
  const loose = groups.find((g) => g.block === "")?.lessons ?? [];
  const move = loose.filter((id) => !marked(id));
  if (!move.length) return doc;
  const rest = groups.map((g) => (g.block === "" ? { ...g, lessons: loose.filter(marked) } : g));
  const old = groups.find((g) => g.block !== FULL && doc.blocks[g.block]?.title.trim() === PARTS_BLOCK && !doc.blocks[g.block]!.link);
  if (old) return { ...doc, order: orderOf(rest.map((g) => (g.block === old.block ? { ...g, lessons: [...move, ...g.lessons] } : g))) };
  const b: BlockDoc = blankBlock(newId(), { title: PARTS_BLOCK });
  const at = rest.findIndex((g) => g.block !== "");
  const made = { block: b.id, lessons: move };
  return { ...doc, blocks: { ...doc.blocks, [b.id]: b }, order: orderOf(at < 0 ? [...rest, made] : [...rest.slice(0, at), made, ...rest.slice(at)]) };
}

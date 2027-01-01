/** 課程頁的「活動資訊」有哪幾項、寫什麼（杜杜龍 2026-12-29）。沒有資料的不出現；指導單位不寫。收起來時的小字，App 和伺服器先畫的用同一份。 */
import { clip, priceText } from "../text.ts";
import { dayText } from "../time.ts";
import { headFacts } from "../title-block.ts";
import type { CoursePage } from "./course.ts";
import { dayLine } from "./when.ts";

export type InfoKey = "poster" | "date" | "place" | "hosts" | "series" | "brands" | "cats" | "lessons" | "price" | "who" | "look" | "download" | "updated" | "roster";
/** href＝點了去哪裡。海報（放大）、地點（複製）點了做什麼由畫面決定。 */
export type InfoRow = { key: InfoKey; label: string; text: string; href?: string };

type Of = Pick<CoursePage, "card" | "hosts" | "place" | "info" | "can">;
export function infoRows({ card, hosts, place, info, can }: Of): InfoRow[] {
  const list: (InfoRow | false)[] = [
    !!card.edm && { key: "poster", label: "活動海報", text: "點一下放大，可以下載" },
    { key: "date", label: "日期", text: dayLine(card, true) },
    { key: "place", label: "地點", text: card.online ? "線上" : (place?.address ?? card.location) },
    { key: "hosts", label: "主辦", text: hosts.map((h) => h.name).join("、"), ...one(hosts) },
    !!card.series && { key: "series", label: "系列", text: card.series.name, href: `/series/${card.series.id}` },
    { key: "brands", label: "品牌", text: info.brands.map((b) => b.name).join("、"), ...one(info.brands) },
    { key: "cats", label: "分類", text: info.cats.join("、") },
    { key: "lessons", label: "教材", text: headFacts({ lessons: card.lessons, minutes: card.minutes }).join("・") },
    { key: "price", label: "費用", text: card.priceTba ? "還沒公布" : priceText(card.price) },
    { key: "who", label: "誰可以看", text: info.who },
    { key: "look", label: "誰可以打開附件", text: info.look },
    { key: "download", label: "誰可以下載附件", text: info.download },
    { key: "updated", label: "最近更新", text: info.updated ? dayText(info.updated) : "" },
    can.roster && { key: "roster", label: "名單", text: card.needsEnroll ? "報名名單" : "訂閱名單", href: `/course/${card.id}/roster` },
  ];
  return list.filter((x): x is InfoRow => !!x && !!x.text);
}
/** 只有一個的時候，點了直接去那一頁。 */
const one = (list: readonly { path: string | null }[]): { href?: string } => (list.length === 1 && list[0]!.path ? { href: list[0]!.path } : {});
/** 收起來時寫裡面有什麼：「日期、地點、主辦等」。 */
export function infoSay(rows: readonly InfoRow[]): string {
  const names = rows.filter((r) => r.key !== "poster").map((r) => r.label);
  return `${names.slice(0, 3).join("、")}${names.length > 3 ? "等" : ""}`;
}
/** 「上台的人」收起來時的小頭像：最多幾個、多大、疊多少。App 和伺服器先畫的用同一份。 */
export const PEEK = { max: 4, size: 32, over: 10 } as const;
/** 「課程介紹」收起來時的圖示和那一行小字：第一行寫了什麼。 */
export const ABOUT_ICON = "ph-note";
export const aboutSay = (text: string): string => clip(text.split("\n").map((x) => x.trim()).find(Boolean) ?? "", 60);

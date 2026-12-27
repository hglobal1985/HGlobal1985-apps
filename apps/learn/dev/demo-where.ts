/** 示範資料：沒有選系列的課（中心辦的、安麗公司辦的、沒寫主辦的），看「教育中心」自動歸類、待辦「還沒歸到系列的課」；本機網站和測試都用這一份。 */
import type { D1Database } from "../src/shared.ts";
import { courseRows, put, type SeedCourse } from "./seed.ts";

const film = (id: string, title: string, on: string | null, n: number) => ({ id, title, media: `yt:demoWhere${n}`, seconds: 1800, ratio: 16 / 9, who: ["p1"], row: on ? { happened_on: on } : {} });
const NONE = "s-none";
export const WHERE: SeedCourse[] = [
  { id: "w-one", no: 81, title: "示範二中心 十月分享會", kind: "course", series: NONE, host: { unit: "u2", name: "示範二中心" }, url: "81", lessons: [film("wl-one", "示範二中心 十月分享會", "2026-10-13", 1)] },
  { id: "w-two", no: 82, title: "示範一中心 主管研習", kind: "course", series: NONE, host: { unit: "u1", name: "示範一中心" }, url: "82", lessons: [film("wl-two1", "上半場", "2026-11-02", 2), film("wl-two2", "下半場", "2026-11-09", 3)] },
  { id: "w-hg", no: 83, title: "示範一中心 夥伴限定", kind: "list", series: NONE, host: { unit: "u1", name: "示範一中心" }, url: "83", row: { scope: "hglobal" }, lessons: [film("wl-hg", "夥伴分享", null, 4)] },
  { id: "w-amway", no: 84, title: "安麗公司活動", kind: "list", series: NONE, host: { unit: "ux", name: "安麗公司" }, lessons: [film("wl-am", "公司活動", null, 5)] },
  { id: "w-lost", no: 85, title: "還不知道要放哪裡的課程，名稱特別長，要看得到全部的字", kind: "list", series: NONE, lessons: [film("wl-lost", "第一支", null, 6)] },
  { id: "w-hq", no: 86, title: "總部當指導單位的會議", kind: "course", series: "s-good", url: "86", row: { guidance_unit: "寰宇總部", starts_on: "2027-03-01" }, lessons: [] },
];
export async function seedWhere(db: D1Database): Promise<void> {
  const at = "2026-11-01T00:00:00.000Z";
  await db.batch([
    put(db, "series", { id: NONE, name: "未分類", pos: 90, created_at: at, updated_at: at }),
    put(db, "series", { id: "s-blank", name: "還沒開課的系列", pos: 91, created_at: at, updated_at: at }),
    ...WHERE.flatMap((c) => courseRows(db, c)),
  ]);
}

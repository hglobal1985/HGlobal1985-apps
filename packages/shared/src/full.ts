/** 完整版影片（杜杜龍 2026-12-31，取代 2026-12-30 的固定標題）：放在哪一塊、標題怎麼寫。前台、伺服器、編輯畫面都用這一份。 */

/** 不管標在哪一個區塊、有幾支，前台都集中在這一塊、排在最後。 */
export const FULL_BLOCK = "完整版(含主持與串場影片)";
/** 「區塊名稱 完整版」；沒有區塊就只寫「完整版」。 */
export const fullTitle = (block: string | null | undefined): string => [(block ?? "").replace(/\s*\n\s*/g, " ").trim(), "完整版"].filter(Boolean).join(" ");
/** 同一門課有兩支一樣標題的完整版，後面加號碼才分得出來。照順序給每一支原本的標題，回要顯示的標題。 */
export function numberFulls(titles: readonly string[]): string[] {
  const all = new Map<string, number>();
  for (const t of titles) all.set(t, (all.get(t) ?? 0) + 1);
  const at = new Map<string, number>();
  return titles.map((t) => {
    if (all.get(t) === 1) return t;
    at.set(t, (at.get(t) ?? 0) + 1);
    return `${t} ${at.get(t)}`;
  });
}
/** full＝標示了完整版，或放在完整版那一塊裡。原本填的標題還留著，取消標示就用回來。 */
export const lessonTitle = (l: { title: string }, full: boolean, block?: string | null): string => (full ? fullTitle(block) : l.title);

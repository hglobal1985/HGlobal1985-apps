/** 「每一款 App」頁上的字（純計算）。 */
import type { AppView } from "@shared/id-api.ts";
import { SITES } from "@shared/sites.ts";
import { agoText } from "@shared/time.ts";

export const APPS = "/admin/apps";
export const onePath = (id: string): string => `${APPS}/${encodeURIComponent(id)}`;

export const STATE: Record<AppView["state"], { label: string; tone: "success" | "warning" | "danger"; say: string }> = {
  on: { label: "開著", tone: "success", say: "會員可以登入、查得到資料" },
  paused: { label: "暫停登入", tone: "warning", say: "先不讓人新登入；已經登入的人照常使用" },
  off: { label: "停用", tone: "danger", say: "整款不能登入，也查不到任何會員資料" },
};
export const KIND: Record<AppView["kind"], { label: string; say: string }> = {
  inside: { label: "寰宇自己的 App", say: "同一個雲端帳號，內部直接連，不用鑰匙" },
  outside: { label: "別的雲端帳號的 App", say: "用一把鑰匙來查；電話、生日、信箱永遠查不到" },
  login: { label: "只用寰宇帳號登入的網站", say: "只拿得到會員編號、名字、大頭照；繁星回聲多一樣登入信箱" },
};
/** 清單上那一行：怎麼接的、幾位會員用過、最近一次。 */
export const lineOf = (a: AppView, now?: number): string =>
  [a.kind === "inside" ? "" : KIND[a.kind].label, a.members ? `${a.members} 位會員用過` : "還沒有會員用過", a.lastAt ? `${agoText(a.lastAt, now)}有人用` : ""].filter(Boolean).join("・");

/** 代號：小寫英文開頭，2～32 個字。空字串＝可以用。 */
export const badId = (id: string, had: readonly string[]): string =>
  !id ? "" : had.includes(id) ? "這個代號已經有 App 在用了" : /^[a-z][a-z0-9-]{1,31}$/.test(id) ? "" : "2～32 個小寫英文、數字或 -，要用英文開頭";
/** 從網址猜代號：https://homework.hglobal1985.com → homework。 */
export const guessId = (url: string): string => /^https:\/\/([a-z][a-z0-9-]{1,31})\./.exec(url.trim())?.[1] ?? "";
export const isHttps = (url: string): boolean => /^https:\/\/[^\s"'<>\\]{3,300}$/.test(url.trim());

export const toLines = (list: readonly string[]): string => list.join("\n");
export const fromLines = (text: string): string[] => [...new Set(text.split("\n").map((x) => x.trim()).filter(Boolean))];

export const guideUrl = (id: string): string => `${SITES.id}/handoff/${id}`;
/** 貼給開發那款 App 的 AI。 */
export const guideText = (a: Pick<AppView, "id" | "name">): string =>
  `請幫「${a.name}」接上寰宇會員中心。\n完整的串接說明在這個網址，請先整份讀完再照著做（公開、純文字、沒有鑰匙）：\n${guideUrl(a.id)}\n如果已經接過，只要補上差異，不要整份重做。鑰匙由杜杜龍自己放進伺服器的機密變數，不要在對話裡要。`;

/** 鑰匙要放進哪一個機密變數。 */
export const KEY_SAY: Record<string, string> = { service: "伺服器用的鑰匙", outside: "對外窗口的鑰匙" };
/** 欄位照類別排好（類別的順序照伺服器給的）。 */
export function grouped<T extends { group: string }>(list: readonly T[]): { group: string; items: T[] }[] {
  return [...new Set(list.map((x) => x.group))].map((group) => ({ group, items: list.filter((x) => x.group === group) }));
}
/** 挑了哪幾項，寫成一行；太多就寫幾項。 */
export function pickedText(keys: readonly string[], all: readonly { key: string; label: string }[], none = "還沒有選"): string {
  const names = keys.map((k) => all.find((x) => x.key === k)?.label.replace(/（.*/, "") ?? k);
  return !names.length ? none : names.length <= 4 ? names.join("、") : `${names.slice(0, 3).join("、")}等 ${names.length} 項`;
}

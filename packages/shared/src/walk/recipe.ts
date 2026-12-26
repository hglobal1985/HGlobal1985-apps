/** 食譜：名稱、分類、多張照片、一篇文字。文字裡獨立一行的影片網址，畫面上變成影片。 */
import type { Pic } from "../content.ts";
import { videoLink } from "../links.ts";

export const RECIPE_TITLE_MAX = 60;
export const RECIPE_BODY_MAX = 20_000;
export const RECIPE_PHOTOS_MAX = 60;
/** draft＝還在寫（只有自己看得到）；wait＝等審核；on＝看得到。 */
export type RecipeState = "draft" | "wait" | "on";
export type RecipeKind = { id: string; name: string; count: number };
export type RecipeCard = { id: string; /** 短網址的號碼（/icook/001）；還沒送出是 null。 */ no: number | null; path: string; title: string; kind: { id: string; name: string }; state: RecipeState; pic: Pic | null; photos: number; videos: number; /** 上傳的人、他的中心。 */ by: string; center: string; at: string; mine: boolean };
export type RecipePhoto = { id: string; pic: Pic };
export type RecipePart = { text: string } | { video: "youtube" | "gj"; ref: string };
export type RecipePage = RecipeCard & {
  body: string;
  parts: RecipePart[];
  pics: RecipePhoto[];
  /** 作者（個人頁用的代碼）；帳號刪除了是 null。 */
  author: { id: string; code: string | null; name: string; avatar: string | null; center: string } | null;
  views: number;
  /** 退回來重寫的原因。 */
  why: string;
  edit: boolean;
  /** 可以審核、換上傳者、刪除。 */
  manage: boolean;
};
/** 待審核的、自己還沒送出的排在最前面。 */
export type RecipesPage = { kinds: RecipeKind[]; items: RecipeCard[]; manage: boolean };

export const cleanRecipeTitle = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, RECIPE_TITLE_MAX) : "");
export const cleanRecipeBody = (v: unknown): string => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim().slice(0, RECIPE_BODY_MAX) : "");
/** 把文字拆成一段一段：獨立一行、認得出來的影片網址變成影片。 */
export function recipeParts(body: string): RecipePart[] {
  const out: RecipePart[] = [];
  let hold: string[] = [];
  const flush = () => {
    const text = hold.join("\n").trim();
    if (text) out.push({ text });
    hold = [];
  };
  for (const line of body.split("\n")) {
    const url = line.trim();
    const video = /^\S+\.\S+$/.test(url) ? videoLink(url) : null;
    if (video?.type === "youtube" || video?.type === "gj") {
      flush();
      out.push({ video: video.type, ref: video.ref });
    } else hold.push(line);
  }
  flush();
  return out;
}
/** 預覽卡、搜尋結果的一行說明：作法的開頭，不要網址。 */
export const recipeLead = (body: string, n = 80): string => recipeParts(body).flatMap((p) => ("text" in p ? [p.text] : [])).join(" ").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim().slice(0, n);

export type RecipeLine = { head: boolean; text: string };
const HEAD = /^(材料|食材|做法|作法|步驟|調味料?|醬料|醃料|餅皮|麵團|配料|備註|小撇步|重點)\s*[（(]?[^：:]{0,8}[)）]?\s*[：:]\s*(.*)$/;
/** 一段文字拆成一行一行；「材料：」「做法：」這種短標題是小標題，後面直接接的字另外放一行。空行留一個。 */
export function recipeLines(text: string): RecipeLine[] {
  const out: RecipeLine[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const m = HEAD.exec(line);
    if (m) {
      out.push({ head: true, text: line.slice(0, line.length - m[2]!.length).replace(/[：:]\s*$/, "") });
      if (m[2]) out.push({ head: false, text: m[2] });
    } else if (line || out.at(-1)?.text) out.push({ head: false, text: line });
  }
  while (out.length && !out.at(-1)!.text) out.pop();
  return out;
}

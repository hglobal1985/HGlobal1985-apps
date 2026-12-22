/**
 * 一鍵更換介面（杜杜龍 2026-12-22 指定先把架構規範出來；完整規範見 docs/rules/ui-templates.md）。
 *
 * 三個名詞：
 * - 畫面（surface）：可以換外觀的一塊，例如「短影音推薦」。
 * - 樣式（skin）：同一個畫面的一種長相。每個畫面一定有 classic（原本樣式），它是永遠的退路。
 * - 介面模板（template）：一次決定全部畫面用哪個樣式＝「一鍵更換」。
 * 資料、計算、儲存都放在畫面共用的 hook，樣式只管長相；所以換樣式不會動到任何資料。
 */
export type SkinDef = { key: string; name: string; note: string; /** 試用中的新樣式。 */ trial?: boolean };
export type SurfaceDef = { key: string; name: string; route: string; skins: SkinDef[] };
export const CLASSIC = "classic";
const CLASSIC_SKIN: SkinDef = { key: CLASSIC, name: "原本樣式", note: "和其他設定頁一樣的卡片與按鈕" };

export const SURFACES: SurfaceDef[] = [
  { key: "reels-rec", name: "短影音推薦", route: "/admin/reels-rec", skins: [CLASSIC_SKIN, { key: "hundred", name: "百格盤", note: "100 個彩色格子，一格就是一支影片", trial: true }] },
  { key: "reels-stats", name: "短影音成效", route: "/admin/reels-stats", skins: [CLASSIC_SKIN, { key: "story", name: "大字重點", note: "先看一句結論，再看排行", trial: true }] },
];

/** 介面模板：沒有寫到的畫面＝原本樣式。 */
export type UiTemplate = { key: string; name: string; note: string; skins: Record<string, string> };
export const UI_TEMPLATES: UiTemplate[] = [
  { key: CLASSIC, name: "原本介面", note: "全部畫面都用原本的樣式", skins: {} },
  { key: "bloom", name: "新款介面（試用）", note: "大數字、大按鈕、彩色格子", skins: { "reels-rec": "hundred", "reels-stats": "story" } },
];
export const DEFAULT_TEMPLATE = "bloom";

/** 存在資料庫的選擇：用哪個模板；only＝個別畫面自己指定的（優先於模板）。 */
export type SkinChoice = { template: string; only: Record<string, string> };
export const DEFAULT_SKINS: SkinChoice = { template: DEFAULT_TEMPLATE, only: {} };
const surface = (k: string) => SURFACES.find((s) => s.key === k);
const has = (k: string, skin: unknown): skin is string => typeof skin === "string" && !!surface(k)?.skins.some((x) => x.key === skin);

/** 這個畫面現在用哪個樣式：個別指定＞模板＞原本樣式。樣式被移除了＝自動回到原本樣式。 */
export function skinOf(c: SkinChoice, key: string): string {
  if (has(key, c.only[key])) return c.only[key]!;
  const t = UI_TEMPLATES.find((x) => x.key === c.template)?.skins[key];
  return has(key, t) ? t : CLASSIC;
}
export function cleanSkins(v: unknown): SkinChoice {
  const o = (v && typeof v === "object" ? v : {}) as { template?: unknown; only?: unknown };
  const only = (o.only && typeof o.only === "object" ? o.only : {}) as Record<string, unknown>;
  return {
    template: UI_TEMPLATES.some((t) => t.key === o.template) ? (o.template as string) : DEFAULT_TEMPLATE,
    only: Object.fromEntries(SURFACES.filter((s) => has(s.key, only[s.key])).map((s) => [s.key, only[s.key] as string])),
  };
}

/** 一列內容：清單、搜尋結果、最近看過…不管放的是課程、中心、食譜還是檔案，都用同一種長相。 */
import type { Pic } from "../content.ts";
import type { GateResult } from "../gate.ts";

export const TILE_KINDS = ["course", "lesson", "block", "series", "brand", "center", "person", "recipe", "photo", "file"] as const;
export type TileKind = (typeof TILE_KINDS)[number];
export const TILE_LABEL: Record<TileKind, string> = { course: "課程", lesson: "教材", block: "區塊", series: "系列", brand: "品牌", center: "中心", person: "人物", recipe: "食譜", photo: "照片", file: "檔案" };
export const isTileKind = (v: unknown): v is TileKind => (TILE_KINDS as readonly unknown[]).includes(v);

/** 要顯示哪一個；on＝教材顯示在哪一門課的頁面上（連結區塊帶進來的，網址要用那一頁）。 */
export type TileRef = { kind: TileKind; id: string; on?: string };
export type Tile = {
  kind: TileKind;
  id: string;
  /** 按下去到哪裡。 */
  path: string;
  title: string;
  /** 第二行的小字。 */
  sub: string;
  pic: Pic | null;
  /** 沒有圖時文字封面用的顏色。 */
  tint: string;
  /** 活動日期；沒有就不寫。 */
  on: string | null;
  /** 影音多長（秒）；0＝不是影音或不知道。 */
  seconds: number;
  /** 能不能打開；null＝誰都可以。鎖住時 text 是原因。 */
  gate: GateResult | null;
};
export const tileKey = (r: { kind: string; id: string }): string => `${r.kind}:${r.id}`;

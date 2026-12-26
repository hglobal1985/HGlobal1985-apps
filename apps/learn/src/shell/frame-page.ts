/**
 * 短影音以外的每一頁：伺服器先畫外框（工具列、灰色骨架、五個分頁），第一頁要的資料一起塞進去，
 * App 的檔案同時開始下載；App 好了直接用這份資料畫，不用再問一次。
 * 一樣分兩半送：外框和「先下載哪些檔案」馬上送，資料查好再送（見 reel-page.ts）。
 */
import type { AtKind } from "../../../../packages/shared/src/boot.ts";
import { TABS, type TabKey } from "../../../../packages/shared/src/routes.ts";
import type { StageBoot } from "../../../app/stage/run/boot.ts";
import { frameHtml, TAB_SKELETON, TAB_TITLE, type Skeleton } from "../../../app/stage/view/frame.ts";
import { esc } from "../../../app/stage/view/text.ts";
import { bootBlock, headHtml } from "./head.ts";
import { pageFiles, type BootData, type Meta, type ShellAssets, type Who } from "./types.ts";

export type FramePage = {
  who: Who;
  boot: BootData;
  assets: ShellAssets;
  meta: Meta;
  ua: string;
  /** 亮起來的分頁；不屬於任何分頁（管理中心、大門）是 null。 */
  tab: TabKey | null;
  /** 工具列上的標題、副標。沒寫＝分頁的名字（分頁第一頁），或網頁標題。 */
  title?: string;
  sub?: string;
  /** 是不是分頁的第一頁（不放返回箭頭）。沒寫照網址判斷。 */
  back?: boolean;
  /** 骨架的樣子。沒寫照網址判斷。 */
  skeleton?: Skeleton;
  /** 聊天的未讀數。 */
  unread?: number;
  /** 短網址是哪一種東西：先叫瀏覽器抓那一種頁的程式。 */
  kind?: AtKind;
};

/** 網址 → 骨架的樣子（猜錯也沒關係，只是先墊著的灰色塊）。 */
export function skeletonOf(path: string, tab: TabKey | null): Skeleton {
  if (tab && TABS.some((t) => t.key === tab && t.path === path)) return TAB_SKELETON[tab];
  if (/^\/(course|r|reel)\//.test(path)) return "course";
  if (/^\/(series|brand|center|album|person|recipes?)(s?)(\/|$)/.test(path)) return "cards";
  if (/^\/chat\//.test(path)) return "none";
  return "list";
}
const pathOf = (url: string): string => /^https?:\/\/[^/]+([^?#]*)/.exec(url)?.[1] || "/";

/** 後半的資料。boot 是 null＝查不到，App 會自己再問。 */
export function frameRest({ assets: a, boot, who, unread }: Pick<FramePage, "assets" | "who" | "unread"> & { boot: BootData | null }): string {
  const v = boot?.viewer;
  const hg: StageBoot = { v: a.v, feed: null, who, me: v ? { id: v.id, name: v.name, avatar: v.avatar } : null, hls: a.hls, stage: a.stage, app: { js: a.app.js, css: a.app.css }, ...(unread ? { unread } : {}) };
  return `${bootBlock(boot, hg)}<script>${a.frameJs}</script></body></html>`;
}
export function frameTop(o: Omit<FramePage, "boot" | "who" | "ua">): string {
  const { assets: a, tab } = o;
  const path = pathOf(o.meta.url);
  const first = !!tab && TABS.some((t) => t.key === tab && t.path === path);
  const early = (as: string, files: string[]) => files.map((x) => `<link rel="preload" as="${as}" href="${esc(x)}">`).join("");
  const hints = early("style", a.app.css) + early("script", [...a.app.js, ...pageFiles(a, path, o.kind)]);
  const frame = frameHtml({ tab, title: o.title ?? (first ? TAB_TITLE[tab!] : o.meta.title), sub: o.sub, back: o.back ?? !first, skeleton: o.skeleton ?? skeletonOf(path, tab), unread: o.unread });
  return `<!DOCTYPE html><html lang="zh-Hant">${headHtml({ meta: o.meta, assets: a, css: a.frameCss, hints })}<body><div id="root"></div>${frame}`;
}
export const framePage = (o: FramePage): string => frameTop(o) + frameRest(o);

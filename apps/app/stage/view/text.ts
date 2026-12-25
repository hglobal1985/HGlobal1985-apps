/** 舞台上的文字：全部是純函式，伺服器和手機寫出來的一模一樣。 */
import type { Reel } from "../../../../packages/shared/src/stage.ts";

const AMP: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** 放進網頁的字一律先過這裡：標題是人打的，不可以變成程式。 */
export const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, (c) => AMP[c]!);

/** 只收這幾種網址：自己的路徑、http(s)、小圖 data:image。其他（例如 javascript:）一律不用。 */
export function url(s: string | null | undefined): string {
  const v = (s ?? "").trim();
  return /^(\/(?!\/)|https?:\/\/|data:image\/(webp|avif|jpeg|png|gif|svg\+xml)[;,])/i.test(v) ? v : "";
}
/** 放進 style 的 url()：括號、引號都換掉，不會跑出去。 */
export const cssUrl = (s: string | null | undefined): string => {
  const v = url(s).replace(/["'()\\\s]/g, (c) => encodeURIComponent(c).replace(/[!'()*]/g, (x) => `%${x.charCodeAt(0).toString(16)}`));
  return v ? `url(${v})` : "none";
};

/** 超過一千用 K（杜杜龍 2026-12-22）：1.2K、15K、1.2M。 */
export function kText(n: number): string {
  const v = Math.max(0, Math.floor(n || 0));
  const f = (x: number) => (x < 10 ? String(Math.floor(x * 10) / 10) : String(Math.floor(x)));
  return v >= 1_000_000 ? `${f(v / 1_000_000)}M` : v >= 1000 ? `${f(v / 1000)}K` : String(v);
}

/** 頭像下面那一行：課名和這一堂的名字不同時寫「課名 – 這一堂」，課名已經寫在頭像右邊就只寫這一堂。 */
export function titleOf(r: Pick<Reel, "title" | "courseTitle" | "owner">): string {
  const c = r.courseTitle.trim();
  return c && c !== r.title.trim() && r.owner.kind !== "course" && c !== r.owner.name.trim() ? `${c} – ${r.title}` : r.title;
}

/** 誰說讚（杜杜龍 2026-12-22 仿 IG）：不寫讚數，右邊的讚已經有了。沒有會員按讚就不顯示。 */
export function likedBy(r: Pick<Reel, "likers" | "likes">): string {
  const [a, b] = r.likers;
  if (!a) return "";
  if (r.likes <= 1) return `${a.name} 說讚`;
  return r.likes === 2 && b && r.likers.length === 2 ? `${a.name} 和 ${b.name} 說讚` : `${a.name} 和其他人說讚`;
}

/** 訂閱數、觀看次數那一行。 */
export const countLine = (r: Pick<Reel, "views" | "owner">): string => `訂閱 ${kText(r.owner.subs)} · 觀看次數 ${kText(r.views)}`;

/** 這一段的長度（秒），至少 1 秒。 */
export const lengthOf = (r: Pick<Reel, "start" | "end">): number => Math.max(1, r.end - r.start);

/** 影片比這一段短時，把這一段往前挪，長度不變。 */
export function fitClip(start: number, end: number, duration: number): [number, number] {
  if (!duration || !Number.isFinite(duration) || end <= duration) return [start, end];
  const e = Math.max(1, Math.floor(duration));
  return [Math.max(0, e - (end - start)), e];
}

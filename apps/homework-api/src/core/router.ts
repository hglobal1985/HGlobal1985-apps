/** 繳作業 API 共用核心：路由表 routes 與登記函式 on（2026-12-04 從 core.ts 拆出）。 */
import { type Ctx, type Row, fail, str } from "./base.ts";

// ───────────── 路由 ─────────────
export type Handler = (c: Ctx, p: string[], req: Request) => Promise<unknown>;
export const body = async (req: Request): Promise<Row> => {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? (b as Row) : {};
  } catch {
    return {};
  }
};

export function dueAt(v: unknown): string | null {
  const s = str(v, 40);
  if (!s) return null;
  const t = Date.parse(s);
  if (!Number.isFinite(t)) fail(400, "截止時間格式不正確");
  return new Date(t).toISOString();
}

export const routes: [string, RegExp, Handler][] = [];
export const on = (method: string, path: string, h: Handler) => routes.push([method, new RegExp("^" + path.replace(/:\w+/g, "([^/]+)") + "$"), h]);

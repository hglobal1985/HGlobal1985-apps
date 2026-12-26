/** 網址表：固定的字比參數優先，和登記順序無關；重複登記在啟動時就報錯。 */
import type { Ctx } from "./ctx.ts";

export type Method = "GET" | "POST" | "PUT" | "DELETE";
/** 誰可以用（docs/new/02-伺服器.md）。 */
export type Need = "open" | "guest" | "member" | "ready" | "editor" | "super" | "internal" | `page:${string}`;
export type Handler = (c: Ctx) => unknown;
/**
 * calm＝會員中心沒回答時照常做（按讚、學習進度這種和身分權限無關的寫入）；平常不用寫。
 * hold＝停機時先收下來，開放後再處理（LINE、會員中心送來的通知，錯過就沒有了；見 hold.ts）。
 */
export type RouteOptions = { calm?: boolean; hold?: boolean };
export type Route = { method: Method; path: string; need: Need; run: Handler } & RouteOptions;
export type Routes = Route[];

export const get = (path: string, need: Need, run: Handler, o?: RouteOptions): Route => ({ method: "GET", path, need, run, ...o });
export const post = (path: string, need: Need, run: Handler, o?: RouteOptions): Route => ({ method: "POST", path, need, run, ...o });
export const put = (path: string, need: Need, run: Handler, o?: RouteOptions): Route => ({ method: "PUT", path, need, run, ...o });
export const del = (path: string, need: Need, run: Handler, o?: RouteOptions): Route => ({ method: "DELETE", path, need, run, ...o });

type Node = { fixed: Map<string, Node>; param: Node | null; rest: Leaf | null; leaf: Leaf | null };
type Leaf = { route: Route; names: string[] };
const node = (): Node => ({ fixed: new Map(), param: null, rest: null, leaf: null });

export class Router {
  private trees = new Map<Method, Node>();
  readonly routes: Route[] = [];

  add(list: Routes, where = ""): this {
    for (const r of list) {
      const names: string[] = [];
      let at = this.trees.get(r.method) ?? node();
      this.trees.set(r.method, at);
      const parts = r.path.split("/").filter(Boolean);
      let rest = false;
      for (const p of parts) {
        if (p === "*") {
          rest = true;
          break;
        }
        if (p.startsWith(":")) {
          names.push(p.slice(1));
          at = at.param ??= node();
        } else {
          let next = at.fixed.get(p);
          if (!next) at.fixed.set(p, (next = node()));
          at = next;
        }
      }
      const taken = rest ? at.rest : at.leaf;
      if (taken) throw new Error(`網址重複登記：${r.method} ${r.path}（${where}）和 ${taken.route.path}`);
      const leaf = { route: r, names };
      if (rest) at.rest = leaf;
      else at.leaf = leaf;
      this.routes.push(r);
    }
    return this;
  }

  find(method: string, path: string): { route: Route; params: Record<string, string> } | null {
    const tree = this.trees.get((method === "HEAD" ? "GET" : method) as Method);
    if (!tree) return null;
    const parts = path.split("/").filter(Boolean);
    const got: string[] = [];
    const walk = (n: Node, i: number): Leaf | null => {
      if (i === parts.length) return n.leaf ?? n.rest;
      const f = n.fixed.get(parts[i]!);
      const hit = f && walk(f, i + 1);
      if (hit) return hit;
      if (n.param) {
        got.push(parts[i]!);
        const p = walk(n.param, i + 1);
        if (p) return p;
        got.pop();
      }
      if (n.rest) {
        got.push(parts.slice(i).join("/"));
        return n.rest;
      }
      return null;
    };
    const leaf = walk(tree, 0);
    if (!leaf) return null;
    const params: Record<string, string> = {};
    const text = (s: string) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    };
    leaf.names.forEach((n, i) => (params[n] = text(got[i] ?? "")));
    if (got.length > leaf.names.length) params["rest"] = got.at(-1)!;
    return { route: leaf.route, params };
  }
  /** 這個網址用別的方法有沒有（回 405 用）。 */
  has(path: string): boolean {
    return (["GET", "POST", "PUT", "DELETE"] as const).some((m) => this.find(m, path));
  }
}

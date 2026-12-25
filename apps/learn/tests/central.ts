/**
 * 行動大學接到真的會員中心程式（apps/id）：登入從頭走到尾，兩邊的合約對不上這裡就會壞。
 * 瀏覽器照網域分開記 Cookie，和真的一樣：會員中心的 Cookie 行動大學看不到。
 */
import { bindTo } from "../../../packages/devkit/src/index.ts";
import { idClient } from "../../../packages/member-kit/src/id-client.ts";
import { rosterCache, rosterClient } from "../../../packages/member-kit/src/roster.ts";
import { codeOf, type FakePerson } from "../../id/dev/providers.ts";
import { internalFetch } from "../../id/src/internal.ts";
import { rosterFetch } from "../../id/src/roster/handler.ts";
import { ISSUER } from "../../id/tests/helpers.ts";
import { LINE, world as idWorld } from "../../id/tests/world.ts";
import { Ctx } from "../src/kernel/ctx.ts";
import { world } from "./world.ts";

export const LEARN = "https://learn.hglobal1985.com";
export { ISSUER, LINE };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

export async function central() {
  const id = await idWorld(undefined, true);
  const off = { id: false, roster: false };
  const broken = () => new Response("壞掉了", { status: 500 });
  const cache = rosterCache();
  const deps = () => ({
    roster: rosterClient(bindTo((req) => (off.roster ? broken() : rosterFetch(req, { DB: id.roster, ISSUER }))), { app: "learn", cache }),
    id: idClient(bindTo((req) => (off.id ? broken() : internalFetch(req, id.env, id.exec, id.deps))), { app: "learn" }),
  });
  const w = await world({ deps });
  const send = async (url: URL, init: RequestInit): Promise<Response> => {
    if (url.origin === ISSUER) return id.open(url.href, init);
    if (url.origin !== LEARN) throw new Error(`沒有這個網站：${url.origin}`);
    const res = await w.app.fetch(new Request(url, init), w.env, w.exec);
    await w.drain();
    return res;
  };
  /** 直接拿一個請求（測外殼會用到的函式）。 */
  const ctx = (path: string, headers: Record<string, string> = {}) => Object.assign(new Ctx(new Request(new URL(path, LEARN), { headers: { "user-agent": IPHONE, ...headers } }), w.env, w.exec, deps()), { app: w.app });
  return { w, id, off, ctx, web: () => new Web(send), /** 過了一會兒：記憶體裡記著的名片、登入（最多 10 秒）都過期了。 */ newer: () => (cache.cards.clear(), w.env.MEMORY!.notes.clear()) };
}

type Cookie = { value: string; host: string; wide: boolean };
const AWAY: Record<string, string> = { "access.line.me": "line", "accounts.google.com": "google" };
/** 人在 LINE／Google 的登入頁（at）登入好，它把人送回會員中心的網址。 */
export const loggedIn = (at: URL, who: Omit<FakePerson, "nonce"> = LINE): URL =>
  new URL(`/login/${AWAY[at.hostname]}/callback?${new URLSearchParams({ state: at.searchParams.get("state")!, code: codeOf({ ...who, nonce: at.searchParams.get("nonce")! }) })}`, ISSUER);
export class Web {
  jar = new Map<string, Cookie>();
  ua = IPHONE;
  private send: (url: URL, init: RequestInit) => Promise<Response>;
  constructor(send: (url: URL, init: RequestInit) => Promise<Response>) {
    this.send = send;
  }
  cookie = (name: string): string | undefined => this.jar.get(name)?.value;
  /** 打開一個網址，不跟著轉。 */
  async go(to: string, init: RequestInit = {}): Promise<Response> {
    const url = new URL(to, LEARN);
    const h = new Headers(init.headers);
    const mine = [...this.jar].filter(([, c]) => c.host === url.hostname || (c.wide && url.hostname.endsWith(`.${c.host}`)));
    if (mine.length) h.set("cookie", mine.map(([k, c]) => `${k}=${c.value}`).join("; "));
    h.set("user-agent", this.ua);
    const res = await this.send(url, { redirect: "manual", ...init, headers: h });
    for (const x of res.headers.getSetCookie()) this.keep(url, x);
    return res;
  }
  private keep(url: URL, line: string): void {
    const [pair = "", ...rest] = line.split("; ");
    const at = pair.indexOf("=");
    const domain = rest.find((x) => x.toLowerCase().startsWith("domain="))?.slice(7).replace(/^\./, "");
    if (domain && !url.hostname.endsWith(`.${domain}`)) throw new Error(`Cookie 的網域不對：${line}`);
    if (pair.startsWith("__Host-") && (domain || !rest.includes("Secure") || !rest.includes("Path=/"))) throw new Error(`瀏覽器不收這個 Cookie：${line}`);
    if (rest.includes("Max-Age=0")) this.jar.delete(pair.slice(0, at));
    else this.jar.set(pair.slice(0, at), { value: pair.slice(at + 1), host: domain ?? url.hostname, wide: !!domain });
  }
  /** 一直跟著轉，到停下來為止；轉到 LINE／Google 就用 who 登入好再回來（沒有給 who 就停在那裡）。 */
  async follow(to: string, who?: Omit<FakePerson, "nonce">): Promise<{ url: URL; res: Response }> {
    let url = new URL(to, LEARN);
    for (let i = 0; i < 12; i++) {
      if (AWAY[url.hostname]) {
        if (!who) return { url, res: new Response() };
        url = loggedIn(url, who);
      }
      const res = await this.go(url.href);
      const next = res.headers.get("location");
      if (!next) return { url, res };
      url = new URL(next, url);
    }
    throw new Error(`一直轉不停：${url.href}`);
  }
  /** 會員中心的頁面上只有一張表單時，按下去（more＝按的是哪一顆），再一直跟到停下來。 */
  async press(page: Response, more: Record<string, string> = {}): Promise<{ url: URL; res: Response }> {
    const html = await page.text();
    const hidden = Object.fromEntries([...html.matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
    const action = new URL(/<form[^>]*action="([^"]+)"/.exec(html)![1]!, ISSUER);
    const res = await this.go(action.href, { method: "POST", headers: { origin: ISSUER, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ...hidden, ...more }).toString() });
    return this.follow(res.headers.get("location")!);
  }
  /** 在行動大學按「用 LINE 登入」，走完整段，回最後停在哪。 */
  login = async (who: Omit<FakePerson, "nonce"> = LINE, back = "/me", via = "line"): Promise<URL> => (await this.follow(`/api/v3/session/start?${new URLSearchParams({ via, back })}`, who)).url;
  /** 前台打的網址。 */
  async api<T = any>(path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: T; res: Response }> {
    const res = await this.go(`/api/v3${path}`, body === undefined ? { headers } : { method: "POST", headers: { "content-type": "application/json", origin: LEARN, "x-client-platform": "web", ...headers }, body: JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as T, res };
  }
  who = async (): Promise<string | null> => (await this.api("/boot?path=/me")).body.viewer?.id ?? null;
}

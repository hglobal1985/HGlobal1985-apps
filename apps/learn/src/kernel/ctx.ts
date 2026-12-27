/** 每個請求的工具箱（docs/new/02-伺服器.md 的 `c`）。 */
import type { CourseGate } from "../domains/catalog/access.ts";
import { type Reach, gateFor, reachOf } from "../domains/catalog/access.ts";
import type { ExecutionContext, Viewer } from "../shared.ts";
import type { App } from "./app.ts";
import { Base, type Deps } from "./base.ts";
import type { Env } from "./env.ts";
import { fail, readBytes, readText } from "./http.ts";

export type Platform = "web" | "ios" | "android";

export class Ctx extends Base {
  /** 整支伺服器：要問別區時用（App.inside、各區登記的東西）。 */
  app!: App;
  readonly req: Request;
  url: URL;
  /** 網址裡的 :參數。 */
  params: Record<string, string> = {};
  /** 登入中的這個人；沒登入是 null。need 是 "open" 的網址一律 null。 */
  viewer: Viewer | null = null;
  /** 真正登入的人（檢視別人的身分時，viewer 是被檢視的人）。 */
  real: Viewer | null = null;
  /** 有登入憑證，但這一刻查不到是誰（會員中心沒回答）。 */
  unknown = false;
  /** 超級管理員正在用別人的身分看（只能看）。 */
  viewing = false;
  token: string | null = null;
  /** 要加到回應的標頭（Cookie…）。 */
  readonly out = new Headers();
  private cached: { reach?: Reach; gate?: Promise<CourseGate>; body?: Promise<unknown> } = {};

  constructor(req: Request, env: Env, exec: ExecutionContext, deps: Deps) {
    super(env, exec, deps);
    this.req = req;
    this.url = new URL(req.url);
  }
  /** 一定有登入時用；沒登入會自動擋下。 */
  get me(): Viewer {
    return this.viewer ?? fail(401, "login_required", "請先登入");
  }
  /** 只有本人才可以看的東西（聊天、通知、私人檔案）用這個，不要用 me：超級管理員用別人的身分看的時候也看不到。 */
  get self(): Viewer {
    return this.viewing ? fail(403, "private", "這是他的私人內容，用別人的身分看時看不到") : this.me;
  }
  /** 改資料的請求。 */
  get writes(): boolean {
    return this.req.method !== "GET" && this.req.method !== "HEAD";
  }
  get platform(): Platform {
    const p = this.req.headers.get("x-client-platform");
    return p === "ios" || p === "android" ? p : "web";
  }
  /**
   * 前台的畫面看得懂第幾代的資料：新的畫面每次都會說（packages/kit/src/session/session.ts 的 LEVEL），沒說的是還開著舊版網頁的人。
   * 舊畫面不認得的東西給了整頁會壞掉，所以先不給；他換一頁就會自己換成新版。伺服器自己畫的第一個畫面一定是新的。
   */
  knows(level: number): boolean {
    const h = this.req.headers;
    return !h.has("x-client-platform") || Number(h.get("x-client-level") ?? 1) >= level;
  }
  /** 沒登入的訪客在這台裝置上的代號（按讚、觀看紀錄用）。 */
  get guest(): string | null {
    const g = this.req.headers.get("x-guest-id") ?? "";
    return /^[\w-]{8,64}$/.test(g) ? g : null;
  }
  get ip(): string {
    return this.req.headers.get("cf-connecting-ip") ?? "0.0.0.0";
  }
  /** 觀看紀錄用的「是誰」：會員編號，或訪客代號（前面加 g:）；都沒有是 null。 */
  get who(): string | null {
    return this.viewer?.id ?? (this.guest ? `g:${this.guest}` : null);
  }

  q(name: string): string | null {
    const v = this.url.searchParams.get(name);
    return v === null || v === "" ? null : v;
  }
  /** 網址後面的數字：沒寫或亂寫給預設，超出範圍拉回來。 */
  qn(name: string, def: number, min: number, max: number): number {
    const n = Number(this.q(name) ?? NaN);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : def;
  }
  /** 送來的 JSON，一定是一包 { … }（沒有內容＝空的一包）；最大 12 MB，大約四百萬個中文字。 */
  body<T = Record<string, unknown>>(): Promise<T> {
    this.cached.body ??= (async () => {
      const text = await readText(this.req, 12_000_000);
      if (!text) return {};
      let v: unknown;
      try {
        v = JSON.parse(text);
      } catch {
        // 不是 JSON：和下面一樣，請他重新整理
      }
      return v && typeof v === "object" && !Array.isArray(v) ? v : fail(400, "bad_json", "送出的內容格式不對，請重新整理後再試");
    })();
    return this.cached.body as Promise<T>;
  }

  /** 上傳的檔案內容；太大的不讀進記憶體。 */
  bytes(maxMb: number, text = `圖片太大了，請選 ${maxMb} MB 以內的`): Promise<ArrayBuffer> {
    return readBytes(this.req, maxMb * 1024 * 1024, text);
  }

  /** 可以編哪些課（總部、會長、音控、小編、這一堂的幫手）。 */
  async reach(): Promise<Reach> {
    return (this.cached.reach ??= reachOf(await this.catalog(), this.viewer, this.now));
  }
  /**
   * 這個人看不看得到、能不能打開：const g = await c.gate(); g.course(課程); g.lesson(教材)。
   * 只有第一次會查資料庫（他報名過、學過哪些課），之後都是記憶體裡算。
   */
  gate(): Promise<CourseGate> {
    return (this.cached.gate ??= gateFor(this));
  }
  /** 伺服器先畫畫面時，用同一個人的身分問自己另一支網址（App.inside）。 */
  child(url: URL, params: Record<string, string>): Ctx {
    const c = Object.create(this) as Ctx;
    c.url = url;
    c.params = params;
    return c;
  }
  /** 剛改過報名、幫手這些會影響權限的資料時，清掉這次請求記住的。 */
  forget(): void {
    this.cached = { body: this.cached.body };
  }
}

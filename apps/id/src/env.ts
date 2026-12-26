/** 會員中心用到的資料庫、檔案、機密。機密的名字沿用舊的（看不到內容，也不能改名）。 */
import type { D1Database, ExecutionContext, Mailer, R2Bucket, RateLimit } from "../../../packages/shared/src/cloud.ts";
import { safeText } from "./lib/safe.ts";

/** 用量保全（Worker hglobal-guard 的 Settings 入口）：會員中心只讀寫它的設定。登入永遠不問保全，不會被暫停。 */
export type GuardService = {
  overview(): Promise<object>;
  health(): Promise<{ ready: boolean; checked_at: number }>;
  saveKey(input: { key: string; email: string }): Promise<string>;
  resume(app: string): Promise<boolean>;
  setCycleDay(day: number): Promise<void>;
};

export type Env = {
  /** 名冊：大家看得到的。 */
  ROSTER: D1Database;
  /** 保險箱：登入、電話、生日、信箱。 */
  VAULT: D1Database;
  /** 頭像、社群圖示、獎章圖、備份。 */
  FILES?: R2Bucket;
  /** 舊會員中心的資料庫：整份留著只能看；只有會員刪除帳號時才會動（backup/old.ts）。 */
  OLD_ID?: D1Database;
  EMAIL?: Mailer;
  EMAIL_FROM?: string;
  GUARD?: GuardService;
  /** https://id.hglobal1985.com：登入憑證上的簽發者，永遠不能改。 */
  ISSUER: string;
  /** production、local。 */
  ENVIRONMENT?: string;
  /** 部署時帶進來的程式版本。 */
  SHA?: string;
  /** "1"＝停機中（closed.ts）。部署時每次都要寫明，不然會沿用上一版的值。 */
  CLOSED?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  LINE_CHANNEL_ID?: string;
  LINE_CHANNEL_SECRET?: string;
  APPLE_SERVICES_ID?: string;
  APPLE_TEAM_ID?: string;
  APPLE_KEY_ID?: string;
  APPLE_PRIVATE_KEY?: string;
  /** 簽登入憑證用的私鑰（JSON）；換鑰匙時，舊的放在 _PREVIOUS，還沒過期的憑證才驗得過。 */
  OIDC_SIGNING_JWK?: string;
  OIDC_SIGNING_JWK_PREVIOUS?: string;
  WEBHOOK_SIGNING_KEY?: string;
  RL_READ?: RateLimit;
  RL_WRITE?: RateLimit;
  RL_AUTH?: RateLimit;
};

/** 測試會換掉的兩樣東西：現在幾點、怎麼連到外面（LINE、Google、Apple）。 */
export type Deps = { now: () => Date; fetch: typeof fetch };
export const realDeps: Deps = { now: () => new Date(), fetch: (input, init) => fetch(input, init) };

/** 每個請求的工具箱。 */
export type Ctx = {
  env: Env;
  roster: D1Database;
  vault: D1Database;
  issuer: string;
  now: Date;
  /** now 的 ISO 文字（資料庫存這種）。 */
  at: string;
  fetch: typeof fetch;
  /** 回應送出後才做；失敗只記下來。 */
  after(p: Promise<unknown>): void;
  /**
   * 這次留下了 App 要跟著做的事：now＝合併、拆回、刪除、中心合併（馬上可以做）；soon＝發了通知（十秒後才給，這段時間按得到「復原」）。
   * 回應的標頭 x-hg-news 會寫，App 就不用等下一分鐘。
   */
  news: Set<"now" | "soon">;
  /** 這次改的東西可以復原：回應會多帶 undo，畫面下方就有「已存好　復原」（行動大學的 POST /undo/<id>）。 */
  did: { undo: { id: string; label: string } | null };
};
export function makeCtx(env: Env, ctx: ExecutionContext, deps: Deps = realDeps): Ctx {
  const now = deps.now();
  return {
    env, roster: env.ROSTER, vault: env.VAULT, issuer: env.ISSUER.replace(/\/+$/, ""), now, at: now.toISOString(), fetch: deps.fetch, news: new Set(), did: { undo: null },
    after: (p) => ctx.waitUntil(p.catch((e: unknown) => console.error("背景工作失敗：", safeText((e as Error).message)))),
  };
}
/** 從現在往後幾秒（負數＝往前），ISO 文字。 */
export const later = (c: Ctx, seconds: number): string => new Date(c.now.getTime() + seconds * 1000).toISOString();

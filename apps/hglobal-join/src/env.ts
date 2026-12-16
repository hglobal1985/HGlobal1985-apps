/** 最小的 D1 型別（只用到的部分；測試用 node:sqlite 模擬）。 */
export type D1Result<T = unknown> = { results: T[]; meta?: { changes?: number } };
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>;
}
export type Env = {
  DB: D1Database;
  /** 部署時寫入的 git 提交編號（GET /api/version 回報，部署安全檢查用）。 */
  GIT_SHA?: string;
  /** 緊急備用的管理員會員編號（逗號分隔）。平常管理員一律在 App 內用邀請網址新增（杜杜龍 2026-12-16），不需要設定。 */
  ADMIN_SUBS?: string;
  /** 中央 webhook 簽章金鑰（Cloudflare 後台設定）。 */
  CENTRAL_WEBHOOK_SECRET?: string;
  /** 測試用登入（"on" 才接受 Bearer dev:會員編號；正式站一律不設）。 */
  DEV_LOGIN?: string;
};

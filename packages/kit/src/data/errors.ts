/** 連伺服器失敗時的錯誤。message 一定是可以直接給會員看的一句中文。 */
import { BROKEN_MSG, IDENTITY_BUSY, isUpgrading, networkFailMessage, OFFLINE_MSG, UPGRADING_MSG } from "../../../shared/src/errors.ts";

export class RequestError extends Error {
  /** HTTP 狀態；0＝根本沒連上。 */
  status: number;
  /** 伺服器給的代碼（例如 identity_busy、not_found）。 */
  code: string;
  /** 伺服器一起給的資料（哪幾項填錯了、和誰改到同一個地方…）。 */
  more: Record<string, unknown>;
  constructor(message: string, status = 0, code = "", more: Record<string, unknown> = {}) {
    super(message);
    this.name = "RequestError";
    this.status = status;
    this.code = code;
    this.more = more;
  }
  /** 使用者自己取消的，不用提醒。 */
  get cancelled(): boolean {
    return this.code === "cancelled";
  }
  /** 網站這邊暫時回不出來（部署更新、會員中心忙）：顯示「網站正在升級中」，不可以說沒有權限。伺服器說是自己的程式出錯（error）的不算。 */
  get upgrading(): boolean {
    return this.code === IDENTITY_BUSY || isUpgrading(this.message) || (this.status >= 500 && this.code !== "error");
  }
  get offline(): boolean {
    return this.message === OFFLINE_MSG;
  }
}

/** 把伺服器的回覆變成錯誤。看不懂的內容一律當成網站升級中，不把英文或程式碼給會員看。 */
export function errorFrom(status: number, body: unknown): RequestError {
  const e = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error;
  const code = typeof e?.code === "string" ? e.code : "";
  const message = typeof e?.message === "string" && e.message.trim() ? e.message : status === 404 ? "找不到這一頁的資料" : UPGRADING_MSG;
  return new RequestError(message, status, code, (e ?? {}) as Record<string, unknown>);
}
/** 連不上：裝置真的離線＝請檢查網路；否則＝網站升級中。 */
export const networkError = (): RequestError => new RequestError(networkFailMessage(), 0, "network");
export const cancelledError = (): RequestError => new RequestError("已取消", 0, "cancelled");

/** 程式檔、圖片下載不到：是連線的事，不是程式寫錯。各家瀏覽器的說法不一樣。 */
const LOST = /Failed to fetch|Load failed|NetworkError|network error|dynamically imported module|Loading module|Chunk .* did not finish|Unable to resolve module/i;
/** 程式自己出錯時要告訴誰（report.ts 接上）。 */
export const broken: { tell: (e: unknown) => void } = { tell: () => undefined };

/** 任何錯誤 → 可以給會員看的一句話。只有連不上、網站在更新才說「升級中」；程式寫錯的老實說，並記到後台。 */
export function errorText(e: unknown): string {
  if (e instanceof RequestError) return e.message;
  if (e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)) return e.message;
  const { name = "", message = "" } = (e ?? {}) as { name?: string; message?: string };
  if (name === "AbortError") return "已取消";
  if (LOST.test(message)) return networkFailMessage();
  broken.tell(e);
  return BROKEN_MSG;
}

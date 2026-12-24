/** Cloudflare D1 中本專案用到的介面（測試時以 node:sqlite 實作同一介面）。 */
export interface D1Result<T = unknown> {
  results: T[];
  meta?: { changes?: number };
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>;
}
/** Cloudflare R2 中本專案用到的介面。 */
export interface R2Object {
  size: number;
  httpMetadata?: { contentType?: string };
  /** 有分段讀取時：實際讀到的範圍。 */
  range?: R2Range;
}
export type R2Range = { offset: number; length?: number } | { offset?: number; length: number } | { suffix: number };
export type R2ObjectBody = R2Object & { body: ReadableStream };
export interface R2Bucket {
  head(key: string): Promise<R2Object | null>;
  get(key: string, opts?: { range?: R2Range }): Promise<R2ObjectBody | null>;
  delete(key: string): Promise<void>;
  list(opts?: { cursor?: string; limit?: number; prefix?: string }): Promise<{ objects: { key: string; size: number; uploaded?: Date; etag?: string }[]; truncated: boolean; cursor?: string }>;
  put(key: string, value: ArrayBuffer, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  createMultipartUpload(key: string, opts?: { httpMetadata?: { contentType?: string } }): Promise<{ uploadId: string }>;
  resumeMultipartUpload(
    key: string,
    uploadId: string,
  ): {
    uploadPart(partNumber: number, value: ArrayBuffer): Promise<{ partNumber: number; etag: string }>;
    complete(parts: { partNumber: number; etag: string }[]): Promise<unknown>;
    abort(): Promise<void>;
  };
}
/** Cloudflare Images 綁定（即時縮圖）。只列用到的部分。 */
export interface ImagesBinding {
  info?(stream: ReadableStream): Promise<{ format?: string; fileSize?: number; width?: number; height?: number }>;
  input(stream: ReadableStream | ArrayBuffer): { transform(o: { width?: number; height?: number; fit?: string; background?: string; trim?: { top?: number; bottom?: number; left?: number; right?: number } }): { output(o: { format: string; quality?: number }): Promise<{ response(): Response }> } };
}

/** Cloudflare 影片處理綁定（wrangler.jsonc 的 media）：從 R2 的影片擷取一張畫面（浮水印日期用，src/locker-stamp.ts）。 */
export interface VideoFrameBinding {
  input(media: ReadableStream<Uint8Array>): {
    transform(o: { width?: number; height?: number; fit?: "contain" | "cover" | "scale-down" }): { output(o: { mode: "frame"; time?: string; format?: "jpg" | "png" }): { response(): Promise<Response> } };
    /** 取出聲音（M4A；逐字稿用，杜杜龍 2026-12-16）：time＝從第幾秒、duration＝多長（最多 60 秒）。 */
    output(o: { mode: "audio"; time?: string; duration?: string }): { response(): Promise<Response> };
  };
}

export interface Env {
  DB: D1Database;
  /** 聊天專用資料庫（learn-chat；資料表在 migrations-chat/）。 */
  CHAT?: D1Database;
  /** 聊天室小房間（Durable Object，一個對話一間，存訊息；src/chat-do.ts）與每個人的信箱旗子（版本號）。杜杜龍 2026-12-19。 */
  CHAT_ROOM?: import("./core/chat-rooms.ts").DoNamespace;
  CHAT_INBOX?: import("./core/chat-rooms.ts").DoNamespace;
  /** 即時縮圖綁定（wrangler.jsonc 的 images）；沒有就不縮圖、一律回原圖。 */
  IMAGES?: ImagesBinding;
  /** 影片擷取畫面（wrangler.jsonc 的 media；不是金鑰）。沒有就不辨識影片的浮水印日期。 */
  VIDEO?: VideoFrameBinding;
  /** Cloudflare 伺服器端瀏覽器（wrangler.jsonc 的 browser；不是金鑰）：擷取 YouTube 影片指定秒數的畫面當封面（src/yt-frame.ts）。 */
  BROWSER?: { fetch: typeof fetch };
  /** 這次部署的程式版本（git 提交編號，由 scripts/safe-deploy.mjs 部署時寫入）；GET /api/v2/version 回報，部署前用來確認不會蓋掉別人較新的版本。 */
  GIT_SHA?: string;
  /** 預覽版（preview.ts）："1"＝這個版本是預覽版；正式部署一律帶 "0"。 */
  PREVIEW?: string;
  PREVIEW_BRANCH?: string;
  PREVIEW_NOTE?: string;
  /** 預覽版的修改紀錄（提交標題，用全形「｜」串起來；scripts/preview-deploy.mjs 寫入）。 */
  PREVIEW_CHANGES?: string;
  /** YouTube Data API 金鑰（Secret，由杜杜龍在 Cloudflare 後台設定）：補教材的影片長度與發布日期。沒設定就不補。 */
  YOUTUBE_API_KEY?: string;
  /** RapidAPI 金鑰（杜杜龍在 Cloudflare 後台設的機密）：YouTube 影片逐字稿自動取得聲音用（core/locker-transcribe.ts 的 fetchYoutubeAudio）。 */
  RAPIDAPI_KEY?: string;
  /** 繁星捕手（杜杜龍自己的下載服務 download.starry.phd）的金鑰：只在後端用，等於頻道擁有者本人，不可以傳到瀏覽器。 */
  CATCHER_API_KEY?: string;
  /** Google Drive API 金鑰（同步雲端資料夾用，杜杜龍在 Cloudflare 後台設定 Secret）。 */
  GOOGLE_DRIVE_API_KEY?: string;
  /** 從使用者自己的 Google 雲端硬碟匯入教材用（Google Picker，杜杜龍在 Cloudflare 後台設定；都是給瀏覽器用的公開值，沒有密鑰）：OAuth 用戶端 ID、API 金鑰（限制只能從 learn.hglobal1985.com 使用）、Google Cloud 專案編號。缺任何一個就不顯示這個來源。 */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_PICKER_API_KEY?: string;
  GOOGLE_PROJECT_NUMBER?: string;
  /** Web Push 的 VAPID 私鑰（Secret，JWK 字串）。沒設定就不推播（站內通知照常）。 */
  VAPID_PRIVATE_JWK?: string;
  /** "on" 時開放模擬會員登入（內部測試用；上架前改為 "off"）。 */
  DEMO_LOGIN?: string;
  MUX_SIGNING_KEY_ID?: string;
  MUX_SIGNING_PRIVATE_KEY?: string;
  /** Mux API 存取權杖（讀取影片清單用）：ID 可為一般變數，SECRET 必須是 Secret。 */
  MUX_TOKEN_ID?: string;
  MUX_TOKEN_SECRET?: string;
  /** Cloudflare 分析讀取權杖（Secret，權限：Account Analytics 讀取）與帳號代碼：統計分析頁「網站流量」用。 */
  CF_API_TOKEN?: string;
  CF_ACCOUNT_ID?: string;
  /** learn.hglobal1985.com 所在網域（hglobal1985.com）的區域代碼：網站流量統計用。 */
  CF_ZONE_ID?: string;
  /** 額外的 App 管理員（逗號分隔的中央會員 ID）；中央超級管理員不必列。 */
  LEARN_ADMIN_SUBS?: string;
  /** Workers AI 綁定（wrangler.jsonc 的 ai 設定；不是金鑰）：逐字稿、關鍵字、語意搜尋用。 */
  AI?: { run(model: string, input: unknown): Promise<unknown> };
  /** Anthropic（Claude）API 金鑰（Secret，由杜杜龍在 Cloudflare 後台設定）：只有選用 Claude 模型時才需要。 */
  ANTHROPIC_API_KEY?: string;
  /** 背景工作佇列「learn-jobs」（杜杜龍 2026-12-17）：YouTube 自動取得聲音要跑比較久，丟到背景做（沒有綁定＝測試、本機，就當場做）。 */
  JOBS?: { send(body: unknown, opts?: { delaySeconds?: number }): Promise<void> };
  /** 群發推播專用佇列「learn-push」（杜杜龍 2026-12-22）：一頁 100 位、同時處理 10 頁，不跟逐字稿等慢工作排同一條。 */
  PUSH_JOBS?: { send(body: unknown, opts?: { delaySeconds?: number }): Promise<void> };
  /** R2 bucket「learn」：章節音檔。 */
  MEDIA?: R2Bucket;
  /** 兩個 App 共用的設定（Cloudflare KV「hg-shared-settings」；杜杜龍 2026-11-26：上傳壓縮設定與寰宇繳作業系統同一份）。 */
  SHARED?: { get(key: string): Promise<string | null>; put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void> };
  /** 音檔簽名網址用的 HMAC 金鑰（Secret）。 */
  MEDIA_URL_SECRET?: string;
  /** LINE 官方帳號（Line儲存櫃，杜杜龍 2026-12-11）：Channel secret 用來驗證 LINE 傳來的訊息、Channel access token 用來下載檔案與回覆。都由杜杜龍在 Cloudflare 後台設定，程式庫裡不放。 */
  LINE_CHANNEL_SECRET?: string;
  LINE_CHANNEL_ACCESS_TOKEN?: string;
  /** 官方帳號的 ID（例如 @113kwmli；不是機密，用來組「加好友」網址）。 */
  LINE_BOT_ID?: string;
  /** Cloudflare Email Service 的寄信綁定（send_email）。沒綁定就不寄 Email。 */
  EMAIL?: import("./email.ts").Mailer;
  /** 寄件地址，例如 noreply@learn.hglobal1985.com。 */
  EMAIL_FROM?: string;
  /** 中央會員 webhook 的簽章金鑰（Secret）。沒設定就不接收事件。 */
  CENTRAL_WEBHOOK_SECRET?: string;
  /** App 之間的內部橋接密鑰（通知頁「繳作業」分頁向繳作業系統讀通知用；杜杜龍在 Cloudflare 後台設定的 Secret，兩邊要相同）。沒設定就不顯示該分頁的內容。 */
  APP_BRIDGE_SECRET?: string;
  /** 寰宇繳作業系統 Worker 的內部通道（services 綁定；沒有就改走公開網址）。 */
  HOMEWORK?: { fetch(input: string, init?: RequestInit): Promise<Response> };
  /** 轉檔容器（apps/convert，Worker learn-convert）：舊版 Office 封面、文件每頁文字與插圖（杜杜龍 2026-12-19）。 */
  CONVERT?: { fetch(input: string, init?: RequestInit): Promise<Response> };
  /** 用量保全（會員中心的 Worker hglobal-guard，services 綁定；杜杜龍 2026-12-24）。只有背景工作可以問，一律經過 core/guard.ts。 */
  GUARD?: { paused(app: string): Promise<{ at: number; reason: string } | null> };
  /** 中央會員「服務金鑰」（Secret）：寄信時向中央查詢聯絡信箱。沒設定就不寄 Email。 */
  CENTRAL_SERVICE_SECRET?: string;
}

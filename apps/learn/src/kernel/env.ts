import type { AiBinding, D1Database, DoNamespace, ImagesBinding, KVNamespace, Mailer, MediaBinding, Queue, R2Bucket, RateLimit, ServiceBinding } from "../shared.ts";
import type { JobMsg } from "./jobs.ts";
import type { Memory } from "./memory.ts";

/** 這支程式接到的雲端服務和設定（wrangler.jsonc）。機密只有名字，值在 Cloudflare 後台。 */
export interface Env {
  /** 課程、報名、留言、清單、通知、檔案、後台設定。 */
  DB: D1Database;
  /** 看課進度與學習時數。 */
  WATCH: D1Database;
  /** 瀏覽與短影音的行為紀錄（約留 90 天）。 */
  EVENTS: D1Database;
  /** 聊天。 */
  CHAT: D1Database;
  CHAT_ROOM?: DoNamespace;
  CHAT_INBOX?: DoNamespace;
  MEDIA: R2Bucket;
  /** 舊網站的資料庫和檔案桶：整份留著只能看；只有會員刪除帳號時才會動（domains/ops/old-db.ts）。 */
  OLD_DB?: D1Database;
  OLD_CHAT?: D1Database;
  OLD_MEDIA?: R2Bucket;
  /** 兩款 App 共用的設定（上傳壓縮），也拿來存 snapshot。 */
  SHARED: KVNamespace;
  /** 比較重的背景工作（一次三件）／通知推播（一次十件）。 */
  JOBS?: Queue<JobMsg>;
  PUSH_JOBS?: Queue<JobMsg>;
  /** 名冊窗口、會員中心、繳作業、轉檔。 */
  ROSTER?: ServiceBinding;
  ID?: ServiceBinding;
  HOMEWORK?: ServiceBinding;
  CONVERT?: ServiceBinding;
  /** 用量保全：只有背景工作可以問（kernel/guard.ts）。 */
  GUARD?: { paused(app: string): Promise<{ at: number; reason: string } | null> };
  /** 用量保全的設定入口：只給後台「雲端花費」用（先確認是超級管理員）。 */
  GUARD_ADMIN?: { overview(): Promise<unknown>; saveKey(o: { key: string; email: string }): Promise<string>; resume(app: string): Promise<boolean>; setCycleDay(day: number): Promise<void> };
  /** 打包好的前台檔案。 */
  ASSETS?: ServiceBinding;
  IMAGES?: ImagesBinding;
  VIDEO?: MediaBinding;
  BROWSER?: ServiceBinding;
  AI?: AiBinding;
  EMAIL?: Mailer;
  /** 每位會員每分鐘的寫入上限。 */
  RL_WRITE?: RateLimit;
  /** 沒登入的人寫入（按讚、看了什麼）：照網路位址算。 */
  RL_GUEST?: RateLimit;

  /** 會員中心的公開網址（登入要整頁轉過去）；不寫＝正式站 https://id.hglobal1985.com，只有本機會換。 */
  ID_URL?: string;
  /** 這次部署的程式版本（git 編號），部署時寫入。 */
  GIT_SHA?: string;
  /** 測試和本機用：自己的一份記憶體（正式站不會有）。 */
  MEMORY?: Memory;
  /** "1"＝本機（示範資料、換身分的網址、普通的 Cookie）。正式站不會有。 */
  DEV?: string;
  /** "1"＝預覽版；另外三個是給橫幅看的（部署腳本寫入，改了什麼用「｜」隔開）。 */
  PREVIEW?: string;
  PREVIEW_BRANCH?: string;
  PREVIEW_NOTE?: string;
  PREVIEW_CHANGES?: string;
  /** 這次上線改了什麼（部署腳本寫入，給「換回上一版」那一頁看）。 */
  RELEASE_NOTE?: string;
  /** 這支程式自己是哪一版（wrangler.jsonc 的 version_metadata）。 */
  VERSION?: { id: string; tag: string; timestamp: string };
  /** "1"＝停機搬家中：全部顯示「網站正在升級中」。 */
  CLOSED?: string;
  /** "1"＝手機上的離線程式先關掉（部署加 --no-sw）。 */
  SW_OFF?: string;

  EMAIL_FROM?: string;
  CF_ZONE_ID?: string;
  CF_ACCOUNT_ID?: string;
  CF_API_TOKEN?: string;
  /** 換回上一版用的權杖（只給 Workers 編輯）；沒有設定＝只通知，不會自己換。 */
  CF_DEPLOY_TOKEN?: string;
  LINE_BOT_ID?: string;
  LINE_CHANNEL_SECRET?: string;
  LINE_CHANNEL_ACCESS_TOKEN?: string;
  YOUTUBE_API_KEY?: string;
  /** 取得 YouTube 聲音（RapidAPI 上的 YouTube Info & Download API，免費方案一天 500 點）。 */
  RAPIDAPI_KEY?: string;
  CATCHER_API_KEY?: string;
  GOOGLE_DRIVE_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_PICKER_API_KEY?: string;
  GOOGLE_PROJECT_NUMBER?: string;
  VAPID_PRIVATE_JWK?: string;
  MUX_SIGNING_KEY_ID?: string;
  MUX_SIGNING_PRIVATE_KEY?: string;
  MUX_TOKEN_ID?: string;
  MUX_TOKEN_SECRET?: string;
  MUX_WEBHOOK_SECRET?: string;
  ANTHROPIC_API_KEY?: string;
  MEDIA_URL_SECRET?: string;
  /** 放影片的 NAS 對外的網址，和簽名用的鑰匙（media/nas.ts）；沒有設定＝還沒接上。 */
  NAS_URL?: string;
  NAS_SECRET?: string;
  /** 舊版畫面還在用的橋接（繳作業讀通知）。 */
  APP_BRIDGE_SECRET?: string;
  CENTRAL_WEBHOOK_SECRET?: string;
  CENTRAL_SERVICE_SECRET?: string;
}

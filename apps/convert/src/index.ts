import { Container, getContainer } from "@cloudflare/containers";
import { closeIdle } from "./idle-shutdown.ts";

/**
 * learn-convert：舊版 Office 檔轉封面（杜杜龍 2026-12-19「要現在就架」；規則見 docs/old-rules/file-manager.md「轉檔容器」）。
 * - 只給行動大學（Worker learn）用服務綁定 CONVERT 呼叫；沒有公開網址（workers_dev／preview_urls 關閉、沒有路由），外面連不到。
 * - 容器裡是 LibreOffice：POST /cover?ext=ppt（內容＝檔案）→ 第一頁 JPEG，標頭 x-pages＝總頁數；
 *   POST /text?ext=pptx → 每一頁的文字＋要交給 AI 看的插圖（JSON）；
 *   POST /audio?ext=avi → 只抽聲音成 MP3（逐字稿：自己的取聲音程式讀不懂的格式，杜杜龍 2026-12-20）。
 * - 閒置 3 分鐘自動關機（只有開機時才計費）。關機有兩道：先通知它自己結束，15 秒內沒結束就強制關閉（杜杜龍 2026-12-24）。
 */
export class Converter extends Container {
  defaultPort = 8080;
  sleepAfter = "3m";
  enableInternet = false;
  /** 通知關機後最多等多久；超過就強制關閉。 */
  graceMs = 15_000;
  /** 已經收到、還在等容器回應的請求（從一收到就算，補上官方套件要等容器開好才開始算的空檔）。 */
  private pending = 0;
  private closing: Promise<unknown> | null = null;

  override async fetch(req: Request): Promise<Response> {
    // 剛好正在關機：等它關完再送，會自動重新開機（不然會送進快要結束的容器而失敗）。
    while (this.closing) await this.closing;
    this.pending++;
    try {
      return await super.fetch(req);
    } finally {
      this.pending--;
    }
  }

  /** 有檔案在轉，或結果還沒傳完（inflightRequests 是官方套件自己的計數，傳完才歸零）。 */
  private busy(): boolean {
    return this.pending > 0 || (this as unknown as { inflightRequests: number }).inflightRequests > 0;
  }

  override async onActivityExpired(): Promise<void> {
    if (this.closing) return;
    const c = this.ctx.container!;
    this.closing = closeIdle(
      {
        running: () => c.running,
        busy: () => this.busy(),
        stop: () => {
          console.log("Activity expired, signalling container to stop");
          return this.stop();
        },
        destroy: () => this.destroy(),
      },
      this.graceMs,
    ).finally(() => {
      this.closing = null;
    });
    await this.closing;
  }
}

type Env = { CONVERTER: DurableObjectNamespace<Converter> };

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const u = new URL(req.url);
    if (!((u.pathname === "/cover" || u.pathname === "/text" || u.pathname === "/audio") && req.method === "POST") && u.pathname !== "/health") return new Response("not found", { status: 404 });
    // 同一個容器依序轉（一次一份）；忙不過來時第二個容器接手。
    const name = u.searchParams.get("lane") === "1" ? "lane-1" : "lane-0";
    return getContainer(env.CONVERTER, name).fetch(req);
  },
};

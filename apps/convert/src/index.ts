import { Container, getContainer } from "@cloudflare/containers";

/**
 * learn-convert：舊版 Office 檔轉封面（杜杜龍 2026-12-19「要現在就架」；規則見 docs/rules/file-manager.md「轉檔容器」）。
 * - 只給行動大學（Worker learn）用服務綁定 CONVERT 呼叫；沒有公開網址（workers_dev／preview_urls 關閉、沒有路由），外面連不到。
 * - 容器裡是 LibreOffice：POST /cover?ext=ppt（內容＝檔案）→ 第一頁 JPEG，標頭 x-pages＝總頁數；
 *   POST /text?ext=pptx → 每一頁的文字＋要交給 AI 看的插圖（JSON）；
 *   POST /audio?ext=avi → 只抽聲音成 MP3（逐字稿：自己的取聲音程式讀不懂的格式，杜杜龍 2026-12-20）。
 * - 閒置 3 分鐘自動關機（只有轉檔時才計費；每月免費額度內）。
 */
export class Converter extends Container {
  defaultPort = 8080;
  sleepAfter = "3m";
  enableInternet = false;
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

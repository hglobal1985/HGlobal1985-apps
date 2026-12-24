import type { D1Database, Env } from "../d1.ts";
import { SITE } from "../email.ts";
import { FM_OWNER, type FileCoverStatus } from "../contract/files.ts";
import { setBlobThumb } from "./file-blobs.ts";
import { rawUrl } from "./locker.ts";
import { PREVIEW_COOKIE } from "../preview.ts";
import { pausedNow } from "./guard.ts";

/**
 * 背景封面（杜杜龍 2026-12-19「上傳檔案後，在後台背景由系統自動讀取第一頁作為封面圖，並自動存入後台封面圖」）。
 * 檔案下載的 PowerPoint（.pptx .ppsx）、Word（.docx）、PDF：上傳完成後，由 Cloudflare 的雲端瀏覽器（Browser Run，綁定 BROWSER）
 * 打開本站的 /office/cover（和 App 預覽同一套顯示程式：簡報與 Word＝/office/office-<版本>.min.mjs，PDF＝/pdfjs/），
 * 照原本排版畫出第一頁、截圖存成封面（覆蓋上傳時瀏覽器做的小縮圖，比較清楚）。
 * - 記在 file_blobs.cover_srv（同一份內容只做一次）：0＝還沒做、1＝做好了、-1＝失敗一次（下次排程再試）、-2＝失敗兩次不再試（後台可按「失敗的再試一次」）。
 * - 什麼時候做：上傳完成丟進背景佇列（learn-jobs）；每 10 分鐘排程也會做幾份（舊檔自動補齊）；後台「檔案下載 › 管理」可按「現在就做」。
 * - 費用：雲端瀏覽器每月 10 小時內不另收費（一份約 5～15 秒）。
 */
export const SERVER_COVER_RE = /\.(pptx|ppsx|docx|pdf)$/i;
type Kind = "pptx" | "docx" | "pdf";
export const coverKind = (name: string): Kind => (/\.pdf$/i.test(name) ? "pdf" : /\.docx$/i.test(name) ? "docx" : "pptx");
const EXT_SQL = "(lower(i.name) LIKE '%.pptx' OR lower(i.name) LIKE '%.ppsx' OR lower(i.name) LIKE '%.docx' OR lower(i.name) LIKE '%.pdf')";
const BASE_SQL = `FROM locker_items i JOIN file_blobs b ON b.hash = i.blob_hash WHERE i.owner_sub = ? AND i.kind != 'link' AND ${EXT_SQL}`;

/** 截圖程式（測試時換成假的）：回傳 JPEG 與總頁數（讀得到才有）。 */
export type CoverShot = (job: { url: string; kind: Kind }, shared: { browser?: { close(): Promise<void> } }) => Promise<{ bytes: Uint8Array<ArrayBuffer>; pages?: number }>;

export async function coverStatus(db: D1Database): Promise<FileCoverStatus> {
  const r = await db
    .prepare(`SELECT COALESCE(SUM(cover_srv = 1), 0) AS done, COALESCE(SUM(cover_srv IN (0, -1)), 0) AS queued, COALESCE(SUM(cover_srv <= -2), 0) AS failed FROM (SELECT DISTINCT b.hash, b.cover_srv ${BASE_SQL})`)
    .bind(FM_OWNER)
    .first<{ done: number; queued: number; failed: number }>();
  return { done: r?.done ?? 0, queued: r?.queued ?? 0, failed: r?.failed ?? 0 };
}

/** 失敗兩次不再試的，改回「還沒做」（後台按「失敗的再試一次」）。 */
export async function retryFailedCovers(db: D1Database): Promise<void> {
  await db.prepare(`UPDATE file_blobs SET cover_srv = 0 WHERE cover_srv <= -2 AND hash IN (SELECT b.hash ${BASE_SQL})`).bind(FM_OWNER).run();
}

/**
 * 做一批背景封面。limit＝最多幾份；budgetMs＝最多花多久（到了就停，剩下的下次）。
 * 回傳這次做好幾份、失敗幾份。雲端瀏覽器開不起來（例如同時太多）：整批停下、不算失敗。
 */
export async function renderDocCovers(env: Env, o: { limit?: number; budgetMs?: number; shot?: CoverShot } = {}): Promise<{ done: number; failed: number }> {
  const db = env.DB;
  const until = Date.now() + (o.budgetMs ?? 60_000);
  const vid = await renderVideoCovers(env, { limit: o.limit ?? 5, until });
  const shot = o.shot ?? (env.BROWSER ? browserShot(env) : null);
  if (!shot || !env.MEDIA) return vid;
  const { results } = await db
    .prepare(`SELECT b.hash, b.r2_key AS key, MIN(i.name) AS name ${BASE_SQL} AND b.cover_srv IN (0, -1) GROUP BY b.hash ORDER BY b.cover_srv DESC, MAX(i.created_at) DESC LIMIT ?`)
    .bind(FM_OWNER, o.limit ?? 5)
    .all<{ hash: string; key: string; name: string }>();
  const shared: { browser?: { close(): Promise<void> } } = {};
  let done = 0;
  let failed = 0;
  try {
    for (const r of results) {
      if (Date.now() > until || (await pausedNow())) break;
      const url = await rawUrl(env, r.key, { name: r.name });
      if (!url) break;
      let res: Awaited<ReturnType<CoverShot>>;
      try {
        res = await shot({ url, kind: coverKind(r.name) }, shared);
      } catch (e) {
        if ((e as { code?: string }).code === "launch") break; // 瀏覽器開不起來：不是這份檔案的問題
        console.error("doc cover", r.hash.slice(0, 8), e instanceof Error ? e.message.slice(0, 200) : "error");
        await db.prepare("UPDATE file_blobs SET cover_srv = cover_srv - 1 WHERE hash = ?").bind(r.hash).run();
        failed++;
        continue;
      }
      if (!(res.bytes.byteLength > 12 && res.bytes.byteLength <= 2 * 1024 * 1024)) {
        await db.prepare("UPDATE file_blobs SET cover_srv = cover_srv - 1 WHERE hash = ?").bind(r.hash).run();
        failed++;
        continue;
      }
      await setBlobThumb(env, db, r.hash, res.bytes.buffer as ArrayBuffer);
      await db.batch([
        db.prepare("UPDATE file_blobs SET cover_srv = 1 WHERE hash = ?").bind(r.hash),
        ...(res.pages ? [db.prepare("UPDATE file_meta SET pages = ? WHERE pages = 0 AND item_id IN (SELECT id FROM locker_items WHERE blob_hash = ?)").bind(res.pages, r.hash)] : []),
      ]);
      done++;
    }
  } finally {
    await shared.browser?.close().catch(() => undefined);
  }
  return { done: done + vid.done, failed: failed + vid.failed };
}

/**
 * 影片自動縮圖（杜杜龍 2026-12-20「這些影片檔都沒有縮圖，未來類似的情況也都要自動加上縮圖，不要讓我手動」）。
 * 原因：上傳時的縮圖是上傳者的瀏覽器做的；從手機 App、課程編輯上傳，或瀏覽器讀不了那支影片時，就會沒有縮圖。
 * 做法：還沒有縮圖的檔案下載影片，由伺服器用 Cloudflare 影片處理（env.VIDEO，mode=frame）擷取第 1 秒（太短就第 0 秒）存成縮圖；
 * 跟文件背景封面同一個佇列、排程與「現在就做」，記錄一樣用 file_blobs.cover_srv。
 * 限制：Cloudflare 影片處理只收 100MB 以內、10 分鐘以內的影片（最適合 H.264 的 mp4）；做不到的失敗兩次就不再試，維持影片圖示。
 * （雲端瀏覽器沒有 H.264 解碼器，不能用來擷取 mp4 畫面，2026-12-20 實測。）
 */
export const VIDEO_COVER_MAX = 100 * 1024 * 1024;
async function renderVideoCovers(env: Env, o: { limit: number; until: number }): Promise<{ done: number; failed: number }> {
  const db = env.DB;
  if (!env.VIDEO || !env.MEDIA) return { done: 0, failed: 0 };
  const { results } = await db
    .prepare(`SELECT b.hash, b.r2_key AS key FROM locker_items i JOIN file_blobs b ON b.hash = i.blob_hash WHERE i.owner_sub = ? AND i.kind = 'video' AND b.thumb_key IS NULL AND b.cover_srv IN (0, -1) AND b.bytes <= ? GROUP BY b.hash ORDER BY b.cover_srv DESC, MAX(i.created_at) DESC LIMIT ?`)
    .bind(FM_OWNER, VIDEO_COVER_MAX, o.limit)
    .all<{ hash: string; key: string }>();
  let done = 0;
  let failed = 0;
  for (const r of results) {
    if (Date.now() > o.until || (await pausedNow())) break;
    let jpg: ArrayBuffer | null = null;
    for (const time of ["1s", "0s"]) {
      const obj = await env.MEDIA.get(r.key);
      if (!obj) break;
      try {
        const res = await env.VIDEO.input(obj.body as ReadableStream<Uint8Array>).transform({ width: 960, fit: "scale-down" }).output({ mode: "frame", time, format: "jpg" }).response();
        const buf = res.ok ? await res.arrayBuffer() : null;
        if (buf && buf.byteLength > 12) { jpg = buf; break; }
      } catch (e) {
        console.error("video cover", r.hash.slice(0, 8), time, e instanceof Error ? e.message.slice(0, 200) : "error");
      }
    }
    if (!jpg) {
      await db.prepare("UPDATE file_blobs SET cover_srv = cover_srv - 1 WHERE hash = ?").bind(r.hash).run();
      failed++;
      continue;
    }
    await setBlobThumb(env, db, r.hash, jpg);
    await db.prepare("UPDATE file_blobs SET cover_srv = 1 WHERE hash = ?").bind(r.hash).run();
    done++;
  }
  return { done, failed };
}

/** 真的用雲端瀏覽器截圖：打開 /office/cover，等第一頁畫好，只截第一頁那一塊。 */
function browserShot(env: Env): CoverShot {
  return async (job, shared) => {
    const puppeteer = (await import("@cloudflare/puppeteer")).default;
    if (!shared.browser) {
      try {
        shared.browser = await puppeteer.launch(env.BROWSER as never);
      } catch (e) {
        throw Object.assign(Error(e instanceof Error ? e.message : "launch"), { code: "launch" });
      }
    }
    const browser = shared.browser as Awaited<ReturnType<typeof puppeteer.launch>>;
    const page = await browser.newPage();
    try {
      // 簡報照原尺寸（16:9 通常 1280×720）；Word、PDF 是直的，畫面窄一點、放大 1.5 倍比較清楚。
      await (job.kind === "pptx" ? page.setViewport({ width: 1400, height: 900 }) : page.setViewport({ width: 860, height: 1200, deviceScaleFactor: 1.5 }));
      // 預覽版的程式才有 /office/cover：帶預覽版記號，讓 Cloudflare 交給預覽版處理（正式版不用）。
      if (env.PREVIEW === "1") await page.setCookie({ name: PREVIEW_COOKIE, value: "1", domain: new URL(SITE).hostname, path: "/", secure: true });
      await page.goto(`${SITE}/office/cover?k=${job.kind}&u=${encodeURIComponent(job.url)}`, { waitUntil: "domcontentloaded", timeout: 20_000 });
      const st = (await page.evaluate(async () => {
        const w = window as unknown as { __hg?: { state: string; pages?: number; message?: string } };
        for (let i = 0; i < 450; i++) {
          const s = w.__hg?.state;
          if (s === "done" || s === "error") return w.__hg!;
          await new Promise((r) => setTimeout(r, 100));
        }
        return { state: "error", message: "畫太久（超過 45 秒）" };
      })) as { state: string; pages?: number; message?: string };
      if (st.state !== "done") throw Error(st.message || "畫不出第一頁");
      const el = await page.$("#hg-first");
      if (!el) throw Error("找不到第一頁");
      const bytes = (await el.screenshot({ type: "jpeg", quality: 85 })) as Uint8Array;
      return { bytes: new Uint8Array(bytes), ...(st.pages ? { pages: st.pages } : {}) };
    } finally {
      await page.close().catch(() => undefined);
    }
  };
}

/**
 * /office/cover：給雲端瀏覽器用的「畫第一頁」頁面（公開、不含任何資料；要畫的檔案由網址 u 帶入，只接受本站有簽名的檔案網址）。
 * 畫好後把第一頁那一塊標成 #hg-first，window.__hg.state 改成 done。
 */
/** 要跟 scripts/build-office-frame.mjs 的 VER、App 的 OFFICE_VER（office-view.web.tsx）一樣。 */
export const OFFICE_VER = 6;
export function coverPage(): Response {
  const officeVer = OFFICE_VER;
  const js = `
const q = new URLSearchParams(location.search);
const u = q.get("u") || "";
const k = q.get("k");
const set = (s) => { window.__hg = s; };
set({ state: "loading" });
const fail = (m) => set({ state: "error", message: String(m).slice(0, 200) });
const settle = async () => { for (let i = 0; i < 3; i++) { try { await document.fonts.ready; } catch {} await new Promise((r) => setTimeout(r, 300)); } };
// 雲端瀏覽器沒有微軟正黑體、標楷體、新細明體等字型，字會變寬、跑版：先載入免費網路字型，並借用原字型的名字
const FONT_MAP = [
  ["Noto+Sans+TC:wght@400;700", ["Noto Sans TC", "Microsoft JhengHei", "微軟正黑體", "Microsoft JhengHei UI", "PingFang TC", "Heiti TC", "黑體-繁", "Microsoft YaHei", "微软雅黑", "Helvetica Neue", "Helvetica Neue Medium", "Helvetica", "Arial", "Calibri", "Calibri Light", "Segoe UI", "Century Gothic", "Verdana", "Tahoma", "等线", "Yu Gothic"]],
  ["LXGW+WenKai+TC:wght@400;700", ["標楷體", "DFKai-SB", "BiauKai", "KaiTi", "楷体", "Kaiti TC", "楷體-繁"]],
  ["Noto+Serif+TC:wght@400;700", ["新細明體", "PMingLiU", "細明體", "MingLiU", "Times New Roman", "Cambria", "宋体", "SimSun"]],
];
const loadFonts = async () => {
  try {
    const css = await Promise.all(FONT_MAP.map(async ([fam, names]) => {
      const t = await (await fetch("https://fonts.googleapis.com/css2?family=" + fam + "&display=block")).text();
      return names.map((n) => t.replace(/font-family: '[^']+'/g, "font-family: '" + n + "'")).join("\n");
    }));
    const st = document.createElement("style");
    st.textContent = css.join("\n");
    document.head.appendChild(st);
  } catch {}
};
const fontsP = loadFonts();
if (!u.startsWith("/api/v2/locker/raw?")) fail("檔案網址不正確");
else if (k === "pdf") {
  const go = async (pdf) => {
    const doc = await pdf.getDocument({ url: u, cMapUrl: "/pdfjs/cmaps/", cMapPacked: true }).promise;
    const p = await doc.getPage(1);
    const v0 = p.getViewport({ scale: 1 });
    const scale = 1400 / Math.max(v0.width, v0.height);
    const vp = p.getViewport({ scale });
    const c = document.createElement("canvas");
    c.id = "hg-first";
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    c.style.width = Math.round(vp.width / 1.5) + "px";
    document.getElementById("root").appendChild(c);
    await p.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
    set({ state: "done", pages: doc.numPages });
  };
  if (window.__hgPdf) go(window.__hgPdf).catch(fail);
  else {
    window.addEventListener("hg-pdf-ready", () => go(window.__hgPdf).catch(fail), { once: true });
    import("/pdfjs/loader.mjs").catch(fail);
  }
} else if (k === "pptx" || k === "docx") {
  window.addEventListener("message", async (ev) => {
    const m = ev.data;
    if (ev.source !== window || !m || m.hgOffice !== 1) return;
    if (m.type === "ready") {
      try {
        await fontsP;
        const r = await fetch(u);
        if (!r.ok) throw Error("讀不到檔案（" + r.status + "）");
        const buf = await r.arrayBuffer();
        window.postMessage({ hgOffice: 1, type: "render", kind: k, preview: true, buf }, "*", [buf]);
      } catch (e) { fail(e && e.message || e); }
    } else if (m.type === "done" && window.__hg.state === "loading") {
      const first = document.querySelector(k === "docx" ? ".docx-wrapper>section.docx" : ".hg-pptx>div");
      if (!first) return fail("找不到第一頁");
      first.id = "hg-first";
      set({ state: "drawing" });
      await settle();
      set({ state: "done" });
    } else if (m.type === "error") fail(m.message || "畫不出來");
  });
  const s = document.createElement("script");
  s.type = "module";
  s.src = "/office/office-${officeVer}.min.mjs";
  s.onerror = () => fail("顯示程式載入失敗");
  document.body.appendChild(s);
} else fail("不支援的格式");
`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>cover</title><style>html,body{margin:0;background:#fff}.docx-wrapper{background:#fff!important;padding:0!important}.docx-wrapper>section.docx{margin:0!important;box-shadow:none!important}.hg-pptx{padding:0!important}.hg-pptx>div{box-shadow:none!important;margin:0!important}</style></head><body><div id="root"></div><script>${js}</script></body></html>`;
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
      "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data: https://fonts.gstatic.com; worker-src 'self' blob:; connect-src 'self' https://fonts.googleapis.com; frame-ancestors 'none'",
    },
  });
}

import { FM_OWNER, linkGuess, type FileType } from "../contract/files.ts";
import type { Env } from "../d1.ts";
import { readLinkPreview } from "./link-preview.ts";

/**
 * 連結類型先看內容（杜杜龍 2026-12-19「萬一這些平台的某連結不是影片內容呢？例如照片或文章，系統會不會誤判？」→「是」：確定是影片才歸影片；
 * 「CANVA 判斷，有沒有辦法也用 cloudflare 雲端瀏覽器判斷呢？」）。只處理課程檔案下載的連結（file_meta.link_chk）。
 * - 網址看得出來的（YouTube、FB 的 /reel/…）直接定；一般網頁＝其他（contract/files.ts 的 linkGuess）。
 * - 社群媒體其他網址：讀網頁公開資訊（og:type／og:video），標明是影片才歸「影片」，讀不到或不是＝「其他」。
 * - Canva：雲端瀏覽器（BROWSER）打開分享頁看：有影片播放器＝影片；多頁橫的＝簡報、多頁直的＝文件；只有一頁＝圖片；打不開（要登入、私人設計）＝其他。
 * - 管理員手動改過類型（ftype_lock＝1）就不再自動改。
 * - 記錄 link_chk：0 還沒判斷、1 判斷完、-1 失敗一次（下次再試）、-2 不再自動試；失敗期間先放「其他」。
 */
export type CanvaLook = { video: boolean; pages: number; w: number; h: number; image: string | null };
export type LinkDeps = {
  /** 社群網址：讀網頁公開資訊。null＝讀不到。 */
  social: (url: string) => Promise<boolean | null>;
  /** Canva：雲端瀏覽器打開看；丟出 code＝"launch" 的錯誤＝瀏覽器開不起來（整批停下、不算失敗）。 */
  canva: (url: string, shared: { browser?: { close(): Promise<void> } }) => Promise<CanvaLook>;
};

/** Canva 看到的內容 → 分類。 */
export function canvaType(l: CanvaLook): FileType {
  if (l.video) return "video";
  if (l.pages >= 2) return l.w > l.h * 1.1 ? "slide" : "doc";
  return "image";
}

export async function pendingLinkCount(db: Env["DB"]): Promise<number> {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM file_meta m JOIN locker_items i ON i.id = m.item_id WHERE i.owner_sub = ? AND i.kind = 'link' AND m.link_chk IN (0, -1) AND m.ftype_lock = 0").bind(FM_OWNER).first<{ n: number }>();
  return r?.n ?? 0;
}

export async function classifyLinks(env: Env, o: { limit?: number; budgetMs?: number; deps?: LinkDeps } = {}): Promise<{ done: number; failed: number }> {
  const db = env.DB;
  const deps = o.deps ?? defaultDeps(env);
  const until = Date.now() + (o.budgetMs ?? 60_000);
  const { results } = await db
    .prepare("SELECT i.id, i.url, i.thumb_key FROM locker_items i JOIN file_meta m ON m.item_id = i.id WHERE i.owner_sub = ? AND i.kind = 'link' AND m.link_chk IN (0, -1) AND m.ftype_lock = 0 ORDER BY m.link_chk DESC, i.created_at DESC LIMIT ?")
    .bind(FM_OWNER, o.limit ?? 8)
    .all<{ id: string; url: string | null; thumb_key: string | null }>();
  const shared: { browser?: { close(): Promise<void> } } = {};
  const set = (id: string, t: FileType, chk: "ok" | "fail") =>
    db.prepare(`UPDATE file_meta SET ftype = ?, link_chk = ${chk === "ok" ? "1" : "link_chk - 1"} WHERE item_id = ? AND ftype_lock = 0`).bind(t, id).run();
  let done = 0;
  let failed = 0;
  try {
    for (const r of results) {
      if (Date.now() > until) break;
      const g = linkGuess(r.url);
      if (g === "video" || g === "other") {
        await set(r.id, g, "ok");
        done++;
        continue;
      }
      if (g === "check") {
        const v = await deps.social(r.url!).catch(() => null);
        await set(r.id, v ? "video" : "other", v === null ? "fail" : "ok");
        v === null ? failed++ : done++;
        continue;
      }
      // Canva
      let look: CanvaLook;
      try {
        look = await deps.canva(r.url!, shared);
      } catch (e) {
        if ((e as { code?: string }).code === "launch") break;
        console.error("link type canva", e instanceof Error ? e.message.slice(0, 200) : "error");
        await set(r.id, "other", "fail");
        failed++;
        continue;
      }
      await set(r.id, canvaType(look), "ok");
      if (look.image && !r.thumb_key) await saveLinkThumb(env, r.id, look.image).catch(() => undefined);
      done++;
    }
  } finally {
    await shared.browser?.close().catch(() => undefined);
  }
  return { done, failed };
}

/** Canva 的預覽圖存成連結的縮圖（和一般連結預覽同一個位置）。 */
async function saveLinkThumb(env: Env, id: string, image: string): Promise<void> {
  if (!env.MEDIA || !/^https:\/\/[\w.-]+\.canva\.com\//i.test(image)) return;
  const res = await fetch(image, { headers: { accept: "image/*" } });
  if (!res.ok || !/^image\//i.test(res.headers.get("content-type") ?? "")) return;
  const data = await res.arrayBuffer();
  if (!data.byteLength || data.byteLength > 8 * 1024 * 1024) return;
  const { lockerThumbOf } = await import("./locker.ts");
  const thumb = await lockerThumbOf(env, data);
  if (!thumb) return;
  const key = `locker/${FM_OWNER}/${id}.t.jpg`;
  await env.MEDIA.put(key, thumb, { httpMetadata: { contentType: "image/jpeg" } });
  await env.DB.prepare("UPDATE locker_items SET thumb_key = ? WHERE id = ? AND thumb_key IS NULL").bind(key, id).run();
}

function defaultDeps(env: Env): LinkDeps {
  return {
    social: async (url) => {
      const p = await readLinkPreview(url);
      return p.ok ? !!p.video : null;
    },
    canva: async (url, shared) => {
      if (!env.BROWSER) throw Object.assign(Error("沒有雲端瀏覽器"), { code: "launch" });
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
        await page.setViewport({ width: 1280, height: 800 });
        await page.goto(url, { waitUntil: "networkidle2", timeout: 30_000 });
        const host = new URL(page.url()).hostname;
        if (!/(^|\.)canva\.com$/i.test(host) || /\/login|\/signup/i.test(page.url())) throw Error("要登入才看得到（私人設計）");
        await new Promise((r) => setTimeout(r, 2500));
        const look = (await page.evaluate(() => {
          const meta = (p: string) => document.querySelector<HTMLMetaElement>(`meta[property="${p}"],meta[name="${p}"]`)?.content ?? "";
          const text = document.body?.innerText ?? "";
          // 分享頁下方的頁碼「1 / 12」
          const m = /(?:^|\s)1\s*\/\s*(\d{1,3})(?:\s|$)/.exec(text);
          const imgs = [...document.images].filter((i) => i.naturalWidth > 200 && i.getBoundingClientRect().width > 200);
          const big = imgs.sort((a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height - a.getBoundingClientRect().width * a.getBoundingClientRect().height)[0];
          const w = Number(meta("og:image:width")) || big?.naturalWidth || 0;
          const h = Number(meta("og:image:height")) || big?.naturalHeight || 0;
          return { video: !!document.querySelector("video") || /^video/i.test(meta("og:type")), pages: m ? Number(m[1]) : 1, w, h, image: meta("og:image") || null };
        })) as CanvaLook;
        if (!look.w && !look.image && !look.video) throw Error("讀不到設計內容");
        return look;
      } finally {
        await page.close().catch(() => undefined);
      }
    },
  };
}

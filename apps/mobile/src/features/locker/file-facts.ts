import type { FileFacts, FileOrigin, LockerItem } from "@/api/client";

/**
 * 檔案頁「資訊」分頁：依檔案類型排出常見的檔案資訊（杜杜龍 2026-12-22「依據不同檔案類型，盡可能的顯示常見的檔案資訊，例如像素尺寸」）。
 * 雲頻道與檔案下載共用這一份，不可另寫。原則：讀得到才顯示那一列、不留「—」；用白話；不顯示拍攝地點與文件作者（個人資料）。
 * 資料從 GET /locker/item/:id/facts 來（打開「資訊」分頁才讀）；還沒讀到時先顯示檔案本身就有的（像素尺寸、位元率…）。
 */
export type FactRow = [string, string];
type Item = Pick<LockerItem, "kind" | "name" | "mime" | "bytes" | "width" | "height" | "takenAt" | "url">;

const RATIOS: [number, number][] = [[1, 1], [5, 4], [4, 3], [3, 2], [16, 10], [16, 9], [2, 1], [21, 9]];
/** 「橫式 16:9」「直式 9:16」「正方形 1:1」；不是常見比例就只寫橫式／直式。 */
export function ratioText(w: number, h: number): string {
  if (!(w > 0 && h > 0)) return "";
  const r = Math.max(w, h) / Math.min(w, h);
  const near = RATIOS.map((x) => ({ x, d: Math.abs(x[0] / x[1] - r) / r })).sort((a, b) => a.d - b.d)[0]!;
  const hit = near.d <= 0.012 ? near.x : null;
  if (hit && hit[0] === hit[1]) return "正方形 1:1";
  return `${w >= h ? "橫式" : "直式"}${hit ? ` ${w >= h ? `${hit[0]}:${hit[1]}` : `${hit[1]}:${hit[0]}`}` : ""}`;
}

/** 影片畫質：看短邊（直式影片也一樣）。 */
export function videoQuality(w: number, h: number): string {
  const s = Math.min(w, h);
  if (!(s > 0)) return "";
  if (s >= 2100) return "2160p（4K 超高畫質）";
  if (s >= 1400) return "1440p（2K 高畫質）";
  if (s >= 1060) return "1080p（全高畫質）";
  if (s >= 700) return "720p（高畫質）";
  return `${s}p（標準畫質）`;
}

const MIME_EXT: Record<string, string> = { "image/jpeg": "JPG", "image/png": "PNG", "image/webp": "WEBP", "image/avif": "AVIF", "image/gif": "GIF", "image/heic": "HEIC", "image/svg+xml": "SVG", "video/mp4": "MP4", "video/quicktime": "MOV", "video/webm": "WEBM", "audio/mpeg": "MP3", "audio/mpeg3": "MP3", "audio/mp3": "MP3", "audio/mp4": "M4A", "audio/x-m4a": "M4A", "audio/wav": "WAV", "application/pdf": "PDF", "text/plain": "TXT" };
/** 檔案格式（MP4、AVIF、PPTX…）：照片看實際格式（檔名可能還是舊的副檔名），其他先看檔名。 */
export function formatName(it: Pick<Item, "kind" | "name" | "mime">): string {
  const byMime = MIME_EXT[it.mime.toLowerCase()] ?? "";
  const byName = (/\.([a-z0-9]{2,5})$/i.exec(it.name)?.[1] ?? "").toUpperCase();
  return it.kind === "image" ? byMime || byName : byName || byMime;
}

/** 檔案大小：全站統一的「幾 MB」；不到 1MB 再補上比較精確的 KB（資訊分頁才這樣寫）。 */
export function sizeDetail(bytes: number, size: (n: number) => string): string {
  const mb = size(bytes);
  if (!mb || bytes >= 1024 * 1024) return mb;
  return `${mb}（${bytes < 1024 ? `${bytes} 位元組` : `${Math.round(bytes / 1024)}KB`}）`;
}

const comma = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const slash = (d: string) => d.slice(0, 10).replace(/-/g, "/");
const channelText = (n: number) => (n === 1 ? "單聲道" : n === 2 ? "立體聲" : `${n} 聲道`);

/** 版面大小：簡報寫比例；文件寫紙張名稱（A4、A3…）。 */
function pageText([w, h]: [number, number], slide: boolean): string {
  const size = `${w} × ${h} 公分`;
  if (slide) return `${ratioText(w, h)}（${size}）`;
  const [a, b] = [Math.min(w, h), Math.max(w, h)];
  const paper = ([["A3", 29.7, 42], ["A4", 21, 29.7], ["A5", 14.8, 21], ["B5", 18.2, 25.7], ["Letter", 21.6, 27.9]] as [string, number, number][]).find((p) => Math.abs(p[1] - a) <= 0.3 && Math.abs(p[2] - b) <= 0.3)?.[0];
  return `${paper ? `${paper} ${w > h ? "橫式" : "直式"}` : ratioText(w, h)}（${size}）`;
}

const VIA: Record<NonNullable<FileFacts["via"]>, string> = { line: "從 LINE 傳來", wechat: "從微信傳來", upload: "在行動大學新增" };

/**
 * 從視頻號帶進來的原始資料（杜杜龍 2026-12-22）：說明、主題標籤、來源、原始連結、原作者、原發布時間、互動數與其他一般欄位。技術資料不顯示。
 * 主題標籤（#安利）只是文字，和雲頻道自己的「標籤」（貼了會出現在檔案下載）是兩回事，不可以混在一起。
 */
export function originRows(o: FileOrigin | undefined): FactRow[] {
  if (!o) return [];
  const rows: (FactRow | "" | undefined | 0)[] = [
    o.caption && ["說明", o.caption],
    o.tags?.length && ["主題標籤", o.tags.map((t) => `#${t}`).join(" ")],
    ["來源", o.from],
    ["原始連結", o.url],
    o.author && ["原作者", o.author],
    o.publishedAt && ["原發布時間", o.publishedAt.replace(/-/g, "/").slice(0, 16)],
    o.counts?.length && ["互動數", `${o.counts.map(([k, v]) => `${k} ${v}`).join("・")}（存入時）`],
    ...(o.extra ?? []),
  ];
  return rows.filter((r): r is FactRow => !!r);
}

/**
 * 依檔案類型的詳細資訊列（接在「類型、大小、長度」後面）。
 * type＝分類（影片／音檔／簡報／文件…）；sec＝長度（秒，沒有＝0）；has＝畫面上已經有的欄位名稱，不重複列。
 */
export function factRows(it: Item, f: FileFacts | null | undefined, o: { audio: boolean; slide: boolean; sec: number; size: (n: number) => string; has?: string[] }): FactRow[] {
  const x = f ?? {};
  const w = it.width || x.width || 0;
  const h = it.height || x.height || 0;
  const rows: (FactRow | false | undefined | 0 | "")[] = [];
  const sound = [x.audio, x.channels && channelText(x.channels), x.sampleRate && `${Math.round(x.sampleRate / 100) / 10}kHz`].filter(Boolean).join("・");
  if (it.kind === "image" || it.kind === "video") {
    rows.push(w > 0 && h > 0 && ["像素尺寸", `${w} × ${h}`], w > 0 && h > 0 && ["畫面比例", ratioText(w, h)]);
    if (it.kind === "image") rows.push(w * h >= 100_000 && ["畫素", `約 ${comma(Math.round((w * h) / 10_000))} 萬畫素`]);
    else {
      rows.push(w > 0 && h > 0 && ["畫質", videoQuality(w, h)], x.fps && ["流暢度", `每秒 ${Math.round(x.fps)} 張`]);
      rows.push(o.sec > 0 && it.bytes > 0 && ["位元率", `每秒 ${((it.bytes * 8) / o.sec / 1_000_000).toFixed(1)}Mb`]);
      rows.push(x.video && ["影像編碼", x.video], sound && ["聲音", sound]);
    }
    rows.push(it.takenAt && ["拍攝日期", slash(it.takenAt)]);
  } else if (o.audio) {
    const kbps = x.kbps || (o.sec > 0 && it.bytes > 0 ? Math.round((it.bytes * 8) / o.sec / 1000) : 0);
    rows.push(kbps > 0 && ["音質", `${kbps}kbps`], x.audio && ["聲音編碼", x.audio], x.channels && ["聲道", channelText(x.channels)], x.sampleRate && ["取樣率", `${Math.round(x.sampleRate / 100) / 10}kHz`]);
  } else if (it.kind === "file") {
    rows.push(x.pages && ["頁數", `${comma(x.pages)} 頁`], x.sheets && ["工作表", `${x.sheets} 張`], x.pageCm && ["版面大小", pageText(x.pageCm, o.slide)]);
    rows.push(x.chars && ["字數", `${comma(x.chars)} 字`], x.lines && ["行數", `${comma(x.lines)} 行`]);
    rows.push(x.files && ["內含檔案", `${comma(x.files)} 個`], x.unzipped && ["解開後", o.size(x.unzipped)], x.savedAt && ["最後修改", slash(x.savedAt)]);
  } else if (it.kind === "link") rows.push(it.url && ["網址", it.url]);
  rows.push(x.bytesBefore && ["原始大小", `${sizeDetail(x.bytesBefore, o.size)}，存入時已壓縮`]);
  if (x.via) rows.push(["存入方式", VIA[x.via]]);
  return rows.filter((r): r is FactRow => !!r && !o.has?.includes(r[0]));
}

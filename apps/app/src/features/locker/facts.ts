/** 檔案頁「資訊」一列一列的字：照種類排，讀不到的不寫。只算字，不碰畫面（測試看 tests/locker-facts.test.ts）。 */
import { type FileOrigin, isChatFolder, type LockerFacts, type LockerFilePage, bytesText } from "@shared/locker.ts";
import { fileKind, httpsUrl } from "@shared/links.ts";
import { dayText, twDay } from "@shared/time.ts";

export type FactRow = readonly [label: string, value: string];
const RATIOS: readonly (readonly [number, number])[] = [[1, 1], [5, 4], [4, 3], [3, 2], [16, 10], [16, 9], [2, 1], [21, 9]];
/** 橫式 16:9、直式 9:16、正方形 1:1；不是常見比例就只寫橫式、直式。 */
export function ratioText(w: number, h: number): string {
  if (!(w > 0 && h > 0)) return "";
  const r = Math.max(w, h) / Math.min(w, h);
  const hit = RATIOS.find(([a, b]) => Math.abs(a / b - r) / r <= 0.012);
  if (hit && hit[0] === hit[1]) return "正方形 1:1";
  const way = w >= h ? "橫式" : "直式";
  return hit ? `${way} ${w >= h ? `${hit[0]}:${hit[1]}` : `${hit[1]}:${hit[0]}`}` : way;
}
/** 影片畫質：看短的那一邊，直的影片也一樣。 */
export function qualityText(w: number, h: number): string {
  const s = Math.min(w, h);
  if (!(s > 0)) return "";
  if (s >= 2100) return "2160p（4K 超高畫質）";
  if (s >= 1400) return "1440p（2K 高畫質）";
  if (s >= 1060) return "1080p（全高畫質）";
  return s >= 700 ? "720p（高畫質）" : `${s}p（標準畫質）`;
}
const MIME: Record<string, string> = {
  "image/jpeg": "JPG", "image/png": "PNG", "image/webp": "WEBP", "image/avif": "AVIF", "image/gif": "GIF", "image/heic": "HEIC", "image/svg+xml": "SVG",
  "video/mp4": "MP4", "video/quicktime": "MOV", "video/webm": "WEBM", "audio/mpeg": "MP3", "audio/mp4": "M4A", "audio/x-m4a": "M4A", "audio/aac": "AAC", "audio/wav": "WAV", "application/pdf": "PDF",
};
/** MP4、AVIF、PPTX…：照片看真正的格式（存進來時可能換過，檔名還是舊的），其他先看檔名。 */
export function formatOf(name: string, mime: string, image: boolean): string {
  const real = MIME[mime.toLowerCase().split(";")[0]!.trim()] ?? "";
  const ext = (/\.([a-z0-9]{2,5})$/i.exec(name)?.[1] ?? "").toUpperCase();
  return image ? real || ext : ext || real;
}
const comma = (n: number): string => n.toLocaleString("en-US");
const slash = (day: string): string => day.slice(0, 10).replaceAll("-", "/");
const channels = (n: number): string => (n === 1 ? "單聲道" : n === 2 ? "立體聲" : `${n} 聲道`);
const khz = (n: number): string => `${Math.round(n / 100) / 10} kHz`;
/** 幾小時幾分幾秒。 */
export function longText(sec: number): string {
  const s = Math.round(sec);
  const [h, m] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60)];
  return [h ? `${h} 小時` : "", m ? `${m} 分` : "", s % 60 || !(h || m) ? `${s % 60} 秒` : ""].filter(Boolean).join(" ");
}
const PAPERS: readonly (readonly [string, number, number])[] = [["A3", 29.7, 42], ["A4", 21, 29.7], ["A5", 14.8, 21], ["B5", 18.2, 25.7], ["Letter", 21.6, 27.9]];
/** 簡報寫比例，文件寫紙張。 */
export function paperText([w, h]: readonly [number, number], slide: boolean): string {
  const size = `${w} × ${h} 公分`;
  const [a, b] = [Math.min(w, h), Math.max(w, h)];
  const paper = slide ? undefined : PAPERS.find(([, x, y]) => Math.abs(x - a) <= 0.3 && Math.abs(y - b) <= 0.3)?.[0];
  return `${paper ? `${paper} ${w > h ? "橫式" : "直式"}` : ratioText(w, h)}（${size}）`;
}
const VIA = { line: "從 LINE 傳來", upload: "在行動大學新增", chat: "聊天時傳的" } as const;

type Rows = (FactRow | false | "" | 0 | null | undefined)[];
/** 視頻號影片原本的資料；說明在「摘要」，# 標籤已經變成標籤，這裡不重複。 */
const originRows = (o: FileOrigin | undefined): Rows =>
  o ? [["來源", "微信視頻號"], !!o.author && ["原作者", o.author], !!o.at && ["原發布時間", slash(o.at) + o.at.slice(10, 16).replace("T", " ")], !!o.counts?.length && ["互動數", `${o.counts.map(([k, n]) => `${k} ${n}`).join("・")}（存入時）`], ...(o.extra ?? [])] : [];

type Page = Pick<LockerFilePage, "file" | "mime">;
export function factRows({ file: f, mime }: Page, x: LockerFacts = {}): FactRow[] {
  const link = f.link !== undefined;
  const [w, h] = [f.width || x.width || 0, f.height || x.height || 0];
  const [image, video, audio] = [f.kind === "image", f.kind === "video", f.kind === "audio"];
  const format = link ? "" : formatOf(f.name, mime, image);
  const host = f.link ? httpsUrl(f.link)?.hostname.replace(/^www\./, "") : "";
  const rows: Rows = [
    ["類型", `${fileKind(f.kind).label}${format ? `（${format}）` : ""}`],
    link && !!host && ["網站", host],
    f.bytes > 0 && ["大小", bytesText(f.bytes)],
    f.seconds > 0 && ["長度", longText(f.seconds)],
    ...originRows(x.origin),
  ];
  if (image || video) rows.push(w * h > 0 && ["像素尺寸", `${w} × ${h}`], w * h > 0 && ["畫面比例", ratioText(w, h)]);
  if (image) rows.push(w * h >= 100_000 && ["畫素", `約 ${comma(Math.round((w * h) / 10_000))} 萬畫素`]);
  if (video) {
    const sound = [x.audio, x.channels && channels(x.channels), x.sampleRate && khz(x.sampleRate)].filter(Boolean).join("・");
    rows.push(w * h > 0 && ["畫質", qualityText(w, h)], !!x.fps && ["流暢度", `每秒 ${Math.round(x.fps)} 張`], f.seconds > 0 && f.bytes > 0 && ["位元率", `每秒 ${((f.bytes * 8) / f.seconds / 1e6).toFixed(1)} Mb`]);
    rows.push(!!x.video && ["影像編碼", x.video], !!sound && ["聲音", sound]);
  }
  if (audio) {
    const kbps = x.kbps || (f.seconds > 0 && f.bytes > 0 ? Math.round((f.bytes * 8) / f.seconds / 1000) : 0);
    rows.push(kbps > 0 && ["音質", `${kbps} kbps`], !!x.audio && ["聲音編碼", x.audio], !!x.channels && ["聲道", channels(x.channels)], !!x.sampleRate && ["取樣率", khz(x.sampleRate)]);
  }
  rows.push(!!x.takenOn && ["拍攝日期", slash(x.takenOn)], !!x.happenedOn && ["活動日期", dayText(x.happenedOn)]);
  rows.push(!!x.pages && ["頁數", `${comma(x.pages)} 頁`], !!x.sheets && ["工作表", `${x.sheets} 張`], !!x.pageCm && ["版面大小", paperText(x.pageCm, f.kind === "ppt")]);
  rows.push(!!x.chars && ["字數", `${comma(x.chars)} 字`], !!x.lines && ["行數", `${comma(x.lines)} 行`], !!x.files && ["裡面有", `${comma(x.files)} 個檔案`], !!x.unzipped && ["解開後", bytesText(x.unzipped)], !!x.savedAt && ["最後修改", slash(x.savedAt)]);
  rows.push(!!x.bytesBefore && ["原始大小", `${bytesText(x.bytesBefore)}，存入時已壓縮`], !!x.via && ["存入方式", VIA[x.via]], ["存入日期", dayText(twDay(Date.parse(f.at)))]);
  return rows.filter((r): r is FactRow => !!r);
}
/** 放在哪裡：某某的頻道 › 資料夾。 */
export const placeText = ({ who, folder, file }: Pick<LockerFilePage, "who" | "folder" | "file">): string => [`${who.name}的頻道`, isChatFolder(file.folder) ? "聊天檔案" : folder].filter(Boolean).join(" › ");

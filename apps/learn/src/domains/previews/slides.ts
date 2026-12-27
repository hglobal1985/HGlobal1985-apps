/**
 * 簡報太大、轉檔服務來不及轉（77 MB 的要兩分半以上）：直接從檔案裡把每一頁的字拿出來。
 * 新版簡報本身是壓縮檔，字和圖分開放，所以只讀寫字的那幾小段，幾秒鐘就好，也不用開轉檔服務。插圖裡的字這樣讀不到。
 */
import type { Read } from "../locker/mp4.ts";
import { unzipOne, zipEntries } from "../locker/headers.ts";

/** 哪幾種看得懂：舊的 .ppt 不是壓縮檔。 */
export const isSlides = (ext: string): boolean => /^(pptx|ppsx|potx)$/.test(ext);
const SIGNS: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (s: string): string =>
  s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, ten?: string, hex?: string, name?: string) => {
    const n = ten ? Number(ten) : hex ? parseInt(hex, 16) : 0;
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : (SIGNS[name ?? ""] ?? all);
  });
/** 一頁的字：一段一行。 */
export function slideText(xml: string): string {
  const lines = (xml.match(/<a:p[ >][^]*?<\/a:p>/g) ?? []).map((p) => plain((p.match(/<a:t(?: [^>]*)?>[^<]*<\/a:t>|<a:br[ />]/g) ?? []).map((t) => (t.startsWith("<a:br") ? "\n" : t.replace(/<[^>]+>/g, ""))).join("")).trim());
  return lines.filter(Boolean).join("\n");
}
/** 每一頁的字，照播放的順序；不是簡報、打不開回 null。 */
export async function slidesText(read: Read, size: number, max: number): Promise<string[] | null> {
  const list = await zipEntries(read, size);
  if (!list) return null;
  const text = async (name: string): Promise<string> => (await (await unzipOne(read, list.find((e) => e.name === name)))?.text()) ?? "";
  const [book, links] = await Promise.all([text("ppt/presentation.xml"), text("ppt/_rels/presentation.xml.rels")]);
  const files = new Map((links.match(/<Relationship\b[^>]*>/g) ?? []).map((r) => [/\bId="([^"]+)"/.exec(r)?.[1], /\bTarget="\/?(?:ppt\/)?([^"]+)"/.exec(r)?.[1]]));
  const order = (book.match(/<p:sldId\b[^>]*>/g) ?? []).map((s) => files.get(/\br:id="([^"]+)"/.exec(s)?.[1])).filter((f): f is string => !!f).slice(0, max);
  const out: string[] = [];
  for (let i = 0; i < order.length; i += 6) out.push(...(await Promise.all(order.slice(i, i + 6).map(async (f) => slideText(await text(`ppt/${f}`))))));
  return out.length ? out : null;
}

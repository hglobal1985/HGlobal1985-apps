import { FM_TEXT_MAX, glueText } from "@/api/client";
import { pdfTextOf } from "@/features/locker/pdf-view";
import { zipEntries, zipRead, type Entry } from "./file-cover.web";

/**
 * 上傳時在瀏覽器裡把文件的「內文」讀出來，存給搜尋用（杜杜龍 2026-12-19 第七批；檔案還在電腦裡，不用伺服器再解一次）：
 * - PDF：前 60 頁的文字。PowerPoint：每一頁投影片的文字。Word：內文。Excel：儲存格裡的文字。純文字檔：直接讀。
 * - **Keynote／Pages／Numbers 讀不出來**（Apple 的格式不是文字），只能用檔名、備註找。掃描成圖片的 PDF 也沒有文字。
 * 最多 FM_TEXT_MAX 個字；任何一步讀不出來都回空字串，不擋上傳。
 */
const MAX_XML = 6_000_000;
const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");
/** 取出 XML 裡某一種標籤包住的文字（例如 PowerPoint 的 <a:t>、Word 的 <w:t>），一段一段回傳。 */
function tagText(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, "g");
  const out: string[] = [];
  for (let m = re.exec(xml); m; m = re.exec(xml)) if (m[1]) out.push(unesc(m[1]));
  return out;
}
const numOf = (name: string) => Number(/(\d+)\.xml$/.exec(name)?.[1] ?? 0);
async function zipText(file: Blob, list: Entry[], pick: (name: string) => boolean, tag: string): Promise<string> {
  let out = "";
  for (const en of list.filter((e) => pick(e.name)).sort((a, b) => numOf(a.name) - numOf(b.name))) {
    if (out.length >= FM_TEXT_MAX) break;
    const blob = await zipRead(file, en);
    if (!blob || blob.size > MAX_XML) continue;
    out += ` ${glueText(tagText(await blob.text(), tag))}`;
  }
  return out;
}

export async function textOf(file: File): Promise<string> {
  try {
    const name = file.name.toLowerCase();
    let text = "";
    if (/\.pdf$/.test(name) || file.type === "application/pdf") text = glueText(await pdfTextOf(file, 60, FM_TEXT_MAX));
    else if (/\.(pptx|ppsx)$/.test(name)) text = await zipText(file, await zipEntries(file), (n) => /^ppt\/slides\/slide\d+\.xml$/.test(n), "a:t");
    else if (/\.docx$/.test(name)) text = await zipText(file, await zipEntries(file), (n) => n === "word/document.xml", "w:t");
    else if (/\.xlsx$/.test(name)) text = await zipText(file, await zipEntries(file), (n) => n === "xl/sharedStrings.xml", "t");
    else if ((/\.(txt|md|csv|srt|vtt)$/.test(name) || file.type.startsWith("text/")) && file.size <= 2_000_000) text = await file.text();
    return text.replace(/\s+/g, " ").trim().slice(0, FM_TEXT_MAX);
  } catch {
    return "";
  }
}

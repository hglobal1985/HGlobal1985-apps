/** 讀圖上的字：給 AI 的提示、把它的回答整理乾淨。這裡只算字，不連線；讀圖的動作在 pictures.ts。 */
import { type SettingValue, realDay } from "../../shared.ts";
import { jsonIn } from "./ask.ts";

export type PosterField = SettingValue<"posterFields">["list"][number];
/** 不可以把「今天是幾號」寫進提示：模型會把它當成海報上的字抄下來。日期由程式從文字裡推。 */
export const POSTER_PROMPT = `你是文字辨識（OCR）工具。請把這張活動海報（EDM）上「看得到的文字」逐字抄寫出來（中文為主），依畫面由上到下、由左到右，換行用 \\n。嚴格規定：只能寫圖片上實際出現的文字；不可以寫任何你自己的話、說明、開場白、判斷或猜測；不要使用 Markdown 符號（例如 ** ###）。event_date 只有在海報上明確寫出完整日期時才填（YYYY-MM-DD），沒寫就填 null，不可猜。scene：用繁體中文列出這張圖可以拿來搜尋的關鍵字：活動類型、場景、人物正在做的事、看得到的主要物品、主題，最多 12 個，每個不超過 6 個字，例如 ["表揚大會","舞台","合照","獎盃"]。只回傳 JSON，不要其他說明：{"text":"圖片上的全部文字","event_date":"YYYY-MM-DD 或 null","scene":[]}`;
export const PHOTO_PROMPT = `請看這張照片，做三件事。一、text：把照片裡看得到的文字（招牌、白板、投影片、產品包裝、標語…）逐字抄寫出來，中文為主，由上到下、由左到右，換行用 \\n；只寫實際出現的文字，不要描述、不要自己補字，完全沒有文字就填空字串。二、scene：用繁體中文列出「場景、人物正在做的事（行為）、看得到的主要物品」的短詞，最多 12 個，每個不超過 6 個字，三種都要有，例如 ["室內","講師","演講","白板","聽講"]。三、event_date：照片裡的字（布條、背板、投影片、海報）有寫這場活動的日期時才填，照原文抄，例如 "2026/12/20" 或 "12月20日"；沒寫就填 null，不可以猜，也不要把保存期限、出版日期當成活動日期。只回傳 JSON，不要其他說明：{"text":"","scene":[],"event_date":null}`;

/**
 * 只留圖上的字：拿掉 AI 自己加的開場白、判斷（「應該是…」）、Markdown 符號、答案外面包的 JSON 殼；
 * 模型有時會卡住一直重複同一行，重複的只留一次。
 */
export function cleanText(s: string): string {
  const talk = /^(好的|好，|以下|根據|這是|這張|這份|圖片(上|中|裡)?(有|的|顯示|內容)|海報(上|中|裡)?(有|的|顯示|內容)|圖中|看起來|似乎|可能|應該|推測|判斷|注意|備註|說明)/;
  const seen = new Set<string>();
  return s
    .replace(/\\n/g, "\n").replace(/^\s{0,3}#{1,6}\s*/gm, "").replace(/\*\*/g, "").replace(/^\s*[*•]\s+/gm, "")
    .replace(/^[\s\S]*?(以下文字|文字如下|文字內容如下|如下)\s*[：:]\s*/, "")
    .replace(/[，,]?\s*今天是[^。\n]*[。]?/g, "").replace(/[，,]?\s*(活動(舉辦)?日期|日期)\s*(應該|可能|推測|大概)[^。\n]*[。]?/g, "")
    .replace(/^\s*\{\s*"?(text|ocr|content)"?\s*:\s*"?/i, "").replace(/"?\s*\}\s*$/, "")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter((l) => l && !talk.test(l) && !/^[A-Za-z_]{1,20}\s*[:：]\s*"?$/.test(l) && !/^["{}[\],:\s]+$/.test(l) && !seen.has(l) && !!seen.add(l))
    .join("\n");
}
const pad = (n: string | number) => String(n).padStart(2, "0");
/** 從文字推活動日期。海報通常沒寫年份：試前一年、當年、後一年，挑離上傳那天最近的（1 月上傳 12 月的海報是去年）。 */
export function dayIn(text: string, uploaded: Date): string | null {
  const full = /(20\d{2})\s*[-/年.]\s*(\d{1,2})\s*[-/月.]\s*(\d{1,2})/.exec(text);
  const exact = full && realDay(`${full[1]}-${pad(full[2]!)}-${pad(full[3]!)}`);
  if (exact) return exact;
  const md = /(\d{1,2})\s*(?:\/|月)\s*(\d{1,2})\s*日?/.exec(text);
  if (!md) return null;
  const tw = new Date(uploaded.getTime() + 8 * 3600_000);
  const base = Date.UTC(tw.getUTCFullYear(), tw.getUTCMonth(), tw.getUTCDate());
  const near = [-1, 0, 1].map((d) => realDay(`${tw.getUTCFullYear() + d}-${pad(md[1]!)}-${pad(md[2]!)}`)).filter((x): x is string => !!x);
  return near.sort((a, b) => Math.abs(Date.parse(a) - base) - Math.abs(Date.parse(b) - base))[0] ?? null;
}
const str = (v: unknown): string => (typeof v === "string" ? v : Array.isArray(v) ? v.map(str).join("\n") : "");
/** 海報的回答 → 文字和日期。日期以從文字推的為準，推不出來才用模型給的。 */
export function readPosterReply(raw: string, uploaded: Date): { text: string; on: string | null; scene: string } {
  const j = jsonIn(raw) as { text?: unknown; event_date?: unknown; scene?: unknown } | null;
  const text = cleanText(j ? str(j.text) : raw).slice(0, 3000);
  return { text, on: dayIn(text, uploaded) ?? realDay(typeof j?.event_date === "string" ? j.event_date.trim() : null), scene: sceneOf(j?.scene) };
}
const NONE = /^(無|沒有|没有|none|n\/a|no text|無文字|沒有文字|圖片中沒有文字)[。.!！\s]*$/i;
/** 場景、行為、物品的短詞：拿掉編號、標籤、太長的，重複的只留一個。 */
function sceneOf(v: unknown): string {
  const tags = str(v).replace(/[`*#]/g, "").split(/[,，、;；\n]+/)
    .map((t) => t.replace(/^\s*(?:[-•·]|\d+[.)、])\s*/, "").replace(/^(場景|行為|物品|標籤)[:：]\s*/, "").replace(/[。.!！?？"'「」()（）]/g, "").trim())
    .filter((t) => t && t.length <= 12);
  return [...new Set(tags)].slice(0, 12).join("，");
}
/** 照片的日期只信模型說「這是活動日期」的那幾個字：照片裡的 1/2、保存期限很多，不可以自己從整段字裡推。 */
export function readPhotoReply(raw: string, uploaded: Date): { text: string; scene: string; on: string | null } {
  const j = jsonIn(raw) as { text?: unknown; scene?: unknown; event_date?: unknown } | null;
  const words = str(j ? j.text : raw).trim();
  let text = NONE.test(words) ? "" : cleanText(words).slice(0, 2000);
  // 整段幾乎都是重複的垃圾：清掉後剩不到一成五，當作沒有可用的字。
  if (words.length > 200 && text.length < words.length * 0.15 && text.length < 40) text = "";
  return { text, scene: sceneOf(j?.scene), on: typeof j?.event_date === "string" ? dayIn(j.event_date, uploaded) : null };
}

const OTHER = "其他內容";
export const FIELDS_SYSTEM = `你是活動海報資訊整理員。使用者會給你從活動海報（EDM）辨識出來的文字，請照指定的欄位整理。規則：
1. 每個欄位只能放海報文字裡「原本就有」的字句，一個字都不可以自己加；絕對不可以寫你自己的話、判斷、推測、補充、說明或年份。海報沒寫的，該欄位一律填空字串 ""。
2. 盡量照原文抄寫，不要改寫、不要摘要、不要加評論；同一欄有多項時用換行分開。
3. 無法歸入任何欄位、但海報上有的文字，全部放進「${OTHER}」。
4. 只回傳一個 JSON 物件，不要任何說明、不要 Markdown。`;
export const fieldsPrompt = (text: string, fields: PosterField[]): string =>
  `欄位：\n${fields.map((f) => `- ${f.name}${f.hint ? `：${f.hint}` : ""}`).join("\n")}\n- ${OTHER}：無法歸入上面任何欄位的內容\n\n回傳格式：{${[...fields.map((f) => f.name), OTHER].map((k) => `"${k}": ""`).join(", ")}}\n\n海報文字：\n${text}`;
/** 回答裡出現海報上沒有的字句就不要（AI 自己加的）；空的欄位不留。讀不懂是 null。 */
export function readFieldsReply(raw: string, fields: PosterField[]): { fields: [string, string][]; more: string } | null {
  const j = jsonIn(raw) as Record<string, unknown> | null;
  if (!j || Array.isArray(j)) return null;
  const val = (v: unknown): string => (Array.isArray(v) ? v.map(val).filter(Boolean).join("\n") : v && typeof v === "object" ? Object.values(v).map(val).filter(Boolean).join("\n") : v == null ? "" : String(v)).replace(/\*\*/g, "").trim().slice(0, 1500);
  return { fields: fields.map((f): [string, string] => [f.name, val(j[f.name])]).filter(([, v]) => v), more: val(j[OTHER] ?? j["其他"]) };
}

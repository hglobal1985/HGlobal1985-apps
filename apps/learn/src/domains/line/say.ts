/** 他傳來的一件事要做什麼：只看內容，不連線、不查資料。 */
import { iso } from "../../shared.ts";

export type LineEvent = {
  type?: string;
  /** 同一件事送好幾次，編號都一樣。 */
  webhookEventId?: string;
  timestamp?: number;
  replyToken?: string;
  source?: { type?: string; userId?: string };
  message?: { id?: string; type?: string; text?: string; fileName?: string; fileSize?: number; /** 影片、語音有多長（毫秒）。 */ duration?: number };
  postback?: { data?: string };
};
export type Thing = { id: string; kind: "image" | "video" | "audio" | "file" | "text"; name: string; bytes: number; seconds: number; text: string; sentAt: string };
export type Plan =
  | { do: "join" | "leave" | "bind" | "editor" | "quota" | "help" | "chat" | "empty" | "none" }
  | { do: "press"; data: string }
  /** 貼圖、位置：不收，但是一定要回。 */
  | { do: "unknown"; what: string }
  | { do: "save"; thing: Thing };

export const BIND = /^\s*(綁定|绑定|綁定\s*line|綁定帳號|bind)\s*[!！。.]?\s*$/i;
export const HELP = /^\s*(說明|说明|使用說明|使用说明|教學|怎麼用|help|幫助|\?|？)\s*[!！。.?？]?\s*$/i;
export const EDITOR = /^\s*小\s*編\s*專\s*區\s*$/;
export const QUOTA = /^\s*(容量統計|容量|雲端容量|空間)\s*$/;
/** 會員編號：TW1234567、1234567、TW1234567-1（以前要傳編號才能綁，還有人會傳）。 */
export const isCodeText = (t: string): boolean => /^\s*([A-Za-z]{2})?\s*(\d{5,20})\s*(?:[-－]\s*([12]))?\s*$/.test(t.normalize("NFKC"));

/** 文字裡的網址（最多 10 個）。 */
export function urlsIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/https?:\/\/[^\s<>"'，。、）)】」』]+/gi)) {
    const s = m[0].replace(/[.,;:!?。，；：！？]+$/, "");
    if (URL.canParse(s) && new URL(s).hostname.includes(".")) out.add(new URL(s).href);
    if (out.size >= 10) break;
  }
  return [...out];
}

const SAVE = /^\s*存\s*[:：]\s*/;
const CHAT = /[?？]|請問|請教|怎麼|怎樣|如何|為什麼|為何|可以嗎|可不可以|能不能|有沒有|是什麼|是不是|多少|哪裡|哪個|幾點|幾號|什麼時候|嗎|呢|吧|你好|您好|哈囉|嗨|hi\b|hello|謝謝|感謝|早安|午安|晚安|在嗎|客服|真人|老師|幫我|幫忙|不會用|看不到|找不到/i;
/**
 * 沒有網址的文字：是聊天（回固定的說明、不存），還是要存的筆記？要存的回內容，聊天回 null。
 * 最前面打「存：」一定存；一行 40 字以內、200 字以內又有問句招呼的是聊天；其他（好幾行、比較長）存成文字檔。
 */
export function noteIn(raw: string): string | null {
  const t = raw.trim();
  if (SAVE.test(t)) return t.replace(SAVE, "").trim();
  const n = [...t].length;
  return (!t.includes("\n") && n <= 40) || (n <= 200 && CHAT.test(t)) ? null : t;
}

const NAMES: Record<string, string> = { sticker: "貼圖", location: "位置" };
const KINDS = ["image", "video", "audio", "file"] as const;
export function planOf(ev: LineEvent, now: number): Plan {
  if (ev.type === "postback") return { do: "press", data: ev.postback?.data ?? "" };
  if (ev.type === "follow") return { do: "join" };
  if (ev.type === "unfollow") return { do: "leave" };
  const m = ev.message;
  if (ev.type !== "message" || !m?.id) return { do: "none" };
  const thing = { id: m.id, name: (m.fileName ?? "").slice(0, 200), bytes: Math.max(0, Number(m.fileSize) || 0), seconds: Math.max(0, Math.round((Number(m.duration) || 0) / 1000)), sentAt: iso(Number(ev.timestamp) || now) };
  if (m.type !== "text") {
    const kind = KINDS.find((k) => k === m.type);
    return kind ? { do: "save", thing: { ...thing, kind, text: "" } } : { do: "unknown", what: NAMES[m.type ?? ""] ?? (m.type || "未知類型") };
  }
  const text = (m.text ?? "").slice(0, 5000);
  if (!text.trim()) return { do: "empty" };
  if (isCodeText(text) || BIND.test(text)) return { do: "bind" };
  if (EDITOR.test(text)) return { do: "editor" };
  if (QUOTA.test(text)) return { do: "quota" };
  if (HELP.test(text)) return { do: "help" };
  const keep = urlsIn(text).length ? text : noteIn(text);
  return keep === null ? { do: "chat" } : keep ? { do: "save", thing: { ...thing, kind: "text", text: keep } } : { do: "empty" };
}

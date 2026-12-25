/** 一批存完以後要說的話：幾張存好、哪些以前存過、哪些沒存成、哪些還在存。 */
import type { LockerLevel } from "../../shared.ts";
import { split, tagOf } from "./errors.ts";
import type { Item } from "./inbox.ts";
import { urlsIn } from "./say.ts";
import { pick } from "./words.ts";

export type Row = Pick<Item, "message_id" | "kind" | "state" | "note" | "name" | "text">;
const UNIT: Record<string, string> = { image: "張照片", video: "支影片", audio: "個音檔", file: "個檔案", link: "則連結", text: "則文字" };
const typeOf = (r: Pick<Row, "kind" | "text">): string => (r.kind === "text" ? (urlsIn(r.text).length ? "link" : "text") : r.kind);
const tally = (list: string[], unit: Record<string, string>): string => {
  const n = new Map<string, number>();
  for (const k of list) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].map(([k, v]) => `${v} ${unit[k] ?? "個檔案"}`).join("、");
};
/** 「2 張照片、1 支影片」。 */
export const countRows = (list: Row[]): string => tally(list.map(typeOf), UNIT);
const oneOf = (r: Row): string => {
  const n = urlsIn(r.text).length;
  if (r.kind === "text") return n ? `${n} 個連結` : "文字";
  return r.name && (r.kind === "file" || r.kind === "audio") ? `${r.kind === "audio" ? "音檔" : "檔案"}「${r.name.slice(0, 40)}」` : ({ image: "照片", video: "影片", audio: "音檔", file: "檔案" }[r.kind] ?? "檔案");
};
/** 卡片上的第一行。 */
export const doneLine = (list: Row[]): string => `✅ ${countRows(list.filter((r) => r.state === "done"))}已上傳成功`;
const waiting = (r: Row): boolean => r.state === "wait" || r.state === "doing";
export const BUSY = "收到了！系統正在忙，幾分鐘後會自動存進你的雲端檔案，不用再傳一次。";

/**
 * 存好的以外要說的（card＝存好的那一行和網址已經在卡片上了，這裡只說其他的）。
 * own＝只有一則時它自己的網址：以前存過的、還在存的（打開會顯示正在存，存好就變成那個檔案）。
 */
export function batchText(list: Row[], link: string, own = "", card = false): string {
  const of = (...s: Row["state"][]) => list.filter((r) => s.includes(r.state));
  const [done, same, bad, wait] = [of("done"), of("same"), of("skip", "fail"), list.filter(waiting)];
  if (wait.length && wait.every((r) => split(r.note).code === "E07") && wait.length === list.length) return BUSY;
  // 獎銜還沒到：不是「沒存成功」，說明開放給誰就好。
  if (bad.length === list.length && bad.every((r) => split(r.note).code === "E01")) return `${split(bad[0]!.note).why}\n代碼：${tagOf("E01", bad[0]!.message_id)}\n可長按複製給管理員`;
  if (list.length === 1 && !card) {
    const r = list[0]!;
    const what = oneOf(r);
    const { code, why } = split(r.note);
    if (r.state === "same") return [`ℹ️ ${r.note}`, own].filter(Boolean).join("\n");
    if (bad.length) return `⚠️ ${what}沒有存成功：${why || "請再傳一次"}\n錯誤代碼：${tagOf(code, r.message_id)}\n可長按複製給管理員`;
    if (wait.length) {
      return [
        `⏳ 已收到${what}，${code ? "第一次存還沒成功，系統會自動再存" : "檔案比較大，正在存"}進你的雲端檔案，大約 10 分鐘內完成。${own ? "存好後點這個連結就能直接看：" : "請稍後到「我的雲端檔案」查看。"}`,
        code ? `狀態代碼：${tagOf(code, r.message_id)}\n一直沒出現時可長按複製給管理員` : "",
        own || link,
      ].filter(Boolean).join("\n");
    }
  }
  return [
    ...(done.length && !card ? [`✅ ${countRows(done)}已存進你的雲端檔案。`] : []),
    ...[...new Set(done.flatMap((r) => r.note.split("\n")).filter(Boolean))].slice(0, 4),
    ...(same.length ? [`ℹ️ ${countRows(same)}已經存過了，這次不重複存。`] : []),
    ...(bad.length
      ? [`⚠️ ${countRows(bad)}沒有存成功：${[...new Set(bad.map((r) => split(r.note).why || "請再傳一次"))].slice(0, 3).join("；")}`, `錯誤代碼：${bad.slice(0, 6).map((r) => tagOf(split(r.note).code, r.message_id)).join("、")}`, "可長按複製給管理員"]
      : []),
    ...(wait.length ? [`⏳ ${countRows(wait)}還在處理，大約 10 分鐘內會自動存好。`] : []),
    ...(!card && link ? [link] : []),
  ].join("\n");
}

// ───────────── 存成的檔案 ─────────────
/** 檔案的種類分成五類來數：照片、影片、音檔、連結、檔案。 */
export const groupOf = (kind: string): string => (["image", "video", "audio"].includes(kind) ? kind : ["text", "pdf", "word", "ppt", "excel", "zip", "file"].includes(kind) ? "file" : "link");
const FILE_UNIT: Record<string, string> = { image: "張照片", video: "支影片", audio: "個音檔", link: "個連結", file: "個檔案" };
export const filesLabel = (kinds: string[]): string => tally(kinds.map(groupOf), FILE_UNIT);
/** 收回鈕上的「2張照片」；混在一起的寫「3個檔案」。 */
export const undoLabel = (kinds: string[]): string => {
  const set = [...new Set(kinds.map(groupOf))];
  return `${kinds.length}${set.length === 1 ? FILE_UNIT[set[0]!] : "個檔案"}`;
};

/** 公開、有連結：直接轉貼給朋友的一句話。{X}＝一張照片、{THIS}＝這張照片。 */
const FRIEND = [
  "🎉 一定要給你看！我剛收藏了{X}，真的太棒了，迫不及待想馬上分享給你 👇",
  "✨ 好東西就是要和好朋友分享！快點開看看{THIS}，你一定會喜歡 👇",
  "🔥 我忍不住要馬上傳給你！{THIS}超值得一看，快打開 👇",
  "😍 看到{THIS}第一個就想到你！趕快點開，看完一起聊聊 👇",
  "🌟 超級推薦！我剛存下{THIS}，真的太精彩了，快來看 👇",
  "💖 {THIS}太好了，不分享給你我會睡不著！點這裡看 👇",
  "🚀 快快快！{THIS}一定要看，我已經迫不及待想聽你的感想了 👇",
];
/** 我的團隊：轉貼給團隊夥伴。 */
const TEAM = [
  "🙌 團隊夥伴們！我剛存了{X}，超想馬上分享給大家，快點開看看 👇",
  "🔥 夥伴們快來看！{THIS}太有收穫了，迫不及待想跟團隊一起分享 👇",
  "🎉 好消息要和團隊一起分享！快點開{THIS}，看完一起加油 👇",
  "💪 給最棒的團隊夥伴！{THIS}一定要看，我們一起成長 👇",
];
/** 選好誰看得到以後的第一行：可以連網址一起轉貼；私密的只說設好了。 */
export function sharedLine(level: LockerLevel, kinds: string[]): string {
  const set = [...new Set(kinds.map(groupOf))];
  const unit = set.length === 1 ? { image: "張照片", video: "支影片", audio: "段聲音", link: "個好連結", file: "個檔案" }[set[0]!]! : "個好東西";
  const one = kinds.length === 1;
  const that = one ? `這${unit}` : `這 ${kinds.length} ${unit}`;
  if (level === "private") return `🔒 好的，${that}設成私密了，只有你自己看得到。`;
  if (level === "platinum") return `🎉 ${that}開放給寰宇白金以上的夥伴，快點開看看 👇`;
  return pick(level === "team" ? TEAM : FRIEND).replace("{X}", one ? `一${unit}` : `${kinds.length} ${unit}`).replace("{THIS}", that);
}

/** 官方 LINE 後台頁的說法：回覆文字分成幾組、預覽用的例子（純計算，測試在 tests/admin-talk.test.ts）。 */
import { LINE_REPLY_DEFS, type LineReplies, type LineReplyDef, type LineReplyKey } from "@shared/line.ts";
import { SITES } from "@shared/sites.ts";

export const REPLY_GROUPS: { title: string; keys: LineReplyKey[] }[] = [
  { title: "加好友和綁定", keys: ["welcome", "welcomeBack", "unbound", "held", "bindAlready"] },
  { title: "平常傳東西", keys: ["help", "botOnly", "emptyText", "unsupported", "error"] },
  { title: "小編專區", keys: ["edStartTitle", "edEdmBtn", "edSchBtn", "edMonthTitle", "edPubTitle"] },
];
export const replyDef = (key: LineReplyKey): LineReplyDef => LINE_REPLY_DEFS.find((d) => d.key === key)!;
/** 預覽時代入的例子。 */
export const SAMPLE: Record<string, string> = {
  儲存櫃: "雲端檔案", 綁定連結: `${SITES.learn}/line/bind`, 儲存櫃連結: `${SITES.learn}/me/space`, 保留天數: "7", 保留到: "1月8日", 類型: "貼圖", 代碼: "LK-E01-123456", 收回天數: "30", 中心: "示範中心",
};
/** 這一段用到、但寫錯的記號（例：{綁定鏈結}）：會照原樣傳出去，所以存以前先提醒。 */
export const wrongMarks = (text: string, def: LineReplyDef): string[] => [...new Set([...text.matchAll(/\{([^{}\s]{1,20})\}/g)].map((m) => m[1]!))].filter((x) => !def.vars.includes(x));
/** 少了一定要有的：還沒綁定的人要拿得到綁定連結。 */
export const lostMarks = (text: string, def: LineReplyDef): string[] => (def.key === "welcome" || def.key === "unbound" ? ["綁定連結"].filter((x) => !text.includes(`{${x}}`)) : []);
export const withReply = (own: Partial<LineReplies>, key: LineReplyKey, text: string): Partial<LineReplies> => {
  const { [key]: _old, ...rest } = own;
  const t = text.trim();
  return !t || t === replyDef(key).def ? rest : { ...rest, [key]: t };
};

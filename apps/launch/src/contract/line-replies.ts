/**
 * LINE 自動回覆的文字範本（杜杜龍 2026-12-12：所有 LINE 自動回覆的內容與規則都放進後台設定頁，可以自己改）。
 * 範本裡用 {名稱} 代入當下的值（例如 {儲存櫃}、{綁定連結}）；留空＝用預設文字。
 * 存在 ui_settings 的 line_replies 一筆 JSON（只存改過的）。存檔結果、錯誤代碼等依情況組出的回覆不在這裡改，設定頁只列出規則。
 */
export type LineReplyKey = "welcome" | "welcomeBack" | "unbound" | "held" | "botOnly" | "emptyText" | "unsupported" | "bindAlready" | "error";

export type LineReplyDef = { key: LineReplyKey; title: string; when: string; vars: string[]; def: string };

export const LINE_REPLY_DEFS: LineReplyDef[] = [
  {
    key: "welcome",
    title: "加好友的歡迎文字（還沒綁定）",
    when: "第一次加官方帳號好友、還沒綁定會員時",
    vars: ["儲存櫃", "綁定連結"],
    def: "👋 歡迎使用「{儲存櫃}」！\n\n🔗 綁定只要一次：\n1️⃣ 加好友 ✅ 完成\n2️⃣ 點下面的連結，登入行動大學就綁好了：\n{綁定連結}\n\n📸 之後照片、影片、檔案、網址直接傳來，自動存好！",
  },
  {
    key: "welcomeBack",
    title: "加好友的歡迎文字（已綁定）",
    when: "已經綁定的人封鎖後再加回好友時",
    vars: ["儲存櫃"],
    def: "👋 歡迎回來！\n📸 照片、影片、檔案、網址直接傳來，自動存進「{儲存櫃}」。",
  },
  {
    key: "unbound",
    title: "還沒綁定就傳東西",
    when: "還沒綁定的人傳照片、影片、檔案、網址或聊天時（同一人 10 秒內只回一次）",
    vars: ["儲存櫃", "綁定連結"],
    def: "🔒 這個 LINE 還沒綁定行動大學會員。\n\n👉 點這個連結，登入行動大學就綁好了（不用傳會員編號）：\n{綁定連結}",
  },
  {
    key: "held",
    title: "還沒綁定時，內容先保留",
    when: "接在「還沒綁定就傳東西」後面（傳的是照片、影片、檔案、網址時）",
    vars: [],
    def: "📦 剛剛傳的內容已先幫你保留，綁定後自動存進儲存櫃。",
  },
  {
    key: "botOnly",
    title: "聊天、問問題",
    when: "傳的是問句、打招呼、道謝等聊天文字（不存進儲存櫃；想存短文字要在最前面加「存：」）",
    vars: [],
    def: "這個LINE是機器人，沒有真人服務，無法回答你問題，請你聯絡你的上手領導人。",
  },
  {
    key: "emptyText",
    title: "傳空白文字",
    when: "已綁定的人傳了沒有內容的文字",
    vars: ["儲存櫃", "儲存櫃連結"],
    def: "📸 照片、影片、檔案、網址直接傳來，就會自動存進「{儲存櫃}」。\n\n打開我的儲存櫃：\n{儲存櫃連結}",
  },
  {
    key: "unsupported",
    title: "不支援的訊息",
    when: "傳貼圖、位置等不能存的訊息時",
    vars: ["類型", "儲存櫃", "代碼"],
    def: "這種訊息（{類型}）不會存進「{儲存櫃}」。可以存的有：照片、影片、音檔、檔案、網址、文字。\n代碼：{代碼}",
  },
  {
    key: "bindAlready",
    title: "已經綁定過",
    when: "已經綁定的人傳會員編號時（綁定已改用連結，不用傳編號）",
    vars: ["儲存櫃"],
    def: "✅ 這個 LINE 已經綁定好了，照片、影片、網址直接傳來就會存進「{儲存櫃}」。",
  },
  {
    key: "error",
    title: "沒預期到的錯誤",
    when: "處理時發生沒料到的錯誤",
    vars: ["代碼"],
    def: "⚠️ 處理時發生錯誤，請稍後再傳一次。\n錯誤代碼：{代碼}\n可長按複製給管理員",
  },
];

export type LineReplies = Record<LineReplyKey, string>;
/** 只存改過的；GET 回傳 { custom: 改過的, defs: 全部範本 }。 */
export type LineRepliesView = { custom: Partial<LineReplies>; defs: LineReplyDef[]; rules: { title: string; text: string }[] };

/** 依情況自動組出的回覆（不能逐字改，設定頁只列出規則）。 */
export const LINE_REPLY_RULES: { title: string; text: string }[] = [
  { title: "只用免費的回覆訊息", text: "每一則自動回覆都是「回覆訊息」，不扣官方帳號每月的訊息則數；絕不使用主動推播。" },
  { title: "每則都會回覆", text: "收到任何訊息一定回覆，不會已讀不回；不能存的也會說明原因。" },
  { title: "同一批只回一次", text: "一次傳很多則時，等整批處理完，用一則回覆統計結果（✅ 存好、ℹ️ 重複不存、⚠️ 沒存成功、⏳ 還在處理）。" },
  { title: "存好的回覆", text: "寫出存了什麼、存進誰的儲存櫃，最後附上儲存櫃網址（/國碼會員編號/LINE）。" },
  { title: "稱呼與鼓勵", text: "已綁定的人，回覆前面加本名稱呼（去掉姓氏＋「寶貝」，例：建龍寶貝），存好時後面加一句鼓勵的話。" },
  { title: "重複不存", text: "同一個儲存櫃已經有一樣的照片、影片、檔案或連結，就不再存一次，回覆告知存在哪個檔名。" },
  { title: "大檔案", text: "超過 25MB 的檔案交給每 10 分鐘的排程處理，先回「已收到，大約 10 分鐘內完成」。" },
  { title: "錯誤代碼", text: "沒存成功時附上代碼（例：LK-E03-123456＋中文原因），會員可長按複製給管理員；後 6 碼可在收件匣找到那一則。" },
  { title: "聊天判斷", text: "沒有網址的文字：問句、打招呼、道謝等當成聊天，回「聊天、問問題」那段文字；想存短文字在最前面加「存：」。" },
  { title: "綁定方式", text: "一律按綁定連結（杜杜龍 2026-12-15）：官方帳號回覆的連結點下去、登入行動大學就綁好，不再收會員編號。這個 LINE 已經綁在別的會員身上時會先問要不要改綁；創辦人的 LINE 綁定不能被別人改掉。" },
];

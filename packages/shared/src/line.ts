/**
 * 官方 LINE：自動回覆的文字（後台可以改）、綁定頁和後台頁的格式。
 * {儲存櫃}、{綁定連結} 這些是代入用的記號：以前存過的設定在用，不可以改名字。
 */
import type { PersonRow } from "./admin.ts";

export type LineReplyKey = "welcome" | "welcomeBack" | "unbound" | "held" | "botOnly" | "emptyText" | "unsupported" | "bindAlready" | "error" | "help" | "edEdmBtn" | "edSchBtn" | "edStartTitle" | "edMonthTitle" | "edPubTitle";

export type LineReplyDef = { key: LineReplyKey; title: string; when: string; /** 給後台看的補充：哪些情況、例子。 */ note?: string; vars: string[]; def: string };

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
    note: "還沒綁定時傳來的內容只保留 7 天：照片、影片、音檔、檔案收到就先下載暫存，7 天內完成綁定會自動存進雲端檔案；超過 7 天自動刪除，要重新傳。{保留到}＝今天起算第 7 天（例：12月23日）。",
    vars: ["保留天數", "保留到"],
    def: "📦 剛剛傳的內容已先幫你保留 {保留天數} 天（到 {保留到} 為止）。這段時間內完成綁定，就會自動存進雲端檔案；超過就會刪除，要重新傳一次。",
  },
  {
    key: "botOnly",
    title: "聊天、問問題",
    when: "傳的是問句、打招呼、道謝等聊天文字（不存進雲端檔案；想存短文字要在最前面加「存：」）",
    vars: [],
    def: "這個LINE是機器人，沒有真人服務，無法回答你問題，請你聯絡你的上手領導人。",
  },
  {
    key: "emptyText",
    title: "傳空白文字",
    when: "已綁定的人傳了沒有內容的文字",
    vars: ["儲存櫃", "儲存櫃連結"],
    def: "📸 照片、影片、檔案、網址直接傳來，就會自動存進「{儲存櫃}」。\n\n打開我的雲端檔案：\n{儲存櫃連結}",
  },
  {
    key: "unsupported",
    title: "不支援的訊息",
    when: "傳貼圖、位置等不能存的訊息時",
    note: "不支援（不會存，會回這段文字）：LINE 貼圖（含動態、有聲貼圖）、位置資訊。\n可以存：照片、影片、音檔（含語音訊息）、檔案（PDF、Word、Excel…）、網址、文字（較長的文字或最前面加「存：」）。\nLINE 的相簿、記事本、投票、通話、聯絡人分享不會傳給機器人，所以也不會有回覆。",
    vars: ["類型", "儲存櫃", "代碼"],
    def: "這種訊息（{類型}）不會存進「{儲存櫃}」。可以存的有：照片、影片、音檔、檔案、網址、文字。\n代碼：{代碼}",
  },
  {
    key: "bindAlready",
    title: "已經綁定過",
    when: "已經綁定的人又傳「綁定」或會員編號時",
    vars: ["儲存櫃"],
    def: "✅ 這個 LINE 已經綁定好了，照片、影片、網址直接傳來就會存進「{儲存櫃}」。",
  },
  {
    key: "help",
    title: "使用說明",
    when: "打字傳「說明」時（下方選單已改成「小編專區」）；還沒綁定的人後面會接綁定連結",
    vars: ["儲存櫃", "儲存櫃連結", "收回天數"],
    def: "📖 「{儲存櫃}」使用說明\n\n📸 照片、影片、音檔、檔案、網址直接傳來，就會自動存好，永久保存、不會過期。\n↩️ 傳錯了？存好的回覆下面有「收回」，{收回天數} 天內都可以收回。\n🔗 要綁定或換綁別的會員：按下方選單的「綁定」。\n\n打開我的雲端檔案：\n{儲存櫃連結}",
  },
  {
    key: "error",
    title: "沒預期到的錯誤",
    when: "處理時發生沒料到的錯誤",
    vars: ["代碼"],
    def: "⚠️ 處理時發生錯誤，請稍後再傳一次。\n還是不行的話，請長按複製下面這行給管理員。\n錯誤代碼：{代碼}",
  },
  {
    key: "edEdmBtn",
    title: "小編專區：EDM 按鈕（圖示＋名稱）",
    when: "按下方選單「小編專區」跳出的卡片上，上傳 EDM 的那一格",
    note: "第一個空格前面是圖示（emoji），後面是名稱；名稱也會用在「請傳活動EDM照片給我」等回覆。圖示不要用有數字、日期的（容易混淆）。",
    vars: [],
    def: "🏓 活動EDM",
  },
  {
    key: "edSchBtn",
    title: "小編專區：課表按鈕（圖示＋名稱）",
    when: "小編專區卡片上，上傳課表的那一格；選月份的按鈕也用同一個圖示",
    note: "第一個空格前面是圖示（emoji），後面是名稱；名稱也會用在「請傳 1 月中心課表照片給我」等回覆。圖示不要用有數字、日期的（例如 📅 上面有日期，容易和月份混淆）。",
    vars: [],
    def: "📋 中心課表",
  },
  {
    key: "edStartTitle",
    title: "小編專區：第一張卡片的綠色標題",
    when: "按下方選單「小編專區」時（問要上傳哪一種）",
    note: "{中心}＝他管理的中心名稱（例：寰宇新竹 122），方便辨識是哪個中心。",
    vars: ["中心"],
    def: "✏️ 小編專區 | {中心}",
  },
  {
    key: "edMonthTitle",
    title: "小編專區：選月份卡片的綠色標題",
    when: "按了課表、問要覆蓋哪一個月時",
    vars: ["中心"],
    def: "📋 中心課表 | {中心}",
  },
  {
    key: "edPubTitle",
    title: "上架成功卡片的綠色標題",
    when: "課表／EDM 上架成功時（小編專區、照片卡片上的「上架」鈕都是）",
    vars: ["中心"],
    def: "✅ 已上架 | {中心}",
  },
];

/** 照情況自動組出來的回覆：不能逐字改，後台頁列出來給人看。 */
export const LINE_REPLY_RULES: { title: string; text: string }[] = [
  { title: "只用免費的回覆", text: "每一則自動回覆都是「回覆訊息」，不扣官方帳號每月的則數；絕不主動推播。" },
  { title: "每一則都會回", text: "收到什麼都一定回覆，不會已讀不回；不能存的也會說明原因。" },
  { title: "同一批只回一次", text: "一次傳很多張，等這一批都存好，一次回覆結果（✅ 存好、ℹ️ 以前存過、⚠️ 沒存成功、⏳ 還在存）。" },
  { title: "存好的回覆", text: "一則網址（方便轉傳：1 個檔案給它自己的網址，好幾個給「我的雲端檔案」），加一張按鈕卡片：綠色標題「✅ 已上傳成功」、稱呼和一句鼓勵、存了幾張、「你要開放給誰看？」四顆按鈕（公開、有連結的人、我的團隊、私密），最下面「收回」。按了開放對象，會回一段可以直接轉貼的分享文字。" },
  { title: "稱呼和鼓勵", text: "綁定好的人用名字稱呼（去掉姓氏加「寶貝」，例：小明寶貝），前面稱呼、後面一句鼓勵。" },
  { title: "寰宇系統創辦人", text: "他傳的一律「寰宇白金以上」，卡片不問，只顯示「開放給：寰宇白金以上」。" },
  { title: "一樣的不重複存", text: "同一張照片、影片、檔案或連結以前存過，就不再存一次，回覆告訴他存在哪裡。" },
  { title: "大檔案", text: "超過 25MB 的在背景存，先回「已收到」和這個檔案的網址；存好以後，同一個網址打開就看得到，不會再通知一次。" },
  { title: "錯誤代碼", text: "沒存成功時附上代碼（例：LK-E03-123456＋中文原因），可以長按複製給管理員；後面 6 碼可以找到是哪一則。" },
  { title: "聊天還是要存", text: "沒有網址的文字：問句、打招呼、道謝當成聊天，回「聊天、問問題」那一段；想存短文字，在最前面加「存：」。" },
  { title: "收回", text: "期限內（天數可以改，最多 30 天）按「收回」，這一批馬上收進回收桶；按錯了，30 天內按「放回來」就恢復。只有傳的那個 LINE 可以收回。" },
  { title: "課表、EDM 按一下上架", text: "會長、音控、小編、超級管理員傳的照片，AI 看起來像課表或活動 EDM，卡片上會多一顆「上架」，按一下就放到他的中心；上架後一樣可以收回，課表會換回原本的。" },
  { title: "下方選單", text: "兩張：還沒綁定是「綁定、我的雲端檔案、小編專區」，綁好以後第一格換成「容量統計」。" },
  { title: "容量統計", text: "照片、影片、音檔、檔案、連結各有幾個、多大；總容量、已經用了多少、還剩多少；容量怎麼來的，和下一個獎銜可以多拿多少。" },
  { title: "小編專區", text: "會長、音控、小編、超級管理員才能用。選「活動 EDM」或「中心課表」（課表再選上個月、本月、下個月），接著 30 分鐘內傳的照片直接上架到他的中心：EDM 最多 10 張；課表用第一張換掉那個月的。" },
  { title: "綁定", text: "按官方帳號回覆的連結、登入行動大學就綁好。這個 LINE 已經綁在別的會員身上時，會先問要不要改；創辦人的綁定不能改。" },
];

export const REPLY_MAX = 1500;
export type LineReplies = Record<LineReplyKey, string>;
/** 只留改過的：空白、和預設一樣的不存（之後預設改了才會跟著變）。 */
export function cleanReplies(v: unknown): Partial<LineReplies> {
  const s = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out: Partial<LineReplies> = {};
  for (const d of LINE_REPLY_DEFS) {
    const t = typeof s[d.key] === "string" ? (s[d.key] as string).replace(/\r\n/g, "\n").trim().slice(0, REPLY_MAX) : "";
    if (t && t !== d.def) out[d.key] = t;
  }
  return out;
}
/** 把 {名稱} 換成當下的值；不認得的照原樣留著。 */
export const fillReply = (text: string, vars: Record<string, string | number> = {}): string => text.replace(/\{([^{}\s]{1,10})\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));
/** 這一段回覆現在的文字（後台改過的優先）。 */
export const lineReply = (own: Partial<LineReplies>, key: LineReplyKey, vars?: Record<string, string | number>): string => fillReply(own[key] ?? LINE_REPLY_DEFS.find((d) => d.key === key)!.def, vars);

/** 綁定頁打開時看到的。 */
export type LineBindView = {
  /** ok 可以綁；used 這個連結已經失效；mine 已經綁在自己身上；other 綁在別的會員身上（要按「改綁到我」）；locked 不能改（創辦人的）。 */
  state: "ok" | "used" | "mine" | "other" | "locked";
  /** LINE 上的名字：讓他確認是哪一個 LINE。 */
  name: string;
};
/** 我的 LINE（雲端檔案的綁定步驟、設定頁）。 */
export type LineMine = {
  bound: boolean;
  /** 加官方帳號好友的網址；還沒設定是 null。 */
  add: string | null;
  /** 以前綁過、現在還是好友：不用再加一次，直接從「取連結」開始。 */
  friend: boolean;
  /** 綁好了，可是把官方帳號刪掉或封鎖了：LINE 傳不進來，要提醒他加回來。 */
  lost: boolean;
  /** 寰宇系統創辦人的：別人改不走，只有他自己和超級管理員能解除。 */
  locked: boolean;
};
/** 後台「LINE」頁的綁定名單（一位可以綁不只一個 LINE）。 */
export type LineBindRow = { person: PersonRow; lines: number; at: string; /** 用 LINE 存了幾個檔案。 */ files: number; /** 寰宇系統創辦人的：別人改不走，只有他自己和超級管理員能解除。 */ locked: boolean };
/** 後台「LINE」頁。 */
export type LineAdmin = {
  /** 三個設定都有了沒。 */
  ready: { id: boolean; secret: boolean; token: boolean };
  menu: { version: string; at: string | null; error: string | null; ok: boolean };
  bound: number;
  /** 收件匣：等著存、還沒綁定先保留、存不成。 */
  inbox: { wait: number; held: number; fail: number };
  replies: Partial<LineReplies>;
  undoDays: number;
  /** 填在 LINE 後台的收訊網址。 */
  hook: string;
};

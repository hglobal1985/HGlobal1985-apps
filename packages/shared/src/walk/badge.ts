/** 學習成就：徽章的條件種類、網站功能清單、後台用點選的方式組條件。 */
export type BadgeGroup = "progress" | "habit" | "time" | "explore" | "social" | "follow" | "feature" | "list" | "video";
export const BADGE_GROUPS: { key: BadgeGroup; label: string; about: string }[] = [
  { key: "progress", label: "學習進度", about: "完成的教材、課程、學習時間" },
  { key: "habit", label: "學習習慣", about: "學了幾天、連續幾天" },
  { key: "time", label: "學習時段", about: "早晨、夜間、週末" },
  { key: "explore", label: "探索嘗鮮", about: "報名幾門課、學過幾種分類" },
  { key: "social", label: "留言互動", about: "在課程留言" },
  { key: "follow", label: "訂閱", about: "訂閱中心、系列" },
  { key: "feature", label: "功能體驗", about: "第一次使用網站的某個功能" },
  { key: "list", label: "我的最愛", about: "建立清單、分享給別人" },
  { key: "video", label: "指定影片", about: "看完指定的那一支" },
];
type Kind = { label: string; unit: string; group: BadgeGroup; about: string; /** 要指定的東西。 */ target?: "feature" | "lesson" | "course" | "series"; /** 數量固定是 1。 */ one?: true };
export const BADGE_KINDS = {
  lessons: { label: "累計完成幾個教材", unit: "堂", group: "progress", about: "每個教材只算一次" },
  courses: { label: "累計學完幾門課", unit: "門", group: "progress", about: "整門課的教材都完成，才算學完一門" },
  day_lessons: { label: "同一天完成幾個教材", unit: "堂", group: "progress", about: "取最多的那一天" },
  minutes: { label: "累計學習幾分鐘", unit: "分鐘", group: "progress", about: "把完成的教材長度加起來" },
  days: { label: "累計學習幾天", unit: "天", group: "habit", about: "有完成教材的日子，不用連續" },
  streak: { label: "連續學習幾天", unit: "天", group: "habit", about: "每天都有完成教材；太久很難做到，建議最多 7 天" },
  early: { label: "早晨完成幾個教材", unit: "堂", group: "time", about: "早上 4 點到 8 點" },
  night: { label: "夜間完成幾個教材", unit: "堂", group: "time", about: "晚上 10 點到凌晨 4 點" },
  weekend: { label: "週末完成幾個教材", unit: "堂", group: "time", about: "星期六、星期日" },
  joined: { label: "報名幾門課", unit: "門", group: "explore", about: "報名成功的才算" },
  cats: { label: "學過幾種分類", unit: "種", group: "explore", about: "完成過教材的課，總共有幾種分類" },
  comments: { label: "留言幾次", unit: "次", group: "social", about: "在課程的留言板" },
  centers: { label: "訂閱幾個中心", unit: "個", group: "follow", about: "" },
  series: { label: "訂閱幾個系列", unit: "個", group: "follow", about: "" },
  follows: { label: "中心和系列一共訂閱幾個", unit: "個", group: "follow", about: "" },
  feature: { label: "使用某個功能", unit: "次", group: "feature", about: "第一次用到就拿到", target: "feature" },
  files: { label: "下載幾個檔案", unit: "個", group: "feature", about: "同一個檔案只算一次" },
  lists: { label: "建立幾份清單", unit: "份", group: "list", about: "" },
  list_people: { label: "一份清單被幾個人看過", unit: "人", group: "list", about: "看最受歡迎的那一份，自己看的不算" },
  lesson: { label: "看完指定的教材", unit: "支", group: "video", about: "", target: "lesson", one: true },
  course: { label: "學完指定的課", unit: "門", group: "progress", about: "", target: "course", one: true },
  series_done: { label: "學完指定系列裡的幾門課", unit: "門", group: "progress", about: "", target: "series" },
} as const satisfies Record<string, Kind>;
export type BadgeKind = keyof typeof BADGE_KINDS;
export const badgeKind = (k: string): Kind | null => (BADGE_KINDS as Record<string, Kind>)[k] ?? null;
export const BADGE_UNITS = ["堂", "門", "天", "分鐘", "次", "個", "份", "人", "種", "支"] as const;

/** 後台「徽章任務」：先選動詞，再選對象、時段。 */
export type BadgeVerb = { verb: string; objects: { name: string; kind?: BadgeKind; times?: Partial<Record<BadgeTime, BadgeKind>>; feature?: Feature }[] };
export type BadgeTime = "any" | "early" | "night" | "weekend" | "day";
export const BADGE_TIMES: Record<BadgeTime, string> = { any: "不限時段", early: "早晨（4～8 點）", night: "夜間（22～4 點）", weekend: "週末", day: "同一天內" };
export const BADGE_VERBS: BadgeVerb[] = [
  { verb: "完成", objects: [{ name: "教材", times: { any: "lessons", early: "early", night: "night", weekend: "weekend", day: "day_lessons" } }] },
  { verb: "學完", objects: [{ name: "課程", kind: "courses" }] },
  { verb: "指定學習", objects: [{ name: "教材", kind: "lesson" }, { name: "課程", kind: "course" }, { name: "系列", kind: "series_done" }] },
  { verb: "累計學習", objects: [{ name: "時間", kind: "minutes" }, { name: "天數", kind: "days" }] },
  { verb: "連續學習", objects: [{ name: "天數", kind: "streak" }] },
  { verb: "報名", objects: [{ name: "課程", kind: "joined" }] },
  { verb: "學過", objects: [{ name: "不同分類", kind: "cats" }] },
  { verb: "留言", objects: [{ name: "課程留言板", kind: "comments" }] },
  { verb: "訂閱", objects: [{ name: "中心", kind: "centers" }, { name: "系列", kind: "series" }, { name: "中心和系列", kind: "follows" }] },
  { verb: "使用", objects: [{ name: "某個功能", kind: "feature" }] },
  { verb: "分享", objects: [{ name: "給朋友", kind: "feature", feature: "share" }, { name: "我的清單", kind: "feature", feature: "list_share" }] },
  { verb: "建立", objects: [{ name: "清單", kind: "lists" }] },
  { verb: "被看過", objects: [{ name: "我的清單", kind: "list_people" }] },
  { verb: "下載", objects: [{ name: "檔案", kind: "files" }] },
];

/** 用到就記一次的功能（代碼不可以改：會員已經拿到的徽章認得它）。 */
export const FEATURES = {
  share: { label: "分享給朋友", about: "在課程、影片、海報按分享" },
  copy_link: { label: "複製連結", about: "分享時選複製連結" },
  download_image: { label: "下載海報", about: "放大海報以後按下載" },
  edm_zoom: { label: "放大看海報", about: "點一下課程或中心的海報" },
  player_speed: { label: "調整播放速度", about: "看影片時按速度" },
  video_zoom: { label: "放大影片", about: "看影片時用兩根手指放大" },
  open_material: { label: "打開附件", about: "課程頁的簡報、文件、連結" },
  push_enable: { label: "打開手機通知", about: "我的 › 設定 › 通知" },
  notify_settings: { label: "調整通知", about: "我的 › 設定 › 通知" },
  search: { label: "使用搜尋", about: "在「找課」打字或用說的" },
  view_mode: { label: "換一種找法", about: "在「找課」切換分類、品牌、中心" },
  profile_edit: { label: "更新個人資料", about: "我的 › 點自己的名片" },
  orders_view: { label: "查看報名紀錄", about: "我的 › 報名紀錄" },
  achievements_view: { label: "查看學習成就", about: "我的 › 成就" },
  sapling_tap: { label: "點小樹", about: "首頁的小樹點一下" },
  center_page: { label: "逛中心", about: "打開任何一個中心" },
  series_page: { label: "逛系列", about: "打開任何一個系列" },
  subscribe: { label: "訂閱", about: "在中心或系列按訂閱" },
  notices_filter: { label: "切換通知分類", about: "通知頁上面的分類" },
  list_create: { label: "建立清單", about: "按「加入清單」再新增一份" },
  list_add: { label: "加入我的最愛", about: "把喜歡的內容放進清單" },
  list_share: { label: "分享清單", about: "把自己的清單傳給朋友" },
  list_copy: { label: "複製別人的清單", about: "打開朋友的清單，按複製" },
} as const;
export type Feature = keyof typeof FEATURES;
export const isFeature = (v: unknown): v is Feature => typeof v === "string" && v in FEATURES;
/** 前台回報「用過了」的只收這幾個；其他的由伺服器自己知道。 */
export const APP_FEATURES: readonly Feature[] = ["share", "copy_link", "download_image", "edm_zoom", "player_speed", "video_zoom", "open_material", "push_enable", "notify_settings", "search", "view_mode", "profile_edit", "orders_view", "achievements_view", "sapling_tap", "center_page", "series_page", "notices_filter"];

/** 徽章圖案：@amway＝安麗標誌；其他是一個符號（畫面統一放在小樹苗獎章裡）。 */
export type BadgeRule = { id: string; title: string; about: string; icon: string; kind: BadgeKind; goal: number; unit: string; target: string; level: 1 | 2 | 3 };
export type MyBadge = BadgeRule & { group: BadgeGroup; /** 目前做到多少。 */ now: number; at: string | null };
export type MyBadges = { got: number; latest: MyBadge[]; items: MyBadge[] };
export type AdminBadge = BadgeRule & { active: boolean; got: number; /** 指定的東西叫什麼名字。 */ targetName: string };
/** 「連續學習 3 天」：沒有寫說明時用這一句。 */
export function badgeLine(b: Pick<BadgeRule, "kind" | "goal" | "unit">, target = ""): string {
  const k = badgeKind(b.kind);
  if (!k) return "";
  if (b.kind === "feature") return `使用「${target}」${b.goal > 1 ? ` ${b.goal} 次` : ""}`;
  if (k.one) return `${k.label.replace("指定的", "")}「${target}」`;
  if (b.kind === "series_done") return `學完「${target}」裡的 ${b.goal} ${b.unit || k.unit}課`;
  return k.label.replace(/幾(天|個|門|種|次|份|人|分鐘)/, ` ${b.goal} ${b.unit || k.unit}`).replace(/\s+/g, " ").trim();
}

/** 五個分頁第一頁的工具列第二行，全部都一樣（杜杜龍 2026-12-28 指定的寫法，英文照他寫的）。 */
export const ROOT_LINE = "寰宇行動大學 H-Global";
/**
 * 前台網址。舊網址全部沿用（分享出去的、通知裡存的、別人存在瀏覽器裡的都要打得開）：
 * ① 頁面換了位置，但看網址就知道要去哪裡的 → 放在下面 OLD_PATHS；後台頁放在它自己登記的 old（pages/<區>.ts）。
 * ② 要查資料才知道是哪一頁的（中心、課程、會員、清單、食譜、檔案）→ 伺服器的 GET /at 回答（domains/share）。
 * 新增一頁：網址的第一段一定要在 FIXED 裡（不然會被當成短網址）、在 slug.ts 的保留字裡，標題寫進 titles.ts。
 */
import { PERSON_CODE } from "./pass.ts";

export const TABS = [
  { key: "home", path: "/home", label: "首頁" },
  { key: "find", path: "/find", label: "找課" },
  { key: "reels", path: "/", label: "短影音" },
  { key: "chat", path: "/chat", label: "聊天" },
  { key: "me", path: "/me", label: "我的" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

/** [舊網址, 新網址]：`:名字` 和 `*`（後面全部）會帶過去，問號後面的參數原樣保留。 */
export type Moved = readonly [from: string, to: string];
export const OLD_PATHS: readonly Moved[] = [
  ["/search", "/find"],
  ["/courses", "/find"],
  ["/people", "/find?tab=people"],
  ["/chat/secretary", "/chat"],
  ["/achievements", "/me/achievements"],
  ["/my-lists", "/me/lists"],
  ["/my-list/:id", "/me/lists/:id"],
  ["/orders", "/me/orders"],
  // 一筆報名的明細頁、審核詳細頁都已經永久移除：舊通知、LINE、Email 裡的連結回到清單。
  ["/orders/:id", "/me/orders"],
  ["/me/orders/:id", "/me/orders"],
  ["/admin/orders", "/me/orders?tab=wait"],
  // 「我負責的會員」不一定有職務，所以放在前台「我的」下面。
  ["/admin/assist-members", "/me/assist"],
  ["/admin/orders/:id", "/me/orders?tab=wait"],
  ["/invite", "/me/invite"],
  // 陪伴夥伴永久移除（杜杜龍 2026-12-28）：舊通知裡的連結回「我的」。
  ["/me/team", "/me"],
  ["/me/team/:id", "/me"],
  ["/space", "/channel"],
  // 某一位的頻道就是他的雲端檔案：/locker/編號 會再換成 /TW1234567/LINE。
  ["/channel/:id", "/locker/:id"],
  ["/locker-join", "/me/space"],
  ["/line-bind", "/line/bind"],
  ["/recipe/:id", "/recipes/:id"],
  ["/finder", "/album"],
  ["/finder/*", "/album/*"],
  ["/mode", "/me/settings"],
  ["/settings", "/me/settings"],
  ["/settings/badge-set", "/me/settings/badges"],
  ["/settings/captions", "/me/settings/captions"],
  ["/settings/my-glossary", "/me/settings/glossary"],
  ["/settings/reels-play", "/me/settings/reels"],
  ["/settings/notifications", "/me/settings/notices"],
  ["/settings/notice-log", "/me/notices/log"],
  ["/open-guide", "/"],
  // 舊版登入轉回來的那幾頁：登入已經換成 /api/v3/session，留在瀏覽紀錄裡的回短影音。
  ["/auth/*", "/"],
];
/** 舊的「學習」頁（現在是「我的」）：上面的分頁各自變成一頁。 */
const LEARNING: Record<string, string> = { badges: "/me/achievements", lists: "/me/lists", locker: "/me/space", stage: "/me/stage", likes: "/me/likes", learning: "/me/history", finished: "/me/history?tab=done", card: "/me/pass", invite: "/me/invite", space: "/me/space" };

/** 從找課拿掉的三區（杜杜龍 2026-12-27）：別人存起來的 /find?head=… 帶去它自己的頁。 */
const OLD_HEADS = new Map([["mine", "/me/stage"], ["homework", "/me/apps"], ["albums", "/album"]]);

type Rule = { re: RegExp; to: string };
const compile = ([from, to]: Moved): Rule => {
  const names: string[] = [];
  const body = from.replace(/:([a-z]+)|\*/gi, (x) => (names.push(x), x === "*" ? "(.*)" : "([^/]+)"));
  return { re: new RegExp(`^${body}/?$`, "i"), to: names.reduce((t, n, i) => t.replace(n, `$${i + 1}`), to) };
};
const bare = (search: string): string => search.replace(/^\?/, "");
const join = (to: string, search: string): string => (search ? `${to}${to.includes("?") ? "&" : "?"}${search}` : to);
/** 一張對照表 → 換網址的函式（後台頁的對照表在 pages/index.ts）。 */
export function mover(list: readonly Moved[]): (path: string, search?: string) => string | null {
  let rules: Rule[] | null = null;
  return (path, search = "") => {
    const hit = (rules ??= list.map(compile)).find((r) => r.re.test(path));
    return hit ? join(path.replace(hit.re, hit.to), bare(search)) : null;
  };
}
const byTable = mover(OLD_PATHS);

/** 舊網址換成新網址（含問號後面的）；不用換就回 null。需要查資料的也回 null，由 GET /at 回答。 */
export function movedPath(path: string, search = ""): string | null {
  if (needsSearch(path, search)) return null;
  const q = new URLSearchParams(search);
  if (/^\/learning\/?$/i.test(path)) {
    const tab = q.get("tab") ?? "";
    q.delete("tab");
    return join(LEARNING[tab] ?? "/me", q.toString());
  }
  if (/^\/find\/?$/i.test(path)) return OLD_HEADS.get(q.get("head") ?? "") ?? null;
  // 鈴鐺那一頁永久移除（杜杜龍 2026-12-27），通知都在三位 AI助理那裡。以前的手機通知、信、LINE、繳作業、手機桌面圖示還會帶著舊網址來：
  // 知道是哪一位就到那一位，不知道就到「報名與審核」。
  if (/^\/(notices|notifications)\/?$/i.test(path) || (/^\/chat\/?$/i.test(path) && q.get("tab") === "notices")) {
    const who = q.get("helper") ?? "";
    q.delete("tab");
    q.delete("helper");
    return join(`/chat/${/^(comment|line)$/.test(who) ? who : "task"}`, q.toString());
  }
  // 直接和某一位聊（舊的手機通知、名片）：編號在 ? 後面。會員編號的網址平常是加好友，帶 go＝可以聊就直接進去。
  if (/^\/chat\/to\/?$/i.test(path)) {
    const who = q.get("sub") || q.get("m");
    return who ? `/chat/${encodeURIComponent(who)}${PERSON_CODE.test(who) ? "?go=1" : ""}` : "/chat";
  }
  return byTable(path, search);
}

/** 看網址像固定的頁，但要連問號後面一起查才知道去哪裡：舊的中心頁 /courses?center=名稱、人物頁 /people?sub=…。 */
function needsSearch(path: string, search: string): boolean {
  if (!search || !/^\/(courses|people)\/?$/i.test(path)) return false;
  const q = new URLSearchParams(search);
  return /^\/c/i.test(path) ? !!q.get("center") : !!(q.get("sub") || q.get("name") || q.get("code"));
}
/**
 * 網站自己的頁面（看網址第一段）。其他的都要問伺服器「這是什麼」：
 * /013、/013/5、/TW…、/icook/001、/course/88、/series/名稱，和要查資料的舊網址（/comments/…、/learn/…、/locker/…）。
 */
const FIXED = /^\/(home|find|chat|me|admin|album|rank|listen|files|tag|channel|recipes|f|r|reel|studio|join|review-invite|line|gate|login|privacy|terms|support|dev|assets|office|_expo|_hg)(\/|$)|^\/course\/[^/]+\/(comments|join|roster)$/i;
/** 舊相簿裡的「Line儲存櫃」：現在是那個人的雲端檔案，要查是誰。 */
const OLD_LOCKER = /^\/album\/(line|line儲存櫃)(\/|$)/i;
export function asksAt(path: string, search = ""): boolean {
  const p = plain(path);
  return p !== "/" && (needsSearch(p, search) || OLD_LOCKER.test(p) || (!FIXED.test(p) && !movedPath(p, search)));
}
/** 同一個網址有兩種寫法（中文字編碼過、沒編碼過）：統一成看得懂的那一種，最後的斜線拿掉。 */
export function plain(path: string): string {
  let p = path;
  try {
    p = decodeURI(path);
  } catch {
    /* 百分號亂寫的：照原樣 */
  }
  return p.replace(/(?!^)\/+$/, "");
}
/** 給 GET /at 的網址。前台、伺服器先畫、換頁先抓三邊都用這一個，記住的那一份才會是同一份。 */
export const atUrl = (path: string, search = ""): string => `/at?path=${encodeURIComponent(plain(path))}${needsSearch(path, search) ? `&search=${encodeURIComponent(bare(search))}` : ""}`;
/** GET /at 說網址換過了，要去的完整網址：原本問號後面的（分享編號、?at=…）跟著走；已經送去查的就不用再帶。 */
export const atMoved = (to: string, path: string, search = ""): string => (needsSearch(path, search) ? to : join(to, bare(search)));

/** 這個網址算哪一個分頁（分頁列要亮哪一顆）。 */
export function tabOf(path: string): TabKey | null {
  if (path === "/" || /^\/(r|reel)(\/|$)/.test(path)) return "reels";
  if (/^\/(home|rank)(\/|$)/.test(path)) return "home";
  if (/^\/(find|course|series|brand|center|person|album|recipes|files|tag|channel|f|listen)(\/|$)/.test(path)) return "find";
  if (/^\/chat(\/|$)/.test(path)) return "chat";
  if (/^\/me(\/|$)/.test(path)) return "me";
  return null;
}

/**
 * 前台網址。舊網址全部沿用；頁面換了位置的，在 OLD_PATHS 加一條轉址（分享出去的連結、通知裡存的網址都要打得開）。
 */
export const TABS = [
  { key: "home", path: "/home", label: "首頁" },
  { key: "find", path: "/find", label: "找課" },
  { key: "reels", path: "/", label: "短影音" },
  { key: "chat", path: "/chat", label: "聊天" },
  { key: "me", path: "/me", label: "我的" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

/** [舊網址, 新網址]：`:名字` 會帶過去，問號後面的參數原樣保留。 */
export const OLD_PATHS: readonly (readonly [string, string])[] = [
  ["/courses", "/find"],
  ["/search", "/find"],
  ["/settings", "/me/settings"],
  ["/notifications", "/chat?tab=notices"],
];
/** 舊網址換成新網址；不用換就回 null。 */
export function movedPath(path: string, search = ""): string | null {
  for (const [from, to] of OLD_PATHS) {
    const names: string[] = [];
    const re = new RegExp(`^${from.replace(/:([a-z]+)/gi, (_, n: string) => (names.push(n), "([^/]+)"))}/?$`);
    const m = re.exec(path);
    if (!m) continue;
    let out = to;
    names.forEach((n, i) => (out = out.replace(`:${n}`, m[i + 1] ?? "")));
    if (!search || search === "?") return out;
    return out + (out.includes("?") ? `&${search.replace(/^\?/, "")}` : search);
  }
  return null;
}
/** 這個網址算哪一個分頁（分頁列要亮哪一顆）。 */
export function tabOf(path: string): TabKey | null {
  if (path === "/" || path.startsWith("/reel/")) return "reels";
  if (/^\/home(\/|$)/.test(path)) return "home";
  if (/^\/(find|course|series|brand|center|person|people|album|recipes?)(s?)(\/|$)/.test(path)) return "find";
  if (/^\/chat(\/|$)/.test(path)) return "chat";
  if (/^\/me(\/|$)/.test(path)) return "me";
  return null;
}

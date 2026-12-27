import type { Firsts } from "./def.ts";

/** 「5 說」負責的頁面：打開要先拿哪些資料。例：["/home", () => ["/home"]]。 */
export const talkFirst: Firsts = [
  ["/chat", (_p, q) => (q.get("tab") === "notices" ? (q.get("helper") ? [] : ["/notices", "/todos"]) : q.get("as") ? [] : ["/chat"])],
  ["/chat/ai/:id", (p, q) => [`/ask/person/${p.id}${q.get("all") ? "" : "?mine=1"}`]],
  ["/me/settings/notices", () => ["/notices/settings"]],
  ["/me/notices/log", () => ["/notices/log"]],
  ["/me/space", () => ["/locker/me"]],
  ["/f/:id", (p) => [`/locker/files/${p.id}`]],
  ["/chat/broadcast", () => ["/chat/broadcast/access"]],
  ["/channel", () => ["/channel"]],
  ["/files", (_p, q) => (q.get("tag") || q.get("brand") ? [] : ["/depot"])],
];

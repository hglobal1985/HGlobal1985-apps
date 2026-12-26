/** 找檔案：檔名、網址、文字檔的內容、照片上的字、錄音影片裡講過的話、文件每一頁的字、日期。只找自己（或打開的這一櫃），或全站他看得到的。 */
import type { LockerHit, LockerSearch } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { likeText, rows } from "../../kernel/db.ts";
import { peersOf } from "../chat/people.ts";
import { wroteFiles } from "../previews/find.ts";
import { saidFiles } from "../speech/find.ts";
import { memberIn } from "./page.ts";
import { ownRow } from "./quota.ts";
import { FILES, type FileRow, chatOnly, foldersOf, pathTo, toFile, toFolder } from "./rows.ts";
import { eyesOf, mayEdit } from "./see.ts";

const MANY = 200;
/** 資料庫一次比對的字不能超過 50 位元組（中文十六個字）。 */
const TERM = 16;
const two = (n: string): string => n.padStart(2, "0");

/** 打的是日期：2026-12-11、2026/12、12/11、12月11日 → 比對「2026-12-11」「2026-12-%」「%-12-11」。不是日期回 null。 */
export function dayLike(term: string): string | null {
  const full = /^(\d{4})[-/.年](\d{1,2})(?:[-/.月](\d{1,2})日?)?月?$/.exec(term);
  if (full) return `${full[1]}-${two(full[2]!)}-${full[3] ? two(full[3]) : "%"}`;
  const day = /^(\d{1,2})[-/月](\d{1,2})日?$/.exec(term);
  return day ? `%-${two(day[1]!)}-${two(day[2]!)}` : null;
}
/** 命中的那一小段：前面 20 個字、後面 60 個字。 */
export function around(text: string, terms: readonly string[]): string {
  const low = text.toLowerCase();
  const at = Math.min(...terms.map((t) => low.indexOf(t)).filter((i) => i >= 0));
  if (!Number.isFinite(at)) return "";
  const from = Math.max(0, at - 20);
  return `${from ? "…" : ""}${text.slice(from, at + 60).replace(/\s+/g, " ").trim()}${at + 60 < text.length ? "…" : ""}`;
}

/** GET /locker/search?q=&scope=mine|all&owner=：owner＝現在打開的是誰的（沒寫是自己）。範圍沒寫就照上次選的。 */
export async function searchFiles(c: Ctx): Promise<LockerSearch> {
  const terms = [...new Set((c.q("q") ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean).map((t) => [...t].slice(0, TERM).join("")))].slice(0, 5);
  const [own, owner] = await Promise.all([c.viewer ? ownRow(c, c.viewer.id) : null, c.q("owner") ? memberIn(c, c.q("owner")!) : (c.viewer?.id ?? "")]);
  const scope = c.q("scope") === "all" || (c.q("scope") !== "mine" && own?.scope === "all") || !owner ? "all" : "mine";
  if (!terms.length) return { scope, files: [], folders: [], more: false };
  const me = c.viewer?.id ?? "";
  const args: string[] = [];
  // 逐字稿、文件文字的搜尋暫時不能用，其他的照樣找得到。
  const quiet = (p: Promise<Map<string, { text: string }>>) => p.catch(() => new Map<string, { text: string }>());
  const said = await Promise.all(terms.map(async (t) => {
    const [talk, wrote] = await Promise.all([quiet(saidFiles(c, t, c.viewing ? "" : me)), quiet(wroteFiles(c, t))]);
    return new Map([...wrote, ...talk]);
  }));
  const where = terms.map((t, i) => {
    const [text, day] = [`%${likeText(t)}%`, dayLike(t)];
    args.push(text, text, text, text, JSON.stringify([...said[i]!.keys()]), ...(day ? [day, day, day] : []));
    const hit = [...["f.name", "f.url", "f.body", "t.text"].map((x) => `${x} LIKE ? ESCAPE '\\'`), "f.id IN (SELECT value FROM json_each(?))"];
    // 上傳的日期存的是世界時間，要換成台灣的哪一天再比。
    return `(${[...hit, ...(day ? ["t.happened_on LIKE ?", "f.taken_on LIKE ?", "date(f.created_at, '+8 hours') LIKE ?"] : [])].join(" OR ")})`;
  });
  const found = await rows<FileRow & { body: string; words: string | null }>(
    c.db,
    `${FILES.replace(/\n FROM /, ", f.body, t.text AS words\n FROM ")} WHERE ${scope === "mine" ? "f.owner_id = ?" : "f.owner_id <> 'depot' AND (f.pending = 0 OR f.owner_id = ?)"} AND f.deleted_at IS NULL AND ${where.join(" AND ")} ORDER BY f.created_at DESC LIMIT ${MANY * 3}`,
    scope === "mine" ? owner : me, ...args,
  );
  const eyes = await eyesOf(c, found);
  const seen = found.filter((x) => eyes.can(x) && ((x.owner_id === me && !c.viewing) || !chatOnly(x)));
  const top = seen.slice(0, MANY);
  const owners = [...new Set(top.map((x) => x.owner_id))];
  const [who, folders, here] = await Promise.all([
    peersOf(c, owners),
    rows<{ id: string; name: string; owner_id: string; level: string; rule_json: string | null }>(c.db, "SELECT id, name, owner_id, level, rule_json FROM locker_folders WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify([...new Set(top.map((x) => x.folder_id))])),
    owner ? foldersOf(c, owner) : [],
  ]);
  const see = await eyesOf(c, [...folders, ...here]);
  const inside = new Map(folders.filter((f) => see.can(f)).map((f) => [f.id, f.name]));
  return {
    scope,
    files: await Promise.all(top.map(async (x): Promise<LockerHit> => {
      const snippet = around(x.body, terms) || around(x.words ?? "", terms) || (said.find((m) => m.has(x.id))?.get(x.id)!.text ?? "");
      return { ...(await toFile(c.env, x, mayEdit(c.viewer, x.owner_id))), by: who.get(x.owner_id)!.name, where: inside.get(x.folder_id) ?? "", ...(snippet ? { snippet } : {}) };
    })),
    // 現在打開的這一櫃，名稱符合的資料夾也列出來。
    folders: here.filter((f) => pathTo(here, f.id).every((p) => see.can(p)) && terms.every((t) => f.name.toLowerCase().includes(t))).map((f) => toFolder(f)),
    more: seen.length > MANY || found.length === MANY * 3,
  };
}

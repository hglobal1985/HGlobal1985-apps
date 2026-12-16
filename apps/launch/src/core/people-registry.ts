/**
 * 非會員上台者 ↔ 中央「非會員人名簿」（串接指令 2026-12-11.7，三、22 與六、74；杜杜龍 2026-12-11 決定）。
 * - 正本在中央：行動大學不再保存非會員上台者的基本資料欄位，只記「上台者名字 → person_id」對照（sharer_people）。
 * - 讀（任何人都能看，訪客也行）：core/sharers.ts 的 sharerDefaultsOf（POST /v1/people/lookup，快取 10 分鐘）。
 * - 寫（只有超級管理員本人的會員 Token；非 200 一律當作沒有權限）：預設基本資料面板、改名、職稱彙整、綁定會員、一次性搬家。
 * - 搬家（一次性）：先把 sharer_defaults（與 sharer_links、sharer_people）照每週備份格式備份到 R2 的 backups-once/，
 *   再用 POST /v1/people/import（一次最多 500 筆）匯入；已綁定會員的跳過。結果記在 ui_settings 的 people_migration。
 */
import { fail, type Ctx, type Session } from "./base.ts";
import { nameKey, parseSharerDefaults, rememberPerson, SHARER_DEFAULT_KEYS, type SharerDefaults } from "./sharers.ts";
import { parseExtraSharers } from "./course-fields.ts";
import { APP_ID, PEOPLE_FIELD, peopleCall, peopleError, toPerson, FIELD_OF_PEOPLE } from "../central.ts";
import { exportBackup } from "../../../../packages/server-shared/src/weekly-backup.ts";

const MAX_TITLES = 20;
const MAX_ALIASES = 20;
/** 職稱文字拆成多個（「、」「,」隔開）。 */
export const splitTitles = (s: string) => s.split(/[,，、]+/).map((t) => t.trim()).filter(Boolean);

/** 其他寫法：陣列或一行一個的文字 → 去空白、去重複、去掉和正式名字一樣的，最多 20 個。 */
export function cleanAliases(raw: unknown, displayName: string): string[] {
  const list = Array.isArray(raw) ? raw.map((x) => String(x ?? "")) : String(raw ?? "").split(/\n+/);
  const out: string[] = [];
  const seen = new Set([nameKey(displayName)]);
  for (const a of list) {
    const t = a.trim().replace(/\s+/g, " ").slice(0, 50);
    const k = nameKey(t);
    if (!t || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= MAX_ALIASES) break;
  }
  return out;
}

/**
 * 新增到人名簿的內容（搬家欄位對照，寫進 PR 與規則）：display_name＝這位上台者在行動大學顯示的名字（有真實姓名就用真實姓名，
 * 教材上也是顯示它），上台者名字不一樣時放進其他寫法（之後用上台者名字查得到）；其餘欄位照對照表，**空的不送**。
 * legal→legal_name、title→job_title（多個）、rank→rank、system→education_system、center→education_center、
 * plat→upline_platinum、diam→upline_diamond、amg→after_meeting_group、join→join_date、nonAmway→non_amway。
 */
export function personBody(name: string, d: Partial<SharerDefaults> | undefined, extra: { aliases?: string[]; titles?: string[] } = {}): Record<string, unknown> {
  const legal = (d?.legal ?? "").trim();
  const display = (legal || name.trim()).slice(0, 50);
  const body: Record<string, unknown> = { display_name: display };
  const aliases = cleanAliases([name, ...(extra.aliases ?? [])], display);
  if (aliases.length) body.aliases = aliases;
  for (const k of SHARER_DEFAULT_KEYS) {
    if (k === "title") continue;
    const v = (d?.[k] ?? "").trim();
    if (v) body[PEOPLE_FIELD[k]!] = v;
  }
  const titles = (extra.titles ?? splitTitles(d?.title ?? "")).slice(0, MAX_TITLES);
  if (titles.length) body.job_title = titles;
  if (d?.nonAmway) body.non_amway = true;
  return body;
}

/** 搬家狀態（ui_settings 的 people_migration）：沒有＝還沒搬。 */
export type PeopleMigration = {
  at: string;
  by: string;
  /** 備份放在 R2 的哪個資料夾。 */
  backup: string;
  backupRows: number;
  total: number;
  created: number;
  updated: number;
  skippedBound: number;
  skippedAlready: number;
  failed: { name: string; field: string; reason: string; message: string }[];
  /** 本地 sharer_defaults 已清掉的時間（杜杜龍同意後才清）。 */
  clearedAt?: string | null;
};
export async function peopleMigration(ctx: Ctx): Promise<PeopleMigration | null> {
  const row = await ctx.db.prepare("SELECT value FROM ui_settings WHERE key = 'people_migration'").first<{ value: string }>().catch(() => null);
  if (!row) return null;
  try {
    return JSON.parse(row.value) as PeopleMigration;
  } catch {
    return null;
  }
}
async function saveMigration(ctx: Ctx, m: PeopleMigration) {
  await ctx.db.prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES ('people_migration', ?1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = ?1, updated_at = excluded.updated_at").bind(JSON.stringify(m)).run();
}

/** 這位登入者能不能寫人名簿（中央的超級管理員本人）；不能就丟 403。 */
export function requirePeopleWriter(s: Session): Extract<Session, { kind: "central" }> {
  if (s.kind !== "central" || !s.roles.includes("super_admin")) return fail(403, "forbidden", "沒有權限修改人名簿（只有超級管理員）");
  return s;
}

/** 教材上手動填的職稱（第一位與其他分享者）：名字鍵 → 職稱（依出現順序、不重複）。 */
export async function lessonTitles(ctx: Ctx, keys?: Set<string>): Promise<Map<string, { name: string; titles: string[] }>> {
  const rows = (await ctx.db.prepare("SELECT sharer, sharer_title, extra_sharers FROM lessons WHERE (sharer <> '' AND sharer_title <> '') OR (extra_sharers <> '[]' AND extra_sharers <> '')").all<{ sharer: string; sharer_title: string; extra_sharers: string }>()).results;
  const out = new Map<string, { name: string; titles: string[] }>();
  const add = (name: string, title: string) => {
    const k = nameKey(name.trim());
    if (!k || !title.trim() || (keys && !keys.has(k))) return;
    const e = out.get(k) ?? { name: name.trim(), titles: [] };
    for (const t of splitTitles(title)) if (!e.titles.includes(t)) e.titles.push(t);
    out.set(k, e);
  };
  for (const r of rows) {
    if (r.sharer && r.sharer_title) add(r.sharer, r.sharer_title);
    for (const x of parseExtraSharers(r.extra_sharers)) if (x.name && x.title) add(x.name, x.title);
  }
  return out;
}

/** 單一人寫回中央用的 body：和 cur（中央目前的值）比，只送改了的欄位（空值＝清空，送 null）。 */
export function changedFields(cur: Partial<SharerDefaults> & { aliases?: string[] }, next: SharerDefaults, aliases: string[] | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of SHARER_DEFAULT_KEYS) {
    if (k === "title") {
      const a = splitTitles(cur.title ?? "");
      const b = splitTitles(next.title);
      if (a.join("\u0001") !== b.join("\u0001")) out.job_title = b.length ? b.slice(0, MAX_TITLES) : null;
      continue;
    }
    const a = (cur[k] ?? "").trim();
    const b = next[k].trim();
    if (a !== b) out[PEOPLE_FIELD[k]!] = b || null;
  }
  if (!!cur.nonAmway !== next.nonAmway) out.non_amway = next.nonAmway;
  if (aliases && (cur.aliases ?? []).join("\u0001") !== aliases.join("\u0001")) out.aliases = aliases;
  return out;
}

/** 中央回的這一筆 → 名字鍵對照要記的 person_id（POST 回 201 與這一筆；有的版本包在 person 裡）。 */
export function personIdOf(body: Record<string, unknown> | null): string | null {
  const p = toPerson((body?.person as unknown) ?? body);
  return p?.personId ?? null;
}

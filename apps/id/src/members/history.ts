/** 後台「變更紀錄」：每一次改變用中文列出來（誰、改了誰、哪一欄從什麼變成什麼），可以用名字找、可以整批復原。 */
import type { ChangeStep as Step, Change } from "../../../../packages/shared/src/id-api.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import { appsOf } from "../apps.ts";
import type { Ctx } from "../env.ts";
import { canUndo } from "../lib/changes.ts";
import { rows } from "../lib/db.ts";
import { WHAT, whatLabel } from "../lib/what.ts";
import { type FieldBook, fieldBook, IDENTITY_LABEL } from "./fields.ts";
import { type Book, placeBook, rankName, unitName } from "./place.ts";
import { EACH, mayUndo } from "./undo.ts";
import { FOUNDER_LABEL, ROLE_LABEL } from "../../../../packages/shared/src/member.ts";
import type { SqlValue } from "../../../../packages/shared/src/cloud.ts";
export type { Change };

/** 資料庫的欄位叫什麼。沒寫在這裡的是內部用的，不列出來。 */
const COLUMN: Record<string, string> = {
  "persons.name": "名字", "persons.short": "顯示短名", "persons.legal_name": "本名", "persons.avatar": "頭像", "persons.country": "國家", "persons.identity": "身分", "persons.passed": "審核通過", "persons.system": "系統", "persons.system_text": "系統（自己填的）", "persons.unit": "中心",
  "persons.unit_text": "中心（自己填的）", "persons.rank_own": "自己的獎銜", "persons.badge_set": "獎章樣式", "persons.titles_json": "傳統職業", "persons.founder": FOUNDER_LABEL, "persons.since": "加入年份", "persons.number_unknown": "不知道會員編號", "persons.indexable": "給搜尋引擎收錄", "persons.state": "帳號狀態", "persons.registered": "已註冊",
  "dists.rank": "獎銜", "dists.rank_mode": "夫妻獎銜", "dists.label": "夫妻合寫", "dists.first_id": "夫妻誰在前", "dists.code_first": "夫妻誰是 -1", "dist_numbers.number": "會員編號", "uplines.target_id": "上手", "uplines.text": "上手", "uplines.state": "上手狀態", "requests.state": "審核",
  "units.name": "名稱", "units.active": "啟用", "units.parent": "屬於哪個系統", "units.hglobal": "算寰宇", "units.merged_into": "併進", "ranks.name": "獎銜名稱", "ranks.level": "獎銜高低", "ranks.active": "啟用", "badges.version": "獎章圖", "badge_sets.name": "樣式名稱", "badge_sets.is_default": "預設樣式",
  "fields.label": "欄位名稱", "fields.active": "啟用", "fields.shown": "預設公開", "fields.help": "說明", "fields.options_json": "選項", "terms.term": "詞", "social_platforms.name": "平台名稱", "social_links.url": "社群連結", "settings.value_json": "設定",
  "apps.name": "App 名稱", "apps.state": "App 狀態", "apps.why": "原因", "apps.url": "網址", "apps.fields_json": "可以查的資料", "apps.callback": "轉回網址", "apps.origins_json": "網頁版網址", "apps.hook_url": "通知網址", "apps.day_limit": "一天上限", "features.settings_json": "共用功能設定", "feature_apps.joined": "參加",
  "invite_cards.name": "邀請卡", "helpers.label": "負責範圍", "name_merges.to_label": "併進", "name_links.target_id": "是哪一位", "name_links.state": "認名字", "roles.role": "職務",
};
const WORDS: Record<string, Record<string, string>> = {
  "persons.identity": IDENTITY_LABEL, "persons.state": { ok: "正常", off: "停用", gone: "已刪除" }, "dists.rank_mode": { shared: "一起用較高的", separate: "各自維持" }, "requests.state": { waiting: "等待審核", approved: "通過", rejected: "退回", replaced: "被新的取代", withdrawn: "收回" },
  "uplines.state": { linked: "已接上", text: "只有名字", none: "無", unknown: "不知道", varies: "不固定", refused: "本人說不是" }, "apps.state": { on: "開著", paused: "暫停登入", off: "停用" }, "name_links.state": { waiting: "等你決定", yes: "是", no: "不是" },
};
const ONOFF = new Set(["persons.passed", "persons.founder", "persons.number_unknown", "persons.indexable", "persons.registered", "units.active", "units.hglobal", "ranks.active", "fields.active", "fields.shown", "badge_sets.is_default", "feature_apps.joined"]);
const PERSON = new Set(["uplines.target_id", "dists.first_id", "dists.code_first", "name_links.target_id"]);
const UPLINE: Record<string, string> = { referrer: "推薦人", platinum: "上手白金", diamond: "上手鑽石", crown: "上手皇冠大使", meeting: "會後會小組" };

type Raw = { id: number; batch: string; what: string; member_id: string | null; tbl: string; row_json: string; old_json: string | null; new_json: string | null; by_id: string | null; app: string | null; at: string; undone_at: string | null };
export type HistoryQuery = { /** people＝人做的（預設）、system＝系統自己做的、all＝都看。 */ by?: string; text?: string; member?: string; what?: string; app?: string; before?: string; limit?: number };

/** 給一個人看的字：編號換成名字、代號換成中文。 */
type Look = { b: Book; f: FieldBook; names: Map<string, string> };
function wordOf(k: string, v: SqlValue | undefined, l: Look): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (ONOFF.has(k)) return v === 1 ? "是" : "否";
  if (WORDS[k]) return WORDS[k][String(v)] ?? String(v);
  if (PERSON.has(k)) return l.names.get(String(v)) ?? "（已不在）";
  if (k === "persons.unit" || k === "persons.system" || k === "units.parent" || k === "units.merged_into") return unitName(l.b, String(v)) ?? String(v);
  if (k === "dists.rank" || k === "persons.rank_own") return rankName(l.b, String(v)) ?? String(v);
  if (k === "persons.avatar") return "有";
  if (k.endsWith("_json") || k === "field_values.value_json") {
    const x = JSON.parse(String(v)) as unknown;
    return Array.isArray(x) ? x.map(String).join("、") || null : typeof x === "object" && x ? "（設定內容）" : String(x);
  }
  return String(v);
}
function stepsOf(x: Raw, l: Look): Step[] {
  const key = JSON.parse(x.row_json) as Record<string, SqlValue>;
  const [a, z] = [x.old_json, x.new_json].map((j) => (j ? (JSON.parse(j) as Record<string, SqlValue>) : {})) as [Record<string, SqlValue>, Record<string, SqlValue>];
  if (!x.tbl) return [];
  if (x.tbl === "field_values" || x.tbl === "field_shown") {
    const field = l.f.map.get(String(key.key))?.label ?? String(key.key);
    return x.tbl === "field_values" ? [{ field, from: wordOf("field_values.value_json", a.value_json, l), to: wordOf("field_values.value_json", z.value_json, l) }] : [{ field: `${field}（公開）`, from: showWord(a.shown), to: showWord(z.shown) }];
  }
  if (x.tbl === "roles") return [{ field: "職務", from: x.old_json ? roleWord(key, l) : null, to: x.new_json ? roleWord(key, l) : null }];
  if (x.tbl === "uplines") return [{ field: UPLINE[String(key.kind)] ?? "上手", from: uplineWord(a, l), to: uplineWord(z, l) }];
  return [...new Set([...Object.keys(a), ...Object.keys(z)])].flatMap((c) => {
    const k = `${x.tbl}.${c}`;
    const [from, to] = [wordOf(k, a[c], l), wordOf(k, z[c], l)];
    return COLUMN[k] && from !== to ? [{ field: COLUMN[k], from, to }] : [];
  });
}
const showWord = (v: SqlValue | undefined): string | null => (v === undefined || v === null ? null : v === 1 ? "公開" : "隱藏");
const roleWord = (key: Record<string, SqlValue>, l: Look): string => `${key.unit ? `${unitName(l.b, String(key.unit)) ?? key.unit} ` : ""}${(ROLE_LABEL as Record<string, string>)[String(key.role)] ?? key.role}`;
const uplineWord = (r: Record<string, SqlValue>, l: Look): string | null => (r.target_id ? (l.names.get(String(r.target_id)) ?? null) : (wordOf("uplines.text", r.text, l) ?? (r.state && r.state !== "text" ? wordOf("uplines.state", r.state, l) : null)));

/** 名字找人：做的人或被改的人是他。 */
async function peopleNamed(c: Ctx, text: string): Promise<string[]> {
  const n = norm(text);
  return n ? (await rows<{ id: string }>(c.roster, "SELECT DISTINCT member_id AS id FROM person_names WHERE norm >= ? AND norm < ? LIMIT 50", n, `${n}\u{10ffff}`)).map((x) => x.id) : [];
}
/** App 的動作（鑰匙、停用、刪除登記）：寫出是哪一款。 */
function appSaid(x: Raw, apps: ReadonlyMap<string, { name: string }>): string {
  if (!x.what.startsWith("app.")) return "";
  const z = (x.new_json ? JSON.parse(x.new_json) : {}) as { app?: string; name?: string; stop?: boolean };
  const id = x.tbl === "apps" ? (JSON.parse(x.row_json) as { id?: string }).id : z.app;
  const name = id && (apps.get(id)?.name ?? z.name ?? id);
  return name ? `：${name}${z.stop ? "（停掉一把）" : ""}` : "";
}
const STEPS = 12;
export async function changeList(c: Ctx, q: HistoryQuery, me: { id: string; boss: boolean }): Promise<{ list: Change[]; next: string | null; what: { code: string; label: string }[] }> {
  const limit = Math.min(100, Math.max(1, Math.trunc(q.limit ?? 50)));
  const [args, where]: [SqlValue[], string[]] = [[], []];
  const add = (sql: string, ...v: SqlValue[]): void => void (where.push(sql), args.push(...v));
  if (q.before) add("x.id < ?", Number(q.before) || 0);
  if (q.member) add("x.member_id = ?", q.member);
  if (q.what) add("x.what = ?", q.what);
  if (q.app) add("x.app = ?", q.app);
  if (q.by === "system") add("x.by_id IS NULL");
  else if (q.by !== "all") add("x.by_id IS NOT NULL");
  if (q.text) {
    const ids = JSON.stringify(await peopleNamed(c, q.text));
    add("(x.member_id IN (SELECT value FROM json_each(?)) OR x.by_id IN (SELECT value FROM json_each(?)))", ids, ids);
  }
  // 一次動作可能改了幾百筆：先看最近的幾千筆是哪些動作，再把這一頁的幾次整批拿出來
  const index = q.member ? "changes_member" : q.what ? "changes_what" : null;
  const heads = await rows<{ batch: string; id: number }>(c.roster, `SELECT batch, MIN(id) AS id FROM (SELECT x.batch, x.id FROM changes x ${index ? `INDEXED BY ${index}` : ""} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY x.id DESC LIMIT 3000) GROUP BY batch ORDER BY id DESC LIMIT ?`, ...args, limit + 1);
  const page = heads.slice(0, limit);
  // 看某一位的：批次修改的那幾次只拿他自己的那幾筆
  const only = q.member ?? "";
  const [list, counts, b, f, apps] = await Promise.all([
    rows<Raw>(c.roster, `SELECT x.id, x.batch, x.what, x.member_id, x.tbl, x.row_json, x.old_json, x.new_json, x.by_id, x.app, x.at, x.undone_at FROM json_each(?) j CROSS JOIN changes x ON x.id IN (SELECT id FROM changes WHERE batch = j.value AND (? = '' OR what <> '${EACH}' OR member_id = ?) ORDER BY id LIMIT 60) ORDER BY x.id`, JSON.stringify(page.map((x) => x.batch)), only, only),
    rows<{ batch: string; n: number; people: number; back: number }>(c.roster, "SELECT x.batch, COUNT(*) AS n, COUNT(DISTINCT x.member_id) AS people, SUM(x.undone_at IS NOT NULL) AS back FROM json_each(?) j CROSS JOIN changes x ON x.batch = j.value GROUP BY x.batch", JSON.stringify(page.map((x) => x.batch))),
    placeBook(c), fieldBook(c), appsOf(c),
  ]);
  const ids = new Set(list.flatMap((x) => [x.member_id, x.by_id, ...[x.old_json, x.new_json].flatMap((j) => (j && ["uplines", "dists", "name_links"].includes(x.tbl) ? Object.values(JSON.parse(j) as Record<string, SqlValue>).filter((v): v is string => typeof v === "string") : []))]).filter((x): x is string => !!x));
  const names = new Map((await rows<{ id: string; name: string }>(c.roster, "SELECT id, display AS name FROM persons WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify([...ids]))).map((x) => [x.id, x.name]));
  const look: Look = { b, f, names };
  return {
    what: Object.entries(WHAT).map(([code, label]) => ({ code, label })),
    next: heads.length > limit ? String(page.at(-1)!.id) : null,
    list: page.map(({ batch }) => {
      const mine = list.filter((x) => x.batch === batch);
      const [x, n] = [mine[0]!, counts.find((y) => y.batch === batch)!];
      const each = x.what === EACH;
      const alone = each && !!only;
      // 批次修改可以只退其中幾位：全部都退了才算退回
      const undone = each && !alone && n.back < n.n ? null : x.undone_at;
      const steps = mine.flatMap((y) => stepsOf(y, look).map((s) => (each && !alone && y.member_id ? { ...s, who: names.get(y.member_id) ?? "（已不在）" } : s)));
      const members = [...new Set(mine.map((y) => y.member_id).filter((y): y is string => !!y))];
      return {
        batch, what: x.what, label: whatLabel(x.what) + appSaid(x, apps), at: x.at, by: x.by_id ? { id: x.by_id, name: names.get(x.by_id) ?? "（已不在）" } : null, members: members.slice(0, 5).map((m) => ({ id: m, name: names.get(m) ?? "（已不在）" })), people: n.people,
        app: x.app ? (apps.get(x.app)?.name ?? x.app) : null, steps: steps.slice(0, STEPS), more: Math.max(0, steps.length - STEPS) + (alone ? 0 : Math.max(0, n.n - mine.length)), undone, canUndo: !undone && canUndo(x.what) && mine.some((y) => y.tbl !== "") && mayUndo(me, mine),
      };
    }),
  };
}

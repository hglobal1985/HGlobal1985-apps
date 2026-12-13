/**
 * 審核人員規則（杜杜龍 2026-12-13）：取代舊的「審核群組」，改用四種組別指定誰審核哪些學員的報名，每組可以多位審核人員：
 * 相同中心（center）、相同會後會小組白金領導人（after_meeting_group）、相同上手白金（upline_platinum）、相同上手鑽石（upline_diamond）。
 * 資料表 reviewer_rules（migration 0241）只存規則本身；學員的上手、會後會小組不存，每次即時向會員中心讀（只放記憶體 10 分鐘）。
 * 名字比對不分大小寫、全半形、空白（normName）；在「審核人員 › 可能是同一個人」或協助窗口合併過的寫法也算同一人（name_aliases，杜杜龍 2026-12-13 選 C）。
 */
import { centerKey, lookupAfterMeeting, lookupUplines } from "../central.ts";
import type { D1Database } from "../d1.ts";
import type { Ctx } from "./base.ts";
import { aliasMap } from "./name-merge.ts";

export const RULE_KINDS = ["center", "after_meeting_group", "upline_platinum", "upline_diamond"] as const;
export type RuleKind = (typeof RULE_KINDS)[number];
export const RULE_LABEL: Record<RuleKind, string> = { center: "相同中心", after_meeting_group: "相同會後會小組", upline_platinum: "相同上手白金", upline_diamond: "相同上手鑽石" };
export const isRuleKind = (k: unknown): k is RuleKind => typeof k === "string" && (RULE_KINDS as readonly string[]).includes(k);
export const normName = (s: string) => s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

type RuleRow = { kind: RuleKind; value: string; member_sub: string; member_name: string };

/** 一位學員的組別值（已正規化；null＝沒有資料）。 */
type Attrs = { center: string | null; after_meeting_group: string | null; upline_platinum: string | null; upline_diamond: string | null };

/** 一批學員的上手／會後會小組（即時向中央讀；讀不到＝null）。 */
async function attrsOf(secret: string | undefined, subs: string[], kinds: Set<RuleKind>): Promise<Map<string, Omit<Attrs, "center">>> {
  const out = new Map<string, Omit<Attrs, "center">>();
  if (!subs.length) return out;
  const [upl, amg] = await Promise.all([
    kinds.has("upline_platinum") || kinds.has("upline_diamond") ? lookupUplines(secret, subs).catch(() => undefined) : undefined,
    kinds.has("after_meeting_group") ? lookupAfterMeeting(secret, subs).catch(() => undefined) : undefined,
  ]);
  for (const sub of subs) {
    const u = upl?.get(sub);
    const a = amg?.get(sub);
    out.set(sub, { upline_platinum: u?.platinum ? normName(u.platinum) : null, upline_diamond: u?.diamond ? normName(u.diamond) : null, after_meeting_group: a ? normName(a) : null });
  }
  return out;
}

/** 名字換成合併後保留的寫法（沒合併過就照原樣）。 */
type Canon = Map<string, string>;
const canon = (al: Canon | undefined, kind: RuleKind, v: string) => al?.get(`${kind}|${v}`) ?? v;
const ruleMatches = (r: { kind: RuleKind; value: string }, a: Attrs, al?: Canon) => {
  const v = a[r.kind];
  if (!v) return false;
  if (r.kind === "center") return v === centerKey(r.value);
  return canon(al, r.kind, v) === canon(al, r.kind, normName(r.value));
};

/**
 * 這位審核人員負責的報名：centers＝負責的中心（center_key）；orderIds＝用上手／會後會小組比對出來的報名編號
 * （只看最近一年、要審核的報名，最多 1000 筆）；ruled＝至少有一條規則（就算目前沒有報名也能打開審核頁）。
 */
export async function ruleScope(ctx: Ctx, sub: string): Promise<{ ruled: boolean; centers: string[]; orderIds: string[] }> {
  const rules = (await ctx.db.prepare("SELECT kind, value, member_sub, member_name FROM reviewer_rules WHERE member_sub = ?").bind(sub).all<RuleRow>()).results;
  if (!rules.length) return { ruled: false, centers: [], orderIds: [] };
  const centers = [...new Set(rules.filter((r) => r.kind === "center").map((r) => centerKey(r.value)))];
  const named = rules.filter((r) => r.kind !== "center");
  if (!named.length) return { ruled: true, centers, orderIds: [] };
  const since = new Date(Date.now() - 365 * 86400_000).toISOString();
  const orders = (
    await ctx.db
      .prepare("SELECT id, member_sub FROM orders WHERE (needs_review = 1 OR join_method <> '') AND member_sub IS NOT NULL AND created_at >= ? ORDER BY created_at DESC LIMIT 1000")
      .bind(since)
      .all<{ id: string; member_sub: string }>()
  ).results;
  const [attrs, al] = await Promise.all([attrsOf(ctx.env.CENTRAL_SERVICE_SECRET, [...new Set(orders.map((o) => o.member_sub))], new Set(named.map((r) => r.kind))), aliasMap(ctx.db)]);
  const orderIds = orders.filter((o) => {
    const a = attrs.get(o.member_sub);
    return !!a && named.some((r) => ruleMatches(r, { center: null, ...a }, al));
  }).map((o) => o.id);
  return { ruled: true, centers, orderIds };
}

/** 依規則負責這位學員報名的審核人員（通知與每日待辦用）。memo：一次算很多筆時共用查詢。 */
export async function ruleReviewerSubs(db: D1Database, secret: string | undefined, o: { centerKey: string | null; memberSub?: string | null }, memo?: Map<string, Promise<unknown>>): Promise<string[]> {
  const load = () => db.prepare("SELECT kind, value, member_sub, member_name FROM reviewer_rules").all<RuleRow>().then((r) => r.results);
  const rules = (memo ? ((memo.get("rr:all") ?? memo.set("rr:all", load()).get("rr:all")!) as Promise<RuleRow[]>) : load()) as Promise<RuleRow[]>;
  const all = await rules;
  if (!all.length) return [];
  const kinds = new Set(all.filter((r) => r.kind !== "center").map((r) => r.kind));
  const a = o.memberSub && kinds.size ? (await attrsOf(secret, [o.memberSub], kinds)).get(o.memberSub) : undefined;
  const attrs: Attrs = { center: o.centerKey, after_meeting_group: a?.after_meeting_group ?? null, upline_platinum: a?.upline_platinum ?? null, upline_diamond: a?.upline_diamond ?? null };
  const al = kinds.size ? await (memo ? ((memo.get("rr:alias") ?? memo.set("rr:alias", aliasMap(db)).get("rr:alias")!) as Promise<Canon>) : aliasMap(db)) : undefined;
  return [...new Set(all.filter((r) => ruleMatches(r, attrs, al)).map((r) => r.member_sub))];
}

/** 設定頁用：全部規則，依組別、值分組。 */
export type RuleGroup = { kind: RuleKind; value: string; reviewers: { sub: string; name: string }[] };
export async function listRules(db: D1Database): Promise<{ kinds: { kind: RuleKind; label: string }[]; groups: RuleGroup[] }> {
  const rows = (await db.prepare("SELECT kind, value, member_sub, member_name FROM reviewer_rules ORDER BY kind, value, created_at").all<RuleRow>()).results;
  const map = new Map<string, RuleGroup>();
  for (const r of rows) {
    const k = `${r.kind}\u0000${r.value}`;
    if (!map.has(k)) map.set(k, { kind: r.kind, value: r.value, reviewers: [] });
    map.get(k)!.reviewers.push({ sub: r.member_sub, name: r.member_name });
  }
  return { kinds: RULE_KINDS.map((kind) => ({ kind, label: RULE_LABEL[kind] })), groups: [...map.values()] };
}

/** 課程遮罩上的「審核窗口」：這位學員依規則的審核人員名字（最多 3 位），沒有規則就空。 */
export async function reviewDeskLine(ctx: Ctx, memberSub: string | null, centerKeyOf: string | null, centerLabel: string | null): Promise<string> {
  if (!memberSub) return "";
  const all = (await ctx.db.prepare("SELECT kind, value, member_sub, member_name FROM reviewer_rules").all<RuleRow>()).results;
  if (!all.length) return "";
  const kinds = new Set(all.filter((r) => r.kind !== "center").map((r) => r.kind));
  const [a, al] = kinds.size ? await Promise.all([attrsOf(ctx.env.CENTRAL_SERVICE_SECRET, [memberSub], kinds).then((m) => m.get(memberSub)), aliasMap(ctx.db)]) : [undefined, undefined];
  const attrs: Attrs = { center: centerKeyOf, after_meeting_group: a?.after_meeting_group ?? null, upline_platinum: a?.upline_platinum ?? null, upline_diamond: a?.upline_diamond ?? null };
  const hit = all.filter((r) => ruleMatches(r, attrs, al));
  if (!hit.length) return "";
  const first = hit[0]!;
  const who = [...new Set(hit.map((r) => r.member_name).filter(Boolean))].slice(0, 3).join("、");
  const where = first.kind === "center" ? centerLabel || first.value : `${RULE_LABEL[first.kind].replace("相同", "")}「${first.value}」`;
  return who ? `審核窗口：${where}的審核人員是${who}` : "";
}

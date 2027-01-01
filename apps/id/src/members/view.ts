/** 把一個人的資料整理成畫面要的樣子：本人看的（me/profile）、大家看的（card/page）、後台看的。 */
import type { CoupleView, EditValue, FieldView, FormView, PageView, ProfileView } from "../../../../packages/shared/src/id-api.ts";
import { type LifeChart, lifeChartOf, zodiacSign } from "./astro.ts";
import { countryName, countryOptions, numberCountries } from "./countries.ts";
import { pairCodes } from "./couples.ts";
import { type Field, type FieldBook, fits, type Identity, IDENTITY_LABEL, NONE, REFERRAL_DETAIL, REFERRALS, UNKNOWN } from "./fields.ts";
import { isNoName, noNameMark } from "./names.ts";
import type { NumberEntry } from "./number.ts";
import { type Person, titlesOf } from "./person.ts";
import { isOurs, type Book, centerOf, pickName, rankName, systemOf, unitAt } from "./place.ts";
import { REQUIRED } from "./rules.ts";
import { missingFor } from "./save.ts";
import { shortRank } from "./rank-names.ts";
import { uplineText } from "./uplines.ts";
export type { EditValue, ProfileView };


/** 一欄現在的值。 */
export function valueOf(f: Field, x: Person, b: Book): { value: EditValue; text: string | null } {
  const plain = (v: string | string[] | null): { value: EditValue; text: string | null } => ({ value: v, text: v === null || !v.length ? null : Array.isArray(v) ? v.join("、") : optionText(f, v) });
  if (f.where === "private") return plain(x.secret.get(f.key) ?? null);
  if (f.where === "upline") {
    const u = x.uplines[f.kind!];
    const text = uplineText(f.kind!, u);
    return { value: u ? { id: u.state === "linked" || u.state === "text" ? u.target_id : null, text } : null, text };
  }
  if (f.key === "education_system") return place(b, systemOf(x.p));
  if (f.key === "education_center") return place(b, centerOf(x.p));
  if (f.key === "rank") {
    const code = x.p.rank_own ?? x.dist.rank;
    return { value: code, text: code === "none" ? NONE : rankName(b, code) };
  }
  if (f.col === "titles_json") return plain(titlesOf(x));
  if (f.where === "person") {
    const v = x.p[f.col as "legal_name" | "since" | "country"] ?? null;
    if (f.key === "legal_name" && x.p.registered === 0) return plain(x.p.name);
    return f.type === "country" ? { value: v, text: countryName(v) } : plain(v);
  }
  return plain((x.values.get(f.key) as string | string[] | undefined) ?? f.first ?? null);
}
const place = (b: Book, p: { id: string | null; text: string | null }) => ({ value: p.id || p.text ? p : null, text: pickName(b, p) });
const optionText = (f: Field, v: string): string => f.options?.find((o) => o.value === v)?.label ?? v;

export const isShown = (f: Field, x: Person): boolean => !!f.fixed || (!f.mine && (x.shown.get(f.key) ?? f.shown));
/** 會員編號：給人看的寫法。 */
export const numberText = (n: NumberEntry): string => (n.country === "TW" ? n.number : `${n.number}（${countryName(n.country) ?? n.country}）`);

export const coupleOf = (x: Person): CoupleView =>
  x.mate ? { id: x.mate.id, name: x.mate.display, avatar: x.mate.avatar, registered: x.mate.registered === 1, since: x.dist.bound_at, mode: x.dist.rank_mode, first: x.dist.first_id, label: x.dist.label, short: x.p.short, codes: pairCodes(x) } : null;

/** 星座、生命靈數：從生日算，不另外存。 */
export const lifeOf = (birthday: string | null | undefined): { zodiac: string | null; chart: LifeChart | null } | null => (birthday ? { zodiac: zodiacSign(birthday), chart: lifeChartOf(birthday) } : null);

/** 本人（和後台）看的整份資料。 */
export function profileView(x: Person, b: Book, f: FieldBook): ProfileView {
  const fields: Record<string, FieldView> = {};
  for (const d of f.list) {
    if (!d.active) continue;
    const w = d.key === "education_center" ? x.waiting.center : d.key === "rank" ? x.waiting.rank : undefined;
    fields[d.key] = { ...valueOf(d, x, b), shown: isShown(d, x), ...(w ? { waiting: { text: (d.key === "rank" ? rankName(b, w.value) : pickName(b, { id: w.value, text: w.text })) ?? NONE, since: w.created_at } } : {}) };
  }
  return {
    id: x.p.id, name: x.p.display, ...noNameMark(isNoName(x.p)), avatar: x.p.avatar, avatarFrom: x.p.avatar_from, registered: x.p.registered === 1, state: x.p.state, kind: x.p.kind, identity: x.p.identity,
    passed: x.p.passed === 1, passedBy: x.p.passed_by, waiting: Object.keys(x.waiting), missing: missingFor(b, x), needsSetup: x.p.registered === 1 && !x.p.setup_at,
    /** 系統配的代碼打得開頁面，但畫面上不要把那串數字顯示出來。 */
    code: x.code?.code ?? null, codeShown: !!x.code && x.code.kind !== "auto",
    numbers: x.numbers, numberUnknown: x.p.number_unknown === 1, couple: coupleOf(x), fields, life: lifeOf(x.secret.get("birthday")),
    roles: x.roles.map((r) => ({ role: r.role, unit: r.unit, unitName: r.unit ? (unitAt(b, r.unit)?.name ?? null) : null })), founder: x.p.founder === 1, badgeSet: x.p.badge_set, indexable: x.p.indexable === 1, noticeVer: x.p.notice_ver, since: x.p.created_at,
  };
}

/** 大家看得到的個人頁：只有公開的、有填的、這種身分用得到的。獎銜、中心、名字在名片（Card）裡；會員編號不給。 */
export function pageView(x: Person, b: Book, f: FieldBook): PageView {
  const list = f.list.flatMap((d) => {
    if (!d.active || !fits(d, x.p.identity) || !isShown(d, x) || d.key === "legal_name" || d.key === "country") return [];
    const v = valueOf(d, x, b);
    if (v.text === null) return [];
    const value = d.type === "person" || d.type === "tags" ? v.value : undefined;
    return [{ key: d.key, group: d.group, label: d.label, type: d.type, text: d.key === "join_date" ? v.text.slice(0, 4) : v.text, ...(value ? { value } : {}) }];
  });
  const birthday = f.map.get("birthday");
  return {
    fields: list, country: countryName(x.p.country), couple: x.mate ? { id: x.mate.id, name: x.mate.display, registered: x.mate.registered === 1 } : null,
    life: birthday && isShown(birthday, x) ? lifeOf(x.secret.get("birthday")) : null, indexable: x.p.indexable === 1,
  };
}

/** 欄位怎麼排、每一欄怎麼填、有哪些選項：畫面照這一份畫，新增欄位不用改程式。 */
export function formView(b: Book, f: FieldBook, occupations: string[]): FormView {
  const units = (kind: string) => [...b.units.values()].filter((u) => u.kind === kind && u.active && !u.merged_into);
  const systems = units("system");
  const outer = (u: { parent: string | null }): boolean => b.units.get(u.parent ?? "")?.kind === "system" && !isOurs(b, { id: u.parent, text: null });
  return {
    identities: (Object.keys(IDENTITY_LABEL) as Identity[]).map((value) => ({ value, label: IDENTITY_LABEL[value], required: REQUIRED[value] })),
    blocks: f.blocks,
    fields: f.list.filter((d) => d.active).map((d) => ({
      key: d.key, group: d.group, label: d.label, type: d.type, help: d.help ?? null, max: d.max ?? null, items: d.items ?? null, pool: d.pool ?? null, closed: !!d.closed, canHide: !d.fixed && !d.mine, who: d.who ?? null,
      options: d.key === "occupation" ? occupations.map((v) => ({ value: v, label: v })) : (d.options ?? null),
    })),
    /** 系統、中心、獎銜的選單。centers＝寰宇的中心；別的系統自己的中心（安麗公司的各個國家）在 branches，沒有的自動算「無」。 */
    systems: systems.map((u) => ({ id: u.id, name: u.name, ours: u.hglobal === 1 })), centers: units("center").filter((u) => !outer(u)).map((u) => ({ id: u.id, name: u.name })), branches: units("center").filter(outer).map((u) => ({ id: u.id, name: u.name, system: u.parent! })),
    ranks: [...b.ranks.values()].filter((r) => r.active).map((r) => ({ code: r.code, name: r.name, short: shortRank(r.name), level: r.level })), answers: { none: NONE, unknown: UNKNOWN }, referrals: REFERRALS.map((o) => ({ ...o, detail: REFERRAL_DETAIL[o.value] ?? null })), countries: countryOptions(), numberCountries: numberCountries(),
  };
}

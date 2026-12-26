/** 基本資料頁：哪幾欄放在同一列、那一列寫什麼、公開還是隱藏（純計算，測試看 tests/profile.test.ts）。 */
import type { FormView, ProfileView } from "@shared/id-api.ts";
import { twDay } from "@shared/time.ts";
import { fieldsFor } from "../form.ts";
import { hasValue, type Values } from "../inputs/values.ts";

export type Shown = "all" | "some" | "none";
export type Row = {
  /** 第一欄的鍵。 */
  key: string;
  /** 這一列一起改的欄位。 */
  keys: string[];
  label: string;
  text: string | null;
  waiting: string | null;
  /** 必填卻還沒填。 */
  need: boolean;
  /** 不能隱藏的是 null。 */
  shown: Shown | null;
};
/** 一起改才順手的：改了系統就要重選中心、學校和科系是一件事。 */
const TOGETHER: { keys: string[]; label?: string }[] = [
  { keys: ["education_system", "education_center"], label: "系統和中心" },
  { keys: ["app_referral", "app_referral_detail"] },
  { keys: ["university", "university_dept"] },
  { keys: ["grad_school", "grad_dept"] },
  { keys: ["phd_school", "phd_dept"] },
  { keys: ["country", "region", "city"], label: "居住地區" },
];
export const togetherWith = (key: string): string[] => TOGETHER.find((t) => t.keys.includes(key))?.keys ?? [key];

/** 加入那一年是等級 0，過一年加一。 */
export const levelOf = (joined: string, now = twDay()): number => Math.max(0, Number(now.slice(0, 4)) - Number(joined.slice(0, 4)));
const dateSay = (d: string): string => {
  const [y, m, day] = d.split("-").map(Number);
  return `${y} 年 ${m} 月 ${day} 日`;
};
/** 這一欄填了什麼，寫給人看的字。 */
export function sayOf(key: string, p: ProfileView): string | null {
  const f = p.fields[key];
  if (!f || !hasValue(f.value)) return null;
  if (key === "join_date" && typeof f.value === "string") return `${f.value.slice(0, 4)} 年（等級 ${levelOf(f.value)}）`;
  if (key === "birthday" && typeof f.value === "string") return [dateSay(f.value), p.life?.zodiac].filter(Boolean).join("・");
  return f.text;
}
/** 他這種身分看得到的欄位，照後台排的順序，一起改的併成一列。 */
export function rowsOf(form: FormView, p: ProfileView, group: string): Row[] {
  const fields = fieldsFor(form, p.identity);
  const done = new Set<string>();
  return fields.flatMap((f) => {
    if (f.group !== group || done.has(f.key)) return [];
    const keys = togetherWith(f.key).filter((k) => fields.some((x) => x.key === k));
    keys.forEach((k) => done.add(k));
    const canHide = keys.filter((k) => fields.find((x) => x.key === k)!.canHide);
    const open = canHide.filter((k) => p.fields[k]?.shown).length;
    return [
      {
        key: f.key, keys, label: TOGETHER.find((t) => t.keys.includes(f.key))?.label ?? f.label,
        text: keys.map((k) => sayOf(k, p)).filter(Boolean).join("・") || null,
        waiting: keys.map((k) => p.fields[k]?.waiting?.text).filter(Boolean).join("、") || null,
        need: keys.some((k) => p.missing.includes(k)),
        shown: canHide.length ? (open === canHide.length ? "all" : open ? "some" : "none") : null,
      },
    ];
  });
}
export const valuesOf = (p: ProfileView, keys: readonly string[]): Values => Object.fromEntries(keys.map((k) => [k, p.fields[k]?.value ?? null]));
const flat = (v: Values[string]): string => (hasValue(v) ? JSON.stringify(Array.isArray(v) || typeof v === "string" ? v : [v!.id, v!.id ? null : v!.text]) : "");
/** 真的改過的才送：空的和沒填算一樣；選了同一個人、只是名字寫法不同，也算沒改。 */
export const changedOf = (was: Values, now: Values): Values => Object.fromEntries(Object.entries(now).filter(([k, v]) => flat(v) !== flat(was[k] ?? null)));

/** 還差哪幾項（必填沒填的），按了直接去填；身分沒選的先選。 */
export function lackOf(form: FormView, p: ProfileView): { key: string; label: string; why: string }[] {
  if (!p.identity) return [{ key: "who", label: "選你是哪一種", why: "選好才知道要填什麼" }];
  const rows = form.blocks.flatMap((b) => rowsOf(form, p, b.key)).filter((r) => r.need);
  return rows.map((r) => ({ key: r.key, label: r.label, why: r.key === "legal_name" ? "大家看到的名字" : "報名、看課要用到" }));
}

/** 正在等人確認的，寫成一句話；沒有就是 null。 */
export function waitingSay(form: FormView, p: ProfileView): string | null {
  const list = form.fields.flatMap((f) => {
    const w = p.fields[f.key]?.waiting;
    return w ? [`${f.label.replace(/^我的/, "")}「${w.text}」`] : [];
  });
  if (p.waiting.includes("consumer")) list.push("你的會員身分");
  return list.length ? `${list.join("、")}正在等人確認，好了會通知你` : null;
}

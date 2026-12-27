/** 會員清單的篩選和排序（純計算，測試看 tests/members-admin.test.ts）。 */
import type { GonePerson, PersonRow } from "@shared/id-api.ts";
import { FOUNDER_LABEL, KIND_LABEL, type MemberKind, ROLE_CODES, NO_END, ROLE_LABEL, type RoleCode } from "@shared/member.ts";
import { dayText, twDay } from "@shared/time.ts";
import { levelOf } from "../../../account/profile/rows.ts";

export type Only = "" | "waiting" | "legacy" | "coupled" | "founder" | "off";
export type Filters = { text: string; kind: MemberKind | ""; unit: string; system: string; role: RoleCode | ""; min: string; lack: string; only: Only };
export const NONE: Filters = { text: "", kind: "", unit: "", system: "", role: "", min: "", lack: "", only: "" };

export const KIND_CHIPS = [{ key: "" as const, label: "全部" }, ...(["partner", "consumer", "outsider"] as const).map((k) => ({ key: k, label: KIND_LABEL[k] }))];
export const ONLY_CHIPS: { key: Only; label: string }[] = [
  { key: "waiting", label: "正在等審核" }, { key: "legacy", label: "從來沒按過審核" }, { key: "coupled", label: "有綁定夫妻" }, { key: "founder", label: FOUNDER_LABEL }, { key: "off", label: "已停用" },
];
export const LACK_CHIPS = [
  { key: "name", label: "沒填本名" }, { key: "setup", label: "基本資料沒填完" }, { key: "number", label: "沒有會員編號" }, { key: "center", label: "沒有中心" }, { key: "rank", label: "沒有獎銜" },
  { key: "platinum", label: "沒有上手白金" }, { key: "since", label: "沒有加入年份" }, { key: "titles", label: "沒有傳統職業" }, { key: "avatar", label: "沒有大頭照" },
];
export const ROLE_OPTIONS = ROLE_CODES.map((r) => ({ key: r, label: ROLE_LABEL[r] }));

/** 選了哪些 → 送給會員中心的內容。level＝「這個獎銜以上」是第幾級。 */
export const bodyOf = (f: Filters, level: (rank: string) => number | undefined): object => ({
  ...(f.text.trim() ? { text: f.text.trim() } : {}), ...(f.kind ? { kinds: [f.kind] } : {}), ...(f.unit ? { units: [f.unit] } : {}), ...(f.system ? { systems: [f.system] } : {}), ...(f.role ? { roles: [f.role] } : {}),
  ...(f.min && level(f.min) !== undefined ? { minLevel: level(f.min) } : {}), ...(f.lack ? { lack: f.lack } : {}),
  ...(f.only === "off" ? { state: "off" } : f.only ? { [f.only]: true } : {}),
});
/** 篩選鈕旁邊的數字：打字和上面那排身分看得到，不算在裡面。 */
export const countOf = (f: Filters): number => [f.unit, f.system, f.role, f.min, f.lack, f.only].filter(Boolean).length;

export type SortKey = "joined" | "seen" | "name" | "center" | "rank" | "since" | "platinum" | "diamond" | "meeting" | "roles";
export const SORTS: { key: SortKey; label: string }[] = [
  { key: "joined", label: "最近加入的在前" }, { key: "seen", label: "最近來過的在前" }, { key: "rank", label: "獎銜高的在前" }, { key: "since", label: "等級高的在前" }, { key: "name", label: "照名字" }, { key: "center", label: "照中心" },
  { key: "platinum", label: "照上手白金" }, { key: "diamond", label: "照上手鑽石" }, { key: "meeting", label: "照會後會" }, { key: "roles", label: "有職務的在前" },
];
const zh = new Intl.Collator("zh-Hant");
const text = (a: string | null, b: string | null): number => (a ? (b ? zh.compare(a, b) : -1) : b ? 1 : 0);
const late = (a: string | null, b: string | null): number => (b ?? "").localeCompare(a ?? "");
const BY: Record<SortKey, (a: PersonRow, b: PersonRow) => number> = {
  joined: (a, b) => late(a.joined, b.joined), seen: (a, b) => late(a.seen, b.seen), name: (a, b) => text(a.name, b.name), center: (a, b) => text(a.center, b.center) || b.rankLevel - a.rankLevel,
  rank: (a, b) => b.rankLevel - a.rankLevel, since: (a, b) => (a.since ? (b.since ? a.since.localeCompare(b.since) : -1) : b.since ? 1 : 0),
  platinum: (a, b) => text(a.platinum, b.platinum), diamond: (a, b) => text(a.diamond, b.diamond), meeting: (a, b) => text(a.meeting, b.meeting), roles: (a, b) => b.roles.length - a.roles.length,
};
/** 一樣的照名字排。 */
export const sorted = (list: readonly PersonRow[], key: SortKey): PersonRow[] => [...list].sort((a, b) => BY[key](a, b) || zh.compare(a.name, b.name));

/** 名字下面那一行：中心・獎銜・等級；還不是夥伴的寫是哪一種。 */
export function lineOf(p: PersonRow): string {
  const kind = p.kind === "partner" ? "" : KIND_LABEL[p.kind];
  return [kind, p.center, p.rank, p.since ? `等級 ${levelOf(p.since)}` : ""].filter(Boolean).join("・") || "還沒填資料";
}
export type Mark = { label: string; tone: "warning" | "danger" | "gold" | "muted" | "accent" };
/** 右邊的小膠囊：職務、停用、等審核。 */
export const marksOf = (p: PersonRow): Mark[] => [
  ...(p.state === "off" ? [{ label: "已停用", tone: "danger" as const }] : []),
  ...(p.founder ? [{ label: FOUNDER_LABEL, tone: "gold" as const }] : []),
  ...[...new Set(p.roles.map((r) => r.role))].map((r) => ({ label: ROLE_LABEL[r], tone: "accent" as const })),
  ...(p.noName ? [{ label: "未填本名", tone: "warning" as const }] : []),
  ...(p.registered && !p.setup && !p.noName ? [{ label: "資料沒填完", tone: "warning" as const }] : []),
];
/** 已刪除的會員那一行：誰刪的、哪一天、還剩幾天（不限天數的不寫幾天）。 */
export const leftLine = (p: GonePerson, now = Date.now()): string => {
  const days = Math.max(0, Math.ceil((Date.parse(p.until) - now) / 86_400_000));
  return `${p.until >= NO_END ? "資料鎖著，不限天數" : days ? `還剩 ${days} 天` : "今天就會永久清除"}\n${p.self ? "自己刪除" : "管理員刪除"}・${dayText(twDay(Date.parse(p.at))).slice(5)}`;
};

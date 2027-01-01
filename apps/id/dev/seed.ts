/**
 * 測試和本機用的示範資料：全部是假名。
 * 會員編號和 packages/member-kit/src/fake.ts 的假名冊相同（super、president、partner…），兩邊可以互換著用。
 */
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { unitId } from "../../../packages/member-kit/src/unit-id.ts";
import { norm } from "../../../packages/shared/src/text.ts";
import { partsWork } from "../src/members/names.ts";

const AT = "2026-12-01T00:00:00.000Z";
/** [代碼, 名稱]，由低到高。 */
export const RANKS: [string, string][] = [
  ["none", "無"], ["Percent_3", "3%"], ["Percent_6", "6%"], ["Percent_9", "9%"], ["Percent_12", "12%"], ["Percent_12_Basic", "12%初階"], ["Percent_15", "15%"], ["Bronze", "15%銅章"], ["Percent_18", "18%"], ["Percent_21", "21%"],
  ["Silver_Producer", "銀章"], ["Gold_Producer", "金章"], ["Platinum", "白金"], ["Ruby", "紅寶石"], ["Founders_Platinum", "創辦人白金"], ["Founders_Ruby", "創辦人紅寶石"], ["Pearl", "明珠"], ["Sapphire", "藍寶石"], ["Founders_Sapphire", "創辦人藍寶石"],
  ["Emerald", "翡翠"], ["Founders_Emerald", "創辦人翡翠"], ["Diamond", "鑽石"], ["Founders_Diamond", "創辦人鑽石"], ["Executive_Diamond", "執行專才鑽石"], ["GAR_Executive_Diamond", "全球獎銜執行專才鑽石"],
  ["Double_Diamond", "雙鑽石"], ["Triple_Diamond", "參鑽石"], ["Crown", "皇冠"], ["Crown_Ambassador", "皇冠大使"], ["GAR_Crown_Ambassador", "全球獎銜皇冠大使"], ["Founders_Crown_Ambassador", "創辦人皇冠大使"], ["GAR_Founders_Crown_Ambassador", "全球獎銜創辦人皇冠大使"],
];
export const SYSTEM = unitId("system", "寰宇");
export const U1 = unitId("center", "示範一中心");
export const U2 = unitId("center", "示範二中心");
export const U3 = unitId("center", "示範三中心");

/** App 登記（和正式站一樣的網址）。 */
export const APPS: { id: string; name: string; url: string; callback?: string; returns: string[]; hook?: string }[] = [
  { id: "learn", name: "寰宇行動大學", url: "https://learn.hglobal1985.com", callback: "https://learn.hglobal1985.com/api/v3/session/callback", returns: ["hglobal-learn://auth/callback"] },
  { id: "homework", name: "寰宇繳作業系統", url: "https://homework.hglobal1985.com", returns: ["hglobal-homework://auth/callback"], hook: "https://homework.hglobal1985.com/webhooks/central" },
  { id: "hglobal-join", name: "寰宇點餐系統", url: "https://join.hglobal1985.com", returns: [] },
];

/** name＝大家看到的名字（會員是本名）；nick＝登入帶來的暱稱；blank＝還沒填本名。 */
export type SeedPerson = {
  id: string; name: string; nick?: string; blank?: boolean; rank?: string; unit?: string; identity?: "business" | "consumer" | "non_amway"; passed?: boolean; roles?: [string, string?][];
  dist?: string; founder?: boolean; registered?: boolean; titles?: string[]; number?: string; up?: Partial<Record<"platinum" | "diamond" | "crown" | "meeting" | "referrer", string>>; setup?: boolean; system?: string | null;
};
export const PEOPLE: SeedPerson[] = [
  { id: "super", name: "杜示範", nick: "Super小暱稱", rank: "Diamond", unit: U1, roles: [["super_admin"]], titles: ["總召"], number: "1000001" },
  { id: "secretary", name: "祕書範例", rank: "Platinum", unit: U1, roles: [["secretary"]], number: "1000002" },
  { id: "president", name: "會長範例", rank: "Emerald", unit: U1, roles: [["president", U1]], number: "1000003" },
  { id: "reviewer", name: "審核範例", rank: "Platinum", unit: U2, roles: [["reviewer", U2]], number: "1000004" },
  { id: "sound", name: "音控範例", rank: "Gold_Producer", unit: U1, roles: [["sound", U1]], number: "1000005" },
  { id: "founder", name: "創辦範例", rank: "Crown_Ambassador", unit: U1, founder: true, number: "1000006" },
  { id: "partner", name: "林示範", rank: "Platinum", unit: U1, dist: "couple1", number: "1000007", up: { diamond: "super", platinum: "president" } },
  { id: "partner2", name: "陳示範", rank: "Platinum", unit: U1, dist: "couple1", number: "1000007", up: { diamond: "super" } },
  { id: "newbie", name: "新人範例", rank: "Percent_3", unit: U2, number: "1000009", up: { platinum: "partner" } },
  { id: "consumer", name: "消費者範例", identity: "consumer", system: null, number: "1000010" },
  { id: "outsider", name: "朋友範例", identity: "non_amway", system: null },
  { id: "waiting", name: "等待範例", passed: false, unit: undefined, number: "1000012", up: { platinum: "partner" } },
  { id: "fresh", name: "剛來範例", blank: true, setup: false, passed: false, system: null, identity: undefined },
  { id: "p-guest1", name: "外部講師範例", identity: "non_amway", system: null, registered: false, titles: ["營養師"] },
];

/** 幫示範會員接上登入方式：對方給的編號就是「<哪一家>-<會員編號>」。 */
export function seedLogins(raw: DatabaseSync, list: { member: string; provider: "line" | "google" | "apple"; email?: string }[]): void {
  for (const x of list) raw.prepare("INSERT INTO identities (provider, subject, member_id, email, email_ok, linked_at) VALUES (?, ?, ?, ?, ?, ?)").run(x.provider, `${x.provider}-${x.member}`, x.member, x.email ?? null, x.email ? 1 : 0, AT);
}

/** 把示範的系統、中心換成別的編號：`{ 原本的: 新的 }`。 */
export function renameUnits(raw: DatabaseSync, to: Record<string, string>): void {
  const cols: [string, string][] = [["units", "id"], ["units", "parent"], ["unit_names", "unit"], ["persons", "system"], ["persons", "unit"], ["roles", "unit"], ["requests", "unit"], ["requests", "value"]];
  for (const [from, id] of Object.entries(to)) for (const [t, col] of cols) raw.prepare(`UPDATE ${t} SET ${col} = ? WHERE ${col} = ?`).run(id, from);
}
/** 寰宇以外的系統：安麗公司，下面一個國家一個中心（只給本機示範看，測試用的名冊沒有）。 */
export function seedAmway(raw: DatabaseSync): void {
  const top = unitId("system", "安麗公司");
  const all: [string, string, string, string][] = [[top, "system", "安麗公司", "hq"], ...["台灣", "中國", "香港", "馬來西亞", "美國", "韓國", "日本"].map((n): [string, string, string, string] => [unitId("center", n), "center", n, top])];
  all.forEach(([id, kind, name, parent], i) => {
    raw.prepare("INSERT INTO units (id, kind, name, parent, pos, hglobal, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)").run(id, kind, name, parent, 10 + i, AT, AT);
    raw.prepare("INSERT OR IGNORE INTO unit_names (norm, kind, unit, name) VALUES (?, ?, ?, ?)").run(norm(name), kind, id, name);
  });
}
export function seedRoster(raw: DatabaseSync, people: SeedPerson[] = PEOPLE): void {
  const run = (sql: string, ...v: (string | number | null)[]) => raw.prepare(sql).run(...v);
  RANKS.forEach(([code, name], i) => run("INSERT INTO ranks (code, name, level) VALUES (?, ?, ?)", code, name, i * 10));
  run("INSERT INTO badge_sets (id, name, pos, is_default, display, updated_at) VALUES ('2019_A60_PHOTO', '2019 A60 實拍版', 10, 1, 34, ?), ('2016', '2016 版', 30, 0, 54, ?)", AT, AT);
  for (const [set, h] of [["2019_A60_PHOTO", 600], ["2016", 500]] as const)
    for (const code of ["Platinum", "Emerald", "Diamond"])
      run("INSERT INTO badges (set_id, rank, image_key, version, width, height, art_left, art_top, art_right, art_bottom, plate, updated_at) VALUES (?, ?, ?, 1, 400, ?, 20, 30, 380, 470, 300, ?)", set, code, `badges/${set}/${code}.png`, h + code.length, AT);
  const units: [string, string, string, string | null, number, number][] = [["hq", "hq", "寰宇總部", null, 0, 0], [SYSTEM, "system", "寰宇", "hq", 1, 1], [U1, "center", "示範一中心", SYSTEM, 2, 0], [U2, "center", "示範二中心", SYSTEM, 3, 0], [U3, "center", "示範三中心", SYSTEM, 4, 0]];
  for (const [id, kind, name, parent, pos, own] of units) {
    run("INSERT INTO units (id, kind, name, parent, pos, hglobal, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", id, kind, name, parent, pos, own, AT, AT);
    run("INSERT INTO unit_names (norm, kind, unit, name) VALUES (?, ?, ?, ?)", norm(name), kind, id, name);
  }
  // 舊的寫法一樣找得到（和搬過來的名冊一樣）。
  for (const name of ["H-Global1985", "hglobal"]) run("INSERT INTO unit_names (norm, kind, unit, name) VALUES (?, 'system', ?, ?)", norm(name), SYSTEM, name);
  for (const a of APPS)
    run(
      "INSERT INTO apps (id, name, url, callback, origins_json, returns_json, hook_url, hook_on, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      a.id, a.name, a.url, a.callback ?? null, JSON.stringify([a.url]), JSON.stringify(a.returns), a.hook ?? null, a.hook ? 1 : 0, AT, AT,
    );
  const dists = new Set<string>();
  const dist = (id: string, p: SeedPerson, bound: boolean) => {
    if (dists.has(id)) return;
    dists.add(id);
    run("INSERT INTO dists (id, rank, bound_at, bound_by, first_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)", id, p.rank ?? null, bound ? AT : null, bound ? "staff" : null, bound ? p.id : null, AT, AT);
    if (p.number) run("INSERT INTO dist_numbers (dist, pos, country, number, updated_at) VALUES (?, 0, 'TW', ?, ?)", id, p.number, AT);
  };
  /** 夫妻寫在一起的名字（示範資料裡先寫的那位排前面）。 */
  const together = (id: string) => people.filter((x) => x.dist === id).map((x) => x.name).join("&");
  const code = (p: SeedPerson, text: string, kind: string, now: number) => run("INSERT OR IGNORE INTO person_codes (code, member_id, kind, now, created_at) VALUES (?, ?, ?, ?, ?)", text, p.id, kind, now, AT);
  for (const p of people) {
    const identity = "identity" in p ? (p.identity ?? null) : "business";
    dist(p.id, p, false);
    if (p.dist) dist(p.dist, p, true);
    const member = p.registered !== false;
    run(
      `INSERT INTO persons (id, registered, name, legal_name, country, identity, passed, passed_by, system, unit, dist, titles_json, founder, since, setup_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'TW', ?, ?, ?, ?, ?, ?, ?, ?, '2015-03-01', ?, ?, ?)`,
      p.id, member ? 1 : 0, p.nick ?? p.name, member && !p.blank ? p.name : null, identity, p.passed === false ? 0 : 1, p.passed === false ? null : "review", p.system === null ? null : SYSTEM, p.unit ?? null, p.dist ?? p.id,
      JSON.stringify(p.titles ?? []), p.founder ? 1 : 0, p.setup === false ? null : AT, AT, AT,
    );
    // 夫妻共用一個編號：每人各有自己的 -1、-2，不帶尾巴的那一個留著
    const mates = p.dist ? people.filter((x) => x.dist === p.dist).map((x) => x.id).sort() : [];
    if (member && p.number && mates.length > 1) (code(p, `TW${p.number}`, "number", 0), code(p, `TW${p.number}-${mates.indexOf(p.id) + 1}`, "number", 1));
    else if (member) code(p, p.number ? `TW${p.number}` : `TW0${1000000 + people.indexOf(p)}`, p.number ? "number" : "auto", 1);
    run("INSERT INTO person_names (norm, member_id, name, kind) VALUES (?, ?, ?, 'name')", norm(p.nick ?? p.name), p.id, p.nick ?? p.name);
    if (member && !p.blank) run("INSERT INTO person_names (norm, member_id, name, kind) VALUES (?, ?, ?, 'legal')", norm(p.name), p.id, p.name);
    if (mates.length > 1) run("INSERT INTO person_names (norm, member_id, name, kind) VALUES (?, ?, ?, 'couple')", norm(together(p.dist!)), p.id, together(p.dist!));
    for (const s of partsWork(p.id)) run(s.sql, ...(s.args as string[]));
    for (const [role, unit] of p.roles ?? []) run("INSERT INTO roles (member_id, role, unit, at) VALUES (?, ?, ?, ?)", p.id, role, unit ?? "", AT);
  }
  for (const p of people) for (const [kind, target] of Object.entries(p.up ?? {})) run("INSERT INTO uplines (member_id, kind, target_id, text, norm, state, updated_at) VALUES (?, ?, ?, ?, ?, 'linked', ?)", p.id, kind, target, people.find((x) => x.id === target)?.name ?? null, norm(people.find((x) => x.id === target)?.name), AT);
  run("INSERT INTO requests (id, member_id, field, value, state, unit, app, created_at) VALUES ('req1', 'waiting', 'center', ?, 'waiting', ?, 'learn', ?)", U1, U1, AT);
}

/** 只有本機看畫面時才放：社群平台、常用的詞、兩個社群連結（測試不用，數字才不會被它們影響）。 */
export function seedExtras(raw: DatabaseSync): void {
  const run = (q: string, ...v: SQLInputValue[]) => raw.prepare(q).run(...v);
  const platforms = "amway_share 安麗分享購,amway_ishare 安麗iShare,line LINE,threads 脆 Threads,dcard Dcard,instagram IG,facebook 臉書 Facebook,youtube YouTube,spotify Spotify,wechat 微信 WeChat,telegram 電報 Telegram,whatsapp WhatsApp,douyin 抖音,xiaohongshu 小紅書,x X,discord Discord,googlemaps Google Maps,custom 自定義";
  platforms.split(",").forEach((x, i) => {
    const key = x.split(" ")[0]!;
    run("INSERT OR IGNORE INTO social_platforms (key, name, pos, icon, custom, updated_at) VALUES (?, ?, ?, ?, ?, ?)", key, x.slice(key.length + 1), (i + 1) * 10, key, key === "custom" ? 1 : 0, AT);
  });
  const words = { occupation: "教育,醫療,科技,金融,服務業,家庭主婦／主夫,自由業,學生,退休", job_title: "講師,營養師,護理師,老師,工程師,美容師", organization: "示範醫院,示範國小", interests: "閱讀,登山,烹飪,攝影", school: "示範大學,示範科技大學", dept: "護理系,資訊工程系,企業管理系" };
  for (const [pool, list] of Object.entries(words)) list.split(",").forEach((term, i, all) => run("INSERT OR IGNORE INTO terms (pool, norm, term, uses, pos, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)", pool, norm(term), term, all.length - i, (i + 1) * 10, AT, AT));
  const links = [["line", "https://line.me/ti/p/example"], ["youtube", "https://www.youtube.com/@example"]];
  links.forEach(([platform, url], i) => run("INSERT OR IGNORE INTO social_links (id, member_id, platform, url, pos, created_at) VALUES (?, 'partner', ?, ?, ?, ?)", `link${i}`, platform!, url!, (i + 1) * 10, AT));
}

/** 只有本機看畫面時才放：後台「人」每一頁都要有東西可以按——接回帳號、像同一個人的兩個帳號、認不出來的名字、清單上沒有的中心。 */
export function seedWork(roster: DatabaseSync, vault: DatabaseSync): void {
  const run = (db: DatabaseSync, q: string, ...v: SQLInputValue[]) => db.prepare(q).run(...v);
  run(vault, "INSERT OR IGNORE INTO claims (id, provider, subject, email, name, note, state, at) VALUES ('claim1', 'google', 'google-lost', 'lost@example.com', '朋友範例', '示範一中心，以前用 LINE 登入', 'waiting', ?)", AT);
  run(vault, "INSERT OR IGNORE INTO claims (id, provider, subject, name, note, state, at) VALUES ('claim2', 'line', 'line-lost', '不認識範例', NULL, 'waiting', ?)", AT);
  const pair = (a: string, b: string, why: string) => run(roster, "INSERT OR IGNORE INTO dup_pairs (a, b, why, state, at) VALUES (?, ?, ?, 'waiting', ?)", ...(a < b ? [a, b] : [b, a]) as [string, string], why, AT);
  pair("newbie", "sound", "name");
  pair("consumer", "outsider", "contact");
  const up = (member: string, kind: string, text: string) => run(roster, "INSERT OR REPLACE INTO uplines (member_id, kind, text, norm, state, updated_at) VALUES (?, ?, ?, ?, 'text', ?)", member, kind, text, norm(text), AT);
  up("newbie", "platinum", "會長範例老師");
  up("sound", "platinum", "會長範例老師");
  up("consumer", "diamond", "沒聽過的人");
  run(roster, "UPDATE persons SET unit = NULL, unit_text = '示範壹中心' WHERE id = 'consumer'");
}

/**
 * 改會員資料唯一的入口：本人、協助窗口、後台、舊接法 /v1、匯入都走這裡，規則才不會各寫一份。
 * 只檢查這次有改的欄位（改一句座右銘不會因為別的還沒填而存不了）；第一次填、切換身分才檢查有沒有填齊。
 */
import type { Saved } from "../../../../packages/shared/src/id-api.ts";
import type { Ctx } from "../env.ts";
import { type Row, timesToday, type Who, Work } from "../lib/changes.ts";
import { fail } from "../lib/errors.ts";
import { type Once, once } from "../lib/once.ts";
import type { What } from "../lib/what.ts";
import { checkField, must, type Value } from "./check.ts";
import { codesWork } from "./codes.ts";
import { bindWork, codeInput, numbersWork, ownersOf, relabel } from "./couples.ts";
import { dupPair, findDups } from "./dups.ts";
import { type Field, type FieldBook, fieldBook, type Identity, IDENTITY_LABEL, NONE, REFERRAL_DETAIL, UNKNOWN, type UplineKind } from "./fields.ts";
import { nameWork, namesWork } from "./names.ts";
import { cleanNumbers, type NumberEntry, publicCode, sameNumbers } from "./number.ts";
import { mustPerson, type Person } from "./person.ts";
import { type Book, centerOf, EMPTY, findUnit, isOurs, isUnder, pickCenter, pickRank, pickSystem, type Pick, placeBook, samePick, systemOf } from "./place.ts";
import { AMWAY_SYSTEM, homePlace } from "./home-place.ts";
import { askWork, closeWork, moveRank, passCenter, passRank, sameCenter } from "./review.ts";
import { missingOf } from "./rules.ts";
import { knownTerms, type Use, usedTerms } from "./terms.ts";
import { pickUplines, uplinesWork } from "./uplines.ts";

export type Input = {
  identity?: unknown;
  /** 欄位鍵 → 值（鍵名見 fields.ts）；沒有帶的不動，null＝清掉。 */
  fields?: Record<string, unknown>;
  numbers?: unknown;
  /** 安麗會員消費者勾了「我不知道我的會員編號」。 */
  numberUnknown?: unknown;
  /** 編號和別人一樣時：true＝是夫妻，false＝不是。 */
  couple?: unknown;
  shown?: Record<string, unknown>;
  /** 夫妻寫在一起時自己的短名字。 */
  short?: unknown;
  indexable?: unknown;
};
/** self 本人；assist 協助窗口；staff 後台；old 舊接法（沒辦法一步一步問，同名就先留文字）。 */
export type Mode = "self" | "assist" | "staff" | "old";
export type SaveOpts = { mode: Mode; who: Who & { name?: string }; what?: What; /** 一定要填齊（第一次填完、切換身分）。 */ whole?: boolean; /** 接著上一段存（同一次動作）。 */ batch?: string; /** 一次改很多位（bulk.ts）：同樣的查詢只問一次。 */ once?: Once };

/** 一次儲存用到的東西。codes＝公開代碼要重算；back＝這次剛換回事業經營者。 */
export type Job = { c: Ctx; w: Work; x: Person; b: Book; f: FieldBook; o: SaveOpts; changed: Set<string>; uses: Use[]; codes: boolean; back: boolean };
const mine = (j: Job): boolean => j.o.mode === "self" || j.o.mode === "old";

export async function savePerson(c: Ctx, id: string | Person, v: Input, o: SaveOpts): Promise<Saved & { person: Person }> {
  const secret = Object.keys(v.fields ?? {}).some((k) => ["phone", "birthday", "contact_email"].includes(k));
  const buys = v.identity === "consumer";
  const [x, b0, f] = await Promise.all([typeof id === "string" ? mustPerson(c, id, { secret: secret || buys }) : id, placeBook(c), fieldBook(c)]);
  // 消費者的中心是他的國家；清單上還沒有這個國家就先建好（不在這一次的批號裡，復原時中心留著）
  const b = buys && (!x.p.setup_at || (x.p.identity !== "consumer" && !isOurs(b0, systemOf(x.p)))) ? await homePlace(c, b0, x) : b0;
  const j = await changeWork(new Work(c, o.what ?? "me.save", o.who, o.batch), x, b, f, v, o);
  if (j.codes) await codeWork(j);
  told(j);
  j.w.derive(...usedTerms(c, j.uses));
  const done = await j.w.save();
  if (j.changed.has("legal_name") || j.changed.has("member_number")) c.after(findDups(c, x.p.id));
  return { ...done, person: x };
}
/** 一個人要改什麼：檢查、排好要寫的，還沒有寫進去（不行就丟出原因）。改一位、一次改很多位（bulk.ts）都走這裡。 */
export async function changeWork(w: Work, x: Person, b: Book, f: FieldBook, v: Input, o: SaveOpts): Promise<Job> {
  const j: Job = { c: w.c, w, x, b, f, o, changed: new Set(), uses: [], codes: false, back: false };
  const fields = v.fields ?? {};
  for (const k of Object.keys(fields)) if (!f.map.get(k)?.active) fail(422, "unknown_field", `沒有這個欄位：${k}`, { field: k });
  // 名字先改好，後面送審的通知才會寫新的名字
  await plainWork(j, fields);
  if (v.identity !== undefined) await identityWork(j, v.identity);
  await placeWork(j, fields);
  if (j.back) await backWork(j);
  if ("rank" in fields) await rankWork(j, fields.rank);
  await uplineWork(j, fields);
  if (v.numbers !== undefined || v.numberUnknown !== undefined) await numberWork(j, v);
  if (v.short !== undefined) shortWork(j, v.short);
  if (typeof v.indexable === "boolean" && j.w.set(x.p.id, "persons", { id: x.p.id }, x.p, { indexable: v.indexable ? 1 : 0 })) j.changed.add("indexable");
  shownWork(j, v.shown ?? {});
  if (o.whole) wholeWork(j);
  return j;
}

/** 名片換新的；別人幫他改的，告訴他改了哪幾欄（一次只有一則）。 */
export function told(j: Job): void {
  if (!j.changed.size) return;
  j.w.touch(j.x.p.id, ...j.changed);
  if (mine(j) || j.x.p.registered !== 1) return;
  const labels = [...new Set([...j.changed].flatMap((k) => (k === "identity" ? ["身分"] : k === "member_number" ? ["會員編號"] : [j.f.map.get(k)?.label ?? []].flat())))];
  if (!labels.length) return;
  j.w.tell(j.x.p.id, "me.changed", { title: `${j.o.who.name ?? "管理人員"}幫你更新了資料`, body: `改了：${labels.join("、")}。不對的話，打開就可以自己改。`, link: "/me/settings/profile", group: `mine:${j.x.p.id}` });
}

/** 切換身分：已經填的都留著，只是用不到的先不顯示。 */
async function identityWork(j: Job, raw: unknown): Promise<void> {
  const { w, x, b } = j;
  const next = typeof raw === "string" && Object.hasOwn(IDENTITY_LABEL, raw) ? (raw as Identity) : fail(422, "invalid_field", "請選一種身分", { field: "identity" });
  const was = x.p.identity;
  if (next === was) return x.p.setup_at || !mine(j) ? undefined : autoPlace(j, next);
  j.changed.add("identity").add("hglobal");
  // 無安麗會員沒有會員編號，個人頁網址改用系統配的
  if (next === "non_amway" || was === "non_amway") j.codes = true;
  if (next !== "business") for (const f of ["center", "rank"] as const) closeWork(w, x, f, "withdrawn");
  if (next !== "consumer") closeWork(w, x, "consumer", "withdrawn");
  const wait = next === "consumer" && b.consumerReview && mine(j);
  // 事業經營者：以前有人按過的中心還在，換回來就直接算；沒有的看 backWork
  const passed = next === "business" ? x.p.unit !== null && isOurs(b, systemOf(x.p)) : !wait;
  w.set(x.p.id, "persons", { id: x.p.id }, x.p, { identity: next, passed: passed ? 1 : 0, passed_by: !passed ? null : next === "business" ? "review" : mine(j) ? "auto" : "staff" });
  if (wait) await askWork(w, b, x, "consumer", { value: null, text: null, unit: null });
  j.back = next === "business" && !passed && was !== null;
  autoPlace(j, next);
}
/**
 * 不是事業經營者的，系統和中心自動帶（杜杜龍 2027-01-01）：無安麗會員＝「無」；安麗會員消費者＝「安麗公司」加他的國家。
 * 第一次填資料一律帶；之後自己改身分的，寰宇的中心留著（換回事業經營者還在）。換成事業經營者時，自動帶的那一份拿掉，請他自己選。
 */
function autoPlace(j: Job, next: Identity): void {
  const { w, x, b } = j;
  const was = systemOf(x.p);
  if (next !== "business" && x.p.setup_at && isOurs(b, was)) return;
  const amway = findUnit(b, "system", AMWAY_SYSTEM);
  const home = next === "consumer" && amway ? (b.home ?? null) : null;
  const to =
    next === "non_amway" ? { system: null, system_text: NONE, unit: null, unit_text: NONE }
    : next === "consumer" && amway ? { system: amway.id, system_text: null, unit: home, unit_text: home ? null : NONE }
    : next === "business" && amway && was.id === amway.id ? { system: null, system_text: null, unit: null, unit_text: null }
    : null;
  if (to && w.set(x.p.id, "persons", { id: x.p.id }, x.p, to)) j.changed.add("education_system").add("education_center");
}
/** 換回事業經營者，中心填的是「無」「不知道」：以前有人按過就直接算，沒有就送總部審。 */
async function backWork(j: Job): Promise<void> {
  const { c, w, x, b } = j;
  const system = systemOf(x.p);
  if (x.p.passed || x.waiting.center || !x.p.unit_text || (!isOurs(b, system) && system.text !== UNKNOWN)) return;
  const want = { value: null, text: x.p.unit_text, unit: null };
  if (!mine(j)) return passCenter(w, b, x, want, "staff");
  const r = await c.roster.prepare("SELECT text FROM requests WHERE member_id = ? AND field = 'center' AND state = 'approved' ORDER BY created_at DESC LIMIT 1").bind(x.p.id).first<{ text: string | null }>();
  if (r?.text === x.p.unit_text) passCenter(w, b, x, want, "review");
  else await askWork(w, b, x, "center", want);
}

const NOT_PLAIN = new Set(["education_system", "education_center", "rank"]);
/** 一般欄位：存在 persons、field_values 或保險箱。 */
async function plainWork(j: Job, fields: Record<string, unknown>): Promise<void> {
  const list = Object.entries(fields).flatMap(([k, raw]) => {
    const f = j.f.map.get(k)!;
    return NOT_PLAIN.has(k) || f.where === "upline" ? [] : [{ f, value: must(f.label, k, checkField(f, raw, j.c.now)) }];
  });
  if (!list.length) return;
  const pool = (f: Field): string | undefined => (f.key === "app_referral_detail" ? REFERRAL_DETAIL[String(fields.app_referral ?? j.x.values.get("app_referral") ?? "")]?.pool : f.pool);
  const words = (f: Field, v: Value): Use[] => (pool(f) && v !== null ? (Array.isArray(v) ? v : [v]).map((text) => ({ pool: pool(f)!, text })) : []);
  const said = list.flatMap((x) => words(x.f, x.value));
  const terms = await once(j.o.once, `terms ${JSON.stringify(said)}`, () => knownTerms(j.c, said));
  for (const { f, value } of list) {
    const p = pool(f);
    if (f.closed && value !== null && !terms.known(p!, value as string)) fail(422, "invalid_field", `${f.label}：請從選項中選擇`, { field: f.key, reason: "not_an_option" });
    const v = !p || value === null ? value : Array.isArray(value) ? [...new Set(value.map((t) => terms.write(p, t)))] : terms.write(p, value);
    if (!plainOne(j, f, v)) continue;
    j.changed.add(f.key);
    j.uses.push(...words(f, v));
    if (f.key === "app_referral" && !REFERRAL_DETAIL[String(v)] && !("app_referral_detail" in fields)) plainOne(j, j.f.map.get("app_referral_detail")!, null);
  }
}
function plainOne(j: Job, f: Field, value: Value): boolean {
  const { w, x } = j;
  const id = x.p.id;
  if (f.where === "private") {
    const changed = w.secret(id, f.key, x.secret.get(f.key) ?? null, value as string | null);
    if (changed) value === null ? x.secret.delete(f.key) : x.secret.set(f.key, value as string);
    return changed;
  }
  if (f.where === "person") {
    if (f.key === "legal_name") return nameChange(j, value as string);
    const v = f.col === "titles_json" ? JSON.stringify(value ?? []) : (value as string | null);
    return w.set(id, "persons", { id }, x.p as unknown as Row, { [f.col!]: v });
  }
  const v = value === f.first ? null : value;
  const had = x.values.has(f.key) ? JSON.stringify(x.values.get(f.key)) : null;
  const next = v === null ? null : JSON.stringify(v);
  if (had === next) return false;
  const at = { updated_at: j.c.at, app: j.o.who.app };
  w.put(id, "field_values", { member_id: id, key: f.key }, had === null ? null : { value_json: had, ...at }, next === null ? null : { value_json: next, ...at });
  v === null ? x.values.delete(f.key) : x.values.set(f.key, v);
  return true;
}
/** 改名字：以前的名字留在「以前叫」，別人用舊名字也找得到；填他當上手的人看到的自動變成新的。 */
function nameChange(j: Job, name: string): boolean {
  const { w, x } = j;
  const col = x.p.registered === 1 ? "legal_name" : "name";
  const old = x.p[col];
  if (!w.set(x.p.id, "persons", { id: x.p.id }, x.p, { [col]: name })) return false;
  x.p.display = name;
  if (old) w.derive(nameWork(x.p.id, "old", old));
  w.derive(...namesWork(x.p));
  relabel(w, x);
  return true;
}
function shortWork(j: Job, raw: unknown): void {
  const short = typeof raw === "string" && raw.trim() ? [...raw.trim()].slice(0, 20).join("") : null;
  if (!j.w.set(j.x.p.id, "persons", { id: j.x.p.id }, j.x.p, { short })) return;
  relabel(j.w, j.x);
  j.changed.add("spouse");
}

/** 系統和中心。系統馬上生效；中心要有人按過（別的系統沒有寰宇的中心，不用審）。 */
async function placeWork(j: Job, fields: Record<string, unknown>): Promise<void> {
  const [gaveSystem, gaveCenter] = ["education_system" in fields, "education_center" in fields];
  if (!gaveSystem && !gaveCenter) return;
  const { w, x, b } = j;
  const was = systemOf(x.p);
  const wasOut = isOutside(b, was);
  let system = gaveSystem ? pickSystem(b, fields.education_system) : was;
  const center = gaveCenter ? pickCenter(b, fields.education_center) : EMPTY;
  // 只選了中心、或不知道是哪個系統：系統就是那個中心所屬的
  if (center.id && !isOurs(b, system) && (!gaveSystem || !isOutside(b, system))) system = { id: b.units.get(center.id)?.parent ?? null, text: null };
  if (!samePick(was, system)) {
    w.set(x.p.id, "persons", { id: x.p.id }, x.p, { system: system.id, system_text: system.text });
    j.changed.add("education_system").add("hglobal");
  }
  if (isOutside(b, system)) return outsideWork(j, isUnder(b, system.id, center.id) ? center.id : null);
  // 從別的系統換回寰宇、還沒選中心：原本自動填的「無」拿掉，請他選
  if (!gaveCenter) return void (wasOut && w.set(x.p.id, "persons", { id: x.p.id }, x.p, { unit_text: null }));
  if (samePick(center, EMPTY)) return fail(422, "invalid_field", "請選中心", { field: "education_center", reason: "required" });
  const want = { value: center.id, text: center.text, unit: center.id };
  if (x.p.passed === 1 && sameCenter(x, want)) {
    // 改回原本的中心：不用等了，還在等的獎銜也回到原本中心的人看
    closeWork(w, x, "center", "withdrawn");
    return moveRank(w, x, want.unit);
  }
  j.changed.add("education_center");
  if (!mine(j)) {
    closeWork(w, x, "center", "replaced");
    passCenter(w, b, x, want, "staff");
  } else if (await sameAsInviter(j, center)) {
    w.add(x.p.id, "requests", { id: `${w.batch}-c` }, { member_id: x.p.id, field: "center", ...want, state: "approved", app: j.o.who.app, created_at: j.c.at, decided_at: j.c.at, why: "invite" });
    passCenter(w, b, x, want, "invite");
  } else await askWork(w, b, x, "center", want);
  moveRank(w, x, want.unit);
}
/** 清楚寫了是別的系統（不是寰宇、也不是還沒填或不知道）。 */
const isOutside = (b: Book, s: Pick): boolean => !!(s.id || s.text) && !isOurs(b, s) && s.text !== UNKNOWN;
/** 別的系統：不算寰宇夥伴，獎銜改由總部看；那個系統自己有中心的可以選（不用審），沒有選就是「無」。 */
function outsideWork(j: Job, unit: string | null): void {
  const { w, x } = j;
  closeWork(w, x, "center", "withdrawn");
  moveRank(w, x, null);
  const business = (x.p.identity ?? "business") === "business";
  if (w.set(x.p.id, "persons", { id: x.p.id }, x.p, { unit, unit_text: unit ? null : NONE, ...(business ? { passed: 0, passed_by: null } : {}) })) j.changed.add("education_center");
}
/** 第一次填、中心又和邀請他的人一樣：自動通過（邀請人自己要是通過審核、還在的事業經營者）。 */
async function sameAsInviter(j: Job, center: Pick): Promise<boolean> {
  const { x, c } = j;
  if (x.p.setup_at || !x.p.invited_by || !center.id || x.p.invited_by === x.p.id) return false;
  const r = await c.roster.prepare("SELECT 1 AS ok FROM persons WHERE id = ? AND state = 'ok' AND registered = 1 AND kind = 'partner' AND unit = ?").bind(x.p.invited_by, center.id).first();
  return !!r;
}
/** 獎銜：改低成「無」不用審；其他的要有人按過。 */
async function rankWork(j: Job, raw: unknown): Promise<void> {
  const { w, x, b } = j;
  const code = pickRank(b, raw) ?? fail(422, "invalid_field", "請選獎銜", { field: "rank", reason: "required" });
  const now = x.p.rank_own ?? x.dist.rank;
  if (now === code) return closeWork(w, x, "rank", "withdrawn");
  j.changed.add("rank");
  if (!mine(j) || code === "none") {
    closeWork(w, x, "rank", mine(j) ? "withdrawn" : "replaced");
    return passRank(w, b, x, code);
  }
  const unit = isOutside(b, systemOf(x.p)) ? null : x.waiting.center ? x.waiting.center.unit : x.p.unit;
  await askWork(w, b, x, "rank", { value: code, text: null, unit });
}

async function uplineWork(j: Job, fields: Record<string, unknown>): Promise<void> {
  const list = Object.keys(fields).map((k) => j.f.map.get(k)!).filter((f) => f.where === "upline");
  if (!list.length) return;
  const want: Partial<Record<UplineKind, unknown>> = Object.fromEntries(list.map((f) => [f.kind!, fields[f.key]]));
  // 會後會小組沒有填過：先跟著上手白金（消費者沒有這一欄）
  if ("platinum" in want && !("meeting" in want) && !j.x.uplines.meeting && (j.x.p.identity ?? "business") === "business") want.meeting = want.platinum;
  const picked = await pickUplines(j.c, j.x, want, { same: j.o.mode === "old" ? "keep" : "ask", once: j.o.once });
  for (const kind of uplinesWork(j.w, j.x, picked)) j.changed.add(j.f.list.find((f) => f.kind === kind)!.key);
}

/** 會員編號。和別人一樣就問「你們是夫妻嗎？」；本人一天最多改三次。 */
async function numberWork(j: Job, v: Input): Promise<void> {
  const { c, w, x } = j;
  const identity = x.p.identity ?? "business";
  if (identity === "non_amway" && v.numbers !== undefined && Array.isArray(v.numbers) && v.numbers.length) return fail(422, "not_editable", "無安麗會員不用填會員編號", { field: "member_number" });
  const unknown = v.numberUnknown === true && identity === "consumer";
  if (v.numberUnknown !== undefined) w.set(x.p.id, "persons", { id: x.p.id }, x.p, { number_unknown: unknown ? 1 : 0 });
  const next = unknown ? [] : v.numbers === undefined ? x.numbers : cleanNumbers(v.numbers);
  if (sameNumbers(next, x.numbers)) return;
  if (j.o.mode === "self" && (await timesToday(c, x.p.id, "me.numbers")) >= 3) return fail(429, "number_edit_limit", "會員編號一天最多改 3 次，請明天再試", { field: "member_number" });
  const owners = await ownersOf(c, next, x.dist.id);
  if (owners.length) return coupleByNumber(j, next, owners, v.couple);
  const had = new Set(x.numbers.map(publicCode));
  // 自己原本那一筆也跟著改：本來就在裡面的、這次新加的
  const own = new Set(x.ownNumbers.map(publicCode));
  if (x.own.id !== x.dist.id) numbersWork(w, x.p.id, x.own.id, x.ownNumbers, next.filter((n) => own.has(publicCode(n)) || !had.has(publicCode(n))));
  numbersWork(w, x.p.id, x.dist.id, x.numbers, next);
  x.numbers = next;
  if (x.own.id === x.dist.id) x.ownNumbers = next;
  j.changed.add("member_number");
  j.codes = true;
}
/** 編號或身分換了：公開代碼（個人頁網址、通行證的條碼）跟著換，舊的照樣打得開。一次改很多位時在 bulk.ts 一起算。 */
async function codeWork(j: Job): Promise<void> {
  const { c, w, x } = j;
  const mate = x.mate ? await mustPerson(c, x.mate.id) : null;
  w.derive(...(await codesWork(c, [codeInput(x.numbers, mate ? [x, mate] : [x])])));
  j.changed.add("member_number");
  if (mate) w.touch(mate.p.id, "member_number");
}
async function coupleByNumber(j: Job, next: NumberEntry[], owners: Awaited<ReturnType<typeof ownersOf>>, couple: unknown): Promise<void> {
  const { c, w, x, b } = j;
  const people = [...new Map(owners.map((o) => [o.id, o])).values()];
  const who = people.map((o) => o.display).join("、");
  const code = publicCode(owners[0]!);
  if (people.length > 1 || x.mate) return fail(409, "number_taken", people.length > 1 ? `${code} 已經有兩位在用，請再看一次有沒有打錯` : `${code} 是${who}在用的，你已經和${x.mate!.display}綁定夫妻，請再看一次有沒有打錯`, { field: "member_number" });
  if (couple === undefined || couple === null) return fail(409, "maybe_couple", `${code} 是${who}在用的，你們是夫妻嗎？`, { field: "member_number", member: people[0]!.id, name: people[0]!.display });
  if (couple !== true) {
    // 不是夫妻：不存，請他再看一次；後台「重複的會員編號」會列出來
    c.after(dupPair(c, x.p.id, people[0]!.id, "number"));
    return fail(409, "number_taken", `${code} 已經是別人的會員編號，請再看一次有沒有打錯`, { field: "member_number" });
  }
  await bindWork(w, b, x, await mustPerson(c, people[0]!.id), mine(j) ? "member" : "staff", { mine: next });
  j.changed.add("member_number");
}

/** 每一欄要不要給別人看。固定公開、只有自己看得到的那幾欄不能改。 */
function shownWork(j: Job, shown: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(shown)) {
    const f = j.f.map.get(k);
    if (!f?.active || f.fixed || f.mine || typeof v !== "boolean") return fail(422, "invalid_field", `${f?.label ?? k}不能改公開或隱藏`, { field: k });
    const now = j.x.shown.get(k);
    if ((now ?? f.shown) === v) continue;
    const id = j.x.p.id;
    j.w.put(id, "field_shown", { member_id: id, key: k }, now === undefined ? null : { shown: now ? 1 : 0, updated_at: j.c.at }, v === f.shown ? null : { shown: v ? 1 : 0, updated_at: j.c.at });
    v === f.shown ? j.x.shown.delete(k) : j.x.shown.set(k, v);
    j.changed.add(k);
  }
}

/** 還缺哪幾欄。 */
export const missingFor = (b: Book, x: Person): string[] => {
  const w = x.waiting;
  return missingOf({
    identity: x.p.identity, name: x.p.registered === 1 ? x.p.legal_name : x.p.name, system: systemOf(x.p), ours: isOurs(b, systemOf(x.p)), center: w.center ? { id: w.center.value, text: w.center.text } : centerOf(x.p),
    rank: w.rank?.value ?? x.p.rank_own ?? x.dist.rank, uplines: Object.keys(x.uplines) as UplineKind[],
  });
};
function wholeWork(j: Job): void {
  const list = missingFor(j.b, j.x);
  if (list.length) return fail(422, "missing", `還有幾欄沒填：${list.map((k) => (k === "identity" ? "身分" : (j.f.map.get(k)?.label ?? k))).join("、")}`, { fields: list });
  // 別人代填的不算本人填過：他第一次打開還是要自己看一次
  if (mine(j) && !j.x.p.setup_at && j.w.set(j.x.p.id, "persons", { id: j.x.p.id }, j.x.p, { setup_at: j.c.at })) j.changed.add("setup");
}

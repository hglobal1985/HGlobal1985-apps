/**
 * 中央「非會員人名簿」（串接指令 2026-12-11.7，三、22；杜杜龍 2026-12-11 決定）：還沒註冊會員的人（上台者、上手、配偶…）的基本資料，
 * 全生態系共用一份、存在中央。行動大學不再自己保存這些欄位，只記「上台者名字 → person_id」對照（sharer_people）。
 * - 讀（顯示用）：服務 Token 的 POST /v1/people/lookup（名字也比對其他寫法），結果放記憶體最多 10 分鐘；全部清單 GET /v1/people（同音搜尋用）。
 * - 寫（只有超級管理員）：用他本人在行動大學登入的會員 Token；非 200 一律當作沒有權限。寫完清掉這裡的快取。
 */
import { CENTRAL, centralFetch, centralTurn, isUnknown, logCall, memo } from "./central-base.ts";
import { serviceToken } from "./central-lookups.ts";
import { UPGRADING_MSG } from "../../../packages/server-shared/src/upgrading.ts";

/** 人名簿的一個人（已換成行動大學「預設基本資料」用的欄位名稱，和前端會員資料共用模組 MemberVals 一致）。 */
export type Person = {
  personId: string;
  displayName: string;
  aliases: string[];
  legal: string;
  title: string;
  rank: string;
  rankLabel: string;
  system: string;
  center: string;
  plat: string;
  diam: string;
  amg: string;
  join: string;
  nonAmway: boolean;
  /** 中央回答是不是寰宇（串接指令 2026-12-16.1）：true＝寰宇、false＝確定不是、null＝資料不足或已綁定成會員（改查會員）。 */
  hglobal: boolean | null;
  /** 已綁定成會員（綁定後人名簿只留名字，資料改以會員為準）。 */
  mergedInto: string | null;
};

const TTL = 600_000; // 中央允許最多 10 分鐘
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
/** 中央比對名字時忽略前後空白、全形半形與英文大小寫；這裡多去掉中間空白（和行動大學的 nameKey 一致）。 */
export const personKey = (s: string) => s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

export function toPerson(o: unknown): Person | null {
  const p = (o ?? {}) as Record<string, unknown>;
  const id = str(p.person_id);
  const name = str(p.display_name);
  if (!id || !name) return null;
  const list = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : str(v) ? str(v).split(/[,，、\n]+/).map((x) => x.trim()).filter(Boolean) : []);
  return {
    personId: id,
    displayName: name,
    aliases: list(p.aliases),
    legal: str(p.legal_name),
    title: list(p.job_title).join("、"),
    rank: str(p.rank),
    rankLabel: str(p.rank_label),
    system: str(p.education_system),
    center: str(p.education_center),
    plat: str(p.upline_platinum),
    diam: str(p.upline_diamond),
    amg: str(p.after_meeting_group),
    join: str(p.join_date),
    nonAmway: p.non_amway === true,
    hglobal: p.hglobal === true ? true : p.hglobal === false ? false : null,
    mergedInto: str(p.merged_into) || null,
  };
}

/** 清掉人名簿的快取（寫入後呼叫，下一次讀就拿到最新的）。 */
export function forgetPeople(): void {
  for (const k of [...memo.keys()]) if (k.startsWith("ppl:")) memo.delete(k);
}

/**
 * 用名字查人名簿（名字也比對其他寫法）：回「查的名字的 personKey → 這個人」。查不到、已綁定會員的不在結果裡。
 * fresh＝不用快取（編輯面板要拿最新的）。中央沒回應（逾時、429、5xx）時這次查不到的就略過、不快取。
 */
export async function lookupPeople(secret: string | undefined, names: string[], fresh = false): Promise<Map<string, Person>> {
  const out = new Map<string, Person>();
  const want = new Map<string, string>(); // personKey → 原本的名字
  for (const n of names) {
    const t = n.trim().slice(0, 50);
    if (t) want.set(personKey(t), t);
  }
  const need: string[] = [];
  const now = Date.now();
  for (const [k, n] of want) {
    const hit = fresh ? undefined : memo.get(`ppl:n:${k}`);
    if (hit && hit.until > now) {
      if (hit.value) out.set(k, hit.value as Person);
    } else need.push(n);
  }
  if (need.length && secret) {
    // 同一時間正在查同一批名字（例如人物清單同時算獎銜與中心）就等「讀好的資料」出現，不重複問中央；
    // 只記時間、不共用還沒完成的等待：先查的那個請求被取消，後面的會自己再查一次（串接指令 2026-12-23.1）。
    if (fresh) await fetchPeople(secret, need);
    else {
      // 每個名字各自排隊；輪到這個請求問的名字，湊成一批一起問。
      let batch: { names: string[]; run: Promise<void> } | null = null;
      const ask = (n: string): Promise<void> => {
        if (!batch) {
          const names: string[] = [];
          batch = { names, run: Promise.resolve().then(() => ((batch = null), fetchPeople(secret, names))) };
        }
        batch.names.push(n);
        return batch.run;
      };
      const ready = (n: string) => ((memo.get(`ppl:n:${personKey(n)}`)?.until ?? 0) > Date.now() ? { v: undefined } : undefined);
      await Promise.all(need.map((n) => centralTurn<void>(`ppl:${personKey(n)}`, () => ready(n), () => ask(n))));
    }
  }
  for (const [k] of want) {
    if (out.has(k)) continue;
    const hit = memo.get(`ppl:n:${k}`);
    if (hit?.value) out.set(k, hit.value as Person);
  }
  return out;
}

/** 向中央查這些名字（每次最多 200 個），結果（含查不到的）放進快取。中央沒回應的這次略過、不快取。 */
async function fetchPeople(secret: string, need: string[]): Promise<void> {
  const token = await serviceToken(secret).catch(() => null);
  if (!token) return;
  for (let i = 0; i < need.length; i += 200) {
    const chunk = need.slice(i, i + 200);
    try {
      const t0 = Date.now();
      const res = await centralFetch(`${CENTRAL}/v1/people/lookup`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ display_names: chunk }), signal: AbortSignal.timeout(6000) });
      logCall(token, "/v1/people/lookup", Date.now() - t0);
      if (!res.ok) continue;
      const b = (await res.json().catch(() => null)) as { people?: unknown[]; matched_names?: { name?: unknown; person_id?: unknown }[] } | null;
      const byId = new Map((b?.people ?? []).map(toPerson).filter((p): p is Person => !!p).map((p) => [p.personId, p]));
      const got = new Set<string>();
      for (const m of b?.matched_names ?? []) {
        const k = personKey(str(m.name));
        const p = byId.get(str(m.person_id));
        if (!k || !p || p.mergedInto) continue;
        got.add(k);
        memo.set(`ppl:n:${k}`, { value: p, until: Date.now() + TTL });
      }
      for (const n of chunk) {
        const k = personKey(n);
        if (!got.has(k)) memo.set(`ppl:n:${k}`, { value: null, until: Date.now() + TTL });
      }
    } catch {
      /* 這次中央沒回應：略過、不快取 */
    }
  }
}

/** 讀一個人（用 person_id；不用快取）。查不到或已綁定會員回 null；中央沒回應回 undefined（寫入前要分清楚，不可當成沒有這個人）。 */
export async function getPerson(secret: string | undefined, personId: string): Promise<Person | null | undefined> {
  if (!secret || !personId) return undefined;
  const token = await serviceToken(secret).catch(() => null);
  if (!token) return undefined;
  try {
    const t0 = Date.now();
    const res = await centralFetch(`${CENTRAL}/v1/people/${encodeURIComponent(personId)}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) });
    logCall(token, "/v1/people/:id", Date.now() - t0);
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    const b = (await res.json().catch(() => null)) as { person?: unknown } | null;
    const p = toPerson(b?.person ?? b);
    return p && !p.mergedInto ? p : null;
  } catch {
    return undefined;
  }
}

/** 人名簿全部的人（沒綁定會員的；依名字排序；最多 5000 人）。同音搜尋用（本名的讀音），快取 10 分鐘。讀不到回 undefined（不快取）。 */
export async function allPeople(secret: string | undefined): Promise<Person[] | undefined> {
  const hit = memo.get("ppl:all");
  if (hit && hit.until > Date.now()) return hit.value as Person[];
  if (!secret) return undefined;
  const token = await serviceToken(secret);
  if (!token) return undefined;
  const out: Person[] = [];
  let cursor = "";
  try {
    for (let page = 0; page < 25; page++) {
      const res = await centralFetch(`${CENTRAL}/v1/people?limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) return undefined;
      const b = (await res.json().catch(() => null)) as { people?: unknown[]; next_cursor?: unknown } | null;
      for (const p of (b?.people ?? []).map(toPerson)) if (p && !p.mergedInto) out.push(p);
      cursor = str(b?.next_cursor);
      if (!cursor) break;
    }
  } catch {
    return undefined;
  }
  memo.set("ppl:all", { value: out, until: Date.now() + TTL });
  return out;
}

/** 預設基本資料欄位 → 中央人名簿欄位名稱。 */
export const PEOPLE_FIELD: Record<string, string> = {
  legal: "legal_name",
  title: "job_title",
  rank: "rank",
  system: "education_system",
  center: "education_center",
  plat: "upline_platinum",
  diam: "upline_diamond",
  amg: "after_meeting_group",
  join: "join_date",
  nonAmway: "non_amway",
  aliases: "aliases",
  displayName: "display_name",
};
/** 中央的欄位名稱 → 預設基本資料欄位（錯誤訊息標欄位用）。 */
export const FIELD_OF_PEOPLE: Record<string, string> = Object.fromEntries(Object.entries(PEOPLE_FIELD).map(([a, b]) => [b, a]));

export type PeopleWrite = { status: number; body: Record<string, unknown> | null };
/** 寫人名簿（超級管理員本人的會員 Token）。成功後清快取。timeout：搬家一次 500 筆要久一點。 */
export async function peopleCall(token: string, path: string, init: RequestInit = {}, timeout = 8000): Promise<PeopleWrite> {
  const t0 = Date.now();
  try {
    const res = await centralFetch(`${CENTRAL}/v1/people${path}`, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.body ? { "content-type": "application/json" } : {}) }, signal: AbortSignal.timeout(timeout) });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok) forgetPeople();
    return { status: res.status, body };
  } catch {
    return { status: 0, body: null };
  } finally {
    logCall(token, `/v1/people${path === "/import" ? path : path.replace(/^\/[^/]+/, "/:id")}`, Date.now() - t0);
  }
}

/** 中央的錯誤 → 給畫面看的中文說明與要標的欄位（預設基本資料的欄位名稱）。 */
export async function peopleError(secret: string | undefined, r: PeopleWrite): Promise<{ status: number; code: string; message: string }> {
  const e = (r.body?.error ?? r.body ?? {}) as { code?: unknown; message?: unknown; details?: { field_key?: unknown; reason?: unknown; person_id?: unknown; name?: unknown } };
  const code = str(e.code);
  const d = e.details ?? {};
  if (r.status === 409 && code === "duplicate_name") {
    const other = str(d.person_id) ? await getPerson(secret, str(d.person_id)) : null;
    const who = other?.displayName || str(d.name) || "另一個人";
    return { status: 409, code: "duplicate_name", message: `「${str(d.name) || "這個名字"}」已經是「${who}」的名字或其他寫法` };
  }
  if (r.status === 409 && code === "already_merged") return { status: 409, code, message: "這個人已經綁定成會員，請改用代填會員資料" };
  if (r.status === 422) {
    const fk = str(d.field_key);
    const field = FIELD_OF_PEOPLE[fk] ?? fk;
    const reason = str(d.reason);
    const label: Record<string, string> = { legal: "真實姓名", title: "職稱", rank: "獎銜", system: "系統", center: "中心", plat: "上手白金", diam: "上手鑽石", amg: "會後會小組白金領導人", join: "加入年份", aliases: "其他寫法", displayName: "名字" };
    const why: Record<string, string> = { required: "必須填寫", too_long: "太長了", too_many: "太多個了", format: "格式不對", not_in_vocabulary: "不在會員中心的清單裡", not_an_option: "不是可選的項目", year_only: "只有年份，會員的加入日期需要完整日期" };
    return { status: 422, code: `invalid_field:${field}`, message: `${label[field] ?? "欄位"}${why[reason] ?? "不符合規定"}${str(e.message) && !why[reason] ? `（${str(e.message)}）` : ""}` };
  }
  if (r.status === 404) return { status: 404, code: "not_found", message: "人名簿裡找不到這個人（可能已被刪除），請重新整理" };
  // 5xx、429、逾時、斷線＝暫時不知道，不可以說成「沒有權限」（串接指令 2026-12-23.1）；401＝登入憑證要換一張，App 會自己換好再送。
  if (isUnknown(r.status)) return { status: 502, code: "central_unavailable", message: UPGRADING_MSG };
  if (r.status === 401) return { status: 401, code: "unauthenticated", message: "登入憑證需要更新，請再試一次" };
  return { status: 403, code: "forbidden", message: "沒有權限修改人名簿（只有超級管理員）" };
}

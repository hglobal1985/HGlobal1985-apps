/** 搬會員中心（三）：每個人填的其他欄位、公開或隱藏、上手、審核申請、職務、協助範圍、社群以外的個人資料。 */
import { FIELDS, NONE, UNKNOWN, VARIES } from "../../../apps/id/src/members/fields.ts";
import { linkUplines, partsWork } from "../../../apps/id/src/members/names.ts";
import { UPLINES } from "./id-people.mjs";

const ALL = new Map(FIELDS.map((f) => [f.key, f]));

/** 一般欄位存名冊；電話、生日、聯絡信箱存保險箱。只有和預設不同的公開設定才要存。 */
export function values(m, all) {
  const [plain, secret] = [[], []];
  for (const x of all.values()) {
    if (!x.registered) continue;
    for (const [key, { v, at, app }] of [...x.basic, ...x.amway]) {
      const f = ALL.get(key);
      if (!f || v === null) continue;
      if (f.where === "value" && v !== f.first) plain.push({ member_id: x.id, key, value_json: JSON.stringify(f.type === "tags" ? [v].flat() : String(v)), updated_at: at, app: app ?? null });
      if (f.where === "private") secret.push({ member_id: x.id, key, value: String(v), updated_at: at, app: app ?? null });
    }
  }
  m.put("roster", "field_values", plain);
  m.put("vault", "private_values", secret);
  m.put("roster", "field_shown", m.old.id.rows("profile_visibility").flatMap((r) => {
    const [f, shown] = [ALL.get(r.field_key), r.visibility === "public"];
    return !f || f.fixed || f.mine || f.shown === shown || !all.has(r.member_id) ? [] : [{ member_id: r.member_id, key: r.field_key, shown, updated_at: m.iso(r.updated_at) ?? m.now }];
  }));
}

const STATE = { [NONE]: "none", [UNKNOWN]: "unknown", [VARIES]: "varies" };
/**
 * 上手：照他打的字搬。剛好只有一位這樣叫就先接上（還是要請杜杜龍按「對」），對不到的留著字，以後有人註冊會自動接上。
 * 接的方法直接用會員中心平常在用的那一句，搬過去和以後自己填的結果才會一樣。
 */
export function uplines(m, all) {
  const rows = [];
  const add = (member_id, kind, text, at) => {
    if (typeof text !== "string" || !text.trim()) return;
    const state = STATE[text.trim()] ?? "text";
    rows.push({ member_id, kind, text: state === "text" ? text.trim() : null, norm: state === "text" ? m.norm(text) : null, state, updated_at: at });
  };
  for (const x of all.values()) for (const f of UPLINES) add(x.id, f.kind, x.registered ? x.amway.get(f.key)?.v : x.old?.[f.key], x.registered ? x.amway.get(f.key)?.at : x.row.updated_at);
  m.put("roster", "uplines", rows);
  m.now_all("roster", "BEGIN");
  for (const x of [...all.values()].sort((a, b) => b.registered - a.registered || (a.id < b.id ? -1 : 1))) for (const s of [...partsWork(x.id), linkUplines(x.id)]) m.now_all("roster", s.sql, ...s.args);
  m.now_all("roster", "COMMIT");
  const asks = m.now_all("roster", "SELECT norm, MIN(text) AS text, MAX(target_id) AS suggest_id, COUNT(*) AS n FROM uplines WHERE state = 'text' GROUP BY norm ORDER BY norm");
  m.put("roster", "name_links", asks.map((x) => ({ norm: x.norm, text: x.text, suggest_id: x.suggest_id, reason: x.suggest_id ? "名字一樣" : null, at: m.now })));
  const open = asks.filter((x) => !x.suggest_id);
  m.note(`上手一共有 ${asks.length} 種寫法：${asks.length - open.length} 種找得到人、${open.length} 種會員和人名簿都沒有。全部排在後台「認名字」等杜杜龍按，沒按之前照舊顯示他們打的字${open.length ? `。找不到人的：${open.map((x) => `${x.text}（${x.n} 位填）`).join("、")}` : ""}`);
}

/** 審核過的紀錄全部留著；還在等的照樣等。 */
const DONE = { approved: "approved", superseded: "replaced", pending: "waiting", rejected: "rejected", withdrawn: "withdrawn" };
const REVIEWED = { education_center: "center", rank: "rank" };
export function requests(m, all) {
  const waiting = new Set();
  const rows = m.old.id.all("SELECT * FROM amway_review_requests ORDER BY created_at, id").flatMap((r) => {
    const [field, member_id] = [REVIEWED[r.field_key], m.member(r.member_id)];
    if (!field || !all.has(member_id)) return [];
    const word = (raw) => {
      const v = m.json(raw, raw);
      return typeof v === "string" && v.trim() ? v.trim() : null;
    };
    const text = word(r.requested_value);
    const value = field === "center" ? m.unit(text ?? "") : m.maps.isRank(text) ? text : null;
    let state = DONE[r.status] ?? "replaced";
    // 一個人同一欄只會有一件在等
    if (state === "waiting" && (waiting.has(`${member_id} ${field}`) || all.get(member_id).row.identity !== "business")) state = "replaced";
    if (state === "waiting") waiting.add(`${member_id} ${field}`);
    const final = word(r.approved_value);
    return [{ id: r.id, member_id, field, value, text: value ? null : text, state, unit: m.unit(r.center_norm ?? ""), app: r.app_id === "central" ? null : r.app_id, created_at: m.iso(r.created_at) ?? m.now, decided_at: m.iso(r.decided_at), decided_by: m.member(r.decided_by), final: final === text ? null : final, why: r.close_reason }];
  });
  // 欄位上寫著在等、卻沒有申請紀錄的（以前出過這種狀況）：補一件，才會有人看到
  for (const x of all.values()) {
    if (!x.registered || x.row.identity !== "business") continue;
    const unit = m.unit(x.waiting.center ?? "") ?? x.row.unit;
    for (const field of ["center", "rank"]) {
      const text = x.waiting[field];
      if (!text || waiting.has(`${x.id} ${field}`) || (field === "rank" && (text === "none" || !m.maps.isRank(text)))) continue;
      const value = field === "center" ? m.unit(text) : text;
      rows.push({ id: m.idOf("r-", `${x.id} ${field}`), member_id: x.id, field, value, text: value ? null : text, state: "waiting", unit, app: null, created_at: m.now, decided_at: null, decided_by: null, final: null, why: null });
    }
  }
  m.put("roster", "requests", rows);
}

/** 職務。以前沒寫中心的，實際上就是照本人的中心在用：把中心寫上去，權限不變。 */
const OFFICE = ["super_admin", "secretary"];
export function staff(m, all) {
  const none = [];
  let filled = 0;
  const rows = new Map();
  for (const r of m.old.id.all("SELECT * FROM staff_roles ORDER BY granted_at, member_id, role")) {
    const member_id = m.member(r.member_id);
    if (!all.has(member_id)) continue;
    const unit = OFFICE.includes(r.role) ? "" : (all.get(member_id).row.unit ?? "");
    if (unit) filled += 1;
    else if (!OFFICE.includes(r.role)) none.push(all.get(member_id).visible ?? member_id);
    rows.set(`${member_id} ${r.role} ${unit}`, { member_id, role: r.role, unit, at: m.iso(r.granted_at) ?? m.now, by_id: m.member(r.granted_by) });
  }
  m.put("roster", "roles", [...rows.values()]);
  if (filled) m.note(`${filled} 筆職務以前沒有寫是哪個中心（實際上照本人的中心在用），搬過去時把中心寫清楚了，權限不變；後台「職務」可以改`);
  if (none.length) m.note(`這幾位的職務沒有中心、本人也沒有通過的中心，搬過去一樣什麼中心都看不到，請到後台「職務」選中心：${[...new Set(none)].join("、")}`);
  helpers(m, all);
}
const SCOPE = { center: "center", upline_diamond: "diamond", upline_platinum: "platinum", after_meeting_group: "meeting", member: "member" };
/** 協助範圍：中心、會員用編號記；上手的三種，找得到人就記那個人，找不到記名字。 */
function helpers(m, all) {
  const find = (name) => {
    const hit = m.now_all("roster", "SELECT p.id, p.dist FROM person_names n JOIN persons p ON p.id = n.member_id WHERE n.norm = ? AND p.state = 'ok' AND NOT (p.registered = 1 AND n.kind = 'name') ORDER BY p.registered DESC, p.id", m.norm(name));
    return new Set(hit.map((x) => x.dist)).size === 1 ? `p:${hit[0].id}` : `t:${m.norm(name)}`;
  };
  const rows = m.old.id.rows("assist_scopes").flatMap((r) => {
    const [member_id, scope] = [m.member(r.member_id), SCOPE[r.scope_type]];
    if (!all.has(member_id) || !scope) return [];
    const target = scope === "center" ? m.unit(r.value_label) : scope === "member" ? m.member(r.value_norm) : find(r.value_label);
    if (!target) return m.skip("協助範圍", member_id, r.value_label, "這個中心或會員已經不在了", "後台「協助窗口」重新指定"), [];
    return [{ member_id, scope, target, label: r.value_label, at: m.iso(r.granted_at) ?? m.now, by_id: m.member(r.granted_by) }];
  });
  m.put("roster", "helpers", [...new Map(rows.map((r) => [`${r.member_id} ${r.scope} ${r.target}`, r])).values()]);
  const merges = m.old.id.rows("assist_aliases").flatMap((r) => {
    const scope = SCOPE[r.type];
    if (!scope || scope === "center") return []; // 中心的別名已經變成中心的其他寫法
    const [from, to] = [find(r.from_norm), find(r.to_label)];
    return from === to ? [] : [{ scope, norm: from, to_norm: to, to_label: r.to_label, at: m.iso(r.created_at) ?? m.now, by_id: m.member(r.created_by) }];
  });
  m.put("roster", "name_merges", [...new Map(merges.map((r) => [`${r.scope} ${r.norm}`, r])).values()]);
}

/** 像同一個人的：杜杜龍按過「不是同一個人」的不再問；剩下的照新的規則列一次。 */
export function pairs(m, all) {
  const rows = new Map();
  const add = (x, y, why, state) => {
    const [a, b] = x < y ? [x, y] : [y, x];
    if (a !== b && all.has(a) && all.has(b) && !rows.has(`${a} ${b}`)) rows.set(`${a} ${b}`, { a, b, why, state, at: m.now });
  };
  for (const text of m.setting("account_merge_skipped", []) ?? []) {
    const [a, b] = String(text).split("|").map((x) => m.member(x) ?? x);
    add(a, b, "legal", "different");
  }
  const ask = (sql, why) => m.now_all("roster", sql).forEach((x) => add(x.a, x.b, typeof why === "function" ? why(x) : why, "waiting"));
  ask("SELECT DISTINCT p.id AS a, q.id AS b FROM dist_numbers n JOIN dist_numbers o ON o.number = n.number AND o.country = n.country AND o.dist > n.dist JOIN persons p ON p.dist = n.dist AND p.state = 'ok' JOIN persons q ON q.dist = o.dist AND q.state = 'ok'", "number");
  const mails = Map.groupBy(m.now_all("vault", "SELECT DISTINCT member_id, lower(trim(email)) AS mail FROM identities WHERE email IS NOT NULL AND email_relay = 0"), (x) => x.mail);
  for (const list of mails.values()) for (const x of list) for (const y of list) add(x.member_id, y.member_id, "contact", "waiting");
  const seen = "NOT (p.registered = 1 AND n.kind = 'name') AND n.kind IN ('legal', 'alias', 'name') AND p.state = 'ok'";
  const names = Map.groupBy(m.now_all("roster", `SELECT DISTINCT n.norm, p.id, p.dist, p.registered FROM person_names n JOIN persons p ON p.id = n.member_id WHERE ${seen}`), (x) => x.norm);
  for (const list of names.values()) if (list.length > 1 && list.length <= 21) for (const x of list) for (const y of list) if (x.dist !== y.dist) add(x.id, y.id, x.registered && y.registered ? "legal" : "name", "waiting");
  m.put("roster", "dup_pairs", [...rows.values()]);
  const open = [...rows.values()].filter((x) => x.state === "waiting");
  const label = (id) => all.get(id).visible ?? all.get(id).row.name;
  if (open.length) m.note(`後台「重複的人」有 ${open.length} 對等杜杜龍看：${open.map((x) => `${label(x.a)}／${label(x.b)}（${{ number: "會員編號一樣", contact: "登入的信箱一樣", legal: "本名一樣", name: "名字一樣" }[x.why]}）`).join("、")}`);
}

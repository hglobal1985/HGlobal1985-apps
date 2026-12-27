/** 搬會員中心（二）：每一個人。會員和還沒註冊的人（人名簿）放同一張表；獎銜、編號放在直銷權，夫妻兩個人指到同一筆。 */
import { planCodes } from "../../../apps/id/src/members/codes.ts";
import { coupleLabel } from "../../../apps/id/src/members/couples.ts";
import { NO_NAME } from "../../../apps/id/src/members/create.ts";
import { FIELDS } from "../../../apps/id/src/members/fields.ts";
import { publicCode } from "../../../apps/id/src/members/number.ts";
import { missingOf } from "../../../apps/id/src/members/rules.ts";

/** 舊的值有的是 JSON 文字、有的是沒有引號的字。純數字照原來的字留著，不可以變成數字。 */
export function loose(raw) {
  if (raw === null || raw === undefined) return null;
  let v = raw;
  try {
    v = JSON.parse(raw);
  } catch {
    // 本來就是一般的字
  }
  if (typeof v === "number") v = String(raw);
  if (typeof v === "string") v = v.trim();
  return v === "" || (Array.isArray(v) && !v.length) ? null : v;
}
const EMPTY = { id: null, text: null };
/** 對得到清單就用編號，對不到（無、不知道、清單以外的）留文字。 */
const place = (find, text) => (typeof text !== "string" ? EMPTY : find(text) ? { id: find(text), text: null } : { id: null, text });
export const UPLINES = FIELDS.filter((f) => f.where === "upline");

/** 每一位會員填過的每一欄：編號 → 欄位 → 值。 */
function valuesOf(m, table, make) {
  const out = new Map();
  for (const r of m.old.id.rows(table)) {
    if (!out.has(r.member_id)) out.set(r.member_id, new Map());
    out.get(r.member_id).set(r.field_key, make(r));
  }
  return out;
}

/** 舊的會員，整理成一個人一份（還沒寫）。 */
function readMembers(m) {
  const { id, learn } = m.old;
  const at = (v) => m.iso(v) ?? m.now;
  const basic = valuesOf(m, "profile_field_values", (r) => ({ v: loose(r.value), at: at(r.updated_at), app: r.updated_by_app === "central" ? null : r.updated_by_app }));
  const amway = valuesOf(m, "amway_field_values", (r) => ({ v: loose(r.value), next: loose(r.pending_value), ok: r.value_approved === 1, at: at(r.updated_at) }));
  const pressed = new Set(id.all("SELECT member_id FROM amway_review_requests WHERE field_key = 'education_center' AND status = 'approved'").map((r) => r.member_id));
  const founders = new Set((m.setting("founders", []) ?? []).map(m.member));
  const sets = new Map(id.rows("member_badge_sets").map((r) => [r.member_id, r.set_id]));
  const inviter = new Map(learn.rows("invite_claims").map((r) => [r.member_sub, m.member(r.inviter_sub)]));
  const numbers = Map.groupBy(id.all("SELECT * FROM member_numbers ORDER BY member_id, position"), (r) => r.member_id);
  return id.all("SELECT * FROM members WHERE status <> 'deleted' ORDER BY id").map((r) => {
    const [f, a] = [basic.get(r.id) ?? new Map(), amway.get(r.id) ?? new Map()];
    const val = (k) => f.get(k)?.v ?? null;
    const am = (k) => a.get(k)?.v ?? null;
    const system = place(m.maps.systemOf, am("education_system"));
    const ours = system.id !== null && m.maps.isOurs(system.id);
    const [c, k] = [a.get("education_center"), a.get("rank")];
    const center = c?.ok ? place(m.unit, c.v) : EMPTY;
    const rank = k?.v && (k.ok || !ours) && m.maps.isRank(k.v) ? k.v : null;
    const ask = (x) => (x && ours ? (x.next ?? (x.ok ? null : x.v)) : null);
    const waiting = { center: ask(c), rank: ask(k) };
    const filled = UPLINES.filter((u) => am(u.key)).map((u) => u.kind);
    const business = r.amway_enabled !== 0 && a.get("amway_newcomer")?.v !== true;
    const touched = [am("education_system"), c, k, val("legal_name"), filled.length, r.amway_enabled === 0, a.get("amway_newcomer")?.v === true].some(Boolean);
    const identity = !touched ? null : r.amway_enabled === 0 ? "non_amway" : business ? "business" : "consumer";
    // 已經有人按過中心的照樣算；寰宇的人但中心從來沒人按過的，照舊看得到，後台列一張名單請杜杜龍按
    const seen = center.id || center.text;
    const passedBy = identity === null ? null : identity !== "business" ? "auto" : !ours ? null : seen ? (pressed.has(r.id) ? "review" : "staff") : "legacy";
    const legal = val("legal_name");
    const missing = missingOf({ identity, name: legal, system, center: seen ? center : place(m.unit, waiting.center), rank: rank ?? waiting.rank, uplines: filled, ours });
    const last = [f.get("legal_name"), a.get("education_system"), c, k, a.get("upline_platinum"), a.get("upline_diamond")].map((x) => x?.at ?? "").sort().at(-1);
    const mine = own(r, numbers.get(r.id) ?? []);
    const uploaded = r.avatar_source === "upload";
    return {
      id: r.id, registered: 1, rank, waiting, numbers: mine, basic: f, amway: a, auto: autoCode(r), numbersAt: at((numbers.get(r.id) ?? [])[0]?.updated_at), visible: legal, short: null,
      row: {
        id: r.id, registered: 1, state: r.status === "active" ? "ok" : "off", name: val("display_name") ?? (r.display_name?.trim() || NO_NAME), legal_name: legal,
        avatar: uploaded ? r.avatar_url : r.avatar_source === "google" ? (r.avatar_url ?? r.google_picture_url) : null, avatar_key: uploaded ? `avatars/${r.id}` : null, avatar_from: r.avatar_source === "google" ? "login" : "upload",
        country: val("country") ?? r.registration_country, identity, passed: passedBy ? 1 : 0, passed_by: passedBy, system: system.id, system_text: system.text, unit: center.id, unit_text: center.text,
        badge_set: sets.get(r.id) ?? null, titles_json: [val("job_title") ?? []].flat(), founder: founders.has(r.id), since: am("join_date"), number_unknown: r.number_unknown ?? 0, indexable: r.search_indexable ?? 0,
        invited_by: inviter.get(r.id) ?? null, setup_at: missing.length ? null : last || at(r.updated_at), created_at: at(r.created_at), updated_at: at(r.updated_at),
      },
    };
  });
}
/** 自己填過的安麗編號（切換成非安麗會員的人，以前填的也留著）。 */
function own(r, rows) {
  let list = [];
  try {
    list = JSON.parse(r.own_numbers ?? "[]") ?? [];
  } catch {
    // 看不懂就用下面那一份
  }
  if (!list.length && r.number_customized === 1) list = rows;
  return [...new Map(list.filter((x) => x?.number).map((x) => [publicCode(x), { country: x.country, number: String(x.number) }])).values()];
}
/** 系統配的公開代碼：分享出去的網址、印出來的條碼靠它，一定照舊。最早那幾位註冊時就填了自己的編號，所以沒有。 */
const autoCode = (r) => (r.reserved_number ? publicCode({ country: r.reserved_number_country ?? "TW", number: r.reserved_number }) : null);
/** 沒有系統編號、自己的編號又被別人先用了：補一個，格式和平常系統配的一樣（0 開頭）。 */
const spareCode = (m, id, taken) => {
  for (let i = 0; ; i++) {
    const code = `TW0${String(parseInt(m.idOf("", `auto ${id} ${i}`).slice(0, 8), 36) % 1e8).padStart(8, "0")}`;
    if (!taken.has(code)) return code;
  }
};

/** 人名簿：還沒註冊的人。已經併進會員的只留一個空殼，舊編號才找得到人。 */
function readBook(m) {
  const at = (v) => m.iso(v) ?? m.now;
  const book = new Map(m.old.id.rows("people").map((r) => [r.id, r]));
  const end = (r) => {
    let x = r;
    for (let i = 0; x.merged_into && i < 5; i++) {
      const who = m.member(x.merged_into);
      if (who) return who;
      if (!book.has(x.merged_into)) return null;
      x = book.get(x.merged_into);
    }
    return x === r ? null : x.id;
  };
  const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return [...book.values()].map((r) => {
    const [system, center] = [place(m.maps.systemOf, text(r.education_system)), place(m.unit, text(r.education_center))];
    const non = r.non_amway === 1;
    const passed = non || center.id || center.text;
    const rank = m.maps.isRank(r.rank) ? r.rank : null;
    return {
      id: r.id, registered: 0, rank, numbers: [], old: r, visible: r.display_name, short: null, into: r.merged_into ? end(r) : null, aliases: m.json(r.aliases, []),
      row: {
        id: r.id, registered: 0, state: r.merged_into ? "gone" : "ok", name: r.display_name, legal_name: text(r.legal_name), identity: non ? "non_amway" : "business", passed: passed ? 1 : 0, passed_by: passed ? "staff" : null,
        system: system.id, system_text: system.text, unit: center.id, unit_text: center.text, titles_json: m.json(r.job_title, []), since: text(r.join_date), source: r.source_app, created_at: at(r.created_at), updated_at: at(r.updated_at),
      },
    };
  });
}
/** 空殼：只剩編號，什麼個人資料都沒有。 */
const shell = (row, into) => ({ id: row.id, registered: row.registered, state: "gone", merged_into: into, name: "已刪除的會員", dist: row.id, indexable: 0, created_at: row.created_at, updated_at: row.updated_at });

/** 夫妻：找出兩位是誰，開一筆共用的直銷權。 */
function couples(m, all, names) {
  const byName = Map.groupBy([...all.values()].filter((x) => x.visible), (x) => m.norm(x.visible));
  const done = new Set();
  m.maps.couplesSkipped = 0;
  return m.old.id.all("SELECT * FROM couples ORDER BY created_at, id").flatMap((c) => {
    const side = (s) => {
      const book = all.get(c[`${s}_person_id`]) ?? null;
      const id = m.member(c[`${s}_member_id`]) ?? m.maps.bookTo.get(book?.id) ?? book?.id;
      if (id && all.has(id)) return all.get(id);
      const same = byName.get(m.norm(c[`${s}_name`])) ?? [];
      if (same.length !== 1) return made(m, all, c, c[`${s}_name`]);
      m.note(`夫妻「${c.display}」：名單上的「${c[`${s}_name`]}」以前只有名字，搬家時對到同名的${same[0].registered ? "會員" : "人名簿"}（只有一位這樣叫）；不對的話到後台「夫妻」解除`);
      return same[0];
    };
    const [a, b] = [side("a"), side("b")];
    if (a.id === b.id || done.has(a.id) || done.has(b.id)) {
      m.maps.couplesSkipped += 1;
      m.skip("夫妻", c.id, c.display, "同一個人登記了兩次", "後台「夫妻」重新登記");
      return [];
    }
    done.add(a.id).add(b.id);
    for (const [x, s] of [[a, "a"], [b, "b"]]) {
      const name = c[`${s}_name`].trim();
      if (m.norm(x.visible ?? "") !== m.norm(name)) names.call(x.id, "alias", name);
      // 以前名單上寫什麼名字，寫在一起時就照樣（他自己還沒填本名、或名單上用的是別的寫法）
      x.short = c[`${s}_short`]?.trim() || (x.visible && m.norm(x.visible) === m.norm(name) ? null : name);
    }
    const separate = c.rank_mode === "separate";
    const at = m.iso(c.created_at) ?? m.now;
    const first = c.first === "b" ? b : a;
    const dist = { id: c.id, rank: (m.maps.isRank(c.rank) ? c.rank : null) ?? m.maps.higher(a.rank, b.rank), rank_mode: separate ? "separate" : "shared", first_id: first.id, label: c.short_name?.trim() || null, bound_at: at, bound_by: "move", created_at: at, updated_at: m.iso(c.updated_at) ?? at };
    if (separate) for (const [x, s] of [[a, "a"], [b, "b"]]) x.row.rank_own = (m.maps.isRank(c[`${s}_rank`]) ? c[`${s}_rank`] : null) ?? x.rank ?? "none";
    const same = a.numbers.filter((x) => b.numbers.some((y) => publicCode(x) === publicCode(y)));
    const numbers = [...new Map([...same, ...a.numbers, ...b.numbers].map((x) => [publicCode(x), x])).values()];
    const face = (x) => ({ id: x.id, display: x.visible ?? "", short: x.short, registered: 1, legal_name: x.visible ?? null });
    const label = coupleLabel(dist, face(a), face(b));
    for (const x of [a, b]) {
      Object.assign(x, { dist: c.id });
      if (label) names.call(x.id, "couple", label);
    }
    return [{ ...dist, numbers, people: [a, b] }];
  });
}
/** 名單上有名字、但會員和人名簿都沒有的那一位：補進人名簿。 */
function made(m, all, c, name) {
  const at = m.iso(c.created_at) ?? m.now;
  const id = m.idOf("p-", `couple ${c.id} ${name}`);
  const x = { id, registered: 0, rank: null, numbers: [], visible: name.trim(), short: null, aliases: [], row: { id, registered: 0, state: "ok", name: name.trim(), identity: "business", passed: 0, titles_json: [], source: "couples", created_at: at, updated_at: at } };
  all.set(id, x);
  m.note(`夫妻名單上的「${name}」會員和人名簿都沒有，補進人名簿`);
  return x;
}

/** 名字的每一種寫法，同一個人同一種只留一份。 */
function nameBook(m) {
  const rows = new Map();
  return {
    rows,
    call(member_id, kind, name) {
      const norm = m.norm(name ?? "");
      if (!norm) return;
      if (kind === "alias" && ["legal", "alias", "name"].some((k) => (k !== "name" || !m.maps.registered.has(member_id)) && rows.has(`${member_id} ${k} ${norm}`))) return;
      rows.set(`${member_id} ${kind} ${norm}`, { norm, member_id, name: String(name).trim(), kind });
    },
  };
}

/** 公開代碼（個人頁網址、通行證條碼）。同一個編號有好幾位在用時，先填的人拿到，另一位用系統配的，後台會列出來。 */
function codes(m, all, dists) {
  const rows = new Map();
  const add = (code, member_id, kind, now) => rows.set(code, { code: code.toUpperCase(), member_id, kind, now, created_at: all.get(member_id).row.created_at });
  for (const x of all.values()) if (x.registered && x.auto) add(x.auto, x.id, "auto", 0);
  const list = dists.map((d) => ({ ...d, live: d.people.filter((x) => x.registered).sort((a, b) => (a.id < b.id ? -1 : 1)) })).filter((d) => d.live.length)
    .sort((a, b) => (a.live[0].numbersAt < b.live[0].numbersAt ? -1 : 1));
  for (const d of list) {
    let first = d.live.every((x) => x.row.identity === "non_amway") ? null : (d.numbers[0] ?? null);
    // 打錯的編號（不到三個數字）做不出打得開的網址：先用系統配的，舊代碼留著紀錄
    if (first && !/^[A-Z]{2}\d{3,20}$/.test(publicCode(first))) {
      if (!rows.has(publicCode(first))) add(publicCode(first), d.live[0].id, "old", 0);
      first = null;
    }
    if (first && d.live.length > 1 && !rows.has(publicCode(first))) add(publicCode(first), d.live[0].id, "number", 0);
    const plan = planCodes({ first, members: d.live.map((x) => x.id), country: "TW" }, [...rows.values()]);
    for (const x of d.live) {
      const code = plan.find((p) => p.member === x.id)?.code;
      if (code) add(code, x.id, "number", 1);
      else add(x.auto ?? spareCode(m, x.id, rows), x.id, "auto", 1);
      if (!code && first) m.note(`「${x.visible ?? x.id}」的會員編號別人先用了，個人頁網址先用系統配的（後台「重複的人」會列出來）`);
    }
  }
  // 不是夫妻、但是填了同一個編號的：舊網址照會員編號的先後加 -1、-2 分兩位，分享出去的要認得是哪一位
  const same = Map.groupBy(list.flatMap((d) => (d.numbers[0] ? d.live.map((x) => ({ code: publicCode(d.numbers[0]), id: x.id, dist: d.id ?? d })) : [])), (x) => x.code);
  for (const [code, who] of same) {
    if (who.length < 2 || new Set(who.map((x) => x.dist)).size < 2) continue;
    who.sort((a, b) => (a.id < b.id ? -1 : 1)).forEach((x, i) => rows.has(`${code}-${i + 1}`) || add(`${code}-${i + 1}`, x.id, "old", 0));
  }
  // 以前換掉的、併掉的帳號的：分享出去的網址永遠打得開
  for (const r of m.old.id.rows("public_code_history")) {
    const who = m.member(r.member_id);
    if (who && all.has(who) && !rows.has(r.code)) add(r.code, who, "old", 0);
  }
  for (const r of m.old.id.all("SELECT id, reserved_number, reserved_number_country FROM members WHERE status = 'deleted' AND reserved_number IS NOT NULL")) {
    const [who, code] = [m.member(r.id), publicCode({ country: r.reserved_number_country ?? "TW", number: r.reserved_number })];
    if (who !== r.id && all.has(who) && !rows.has(code)) add(code, who, "old", 0);
  }
  return [...rows.values()];
}

export function people(m) {
  const [members, book] = [readMembers(m), readBook(m)];
  m.maps.registered = new Set(members.map((x) => x.id));
  m.maps.bookTo = new Map(book.filter((x) => x.into).map((x) => [x.id, x.into]));
  const all = new Map([...members, ...book.filter((x) => !x.row.merged_into && x.row.state !== "gone")].map((x) => [x.id, x]));
  const names = nameBook(m);
  for (const x of all.values()) {
    names.call(x.id, "name", x.row.name);
    names.call(x.id, "legal", x.row.legal_name);
  }
  for (const x of book) for (const name of [...(x.into ? [x.row.name, x.row.legal_name] : []), ...x.aliases]) names.call(x.into ?? x.id, "alias", name);
  const pairs = couples(m, all, names);
  const single = [...all.values()].map((x) => ({ id: x.id, rank: x.rank, created_at: x.row.created_at, updated_at: x.row.updated_at, numbers: x.numbers, people: x.dist ? [] : [x] }));
  const dists = [...pairs, ...single];

  m.put("roster", "persons", [...all.values()].map((x) => ({ ...x.row, short: x.short, dist: x.dist ?? x.id })));
  m.put("roster", "persons", [
    ...m.old.id.all("SELECT id, created_at, updated_at FROM members WHERE status = 'deleted'").map((r) => shell({ id: r.id, registered: 1, created_at: m.iso(r.created_at) ?? m.now, updated_at: m.iso(r.updated_at) ?? m.now }, m.member(r.id) === r.id ? null : m.member(r.id))),
    ...book.filter((x) => x.row.state === "gone").map((x) => shell(x.row, x.into)),
  ]);
  m.put("roster", "dists", dists.map((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== "numbers" && k !== "people"))));
  m.put("roster", "dist_numbers", dists.flatMap((d) => d.numbers.map((n, pos) => ({ dist: d.id, pos, ...n, updated_at: d.updated_at }))));
  m.put("roster", "person_codes", codes(m, all, dists));
  // 以前夫妻寫在一起的別種寫法：打舊的也找得到
  const coupleOf = new Map(pairs.map((d) => [d.id, d.people]));
  for (const r of m.old.id.all("SELECT k.couple_id, k.key FROM couple_keys k WHERE k.kind = 'old_display'")) for (const x of coupleOf.get(r.couple_id) ?? []) names.call(x.id, "old", r.key.replace(/^[a-z]:/, ""));
  sameNames(m, all, names);
  m.put("roster", "person_names", [...names.rows.values()]);
  m.maps.idPeople = all;
  return all;
}

/** 後台設定的「同一個人的好幾種名字」：找到是誰，其他的都加進他的其他寫法。 */
function sameNames(m, all, names) {
  const find = (name) => {
    const hit = new Set([...names.rows.values()].filter((r) => r.norm === m.norm(name) && (r.kind !== "name" || !m.maps.registered.has(r.member_id))).map((r) => r.member_id));
    return hit.size === 1 ? [...hit][0] : null;
  };
  const groups = (m.setting("name_aliases", []) ?? []).filter(Array.isArray);
  for (const g of groups) {
    const who = [...new Set(g.map(find).filter(Boolean))];
    if (who.length === 1 && all.has(who[0])) for (const name of g) names.call(who[0], "alias", name);
    else m.note(`「${g.join("、")}」${who.length ? "對到好幾個人" : "會員和人名簿都沒有"}，只留在「特殊關聯詞」，不加進誰的其他寫法`);
  }
  if (groups.length) m.put("roster", "settings", { key: "name_rules", value_json: groups, updated_at: m.now });
}

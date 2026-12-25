/** 搬會員中心（一）：組織、獎銜階梯、獎章、詞庫、欄位順序、社群平台、App 登記、共用功能。大家共用的對照都從這裡來。 */
import { unitId } from "../../../packages/member-kit/src/unit-id.ts";
import { BLOCK, FIELDS, makeBook } from "../../../apps/id/src/members/fields.ts";
import { fieldChoices } from "../../../apps/id/src/registry.ts";

const OURS = "寰宇";
/** 系統、中心。中心的固定編號由名字算出來，和別區搬資料用的 m.unit() 是同一支公式。 */
export function units(m) {
  const terms = m.old.id.all("SELECT term, pool, hglobal, sort_order, created_at, updated_at FROM vocab_terms WHERE pool IN ('education_system', 'education_center') ORDER BY pool DESC, sort_order, norm");
  const systems = terms.filter((x) => x.pool === "education_system");
  if (!systems.some((x) => x.hglobal === 1)) systems.unshift({ term: OURS, hglobal: 1, sort_order: 0 });
  const ours = unitId("system", systems.find((x) => x.hglobal === 1).term);
  const list = [];
  const names = new Map();
  const call = (kind, unit, name) => names.set(`${kind} ${m.norm(name)}`, { kind, norm: m.norm(name), unit, name });
  const add = (id, kind, name, parent, x) => {
    list.push({ id, kind, name, parent, pos: x?.sort_order ?? 0, hglobal: kind === "system" && x?.hglobal === 1, created_at: m.iso(x?.created_at) ?? m.now, updated_at: m.iso(x?.updated_at) ?? m.now });
    call(kind, id, name);
  };
  add("hq", "hq", "寰宇總部", null, terms.find((x) => m.unit(x.term) === "hq"));
  for (const x of systems) add(unitId("system", x.term), "system", x.term, "hq", x);
  for (const x of terms) if (x.pool === "education_center" && m.unit(x.term) !== "hq") add(m.unit(x.term), "center", x.term, ours, x);
  // 以前寰宇也寫成 H-Global1985、hglobal：打舊的寫法一樣找得到
  for (const o of m.old.id.all("SELECT value, label FROM amway_options WHERE field_key = 'education_system'")) for (const name of [o.value, o.label]) if (!names.has(`system ${m.norm(name)}`)) call("system", ours, name);
  m.put("roster", "units", list);
  m.put("roster", "unit_names", [...names.values()]);
  const hglobal = new Set(list.filter((x) => x.hglobal).map((x) => x.id));
  /** 這個系統算不算寰宇（舊的後台可以把好幾種寫法都標成寰宇）。 */
  m.maps.isOurs = (id) => hglobal.has(id);
  /** 系統的名字 → 固定編號；清單以外的＝null（只留文字）。 */
  m.maps.systemOf = (text) => names.get(`system ${m.norm(text)}`)?.unit ?? null;
}

/** 獎銜由低到高（舊的順序 10＝無）；獎章圖還在原本的檔案桶，鑰匙照舊。 */
export function ranks(m) {
  const list = m.old.id.all("SELECT value, label, sort_order, active FROM amway_options WHERE field_key = 'rank' ORDER BY sort_order");
  m.put("roster", "ranks", list.map((x) => ({ code: x.value, name: x.label, level: x.value === "none" ? 0 : x.sort_order - 10, active: x.active })));
  const level = new Map(list.map((x) => [x.value, x.value === "none" ? 0 : x.sort_order - 10]));
  m.maps.higher = (a, b) => ((level.get(b) ?? -1) > (level.get(a) ?? -1) ? b : a) ?? null;
  m.maps.isRank = (code) => level.has(code);
  m.put("roster", "badge_sets", m.old.id.rows("badge_sets").map((x) => ({ id: x.id, name: x.label, pos: x.sort_order, is_default: x.is_default, display: x.plate_display, updated_at: m.iso(x.updated_at) ?? m.now })));
  m.put("roster", "badges", m.old.id.rows("rank_badges").map((x) => ({
    set_id: x.set_id, rank: x.value, image_key: `badges/${x.set_id}/${x.image_of ?? x.value}.png`, image_of: x.image_of, version: x.version, width: x.width, height: x.height,
    art_left: x.art_left, art_top: x.art_top, art_right: x.art_right, art_bottom: x.art_bottom, plate: x.plate_width, full_left: x.full_left, full_top: x.full_top, full_right: x.full_right, full_bottom: x.full_bottom, updated_at: m.iso(x.updated_at) ?? m.now,
  })));
}

/** 打字時跳出來的詞。上手的三份不搬：新的直接從會員和人名簿找人。 */
const NOT_WORDS = ["education_center", "education_system", "upline_platinum", "upline_diamond", "upline_crown_ambassador"];
export function words(m) {
  m.put("roster", "terms", m.old.id.rows("vocab_terms").filter((x) => !NOT_WORDS.includes(x.pool)).map((x) => ({
    pool: x.pool, norm: m.norm(x.term), term: x.term, uses: x.uses ?? 0, pos: x.sort_order ?? 0, created_at: m.iso(x.created_at) ?? m.now, updated_at: m.iso(x.updated_at) ?? m.now,
  })));
  // 欄位順序：暱稱和會員編號沒有自己的位置（全站只用本名；編號固定在安麗資料最上面）
  const group = new Map(FIELDS.map((f) => [f.key, f.group]));
  m.put("roster", "fields", m.old.id.rows("profile_layout").flatMap((x) => {
    const grp = x.field_key.startsWith(BLOCK) ? "blocks" : group.get(x.field_key);
    return grp ? [{ key: x.field_key, grp, pos: x.sort_order, updated_at: m.iso(x.updated_at) ?? m.now, by_id: m.member(x.updated_by) }] : [];
  }));
  const own = (x, what) => {
    if (x.icon_data?.length) m.skip("自己換過的社群小圖示", x.id ?? x.key, x.label ?? x.name, "圖存在舊資料庫裡，搬過去會先用內建的圖", what);
  };
  for (const x of m.old.id.rows("social_platforms")) {
    own(x, "後台「社群平台」重新放一次");
    m.put("roster", "social_platforms", { key: x.key, name: x.name, pos: x.sort_order, icon: x.builtin_icon, icon_ver: x.icon_version, custom: x.custom, updated_at: m.iso(x.updated_at) ?? m.now });
  }
  for (const x of m.old.id.rows("social_links")) {
    const member_id = m.member(x.member_id);
    if (!member_id) continue;
    own(x, "本人在「社群連結」重新放一次");
    m.put("roster", "social_links", { id: x.id, member_id, platform: x.platform_key, url: x.url, label: x.label, pos: x.sort_order, created_at: m.iso(x.created_at) ?? m.now });
  }
}

/** 寰宇的 App 固定排前面。 */
const ORDER = ["learn", "homework", "hglobal-join"];
const LEARN_BACK = "https://learn.hglobal1985.com/api/v3/session/callback";
export function apps(m) {
  const id = m.old.id;
  const by = (table, key = "app_id") => new Map(id.rows(table).map((x) => [x[key], x]));
  const [overrides, hooks, sources] = [by("app_status_overrides"), by("app_webhooks"), by("app_people_sources")];
  const known = new Set(fieldChoices(makeBook([]), false).map((x) => x.key));
  const rows = id.all("SELECT * FROM registered_apps ORDER BY created_at, app_id");
  const place = (x) => (ORDER.includes(x) ? ORDER.indexOf(x) : ORDER.length + rows.findIndex((r) => r.app_id === x)) + 1;
  m.put("roster", "apps", rows.map((r) => {
    const d = m.json(r.definition, {});
    const over = overrides.get(r.app_id);
    const status = over?.status ?? d.status;
    const learn = r.app_id === "learn";
    const hook = learn ? null : hooks.get(r.app_id);
    return {
      id: r.app_id, name: d.name, state: status === "killed" ? "off" : status === "paused" ? "paused" : "on", why: over?.reason ?? null, kind: "inside", url: d.web_origins?.[0] ?? null, pos: place(r.app_id),
      callback: learn ? LEARN_BACK : null, origins_json: d.web_origins ?? [], returns_json: d.return_urls ?? [], fields_json: (d.member_data_fields ?? []).filter((k) => known.has(k)),
      scopes_json: d.scopes_restricted === false ? null : (d.scopes ?? []), purposes_json: d.contact_purposes ?? [], google_json: d.auth?.google_audiences ?? [], config_json: d.config ?? {}, min_version: d.min_version ?? "0.0.0",
      ios: d.ios_bundle_id ?? null, android: d.android_package ?? null,
      // 行動大學改成自己每分鐘來讀，不用再通知它；上台的人也改由它自己帶過來
      hook_url: hook?.url ?? null, hook_on: hook?.enabled ?? 0, hook_ver: hook?.secret_version ?? 1, people_url: learn ? null : (sources.get(r.app_id)?.url ?? null),
      created_at: m.iso(r.created_at) ?? m.now, updated_at: m.iso(r.updated_at) ?? m.now, by_id: m.member(r.updated_by),
    };
  }));
  m.maps.appState = new Map(rows.map((r) => [r.app_id, overrides.get(r.app_id)?.status ?? m.json(r.definition, {}).status]));
  m.put("roster", "app_members", tidy(id.rows("member_apps"), (x) => [m.member(x.member_id), x.app_id], (x, [member_id, app]) => ({ member_id, app, first_at: m.iso(x.first_seen_at) ?? m.now, last_at: m.iso(x.last_seen_at) ?? m.now }), (a, b) => ({ ...a, first_at: a.first_at < b.first_at ? a.first_at : b.first_at, last_at: a.last_at > b.last_at ? a.last_at : b.last_at })));

  // 共用功能：會員中心自己那一份（central）改看排程紀錄，不用登記成一款 App
  const NAME = { dependency_alerts: "deps_audit", uptime_watch: "uptime" };
  m.put("roster", "features", id.rows("eco_features").map((x) => ({ key: NAME[x.feature_key] ?? x.feature_key, settings_json: m.json(x.settings, {}), updated_at: m.iso(x.updated_at) ?? m.now, by_id: m.member(x.updated_by) })));
  m.put("roster", "feature_apps", id.rows("eco_feature_apps").filter((x) => m.maps.appState.has(x.app_id)).map((x) => ({
    key: NAME[x.feature_key] ?? x.feature_key, app: x.app_id, joined: x.participating, status: x.last_status, note: x.last_note, checked_at: m.iso(x.last_checked_at), updated_at: m.iso(x.updated_at) ?? m.now,
  })));
  m.put("vault", "error_counts", id.rows("eco_error_counts").map((x) => ({ app: x.app_id, day: x.day, kind: x.kind, page: x.page, version: x.app_version ?? "", n: x.count })));

  // 一把鑰匙一筆；雜湊照抄，繳作業手上的鑰匙不用換
  m.put("vault", "service_keys", id.rows("app_service_credentials").map((x) => ({ id: m.idOf("k-", `service ${x.app_id}`), app: x.app_id, kind: "service", hash: x.secret_hash, created_at: m.iso(x.created_at) ?? m.now, by_id: m.member(x.created_by), last_at: m.iso(x.last_used_at) })));
  m.put("vault", "oauth_clients", id.rows("oauth_clients").map((x) => ({
    id: x.client_id, name: x.name, secret_hash: x.client_secret_hash, auth_method: x.token_endpoint_auth_method, returns_json: m.json(x.redirect_uris, []), leaves_json: m.json(x.post_logout_redirect_uris, []), scopes_json: x.allowed_scopes.split(/\s+/).filter(Boolean),
    state: x.status === "active" ? "on" : "off", created_at: m.iso(x.created_at) ?? m.now, updated_at: m.iso(x.updated_at) ?? m.now,
  })));
}

/** 兩個帳號併在一起以後，同一格會有兩筆：用 join 合成一筆。keyOf 裡有空的就不要。 */
export function tidy(list, keyOf, make, join = (a) => a) {
  const out = new Map();
  for (const x of list) {
    const key = keyOf(x);
    if (key.some((k) => k === null || k === undefined)) continue;
    const [text, one] = [JSON.stringify(key), make(x, key)];
    out.set(text, out.has(text) ? join(out.get(text), one) : one);
  }
  return [...out.values()];
}

/**
 * 會員中心：會員、人名簿、組織、職務、登入、App 登記，搬進名冊（roster）和保險箱（vault）兩個新資料庫。
 * 分四支小程式：lib/id-org（組織和 App）、id-people（每一個人）、id-fields（填的資料、上手、審核、職務）、id-login（登入和紀錄）。
 * 三條一定要守住的規則：①已經登入的人不可以被登出 ②已經通過審核的照樣有效 ③分享出去的個人頁網址、條碼都要繼續有用。
 */
import { apps, ranks, tidy, units, words } from "../lib/id-org.mjs";
import { pairs, requests, staff, uplines, values } from "../lib/id-fields.mjs";
import { identities, logins, records } from "../lib/id-login.mjs";
import { people } from "../lib/id-people.mjs";

const ID = (list) => list.trim().split(/\s+/).map((t) => `id.${t}`);
const DUP = "和會員中心那一份重複，新網站直接問名冊";
/** 點邀請連結的人當時的身分：換成新的三種身分。 */
const CLICK_KIND = { amway: "partner", newcomer: "consumer", non: "outsider", guest: "guest" };

export default {
  name: "id",
  after: [],
  takes: [
    ...ID(`members member_numbers member_identities member_badge_sets member_merges member_apps public_code_history people couples couple_keys
      amway_field_values amway_options amway_review_requests profile_field_values profile_layout profile_visibility vocab_terms badge_sets rank_badges social_platforms social_links
      staff_roles assist_scopes assist_aliases consent_records deletion_requests passkeys app_sessions device_sso login_sessions login_transfers
      registered_apps app_status_overrides app_webhooks app_people_sources app_service_credentials oauth_clients eco_features eco_feature_apps eco_error_counts webhook_events`),
    "learn.member_devices", "learn.invite_clicks", "learn.invite_claims", "learn.couple_rejects", "learn.couple_singles",
  ],
  skips: {
    "id.people_keys": "人名簿每個名字的索引，新的由名字重新算",
    "id.member_avatars": "會員上傳的大頭照。檔案早就在檔案桶裡，新網站用同一個桶、同一個位置",
    "id.member_hglobal": "「是不是寰宇的人」的抄本，新的直接看會員現在的系統",
    "id.member_passkeys": "會員的指紋、臉部登入，杜杜龍決定不做了；大家照樣用 LINE、Google、Apple 登入",
    "id.notifications": "會員中心自己的舊通知，搬過去手機會全部再響一次；新的通知都在行動大學聊天的 AI助理那裡",
    "id.audit_log": "後台操作紀錄，只留 90 天，新的從上線那天開始記",
    "id.staff_grants": "「額外權限」已經決定拿掉，而且沒有人用",
    "id.platform_secrets": "空的，從來沒用過",
    "id.app_handoff_reports": "各款 App 回報自己接到第幾版，已經決定拿掉",
    "id.spouse_bindings": "更早一版的夫妻綁定，空的；現在的夫妻名單全部有搬",
    "id.spouse_candidates": "更早一版的夫妻綁定，空的",
    "id.spouse_members": "更早一版的夫妻綁定，空的",
    "id.login_flows": "登入到一半的暫存，幾分鐘就過期",
    "id.app_nonces": "登入到一半的暫存，幾分鐘就過期",
    "id.sso_codes": "登入到一半的暫存，幾分鐘就過期",
    "id.oauth_authorization_codes": "登入到一半的暫存，幾分鐘就過期",
    "id.oauth_refresh_tokens": "標準登入的長期憑證，空的，還沒有人用這種方式",
    "id.passkey_challenges": "後台確認身分到一半的暫存，幾分鐘就過期",
    "id.eco_uptime_state": "網站巡檢現在的狀態，新的五分鐘內自己重新看一次",
    "id.eco_digest_runs": "錯誤週報哪幾週寄過了，新的重新記",
    "id.eco_backup_runs": "每週備份做過幾次，新的重新記；備份檔還在",
    "learn.member_profiles": DUP,
    "learn.member_cards": DUP,
    "learn.member_hglobal": DUP,
    "learn.member_merges": DUP,
    "learn.member_merge_state": "合併會員時做到哪一步的記號，已經都做完了",
    "learn.central_events": "會員中心傳來的變動紀錄，都已經處理完",
    "learn.central_snapshots": "會員中心清單的暫存，新網站直接問",
    "learn.job_title_outbox": "等著寫回會員中心的職稱，已經全部寫完",
    "learn.name_aliases": "空的，已經改用設定裡的那一份（有搬）",
    "learn.name_merge_rejects": "空的，沒有人按過",
    "learn.ranks": DUP,
    "learn.center_names": "中心改名時的對照，空的",
    "learn.sessions": "更早一版的登入，空的",
    "learn.review_log": "和會員中心的審核紀錄重複（那一份有搬）",
  },
  skipSettings: {
    hglobal_systems: "哪些系統算寰宇，會員中心那邊有同一份",
    hglobal_initial: "第一次把大家標成寰宇時的紀錄，已經做完",
    hg_system_once: "一次性把系統填成寰宇的紀錄，已經做完",
    hg_system_once_backup: "一次性把系統填成寰宇之前的備份，已經用不到",
    people_import_rest: "一次性匯入人名簿的紀錄，已經做完",
    people_migration: "人名簿搬進會員中心的紀錄，已經做完",
  },
  run(m) {
    units(m);
    ranks(m);
    words(m);
    apps(m);
    const all = people(m);
    values(m, all);
    identities(m, all);
    uplines(m, all);
    requests(m, all);
    staff(m, all);
    pairs(m, all);
    logins(m, all);
    records(m, all);
    hooks(m);
    learn(m, all);
    lists(m, all);
  },
  check,
};

/** 還沒送到繳作業的通知（例如有人剛刪除帳號）：接著送。行動大學改成自己來讀，不用送。 */
function hooks(m) {
  m.put("roster", "hooks", m.old.id.all("SELECT * FROM webhook_events WHERE status = 'pending' AND app_id <> 'learn' ORDER BY created_at").filter((r) => m.maps.appState.get(r.app_id) === "active").map((r) => ({
    id: r.id, app: r.app_id, member_id: r.member_id, type: r.type, fields_json: r.fields, detail_json: r.detail, tries: r.attempts, next_at: m.now, last_at: m.iso(r.last_attempt_at), last_status: r.last_http_status, last_error: r.last_error, created_at: m.iso(r.created_at) ?? m.now,
  })));
}

/** 行動大學那邊的兩份：會員用過哪些裝置、邀請連結被點了幾次。 */
function learn(m, all) {
  const both = (a, b) => ({ ...(a.last_at > b.last_at ? a : b), first_at: a.first_at < b.first_at ? a.first_at : b.first_at });
  m.put("learn", "member_devices", tidy(m.old.learn.rows("member_devices").filter((r) => all.has(m.member(r.member_sub))), (r) => [m.member(r.member_sub), r.dkey], (r, [member_id, device]) => ({ member_id, device, info_json: m.json(r.info, {}), first_at: m.iso(r.first_at) ?? m.now, last_at: m.iso(r.last_at) ?? m.now }), both));
  m.put("learn", "invite_clicks", m.old.learn.all("SELECT * FROM invite_clicks ORDER BY id").flatMap((r) => (all.has(m.member(r.inviter_sub)) ? [{ by_id: m.member(r.inviter_sub), path: r.path ?? "", title: r.title ?? "", kind: CLICK_KIND[r.identity] ?? "", at: m.iso(r.created_at) ?? m.now }] : [])));
  // 按過「不是夫妻」「單身」的照樣記得，不要再問一次
  const skip = (names, r) => ({ key: names.map(m.norm).sort().join("|"), names_json: JSON.stringify(names), at: m.iso(r.created_at) ?? m.now, by_id: m.member(r.created_by) ?? null });
  m.put("learn", "couple_skips", tidy([...m.old.learn.rows("couple_rejects").map((r) => skip([r.a_name, r.b_name], r)), ...m.old.learn.rows("couple_singles").map((r) => skip([r.name], r))], (r) => [r.key], (r) => r));
}

/** 要請杜杜龍看一眼的：不影響上線，也不會少任何功能。 */
function lists(m, all) {
  const name = (x) => x.visible ?? "（未填本名）";
  // 大頭照平常都在檔案桶裡；剛好有一張還沒搬出資料庫的，才請本人再放一次
  for (const r of m.old.id.all("SELECT member_id FROM member_avatars WHERE length(data) > 0").filter((r) => all.has(r.member_id))) m.skip("大頭照", r.member_id, name(all.get(r.member_id)), "檔案還沒搬進檔案桶", "請本人再放一次大頭照");
  const members = [...all.values()].filter((x) => x.registered);
  const loose = Map.groupBy([...all.values()].filter((x) => x.row.unit_text && !["無", "不知道"].includes(x.row.unit_text)), (x) => x.row.unit_text);
  if (loose.size) m.note(`填的中心不在清單上（照舊顯示他們打的字，後台「組織」可以選它其實是哪一個中心）：${[...loose].map(([text, l]) => `${text}（${l.map(name).join("、")}）`).join("、")}`);
  const legacy = members.filter((x) => x.row.passed_by === "legacy" && x.row.state === "ok");
  if (legacy.length) m.note(`${legacy.length} 位是寰宇的會員，但中心從來沒有人按過審核：照舊看得到，後台「審核」最下面有一張名單等杜杜龍按`);
  const short = members.filter((x) => x.numbers.some((n) => n.number.length < 4));
  if (short.length) m.note(`會員編號看起來不完整，照原樣搬：${short.map((x) => `${name(x)}（${x.numbers.map((n) => n.country + n.number).join("、")}）`).join("、")}`);
}

/** 搬完核對。 */
function check(m) {
  const { id } = m.old;
  const one = (sql) => Number(id.one(sql).n);
  const live = one("SELECT COUNT(*) n FROM members WHERE status <> 'deleted'");
  m.same("會員人數", m.count("roster", "persons", "registered = 1 AND state <> 'gone'"), live);
  m.same("舊的會員編號一個都沒少", m.count("roster", "persons", "registered = 1"), id.count("members"));
  m.same("人名簿一個都沒少", id.all("SELECT id FROM people").filter((r) => !m.count("roster", "persons", "id = ?", r.id)).length, 0);
  // 看得到寰宇內容的人：一個都不可以少，也不可以多。會員消費者在新的是另一種身分，不算在夥伴裡
  const was = one("SELECT COUNT(*) n FROM members m JOIN member_hglobal h ON h.member_id = m.id WHERE m.status = 'active' AND h.hglobal = 1 AND NOT EXISTS (SELECT 1 FROM amway_field_values v WHERE v.member_id = m.id AND v.field_key = 'amway_newcomer' AND v.value = 'true')");
  m.same("寰宇夥伴人數（和舊的一樣）", m.count("roster", "persons", "registered = 1 AND state = 'ok' AND kind = 'partner'"), was);
  m.same("通過審核的中心", m.count("roster", "persons", "registered = 1 AND state <> 'gone' AND (unit IS NOT NULL OR unit_text IS NOT NULL)"), one("SELECT COUNT(*) n FROM amway_field_values v JOIN members m ON m.id = v.member_id WHERE m.status <> 'deleted' AND v.field_key = 'education_center' AND v.value_approved = 1 AND v.value IS NOT NULL AND v.value <> '\"\"'"));
  m.same("每個人都有公開代碼", m.count("roster", "persons", "registered = 1 AND state <> 'gone' AND NOT EXISTS (SELECT 1 FROM person_codes c WHERE c.member_id = persons.id AND c.now = 1)"), 0);
  m.same("公開代碼一人一個", m.count("roster", "person_codes", "now = 1"), live);
  // 夫妻的「共用、不帶尾巴」那一列也算找得到
  const lost = id.all("SELECT code FROM public_code_history h JOIN members m ON m.id = h.member_id WHERE m.status <> 'deleted' UNION SELECT n.country || n.number FROM member_numbers n JOIN members m ON m.id = n.member_id WHERE m.status <> 'deleted' AND m.number_customized = 1 AND n.position = 0").filter((r) => !m.count("roster", "person_codes", "code = ? OR code = ?", r.code.toUpperCase(), r.code.toUpperCase().slice(2)));
  m.same("以前的個人頁網址打不開的", lost.length, 0);
  m.same("夫妻", m.count("roster", "dists", "bound_at IS NOT NULL") + m.maps.couplesSkipped, id.count("couples"));
  m.same("登入方式", m.count("vault", "identities"), one("SELECT COUNT(*) n FROM member_identities i JOIN members m ON m.id = i.member_id WHERE m.status <> 'deleted'"));
  m.same("每個啟用中的會員都有登入方式", m.now_all("roster", "SELECT id FROM persons WHERE registered = 1 AND state = 'ok'").filter((r) => !m.count("vault", "identities", "member_id = ?", r.id)).length, one("SELECT COUNT(*) n FROM members m WHERE m.status = 'active' AND NOT EXISTS (SELECT 1 FROM member_identities i WHERE i.member_id = m.id)"));
  const now = Math.floor(Date.parse(m.now) / 1000);
  const open = (table, more = "") => Number(id.one(`SELECT COUNT(*) n FROM ${table} s JOIN members m ON m.id = s.member_id WHERE m.status <> 'deleted' AND s.revoked_epoch IS NULL AND s.expires_epoch > ? ${more}`, now).n);
  const on = [...m.maps.appState].filter(([, s]) => s !== "killed").map(([a]) => `'${a}'`).join(", ");
  m.same("登入中的 App 憑證（一個都不可以少）", m.count("vault", "logins", "kind = 'app'"), open("app_sessions", `AND s.app_id IN (${on})`));
  m.same("登入中的手機與電腦", m.count("vault", "logins", "kind = 'shared'"), open("device_sso"));
  m.same("登入中的會員中心網頁", m.count("vault", "logins", "kind = 'web'"), open("login_sessions"));
  m.same("職務", m.count("roster", "roles"), one("SELECT COUNT(*) n FROM staff_roles r JOIN members m ON m.id = r.member_id WHERE m.status <> 'deleted'"));
  m.same("超級管理員", m.count("roster", "roles", "role = 'super_admin'"), one("SELECT COUNT(*) n FROM staff_roles WHERE role = 'super_admin'"));
  m.same("創辦人", m.count("roster", "persons", "founder = 1"), new Set((m.setting("founders", []) ?? []).map(m.member).filter(Boolean)).size);
  m.same("還在等審核的", m.count("roster", "requests", "state = 'waiting'") >= one("SELECT COUNT(*) n FROM amway_review_requests r JOIN members m ON m.id = r.member_id WHERE r.status = 'pending' AND m.status = 'active' AND m.amway_enabled = 1"), true);
  m.same("電話、生日、聯絡信箱", m.count("vault", "private_values"), one("SELECT COUNT(*) n FROM profile_field_values f JOIN members m ON m.id = f.member_id WHERE m.status <> 'deleted' AND f.field_key IN ('phone', 'birthday', 'contact_email') AND trim(f.value, ' \"') NOT IN ('', 'null')"));
}

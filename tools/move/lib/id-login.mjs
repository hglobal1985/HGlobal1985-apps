/**
 * 搬會員中心（四）：登入方式、正在登入的憑證、一次性代碼、同意紀錄、合併與刪除的紀錄。
 * 最重要的一件事：憑證的雜湊、編號、有效的範圍全部照抄，已經登入的人一個都不會被登出（驗證在 apps/id/tests/keep-login.test.ts）。
 */
const epoch = (n) => (n ? new Date(n * 1000).toISOString() : null);

export function identities(m, all) {
  const pictures = new Map(m.old.id.all("SELECT google_sub, google_picture_url FROM members WHERE google_sub IS NOT NULL").map((r) => [r.google_sub, r.google_picture_url]));
  m.put("vault", "identities", m.old.id.rows("member_identities").flatMap((r) => {
    const member_id = m.member(r.member_id);
    return all.has(member_id) ? [{ provider: r.provider, subject: r.subject, member_id, email: r.email, email_ok: r.email_verified, email_relay: r.private_email, picture: r.provider === "google" ? (pictures.get(r.subject) ?? null) : null, linked_at: m.iso(r.linked_at) ?? m.now, last_at: m.iso(r.last_login_at) }] : [];
  }));
}

/** 沒登出、沒過期、帳號還在用的才搬。以前登出過的沒有用了。 */
export function logins(m, all) {
  const { id } = m.old;
  const now = Math.floor(Date.parse(m.now) / 1000);
  const live = "revoked_epoch IS NULL AND expires_epoch > ?";
  const who = (r) => {
    const member_id = m.member(r.member_id);
    return all.has(member_id) ? member_id : null;
  };
  const rows = [];
  const add = (r, x) => {
    const member_id = who(r);
    if (member_id) rows.push({ id: r.id, member_id, created_at: m.iso(r.created_at) ?? m.now, auth_at: m.iso(r.created_at) ?? m.now, seen_at: epoch(r.last_used_epoch) ?? m.iso(r.created_at) ?? m.now, ...x });
  };
  for (const r of id.all(`SELECT * FROM app_sessions WHERE ${live} ORDER BY created_at, id`, now)) {
    if (m.maps.appState.get(r.app_id) === "killed") continue;
    add(r, { kind: "app", app: r.app_id, hash: r.refresh_hash, hash2: r.previous_refresh_hash, shared: r.sso_id, scope: r.scope, device: r.device_label, auth_at: epoch(r.auth_time_epoch) ?? m.iso(r.created_at) ?? m.now });
  }
  for (const r of id.all(`SELECT * FROM device_sso WHERE ${live} ORDER BY created_at, id`, now)) add(r, { kind: "shared", hash: r.token_hash, hash2: r.cookie_hash });
  for (const r of id.all(`SELECT * FROM login_sessions WHERE ${live} ORDER BY created_at, id`, now)) add(r, { kind: "web", hash: r.token_hash, auth_at: epoch(r.auth_time_epoch) ?? "1970-01-01T00:00:00.000Z", stepup_at: epoch(r.stepup_epoch) });
  m.put("vault", "logins", rows);
  // 主畫面通行證、換 App 用的一次性代碼：還沒用、還沒過期的照樣能用
  m.put("vault", "codes", id.all("SELECT * FROM login_transfers WHERE used_epoch IS NULL AND expires_epoch > ?", now).flatMap((r) => {
    const member_id = who(r);
    return member_id ? [{ hash: r.code_hash, kind: r.purpose, member_id, app: r.app_id, created_at: m.iso(r.created_at) ?? m.now, expires_at: epoch(r.expires_epoch) }] : [];
  }));
}

/** 後台確認身分用的通行金鑰、同意過的說明、停用、合併、刪除的紀錄。 */
export function records(m, all) {
  const { id } = m.old;
  m.put("vault", "admin_keys", id.rows("passkeys").flatMap((r) => (all.has(m.member(r.member_id)) ? [{ id: r.id, member_id: m.member(r.member_id), credential: r.credential_id, public_key: r.public_key, alg: r.alg, counter: r.sign_count, name: r.name, created_at: m.iso(r.created_at) ?? m.now, last_at: m.iso(r.last_used_at) }] : [])));
  const DID = { accept: "agree", withdraw: "withdraw" };
  m.put("vault", "consents", id.rows("consent_records").flatMap((r) => (all.has(m.member(r.member_id)) ? [{ id: r.id, member_id: m.member(r.member_id), doc: r.document, ver: String(r.version), what: DID[r.action] ?? r.action, at: m.iso(r.occurred_at) ?? m.now, app: r.app_id === "central" ? null : r.app_id }] : [])));
  m.put("vault", "suspensions", id.all("SELECT id, updated_at FROM members WHERE status NOT IN ('active', 'deleted')").map((r) => ({ id: m.idOf("x-", `off ${r.id}`), member_id: r.id, why: null, at: m.iso(r.updated_at) ?? m.now })));
  const merged = new Set(id.rows("member_merges").map((r) => r.dropped));
  m.put("vault", "merges", id.rows("member_merges").map((r) => ({ id: r.id, kept: r.kept, dropped: r.dropped, takes_json: m.json(r.takes, {}), at: m.iso(r.created_at) ?? m.now, by_id: m.member(r.merged_by) })));
  // 已刪除的帳號：備份還原時要照這份名單再刪一次
  const asked = new Map(id.rows("deletion_requests").map((r) => [r.member_id, r]));
  m.put("vault", "deletions", id.all("SELECT id, updated_at FROM members WHERE status = 'deleted'").filter((r) => !merged.has(r.id)).map((r) => {
    const at = m.iso(r.updated_at) ?? m.now;
    const q = asked.get(r.id);
    return { id: q?.id ?? m.idOf("d-", r.id), member_id: r.id, state: "done", at: m.iso(q?.requested_at) ?? at, due_at: m.iso(q?.due_at) ?? at, done_at: m.iso(q?.completed_at) ?? at, by_id: null, app: null };
  }));
  for (const r of asked.values()) if (all.has(r.member_id) && r.status === "requested") m.put("vault", "deletions", { id: r.id, member_id: r.member_id, state: "waiting", at: m.iso(r.requested_at) ?? m.now, due_at: m.iso(r.due_at) ?? m.now });
}

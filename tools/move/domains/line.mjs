/** 官方 LINE：誰綁定了、好友狀態、還沒存完的訊息、可以收回的紀錄、卡片上的「上架」、下方選單。 */
import { cleanReplies } from "../../../packages/shared/src/line.ts";

const KIND = { schedule: "schedule", edm: "poster" };
/** 舊的收件匣狀態 → 新的；已經存好、不能存、存不成的不用搬。 */
const OPEN = ["pending", "work"];

export default {
  name: "line",
  after: ["locker", "walk"],
  takes: ["learn.line_binds", "learn.line_unbound", "learn.line_follow", "learn.line_friends", "learn.line_bind_codes", "learn.line_inbox", "learn.line_undo", "learn.line_offers", "learn.line_editor_mode"],
  skips: { "learn.line_pair_codes": "以前「傳六個數字來綁定」的代碼；現在一律點連結綁定" },
  run(m) {
    const { learn } = m.old;
    const files = m.maps.lockerFiles;

    // ── 綁定：一個都不能掉，也不能換人 ──
    const binds = [];
    for (const r of learn.rows("line_binds")) {
      const id = m.member(r.member_sub);
      if (id) binds.push({ line_id: r.line_user_id, member_id: id, menu_id: r.menu_id ?? "", created_at: m.iso(r.bound_at) ?? m.now });
      else m.skip("LINE 綁定", r.line_user_id, r.line_name, "這個人已經不是會員", "請他重新綁定");
    }
    m.put("learn", "line_binds", binds);
    m.put("learn", "line_left", learn.rows("line_unbound").filter((r) => m.member(r.member_sub)).map((r) => ({ member_id: m.member(r.member_sub), line_id: r.line_user_id, by_id: m.member(r.by_sub) ?? "", at: m.iso(r.at) ?? m.now })));
    const friends = new Map(learn.rows("line_friends").map((r) => [r.line_user_id, { line_id: r.line_user_id, friend: 1, at: m.iso(r.at) ?? m.now }]));
    for (const r of learn.rows("line_follow")) friends.set(r.line_user_id, { line_id: r.line_user_id, friend: r.friend ? 1 : 0, at: m.iso(r.checked_at) ?? m.now });
    m.put("learn", "line_friends", [...friends.values()]);
    // 已經傳出去的綁定連結，搬完還點得開。
    m.put("learn", "line_codes", learn.rows("line_bind_codes").map((r) => ({ code: r.code, line_id: r.line_user_id, name: r.line_name ?? "", replied_at: m.iso(r.last_reply_at) ?? "", created_at: m.iso(r.created_at) ?? m.now })));

    // ── 收件匣：還沒存完的接著存 ──
    const bound = new Set(binds.map((x) => x.line_id));
    const open = learn.rows("line_inbox").filter((r) => OPEN.includes(r.status));
    m.put("learn", "line_inbox", open.map((r) => {
      const at = m.iso(r.created_at) ?? m.now;
      return {
        message_id: r.message_id, line_id: r.line_user_id, kind: r.kind, name: r.file_name ?? "", bytes: r.file_size ?? 0, seconds: Math.round((r.duration_ms ?? 0) / 1000), text: r.text ?? "",
        state: bound.has(r.line_user_id) ? "wait" : "hold", held: r.media_ref === `line-hold/${r.message_id}` ? 1 : 0, tries: 0, note: r.error ?? "", replied: r.replied ?? 0, sent_at: at, created_at: at, updated_at: m.iso(r.updated_at) ?? at,
      };
    }));

    // ── 卡片上的「上架」和可以收回的（按鈕還在他們的聊天室裡，按了要認得）──
    const units = (r) => m.unit(r.centerKey ?? r.center_key);
    const offers = learn.rows("line_offers").filter((r) => KIND[r.kind] && m.member(r.member_sub) && units(r) && files.has(r.item_id));
    m.put("learn", "line_offers", offers.map((r) => ({
      id: r.id, batch: r.batch, line_id: r.line_user_id, member_id: m.member(r.member_sub), file_id: r.item_id, kind: KIND[r.kind], unit_id: units(r), month: r.ym ?? "", happened_on: r.event_date || null,
      state: r.status === "work" ? "offer" : r.status, created_at: m.iso(r.created_at) ?? m.now,
    })));
    const schedules = new Map(m.now_all("learn", "SELECT unit_id || '|' || ym k, pic_key, at FROM center_schedules").map((r) => [r.k, r]));
    const pubOf = (p) => {
      const unit = units(p);
      if (p.kind !== "schedule") return { kind: "poster", unit, photo: p.coverId, key: p.r2Key };
      // 上架以後又被換過的不能收回：時間留空白，對不上就不會動。
      const now = schedules.get(`${unit}|${p.ym}`);
      return { kind: "schedule", unit, ym: p.ym, at: now?.pic_key === p.newKey ? now.at : "", was: p.oldKey ? { pic_key: p.oldKey, by_id: "", at: m.iso(p.oldAt) ?? m.now } : null };
    };
    const undos = learn.rows("line_undo").filter((r) => m.member(r.member_sub));
    m.put("learn", "line_undos", undos.map((r) => {
      const d = m.json(r.data, {});
      const items = (d.items ?? []).filter((id) => files.has(id));
      return {
        id: r.id, line_id: r.line_user_id, member_id: m.member(r.member_sub), kind: r.kind, label: r.label ?? "", created_at: m.iso(r.created_at) ?? m.now, undone_at: m.iso(r.undone_at),
        data_json: r.kind === "publish" ? { pubs: (d.pubs ?? []).filter(units).map(pubOf), offers: offers.filter((o) => o.undo_id === r.id).map((o) => o.id) } : { files: items, ...(r.undone_at ? { binned: items.filter((id) => files.get(id).deleted_at) } : {}) },
      };
    }));
    m.put("learn", "line_editors", learn.rows("line_editor_mode").filter((r) => KIND[r.kind] && m.member(r.member_sub) && units(r)).map((r) => ({ line_id: r.line_user_id, member_id: m.member(r.member_sub), kind: KIND[r.kind], unit_id: units(r), month: r.ym ?? "", at: m.iso(r.created_at) ?? m.now })));

    // ── 下方選單：記住舊的那兩張，新的做好、大家都換過去以後才刪 ──
    const menu = m.setting("line_rich_menu", null);
    if (menu) m.put("learn", "line_menu", { id: 1, version: menu.version ?? "", menu_id: menu.id ?? "", bound_id: menu.boundId ?? "", old_json: menu.oldBound ?? [], force: 0, error: "", at: m.iso(menu.at) ?? "" });
    m.putSetting("line", { undoDays: Math.min(30, m.setting("ui_config.app.lineUndoDays", 30)), replies: cleanReplies(m.setting("line_replies", {})) });
    Object.assign(m.maps, { lineOpen: open.length, lineOffers: offers.length });
  },
  check(m) {
    const { learn } = m.old;
    const alive = (table) => learn.rows(table).filter((r) => m.member(r.member_sub)).length;
    m.same("LINE 綁定", m.count("learn", "line_binds"), alive("line_binds"));
    const now = new Map(m.now_all("learn", "SELECT line_id, member_id FROM line_binds").map((r) => [r.line_id, r.member_id]));
    m.same("綁定換了人的（應該是 0）", learn.rows("line_binds").filter((r) => m.member(r.member_sub) && now.get(r.line_user_id) !== m.member(r.member_sub)).length, 0);
    m.same("可以收回的紀錄", m.count("learn", "line_undos"), alive("line_undo"));
    m.same("還沒存完的訊息", m.count("learn", "line_inbox"), m.maps.lineOpen);
    m.same("改過的回覆文字", Object.keys(m.json(m.now_all("learn", "SELECT value_json v FROM settings WHERE key = 'line'")[0].v, {}).replies).length, Object.keys(m.setting("line_replies", {})).length);
  },
};

/** 報名紀錄、審核紀錄、開通名單（負責：6 走）。繳費金額、付款方式都不搬：杜杜龍已決定全站不處理繳費。 */
const VIA = { invite: "invite", invite_request: "ask", batch: "batch" };
const WHAT = { submit: "send", vip: "ok", paid: "ok", approve: "ok", reject: "back", revoke: "out" };
const GROUPS = "審核群組：現在報名誰審核，照中心會長、審核人員和這一堂的幫手，不再另外建群組";

export default {
  name: "orders",
  after: ["people", "catalog"],
  takes: ["learn.orders", "learn.order_items", "learn.order_events", "learn.enrollments", "learn.reviewer_rules"],
  skips: {
    "learn.order_payments": "繳費紀錄：全站不再處理繳費，而且一筆都沒有",
    "learn.review_groups": GROUPS,
    "learn.review_group_members": GROUPS,
    "learn.review_group_pay": GROUPS,
    "learn.invite_attempts": "邀請碼打錯幾次的暫時紀錄，過十分鐘就沒有用了",
  },
  run(m) {
    const { learn } = m.old;
    const items = new Map(learn.rows("order_items").map((r) => [r.order_id, r]));
    const courses = new Set(m.now_all("learn", "SELECT id FROM courses").map((r) => r.id));
    const list = [];
    for (const o of learn.all("SELECT * FROM orders ORDER BY created_at")) {
      const x = items.get(o.id);
      const who = m.member(o.member_sub);
      if (!who || !x) {
        m.skip("報名紀錄", o.id, x?.title_snapshot ?? "", who ? "這一筆沒有寫是哪一門課" : "這位會員已經不在（示範帳號或已刪除）");
        continue;
      }
      const state = o.status === "opened" ? "ok" : o.status === "pending" ? "pending" : o.revoked_at ? "out" : "back";
      list.push({
        id: o.id, member_id: who, course_id: x.course_id, title: x.title_snapshot ?? "", state, told: state, via: VIA[o.join_method] ?? "", need: o.needs_review ? 1 : 0,
        unit_id: m.unit(o.center_key), unit_name: m.unitName(o.center_label || o.center_key || ""), ours: o.hglobal ? 1 : 0, name: o.legal_name || o.member_name_snapshot || "", why: state === "ok" ? "" : (o.reject_reason ?? ""),
        by_id: m.member(o.reviewed_by_sub), done_at: m.iso(o.revoked_at || o.reviewed_at), at: m.iso(o.created_at) ?? m.now,
      });
    }
    m.put("learn", "orders", list);
    const kept = new Set(list.map((o) => o.id));
    m.put("learn", "order_events", learn.all("SELECT * FROM order_events ORDER BY created_at").filter((r) => kept.has(r.order_id) && WHAT[r.action]).map((r) => ({
      id: r.id, order_id: r.order_id, what: WHAT[r.action], by_id: m.member(r.actor_sub) ?? "", by_title: r.action === "submit" ? "" : (r.actor_title ?? ""), text: r.message ?? "", at: m.iso(r.created_at) ?? m.now,
    })));

    // 開通名單：同一個人同一門課只留一列；還在審核的也有一列。
    const join = new Map();
    for (const r of learn.all("SELECT * FROM enrollments ORDER BY granted_at")) {
      const who = m.member(r.member_sub);
      if (!who || !courses.has(r.course_id)) {
        m.skip("已開通的課", `${r.member_sub} ${r.course_id}`, "", who ? "這門課已經刪掉了" : "這位會員已經不在（示範帳號或已刪除）");
        continue;
      }
      join.set(`${who}|${r.course_id}`, { member_id: who, course_id: r.course_id, state: "ok", order_id: kept.has(r.source_order_id) ? r.source_order_id : null, at: m.iso(r.granted_at) ?? m.now, hidden: r.hidden ? 1 : 0 });
    }
    for (const o of list) {
      const k = `${o.member_id}|${o.course_id}`;
      if (o.state === "pending" && courses.has(o.course_id) && !join.has(k)) join.set(k, { member_id: o.member_id, course_id: o.course_id, state: "pending", order_id: o.id, at: o.at });
    }
    for (const r of join.values()) m.put("learn", "enrollments", r);

    // 誰固定負責審哪些人的報名。
    for (const r of learn.rows("reviewer_rules")) {
      const [target, who] = [r.kind === "center" ? m.unit(r.value) : m.member(r.value), m.member(r.member_sub)];
      if (target && who) m.put("learn", "reviewer_rules", { kind: r.kind === "center" ? "center" : "team", target_id: target, member_id: who, by_id: m.member(r.created_by_sub) ?? "", at: m.iso(r.created_at) ?? m.now });
      else m.skip("誰審核報名", `${r.kind} ${r.value}`, r.member_name ?? "", "這個中心或這位會員已經不在", "後台「誰審核報名」");
    }
    m.maps.ordersLost = learn.count("orders") - list.length;
  },
  check(m) {
    const { learn } = m.old;
    m.same("報名紀錄", m.count("learn", "orders") + m.maps.ordersLost, learn.count("orders"));
    m.same("審核中的報名", m.count("learn", "orders", "state = 'pending'"), learn.one("SELECT COUNT(*) n FROM orders WHERE status = 'pending' AND member_sub <> 'demo-student'").n);
    const lost = m.now_all("learn", "SELECT o.id FROM orders o JOIN courses c ON c.id = o.course_id WHERE o.state = 'ok' AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.member_id = o.member_id AND e.course_id = o.course_id)");
    if (lost.length) m.note(`${lost.length} 筆報名是「已開通」，可是舊網站的開通名單裡沒有（以前自己退出或被移除）：照舊的，不幫他開通。${lost.map((x) => x.id).join("、")}`);
  },
};

/** AI：用哪一種、上限、會員一天幾次、用量和花費。逐字稿和詞庫也在這裡（同一段聲音只轉一次的紀錄跟著逐字稿走）。 */
const JOB = { transcribe: "transcribe", keywords: "words", edm_vision: "poster", photo_ocr: "photoText", edm_structure: "posterFields", embedding: "meaning" };

export default {
  name: "ai",
  after: ["people", "catalog", "settings"],
  takes: ["learn.ai_usage", "learn.ai_spend", "learn.ai_grants", "learn.ai_grant_items", "learn.transcribe_overrides"],
  skips: {
    "learn.ai_tries": "失敗幾次的計數；上線後重新算，每一件都再給三次機會",
    "learn.transcribe_usage": "會員當天用掉幾分鐘的計數，隔天就沒有用了",
  },
  run(m) {
    const { learn } = m.old;
    // ── 設定 ──
    const s = m.setting("ai_settings", {});
    const tr = m.setting("media_tr_settings", {});
    const picked = m.setting("ai_models", {});
    m.putSetting("ai", {
      mode: s.mode === "claude" ? "claude" : "cloudflare", effort: s.claudeEffort ?? "low", autoReturn: s.autoReturn !== false, offAt: s.autoOffAt ?? "", offWhy: s.autoOffReason ?? "",
      daily: m.setting("ai_quota", {}).dailyCap ?? s.dailyCap ?? 9000, monthUsd: tr.monthlyUsd ?? 5,
      models: Object.fromEntries(Object.entries(picked).flatMap(([k, id]) => (JOB[k] && !String(id).startsWith("claude-") ? [[JOB[k], id]] : []))),
    });
    if (m.setting("edm_fields", null)) m.putSetting("posterFields", { list: m.setting("edm_fields", []) });
    // 逐字稿一天幾分鐘：舊的寫「從哪一級開始幾分鐘」，新的格式一樣；年資每多一年多幾分鐘。
    const tiers = m.setting("ui_config.app.transcribeTiers", []);
    if (tiers.length) m.putSetting("aiUses", { transcribe: { ranks: Object.fromEntries(tiers.map((t) => [t.rank, t.min])), others: 0, guest: 0, perYear: m.setting("ui_config.app.transcribeYearMin", 1) } });

    // ── 單獨給某一位的分鐘（舊的 0＝不限）──
    const extras = [];
    for (const r of learn.rows("transcribe_overrides")) {
      const id = m.member(r.member_sub);
      if (!id) {
        m.skip("單獨給的逐字稿分鐘", r.member_sub, "", "找不到這位會員");
        continue;
      }
      extras.push({ member_id: id, kind: "transcribe", n: r.extra_min > 0 ? r.extra_min : -1, note: r.note ?? "", by_id: m.member(r.set_by) ?? "", updated_at: m.iso(r.updated_at) ?? m.now });
    }
    m.put("learn", "ai_extras", extras);

    // ── 用量、花費、付費同意 ──
    m.put("learn", "ai_usage", learn.rows("ai_usage").map((r) => ({ day: r.day, neurons: r.neurons ?? 0, paid: r.paid ?? 0, warn_at: r.warn_at ?? "", full_at: r.full_at ?? "" })));
    m.put("learn", "ai_spend", learn.rows("ai_spend").map((r) => ({ month: r.month, micro_usd: r.micro_usd ?? 0 })));
    m.put("learn", "ai_grants", learn.rows("ai_grants").map((r) => ({ id: r.id, by_id: m.member(r.by_sub) ?? "", status: r.status, files: r.files ?? 0, minutes: r.minutes ?? 0, max_neurons: r.max_neurons ?? 0, used: r.used ?? 0, created_at: m.iso(r.created_at) ?? m.now, approved_at: r.approved_at ?? "", until_at: r.until_at ?? "" })));
    m.put("learn", "ai_grant_items", learn.rows("ai_grant_items").map((r) => ({ item: r.item, grant_id: r.grant_id })));
  },
  check(m) {
    const { learn } = m.old;
    for (const [what, t] of [["AI 用量", "ai_usage"], ["Claude 花費", "ai_spend"], ["付費同意", "ai_grants"]]) m.same(what, m.count("learn", t), learn.count(t));
    m.same("單獨給的逐字稿分鐘", m.count("learn", "ai_extras"), learn.count("transcribe_overrides"));
  },
};

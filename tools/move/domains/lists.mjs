/** 我的清單、食譜（負責：6 走）。圖片檔案都留在原本的儲存空間。 */
const COLOR = { "#0c603c": "forest", "#1f4e79": "ocean", "#8e2a3a": "wine", "#b7791f": "amber", "#6b4fa0": "lavender", "#6b4a2f": "coffee", "#d4623a": "coral", "#2b2b2e": "ink", "#c2517a": "rose", "#137c83": "teal" };
const STATE = { published: "on", pending: "wait", draft: "draft" };

export default {
  name: "lists",
  after: ["people", "catalog", "settings", "walk"],
  takes: ["learn.my_lists", "learn.my_list_items", "learn.my_list_events", "learn.my_list_hits", "learn.my_list_item_hits", "learn.my_list_visitors", "learn.my_list_number_moves", "learn.list_cover_bgs", "learn.recipes", "learn.recipe_categories"],
  run(m) {
    const { learn } = m.old;
    m.put("learn", "list_backdrops", learn.all("SELECT * FROM list_cover_bgs ORDER BY sort_order").map((r, i) => ({ id: r.id, name: r.name ?? "", pic_key: r.image_key, pos: i, at: m.iso(r.created_at) ?? m.now })));
    const bgs = new Set(learn.rows("list_cover_bgs").map((r) => r.id));

    // ── 清單 ──
    const by = (table, key = "list_id") => Map.groupBy(learn.rows(table), (r) => r[key]);
    const [items, events, hits, taps, seen, moved] = [by("my_list_items"), by("my_list_events"), by("my_list_hits"), by("my_list_item_hits"), by("my_list_visitors"), by("my_list_number_moves", "owner_sub")];
    const people = m.now_all("learn", "SELECT id, name FROM people");
    const taken = new Set();
    for (const l of learn.all("SELECT * FROM my_lists ORDER BY position, created_at")) {
      const who = m.member(l.owner_sub);
      if (!who) {
        m.skip("我的清單", l.id, l.title, "清單的主人已經不在（示範帳號或已刪除）");
        continue;
      }
      let slug = String(l.slug ?? "").toLowerCase();
      for (let n = 2; taken.has(`${who}/${slug}`); n++) slug = `${l.slug.toLowerCase()}-${n}`;
      taken.add(`${who}/${slug}`);
      const n = (kind) => (events.get(l.id) ?? []).filter((e) => e.kind === kind).reduce((a, e) => a + e.n, 0);
      m.put("learn", "lists", {
        id: l.id, member_id: who, title: l.title, sub: l.subtitle ?? "", slug, pos: l.position ?? 0, show_card: l.show_card === 0 ? 0 : 1, clicks: l.clicks ?? 0, people: seen.get(l.id)?.length ?? 0, shares: n("share"), copies: n("copy"),
        cover_json: { mode: l.cover_mode === "item" && l.cover_item_id ? "item" : "text", item: l.cover_item_id ?? null, color: COLOR[String(l.cover_color ?? "").toLowerCase()] ?? "forest", bg: bgs.has(l.cover_bg_id) ? l.cover_bg_id : null, text: l.cover_text ?? "" },
        created_at: m.iso(l.created_at) ?? m.now, updated_at: m.iso(l.created_at) ?? m.now,
      });
      if (l.cover_key) m.note(`清單「${l.title}」以前自己上傳過一張封面，舊網站後來就沒有顯示了，所以沒有搬`);
      const once = new Set();
      for (const it of (items.get(l.id) ?? []).sort((a, b) => a.position - b.position)) {
        const to = target(m, it, people);
        const key = to && `${to.kind}:${to.ref}`;
        if (!key || once.has(key)) {
          m.skip("清單裡的內容", it.id, `${l.title}：${it.ref}`, key ? "同一個內容放了兩次，只留一個" : "那個內容已經刪掉了", key ? "不用" : "到清單裡重新加入");
          continue;
        }
        once.add(key);
        const clicks = (taps.get(l.id) ?? []).filter((t) => t.item_id === it.id).reduce((a, t) => a + t.n, 0);
        m.put("learn", "list_items", { id: it.id, list_id: l.id, ...to, note: it.note ?? "", pos: it.position ?? 0, clicks, at: m.iso(it.created_at) ?? m.now });
      }
      m.put("learn", "list_visitors", (seen.get(l.id) ?? []).map((v) => ({ list_id: l.id, visitor: v.vid })));
      m.put("learn", "list_days", (hits.get(l.id) ?? []).map((h) => ({ list_id: l.id, day: h.day, source: h.source || "direct", n: h.n })));
      // 舊的網址都還要打得開：當時的編號，和以前改過編號留下來的。
      const numbers = new Set([l.number, ...(moved.get(l.owner_sub) ?? []).map((x) => x.old_number)].filter(Boolean));
      m.put("learn", "list_links", [...numbers].map((no) => ({ path: `${no}/${l.slug}`.toLowerCase(), list_id: l.id })));
    }

    // ── 食譜 ──
    m.put("learn", "recipe_kinds", learn.all("SELECT * FROM recipe_categories ORDER BY position").map((r, i) => ({ id: r.id, name: r.name, pos: i })));
    m.put("learn", "recipes", learn.all("SELECT * FROM recipes ORDER BY number").map((r) => {
      const state = STATE[r.status] ?? "draft";
      return { id: r.id, no: r.number, title: r.title, kind_id: r.category_id ?? "", body: r.body ?? "", state, told: state, by_id: m.member(r.author_sub) ?? "", created_at: m.iso(r.created_at) ?? m.now, updated_at: m.iso(r.updated_at) ?? m.now };
    }));

    // ── 每人可以建立幾份清單 ──
    const badges = new Set(learn.rows("achievements").map((r) => r.id));
    const more = m.setting("ui_config.app.listUnlocks", []).filter((x) => badges.has(x.achievementId) && x.extra > 0);
    m.putSetting("lists", { base: m.setting("ui_config.app.listBaseQuota", 1), more: more.map((x) => ({ badge: x.achievementId, add: x.extra })) });
  },
  check(m) {
    const { learn } = m.old;
    m.same("清單", m.count("learn", "lists"), learn.count("my_lists"));
    m.same("清單的舊網址", m.count("learn", "list_links"), learn.count("my_lists") + learn.count("my_list_number_moves"));
    m.same("清單底圖", m.count("learn", "list_backdrops"), learn.count("list_cover_bgs"));
    m.same("食譜", m.count("learn", "recipes"), learn.count("recipes"));
    const bare = m.now_all("learn", "SELECT title FROM recipes r WHERE by_id = ''").map((r) => r.title);
    if (bare.length) m.note(`${bare.length} 道食譜的作者已經不在會員中心：${bare.join("、")}（後台打開那道食譜可以改作者）`);
  },
};
/** 舊的內容代號 → 新的；系列、中心以前存名字，要換成編號。找不到＝null。 */
function target(m, it, people) {
  const has = (table) => m.count("learn", table, "id = ?", it.ref) > 0;
  switch (it.kind) {
    case "course": return has("courses") ? { kind: "course", ref: it.ref } : null;
    case "lesson": return has("lessons") ? { kind: "lesson", ref: it.ref, on_course: it.ref2 ?? "" } : null;
    case "recipe": return has("recipes") || m.old.learn.one("SELECT 1 x FROM recipes WHERE id = ?", it.ref) ? { kind: "recipe", ref: it.ref } : null;
    case "series": { const id = m.maps.seriesId(it.ref); return id ? { kind: "series", ref: id } : null; }
    case "center": { const id = m.unit(it.ref); return id ? { kind: "center", ref: id } : null; }
    case "person": { const id = people.find((p) => p.id === it.ref || p.name === it.ref)?.id; return id ? { kind: "person", ref: id } : null; }
    case "locker": return { kind: "file", ref: it.ref };
    default: return null;
  }
}

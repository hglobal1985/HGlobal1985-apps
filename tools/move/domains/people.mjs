/** 上台的人：每一種寫法、照片、個人頁代碼、連到哪位會員。 */
export const nameKey = (s) => String(s ?? "").replace(/\s+/g, "").toLowerCase();
/** 教材上寫的分享人（第一位＋其他幾位）。 */
export const sharersOf = (m, l) =>
  [
    ...(nameKey(l.sharer) ? [{ name: l.sharer.trim(), rank: l.sharer_rank, title: l.sharer_title, role: l.sharer_role === "host" ? "host" : "speaker" }] : []),
    ...m.json(l.extra_sharers, []).flatMap((x) => (nameKey(x?.name) ? [{ name: String(x.name).trim(), rank: x.rank, title: x.title, role: x.role === "host" || x.host ? "host" : "speaker" }] : [])),
  ];

export default {
  name: "people",
  takes: ["learn.sharer_people", "learn.sharer_links", "learn.sharer_photos", "learn.sharer_codes", "learn.sharer_key_moves"],
  skips: { "learn.sharer_defaults": "空的，從來沒用過", "learn.couple_rejects": "以前「這兩個名字不是夫妻」的記號；新的夫妻由本人登記，不再用名字猜", "learn.couple_singles": "以前「這個名字不是夫妻」的記號，同上" },
  run(m) {
    const { learn, id } = m.old;
    // ── 每一種寫法 ──
    const keys = new Map(); // key → { name, uses }
    const see = (name, uses = 0) => {
      const k = nameKey(name);
      if (!k) return;
      const had = keys.get(k);
      if (had) had.uses += uses;
      else keys.set(k, { name: String(name).trim(), uses });
    };
    for (const l of learn.all("SELECT sharer, sharer_role, sharer_rank, sharer_title, extra_sharers FROM lessons WHERE kind <> 'section'")) for (const p of sharersOf(m, l)) see(p.name, 1);
    const central = new Map(learn.rows("sharer_people").map((r) => [r.name_key, r]));
    const links = new Map(learn.rows("sharer_links").map((r) => [r.name_key, r]));
    const photos = learn.rows("sharer_photos");
    for (const r of [...central.values(), ...links.values(), ...photos]) see(r.sharer_name);

    // ── 哪些寫法是同一個人：人名簿同一筆、或連到同一位會員 ──
    const book = new Map(id.rows("people").map((r) => [r.id, r]));
    const inBook = (x) => {
      let r = book.get(x);
      for (let i = 0; r?.merged_into && i < 5; i++) r = book.get(r.merged_into);
      return r ?? null;
    };
    const parent = new Map([...keys.keys()].map((k) => [k, k]));
    const top = (k) => (parent.get(k) === k ? k : top(parent.get(k)));
    const join = (a, b) => parent.set(top(b), top(a));
    const first = new Map();
    const tie = (tag, k) => (first.has(tag) ? join(first.get(tag), k) : first.set(tag, k));
    for (const k of keys.keys()) {
      const p = inBook(central.get(k)?.person_id);
      if (p) tie(`p:${p.id}`, k);
      const who = m.member(links.get(k)?.member_sub);
      if (who) tie(`m:${who}`, k);
    }
    const groups = Map.groupBy([...keys.keys()], top);

    // ── 個人頁代碼（/speaker01）──
    const codes = learn.rows("sharer_codes").sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
    const codeOf = Map.groupBy(codes, (c) => (keys.has(c.name_key) ? top(c.name_key) : ""));
    const empty = codeOf.get("") ?? [];
    if (empty.length) m.note(`${empty.length} 個分享人代碼的名字已經沒有任何教材、照片，也沒有連到會員（以前改過名字留下來的），不搬`);

    const personOf = new Map();
    let kept = 0;
    for (const [k0, list] of groups) {
      list.sort((a, b) => keys.get(b).uses - keys.get(a).uses || (a < b ? -1 : 1));
      const main = list[0];
      const p = list.map((k) => inBook(central.get(k)?.person_id)).find(Boolean) ?? null;
      const who = list.map((k) => m.member(links.get(k)?.member_sub)).find(Boolean) ?? null;
      const pid = p?.id ?? m.idOf("u-", `person:${main}`);
      const mine = codeOf.get(k0) ?? [];
      m.put("learn", "people", { id: pid, name: keys.get(main).name, code: mine[0]?.code ?? null, member_id: who, rank: "", title: "", ask_off: 0, created_at: m.iso(p?.created_at) ?? m.now, updated_at: m.now });
      m.put("learn", "person_names", list.map((k) => ({ key: k, person_id: pid, name: keys.get(k).name })));
      m.put("learn", "slugs", mine.map((c, i) => ({ slug: c.code, kind: "person", target_id: pid, moved: i > 0, created_at: m.iso(c.created_at) ?? m.now })));
      for (const k of list) personOf.set(k, pid);
      kept += mine.length;
    }
    m.maps.personOf = (name) => personOf.get(nameKey(name)) ?? null;

    m.put("learn", "person_photos", photos.map((r) => ({ id: r.id, person_id: personOf.get(nameKey(r.sharer_name)) ?? personOf.get(r.name_key), orig_key: r.photo_key || null, crop_json: r.photo_crop || null, cover_key: r.cover_key, art_ver: r.art_version ?? 1, by_id: m.member(r.updated_by) ?? "", updated_at: m.iso(r.updated_at) ?? m.now })));
    m.maps.peopleCodes = { kept, empty: empty.length };
  },
  check(m) {
    m.same("分享人的照片", m.count("learn", "person_photos"), m.old.learn.count("sharer_photos"));
    m.same("個人頁代碼", m.count("learn", "slugs", "kind = 'person'") + m.maps.peopleCodes.empty, m.old.learn.count("sharer_codes"));
    const members = new Set(m.old.learn.rows("sharer_links").map((r) => m.member(r.member_sub)).filter(Boolean));
    m.same("連到會員的分享人", m.count("learn", "people", "member_id IS NOT NULL"), members.size);
  },
};

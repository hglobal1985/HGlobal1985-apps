/**
 * 聊天：清單、好友、分類、群發、官方 LINE 的往來紀錄。
 * 訊息本身在每一間聊天室裡（房間名字＝c＋對話編號），留在原地不搬，所以對話編號一個都不能變。
 */
const HQ = "@secretary";
const STATES = ["sched", "live", "erased", "off"];
/** 沒有設定過「會後會中心」時，舊網站是看名字裡有沒有這幾個字。 */
const AMG = /台中|臺中|高雄|民權/;

export default {
  name: "chat",
  after: ["id", "people", "settings"],
  takes: ["chat.chat_people", "chat.chat_friends", "chat.chat_tags", "chat.chat_convs", "chat.chat_members", "chat.chat_broadcasts", "chat.chat_bc_to", "chat.chat_line_log", "chat.chat_line_read", "chat.chat_settings"],
  skips: {
    "chat.chat_links": "上線、下線、會後會的抄本：新網站直接問會員中心，不再另存一份",
    "chat.chat_msgs": "空的：訊息早就放進每一間聊天室裡了",
    "chat.chat_link_og": "連結預覽的快取，會自己重抓",
  },
  run(m) {
    const { chat } = m.old;
    if (chat.has("chat_msgs") && chat.count("chat_msgs")) m.problem("舊的訊息表不是空的：要先確認那些訊息在不在聊天室裡");
    const iso = (t) => m.iso(t) ?? m.now;
    /** 會員編號：併過的換成留下的那一個；「@」開頭的是角色，照舊；已經不在的回 null。 */
    const who = (id) => (String(id).startsWith("@") ? id : m.member(id));
    /** 對方已經不在了：編號照舊留著，別人和他聊過的內容才還看得到。 */
    const keep = (id) => who(id) ?? id;
    const gone = new Set();

    // ── 對話 ──
    const convs = chat.rows("chat_convs").map((r) => ({ id: r.id, a: keep(r.a_sub), b: keep(r.b_sub), raw: [r.a_sub, r.b_sub], created_at: iso(r.created_at) }));
    const byPair = new Map();
    // 同一對的兩間：本來就是留下的那個帳號的，當作主要的一間。
    for (const c of [...convs].sort((x, y) => Number(y.raw.includes(y.a) && y.raw.includes(y.b)) - Number(x.raw.includes(x.a) && x.raw.includes(x.b)) || x.id - y.id)) {
      const k = [c.a, c.b].sort().join("|");
      if (c.a === c.b) c.off = true;
      else if (byPair.has(k)) c.into = byPair.get(k).id;
      else byPair.set(k, c);
    }
    m.put("chat", "chat_convs", convs.map((c) => (c.off || c.into ? { id: c.id, a_sub: `@gone:${c.id}`, b_sub: "@gone", created_at: c.created_at } : { id: c.id, a_sub: c.a < c.b ? c.a : c.b, b_sub: c.a < c.b ? c.b : c.a, created_at: c.created_at })));
    // 帳號合併過、聊天室裡面還是舊編號的：記下來，開站後自己一間一間改。
    const joins = convs.filter((c) => !c.off).flatMap((c) => c.raw.filter((x) => who(x) && who(x) !== x).map((x) => ({ conv_id: c.id, into_id: c.into ?? null, from_sub: x, to_sub: who(x), at: m.now })));
    m.put("chat", "chat_joins", [...new Map(joins.map((j) => [j.conv_id, j])).values()]);

    // ── 每個人的清單 ──
    const by = new Map(convs.map((c) => [c.id, c]));
    const rows = chat.rows("chat_members").filter((r) => by.has(r.conv_id));
    for (const r of rows) if (!who(r.sub)) gone.add(r.sub);
    const pins = new Map(rows.filter((r) => r.pinned_at && by.get(r.conv_id).into).map((r) => [`${keep(r.sub)}|${by.get(r.conv_id).into}`, iso(r.pinned_at)]));
    const list = rows.filter((r) => who(r.sub) && !by.get(r.conv_id).off && !by.get(r.conv_id).into);
    m.put("chat", "chat_members", list.map((r) => ({
      sub: who(r.sub), conv_id: r.conv_id, peer_sub: keep(r.peer_sub), read_seq: r.read_seq ?? 0, unread: r.unread ?? 0, last_seq: r.last_seq ?? 0, last_at: m.iso(r.last_at) ?? "",
      last_text: r.last_text ?? "", last_mine: r.last_mine ? 1 : 0, pinned_at: m.iso(r.pinned_at) ?? pins.get(`${who(r.sub)}|${r.conv_id}`) ?? null,
    })));
    m.maps.chatList = list.length;

    // ── 人 ──
    const talked = new Set(list.map((r) => keep(r.peer_sub)));
    const people = new Map();
    for (const r of chat.rows("chat_people")) {
      const id = who(r.sub) ?? (talked.has(r.sub) ? r.sub : null);
      if (id && (!people.has(id) || id === r.sub)) people.set(id, { sub: id, name: r.name ?? "", avatar: r.avatar ?? "", code: r.code, seen_at: iso(r.seen_at), bc_rev: r.bc_rev ?? 0 });
    }
    m.put("chat", "chat_people", [...people.values()]);
    const pairs = (table, other, more) => {
      const out = new Map();
      for (const r of chat.rows(table)) {
        const [a, b] = [who(r.sub), who(r[other])];
        if (a && b && a !== b && !out.has(`${a}|${b}`)) out.set(`${a}|${b}`, { sub: a, [other]: b, at: iso(r.at), ...more(r) });
      }
      return [...out.values()];
    };
    m.put("chat", "chat_friends", pairs("chat_friends", "friend_sub", () => ({})));
    m.put("chat", "chat_tags", pairs("chat_tags", "other_sub", (r) => ({ tags: r.tags })));
    const team = m.json(chat.all("SELECT value FROM chat_settings WHERE key = 'secretary'")[0]?.value, {});
    const heads = [...new Set((team.list ?? (team.sub ? [team] : [])).map((x) => m.member(x.sub)).filter(Boolean))];
    m.put("chat", "chat_secretaries", heads.map((sub, i) => ({ sub, at: new Date(Date.parse(m.now) + i).toISOString() })));

    // ── 群發：編號照舊，聊天室裡的訊息記著是第幾次群發，才收得回來 ──
    const names = (v) => m.json(v, []).filter((x) => typeof x === "string");
    m.put("chat", "chat_broadcasts", chat.rows("chat_broadcasts").map((r) => ({
      id: r.id, by_sub: keep(r.by_sub), sender: r.sender ? keep(r.sender) : HQ,
      parts_json: JSON.stringify([...(r.body ? [{ kind: "text", body: r.body, p: 0 }] : []), ...m.json(r.parts, []).map((x, i) => ({ kind: x.kind, body: x.body ?? x.name ?? "", ...(x.ref ?? x.id ? { ref: x.ref ?? x.id } : {}), p: i + 1 }))]),
      filter_json: JSON.stringify({ units: names(r.centers).map((x) => m.unit(x) ?? x), ranks: names(r.ranks), systems: names(r.systems), years: names(r.years), roles: names(r.duties), kinds: names(r.idents) }),
      everyone: r.all_members ? 1 : 0, state: STATES.includes(r.state) ? r.state : "live", rev: r.rev ?? 0, total: r.total ?? 0, push_n: r.push_n ?? 0, read_n: r.read_n ?? 0,
      created_at: iso(r.created_at), send_at: m.iso(r.send_at) ?? iso(r.created_at), live_at: m.iso(r.live_at), edited_at: m.iso(r.edited_at), hidden: r.hidden ? 1 : 0, sweep_left: r.sweep_left ? -1 : 0, sweep_at: m.iso(r.sweep_at),
    })));
    m.put("chat", "chat_bc_to", [...new Map(chat.rows("chat_bc_to").filter((r) => m.member(r.sub)).map((r) => [`${r.bc}|${m.member(r.sub)}`, { bc: r.bc, sub: m.member(r.sub), read_at: null }])).values()]);

    // ── 官方 LINE ──
    m.put("chat", "chat_line_log", chat.rows("chat_line_log").map((r) => ({ id: r.id, line_user_id: r.line_user_id, dir: r.dir, body: r.body, at: iso(r.at) })));
    m.put("chat", "chat_line_read", [...new Map(chat.rows("chat_line_read").filter((r) => m.member(r.sub)).map((r) => [m.member(r.sub), { sub: m.member(r.sub), last_id: r.last_id ?? 0 }])).values()]);

    // ── 會後會中心：舊的存名稱，新的存單位編號 ──
    const saved = m.setting("chat_amg_centers");
    const units = m.now_all("roster", "SELECT id, name FROM units WHERE kind = 'center' AND active = 1");
    const amg = Array.isArray(saved) ? saved.map((x) => m.unit(x)).filter(Boolean) : units.filter((u) => AMG.test(u.name)).map((u) => u.id);
    if (amg.length) m.putSetting("chat", { amgUnits: [...new Set(amg)] });
    for (const x of gone) m.skip("聊天清單", x, "", "這位已經不是會員，他自己的清單不搬；別人和他的對話還在");
  },
  check(m) {
    const { chat } = m.old;
    m.same("對話", m.count("chat", "chat_convs"), chat.count("chat_convs"));
    m.same("對話編號（加總，一個都不能變）", Number(m.now_all("chat", "SELECT COALESCE(SUM(id), 0) n FROM chat_convs")[0].n), Number(chat.all("SELECT COALESCE(SUM(id), 0) n FROM chat_convs")[0].n));
    m.same("每個人的清單", m.count("chat", "chat_members"), m.maps.chatList);
    m.same("清單的對方和對話對得起來", m.count("chat", "chat_members", "NOT EXISTS (SELECT 1 FROM chat_convs c WHERE c.id = conv_id AND sub IN (c.a_sub, c.b_sub) AND peer_sub IN (c.a_sub, c.b_sub) AND sub <> peer_sub)"), 0);
    m.same("群發", m.count("chat", "chat_broadcasts"), chat.count("chat_broadcasts"));
    m.same("官方 LINE 往來", m.count("chat", "chat_line_log"), chat.count("chat_line_log"));
    m.same("總部秘書（至少一位）", m.count("chat", "chat_secretaries") > 0, true);
    const left = chat.count("chat_members") - m.maps.chatList;
    if (left) m.note(`聊天清單少搬 ${left} 列：帳號合併或已經不是會員的（訊息都還在聊天室裡）`);
    const wait = m.count("chat", "chat_joins");
    if (wait) m.note(`${wait} 間聊天室要跟著合併過的帳號改，開站後十分鐘內自己改好`);
  },
};

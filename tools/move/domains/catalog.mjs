/** 內容：品牌、系列、課程、區塊、教材、影片、附件、網址、小編。 */
import { nameKey, sharersOf } from "./people.mjs";

const ZONES = { hglobal: "courses", amway_brand: "brands", amway_material: "amway" };
/** 乾淨世界的影片在舊資料裡寫成 mux，用編號的樣子分辨（舊程式 contract/ganjing.ts 的 gjSql）。 */
export const mediaType = (type, ref) => (type === "mux" && /^1/.test(ref) && ref.length >= 20 && ref.length <= 40 ? "gj" : type);
export const mediaId = (type, ref) => (!ref || type === "demo" ? null : `${{ youtube: "yt", mux: "mux", gj: "gj", audio: "r2" }[mediaType(type, ref)]}:${ref}`);
const order = (list, name) => list.indexOf(name);
/** 系列範本（新卡預設帶什麼）：舊的欄位名稱換成新的（packages/shared/src/studio.ts 的 CourseFields）。 */
function template(m, t) {
  const same = { isOnline: "online", priceTwd: "price", priceTba: "priceTba", diamondFree: "diamondFree", viewScope: "scope", minRankCode: "minRank", allowPresident: "presidentOk", inviteOnly: "inviteOnly", inviteCode: "inviteCode", location: "location", locationNone: "noLocation", chapterCovers: "chapterCovers" };
  const out = Object.fromEntries(Object.entries(same).filter(([k]) => t[k] !== undefined && t[k] !== null).map(([k, to]) => [to, t[k]]));
  if (t.category !== undefined) out.cats = m.splitList(t.category);
  if (t.brandIds?.length) out.brands = t.brandIds;
  if (t.hostUnit) out.hosts = m.splitList(t.hostUnit).map((n) => ({ unit: m.unit(n), name: m.unitName(n) }));
  return out;
}

export default {
  name: "catalog",
  after: ["people"],
  takes: [
    "learn.brand_logos", "learn.series_settings", "learn.series_art", "learn.courses", "learn.lessons", "learn.lesson_attachments", "learn.lesson_extras", "learn.lesson_share_nos", "learn.block_share_nos", "learn.lesson_added",
    "learn.course_url_aliases", "learn.material_url_aliases", "learn.short_links", "learn.short_link_aliases", "learn.course_editors", "learn.course_reviewers", "learn.gj_videos", "learn.media_aspects", "learn.yt_prints",
  ],
  skips: { "learn.course_runs": "空的，從來沒用過", "learn.review_invites": "邀請擔任審核人員的一次性連結（24 小時就過期）" },
  run(m) {
    const { learn } = m.old;
    const cards = m.setting("ui_config.seriesOrder", []);

    const courses = learn.rows("courses");
    // ── 短片：幾分鐘以內算短片（沒改過就用預設的 15）──
    const shortMax = Number(m.setting("short_rule", {}).maxMinutes);
    if (shortMax && shortMax !== 15) m.putSetting("shorts", { maxMinutes: shortMax });
    // ── 品牌（順序照找課頁上品牌卡的順序：以前記的是那張卡的清單編號）──
    const brands = learn.rows("brand_logos");
    const brandIds = new Set(brands.map((b) => b.id));
    // 品牌的分類以前存成一串 ["品牌:雅姿Artistry"]：拆開、拿掉前面的「品牌:」，和品牌名字一樣的就不用留（只拿來搜尋）。
    const brandCats = (b) => m.json(b.categories, []).map((x) => String(x).replace(/^品牌[:：]\s*/, "").trim()).filter((x) => x && !m.norm(b.name).includes(m.norm(x)));
    const cardOf = new Map(courses.filter((c) => c.zone === "amway_brand" && c.brand_id).map((c) => [c.brand_id, `c:${c.id}`]));
    m.put("learn", "brands", brands.map((b) => {
      const at = order(cards, cardOf.get(b.id));
      return { id: b.id, name: b.name, pos: at >= 0 ? at : 1000 + (b.sort_order ?? 0), cats_json: brandCats(b), logo_key: b.logo_key || null, bg_key: b.bg_key || null, bg_color: b.bg_color || "#FFFFFF", bg_color_dark: b.bg_color_dark || null, art_ver: b.art_version ?? 0, created_at: m.iso(b.created_at) ?? m.now };
    }));
    const brandList = (r) => [...new Set([r.brand_id, ...m.splitList(r.brand_ids?.replace(/[[\]"]/g, ""))].filter((x) => brandIds.has(x)))];

    // ── 系列（以前用名字當編號，現在每個系列有固定編號，改名不會斷掉）──
    const settings = new Map(learn.rows("series_settings").map((r) => [r.series, r]));
    const art = new Map(learn.rows("series_art").map((r) => [r.series, r]));
    const links = learn.rows("short_links");
    const names = new Set([...courses.map((c) => c.series), ...settings.keys(), ...art.keys(), ...links.filter((l) => l.kind === "series" && !m.unit(l.value)).map((l) => l.value)].filter(Boolean));
    const seriesId = new Map([...names].map((n) => [n, m.idOf("s-", `series:${n}`)]));
    m.maps.seriesId = (name) => seriesId.get(name) ?? null;
    m.maps.brandIds = brandIds;
    m.put("learn", "series", [...names].map((n) => {
      const s = settings.get(n) ?? {};
      const a = art.get(n) ?? {};
      const at = order(cards, `s:${n}`);
      return {
        id: seriesId.get(n), name: n, shown_name: s.title ?? "", pos: at >= 0 ? at : 1000, list_type: s.list_type || "mixed", sheet_title: s.sheet_title || "date", sheet_order: s.sheet_order || "desc", sheet_strip: s.sheet_strip ?? "", url_mode: s.child_url_mode || "number",
        show_in_all: s.show_in_all ?? 1, guidance_unit: s.guidance_unit ?? "", host_name: s.host_unit ?? "", host_unit_id: s.host_unit ? m.unit(s.host_unit) : null, template_json: template(m, m.json(s.template, {})),
        edm_key: a.edm_key || null, cover_key: a.cover_key || null, cover_rect_json: a.cover_rect || null, edm_view_y: a.edm_view_y ?? 0, art_ver: a.art_version ?? 0, created_at: m.iso(s.updated_at ?? a.updated_at) ?? m.now, updated_at: m.iso(s.updated_at ?? a.updated_at) ?? m.now,
      };
    }));

    // ── 課程 ──
    m.put("learn", "courses", courses.map((c) => ({
      id: c.id, no: c.course_no, kind: c.is_list ? "list" : "course", head: ZONES[c.zone] ?? (c.is_list ? (c.list_type === "shorts" ? "courses" : "amway") : "courses"), status: c.status, title: c.title, about: c.description ?? "", cats_json: m.splitList(c.category), series_id: seriesId.get(c.series) ?? null, series_hidden: c.series_hidden ?? 0, list_type: c.list_type || "mixed", pos: c.sort_order ?? 0,
      scope: c.view_scope || "all", min_rank: c.min_rank_code || "none", president_ok: c.allow_president ?? 0, invite_only: c.invite_only ?? 0, invite_code: c.invite_code ?? "", price_twd: c.price_twd ?? 0, price_tba: c.price_tba ?? 0, early_price_twd: c.early_bird ? c.early_price_twd : null, early_until: c.early_bird ? m.twDay(c.early_until) : null, diamond_free: c.diamond_free ?? 0, pay_note: c.pay_note ?? "",
      starts_on: m.twDay(c.event_start), ends_on: m.twDay(c.event_end), location: c.location ?? "", no_location: c.location_none ?? 0, online: c.is_online ?? 0, guidance_unit: c.guidance_unit ?? "",
      url_name: c.url_name || null, mat_url: c.mat_url || null, chapter_covers: c.chapter_covers ?? 0, block_photos: c.block_photos ?? 0, show_dates: c.show_lesson_dates ?? 0, sheet_strip: c.sheet_strip ?? "", tint: c.theme || "sage",
      edm_key: c.edm_key || null, cover_key: c.cover_key || null, cover_rect_json: c.cover_rect || null, edm_view_y: c.edm_view_y ?? 0, art_ver: c.art_version ?? 0, ver: 1, by_id: m.member(c.created_by_sub) ?? "", created_at: m.iso(c.created_at) ?? m.now, updated_at: m.iso(c.updated_at) ?? m.now, edited_by: "", edited_at: m.iso(c.edited_at),
    })));
    const hosts = new Map();
    for (const c of courses) {
      const list = m.splitList(c.host_unit).map((n) => ({ unit_id: m.unit(n), name: m.unitName(n) }));
      hosts.set(c.id, list);
      m.put("learn", "course_hosts", list.map((h, pos) => ({ course_id: c.id, pos, ...h })));
      m.put("learn", "course_brands", brandList(c).map((brand_id, pos) => ({ course_id: c.id, pos, brand_id })));
    }

    // ── 網址 ──
    const at = new Map();
    const slug = (s, kind, target_id, moved, created) => target_id && !at.has(s.toLowerCase()) && at.set(s.toLowerCase(), { slug: s, kind, target_id, moved, created_at: m.iso(created) ?? m.now });
    for (const l of links) {
      const unit = m.unit(l.value);
      // 名字其實是中心的系列網址（/us → 洛杉磯中心）：轉到那個中心
      if (l.kind === "category") slug(l.slug, "cat", l.value, false, l.created_at);
      else if (l.kind === "center" || unit) slug(l.slug, "center", unit, l.kind !== "center", l.created_at);
      else slug(l.slug, "series", seriesId.get(l.value), false, l.created_at);
    }
    for (const l of learn.rows("short_link_aliases")) {
      const target = l.kind === "category" ? l.value : l.kind === "center" ? m.unit(l.value) : (seriesId.get(l.value) ?? null);
      if (target) slug(l.slug, l.kind === "category" ? "cat" : l.kind, target, true, l.created_at);
      else m.skip("舊的短網址", l.slug, l.slug, `它指到的「${l.value}」已經不在了`);
    }
    m.put("learn", "slugs", [...at.values()]);

    const second = new Map();
    const path = (scope_id, name, course_id, moved) => {
      if (!scope_id || !name) return;
      const k = `${scope_id}/${String(name).toLowerCase()}`;
      const had = second.get(k);
      if (!had) second.set(k, { scope_id, name: String(name), course_id, moved });
      else if (had.moved && !moved) second.set(k, { scope_id, name: String(name), course_id, moved });
      else if (!moved && had.course_id !== course_id) m.problem(`網址 ${k} 有兩門課都在用（${had.course_id}、${course_id}）`);
    };
    const live = new Set(courses.map((c) => c.id));
    for (const c of courses) {
      path(c.host_unit ? hosts.get(c.id)[0]?.unit_id : "hq", c.url_name, c.id, false);
      path(seriesId.get(c.series), c.mat_url, c.id, false);
    }
    for (const a of learn.rows("course_url_aliases")) {
      // 第一段空白＝沒有寫主辦單位的課，網址是 /hq/名稱（寰宇總部）
      const scope = a.scope ? (m.unit(a.scope) ?? seriesId.get(a.scope) ?? null) : "hq";
      if (live.has(a.course_id) && scope) path(scope, a.url_name, a.course_id, true);
      else if (live.has(a.course_id)) m.note(`課程的舊網址「${a.scope}/${a.url_name}」找不到第一段，不搬（打不開的舊網址本來就打不開）`);
    }
    for (const a of learn.rows("material_url_aliases")) if (live.has(a.course_id)) path(seriesId.get(a.series), a.name, a.course_id, true);
    m.put("learn", "course_slugs", [...second.values()]);

    // ── 影片和聲音 ──
    const rows = learn.all("SELECT * FROM lessons ORDER BY course_id, position");
    const aspect = new Map(learn.rows("media_aspects").map((r) => [r.ref, r]));
    const print = new Map(learn.rows("yt_prints").map((r) => [r.video_id, r]));
    const gj = new Map(learn.rows("gj_videos").map((r) => [r.id, r]));
    const added = new Map(learn.rows("lesson_added").map((r) => [r.lesson_id, r.at]));
    const media = new Map();
    for (const l of rows) {
      const mid = l.kind === "section" ? null : mediaId(l.media_type, l.media_ref);
      if (!mid || media.has(mid)) continue;
      const type = mediaType(l.media_type, l.media_ref);
      const p = print.get(l.media_ref);
      const g = gj.get(l.media_ref);
      const a = aspect.get(l.media_ref) ?? aspect.get(mid);
      media.set(mid, {
        id: mid, type, ref: l.media_ref, seconds: Math.round(p?.seconds ?? g?.seconds ?? 0), ratio: a?.ratio ?? (g?.width && g?.height ? g.width / g.height : null), title: p?.title ?? g?.title ?? "", hls: g?.hls || null, poster: g?.poster || null, stills_json: p?.stills || null,
        checked_at: m.iso(a?.checked_at ?? g?.checked_at), dead_at: null, dead_why: "", created_at: m.iso(added.get(l.id)) ?? "",
      });
    }
    m.put("learn", "media", [...media.values()]);
    m.maps.mediaId = mediaId;

    // ── 區塊、教材 ──
    const play = new Map();
    const shareKey = (l) => `${l.media_type}:${l.media_ref ?? ""}:${l.start_seconds ?? ""}:${l.end_seconds ?? ""}`;
    for (const l of rows) {
      if (l.kind === "section" || !mediaId(l.media_type, l.media_ref)) continue;
      const k = shareKey(l);
      if (!play.has(k) || l.id < play.get(k)) play.set(k, l.id);
    }
    const playOf = new Map();
    const blocks = [];
    const blockBrands = [];
    const lessons = [];
    const speakers = [];
    let course = null;
    let block = null;
    for (const l of rows) {
      if (l.course_id !== course) [course, block] = [l.course_id, null];
      if (l.kind === "section") {
        block = l.id;
        blocks.push({ id: l.id, course_id: l.course_id, title: l.title ?? "", pos: l.position, in_sheet: l.in_sheet ?? 1, cats_json: m.splitList(l.categories), link_block_id: l.link_block_id || null, cover_key: l.cover_key || null, poster_key: l.poster_key || null, art_ver: l.art_version ?? 0 });
        blockBrands.push(...brandList(l).map((brand_id, pos) => ({ block_id: l.id, pos, brand_id })));
        continue;
      }
      const mid = mediaId(l.media_type, l.media_ref);
      const pid = mid ? play.get(shareKey(l)) : l.id;
      playOf.set(l.id, pid);
      if (l.poster_key || l.photo_key) m.problem(`教材 ${l.id} 有舊的動態封面或人物照，新的還沒有地方放`);
      lessons.push({
        id: l.id, course_id: l.course_id, block_id: block, pos: l.position, title: l.title ?? "", play_id: pid, media_id: mid, start_sec: l.start_seconds, end_sec: l.end_seconds, minutes: l.duration_minutes ?? 0, happened_on: m.twDay(l.event_date),
        is_full: l.is_full ?? 0, full_mark: l.full_mark ?? 0, is_lead: l.is_lead ?? 0, is_topic: l.is_speaker ?? 0, is_summary: l.is_summary ?? 0, is_short: l.is_short ?? 0, short_manual: l.short_manual ?? 0, open_new: l.open_new, cover_key: l.cover_key || null, still_key: l.frame_key || null, still_src: l.frame_src || null, thumb_sec: l.thumb_second, ai_sec: l.ai_second, art_ver: l.art_version ?? 0, created_at: m.iso(added.get(l.id)) ?? "",
      });
      const who = sharersOf(m, l);
      const face = nameKey(l.face_sharer);
      speakers.push(...who.map((p, pos) => ({ lesson_id: l.id, pos, person_id: m.maps.personOf(p.name), role: p.role, rank: p.rank || "", title: p.title || "", face: !!face && nameKey(p.name) === face })));
    }
    m.maps.playOf = (lesson) => playOf.get(lesson) ?? null;
    m.maps.courseOf = new Map(rows.map((l) => [l.id, l.course_id]));
    m.maps.courseIds = live;
    m.put("learn", "blocks", blocks);
    m.put("learn", "block_brands", blockBrands);
    m.put("learn", "lessons", lessons);
    m.put("learn", "lesson_people", speakers);
    const nos = (table, kind, col) => learn.rows(table).filter((r) => live.has(r.course_id)).map((r) => ({ course_id: r.course_id, kind, no: r.no, target_id: r[col] }));
    m.put("learn", "share_nos", [...nos("lesson_share_nos", "l", "lesson_id"), ...nos("block_share_nos", "b", "block_id")]);

    // ── 附件 ──
    const attach = (list, main) => list.map((a) => ({ id: a.id, lesson_id: a.lesson_id, main, pos: a.position ?? 0, name: a.name ?? "", kind: a.kind === "link" ? "link" : "file", type: a.att_type || (a.kind === "link" ? "link" : "file"), file_key: a.r2_key || null, hash: a.blob_hash || null, url: a.link_url || null, size: a.size ?? 0, content_type: a.content_type ?? "", by_id: m.member(a.created_by) ?? "", created_at: m.iso(a.created_at) ?? m.now }));
    const has = new Set(lessons.map((l) => l.id));
    const keep = (t) => learn.rows(t).filter((a) => has.has(a.lesson_id) || void m.skip("教材附件", a.id, a.name, "它屬於的教材已經刪掉了"));
    m.put("learn", "attachments", [...attach(keep("lesson_attachments"), 1), ...attach(keep("lesson_extras"), 0)]);

    // ── 小編 ──
    for (const e of learn.rows("course_editors")) {
      const unit = m.unit(e.center_key);
      const who = m.member(e.member_sub);
      if (!unit || !who) m.skip("小編", e.member_sub, `${e.member_name}（${e.center_label}）`, unit ? "這個帳號已經不在了" : "這個中心不在會員中心的清單上", "管理中心 › 中心與活動 › 小編");
      else m.put("learn", "course_editors", { unit_id: unit, member_id: who, can_create: e.can_create, can_edit_others: e.can_edit_others, can_delete_others: e.can_delete_others, by_id: m.member(e.added_by_sub) ?? "", created_at: m.iso(e.created_at) ?? m.now, updated_at: m.iso(e.updated_at) ?? m.now });
    }
    if (learn.count("course_reviewers")) m.problem("course_reviewers 以前是空的，現在有資料：要改放進 course_helpers");
  },
  check(m) {
    const { learn } = m.old;
    m.same("課程", m.count("learn", "courses"), learn.count("courses"));
    m.same("區塊", m.count("learn", "blocks"), learn.one("SELECT COUNT(*) n FROM lessons WHERE kind = 'section'").n);
    m.same("教材", m.count("learn", "lessons"), learn.one("SELECT COUNT(*) n FROM lessons WHERE kind <> 'section'").n);
    m.same("品牌", m.count("learn", "brands"), learn.count("brand_logos"));
    m.same("教材和區塊的分享編號", m.count("learn", "share_nos"), learn.one("SELECT (SELECT COUNT(*) FROM lesson_share_nos s JOIN courses c ON c.id = s.course_id) + (SELECT COUNT(*) FROM block_share_nos s JOIN courses c ON c.id = s.course_id) n").n);
    m.same("短網址", m.count("learn", "slugs", "kind <> 'person'"), learn.count("short_links") + learn.count("short_link_aliases"));
    m.same("播放編號（同一支影片同一段只有一個）", m.now_all("learn", "SELECT COUNT(DISTINCT play_id) n FROM lessons WHERE media_id IS NOT NULL")[0].n, learn.one("SELECT COUNT(DISTINCT media_type || ':' || media_ref || ':' || COALESCE(start_seconds, '') || ':' || COALESCE(end_seconds, '')) n FROM lessons WHERE kind <> 'section' AND media_type <> 'demo' AND media_ref IS NOT NULL AND media_ref <> ''").n);
    m.same("沒有對到人的分享人", m.count("learn", "lesson_people", "person_id IS NULL"), 0);
  },
};

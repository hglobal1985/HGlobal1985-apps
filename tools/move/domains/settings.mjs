/** 帶頭的設定：三種身分看得到什麼、內容分色（短影音推薦）、分享文字、學習金句。 */
import { DEFAULT_AUDIENCE, openRule } from "../../../packages/shared/src/gate.ts";
import { cleanShare } from "../../../packages/shared/src/share.ts";
import { DEFAULT_TOPICS, cleanTopics, topicsOf } from "../../../packages/shared/src/topics.ts";

export default {
  name: "settings",
  after: ["catalog"],
  // ui_settings 是舊設定全部放在一起的那張表：裡面每一個設定由各區自己認領（m.setting／skipSettings），這裡只登記表本身。
  takes: ["learn.space_settings", "learn.reel_rec_log", "learn.quotes", "learn.ui_settings"],
  skips: {
    "learn.bak_edm_ocr_20261216": "2026-12-16 改海報辨識時的備份，正本已經在新網站",
    "learn.search_vectors": "「照意思找」的準備檔，新網站開站後二十分鐘內自己重做一份",
  },
  skipSettings: { "once:lesson-rank-fill-2026-12-11": "以前補過一次上台者獎銜的紀錄" },
  run(m) {
    const { learn } = m.old;
    const space = new Map(learn.rows("space_settings").map((r) => [r.k, r.v]));

    // ── 分享文字（後台「分享文字」）：只是欄位改名字，內容一個字都不變 ──
    const sh = m.setting("ui_config.share", {});
    const share = cleanShare({
      line: sh.shareLine, sep: sh.nameSeparator, emptyLine: sh.emptyLine, lead: sh.linkLead, site: sh.siteName, titleSep: sh.titleSeparator, titleBadge: sh.titleBadge,
      showAddress: sh.showAddress, addressIcon: sh.addressIcon, showQuote: sh.showQuote, fallback: sh.fallbackDescription, hq: sh.hqName,
      typeLead: sh.typeLead, typeFormat: sh.typeLeadFormat, shortMax: sh.shortMaxMin, types: Object.fromEntries(Object.entries(sh.shareTypes ?? {}).map(([k, t]) => [k, { label: t.label, icon: t.emoji }])),
      centerLine: sh.centerShareLine, reelLine: sh.reelShareLine, helperLine: sh.reviewerInviteText,
      recipePrefix: sh.recipePrefix, recipeAliases: sh.recipeAliases, recipeMore: sh.recipeText, recipeBy: sh.recipeUploaderText?.replaceAll("{暱稱}", "{姓名}"),
    });
    m.putSetting("share", share);
    for (const [k, was] of Object.entries({ line: sh.shareLine, lead: sh.linkLead, site: sh.siteName, centerLine: sh.centerShareLine, reelLine: sh.reelShareLine, helperLine: sh.reviewerInviteText, recipeMore: sh.recipeText })) if (was) m.same(`分享文字 ${k}`, share[k], was);

    // ── 學習金句 ──
    const quotes = learn.all("SELECT id, body FROM quotes WHERE TRIM(body) != '' ORDER BY created_at, id").map((r) => ({ id: r.id, text: r.body.trim() }));
    m.putSetting("quotes", { list: quotes });

    // ── 內容分色：以前的「短影音推薦」；系列以前用名字，現在用編號 ──
    const live = m.json(space.get("reels-rec"), null);
    const seriesTag = (t) => (t.startsWith("series:") ? m.maps.seriesId(t.slice(7)) && `series:${m.maps.seriesId(t.slice(7))}` : t);
    const topics = live
      ? { groups: live.groups.map((g) => ({ ...g, tags: g.tags.map(seriesTag).filter(Boolean) })), set: { outsider: live.set.non ?? {}, consumer: live.set.con ?? {}, partner: live.set.biz ?? {} } }
      : {
          ...DEFAULT_TOPICS,
          groups: DEFAULT_TOPICS.groups.map((g) => ({
            ...g,
            tags: { biz: ["cat:培訓", "cat:事業opp", brandTag("安麗事業")], char: [brandTag("慈善基金會")], cult: [seriesTag("series:寰宇文化")], brand: ["brand:*"], found: [seriesTag("series:安麗創辦人價值理念"), "cat:價值理念"] }[g.id].filter(Boolean),
          })),
        };
    function brandTag(word) {
      const b = learn.one("SELECT id FROM brand_logos WHERE name LIKE '%' || ? || '%'", word);
      return b && `brand:${b.id}`;
    }
    const doc = cleanTopics(topics);
    m.putSetting("topics", doc);
    m.maps.topics = doc;

    // ── 三種身分看得到什麼 ──
    // 會員消費者＝以前後台「非寰宇可瀏覽內容」勾的那些；非安麗會員＝消費者再拿掉產品品牌和培訓事業，加上公益（杜杜龍 2026-12-25）。
    const g = m.setting("ui_config.app.contentGate", { on: false, hosts: [], zones: [], series: [] });
    const series = m.now_all("learn", "SELECT id, name, host_name FROM series");
    const brands = m.now_all("learn", "SELECT id, name FROM brands");
    const courses = m.now_all("learn", "SELECT c.id, c.series_id, c.head, (SELECT GROUP_CONCAT(h.name, '、') FROM course_hosts h WHERE h.course_id = c.id) hosts FROM courses c");
    const partner = { ...openRule(), bands: Object.fromEntries([...series.map((s) => [`series:${s.id}`, true]), ...brands.map((b) => [`brand:${b.id}`, true])]) };
    if (!g.on) {
      m.putSetting("audience", { partner, consumer: partner, outsider: partner });
      return;
    }
    const hosted = (c) => m.splitList(c.hosts).some((h) => g.hosts.includes(h));
    const zone = { amway_brand: "brands", amway_material: "amway", hglobal: "courses" };
    const openHead = new Set(g.zones.map((z) => zone[z]).filter(Boolean));
    const seriesOn = (s) => g.series.includes(s.name) || (courses.some((c) => c.series_id === s.id) && courses.filter((c) => c.series_id === s.id).every(hosted));
    const consumer = {
      ...DEFAULT_AUDIENCE.consumer,
      heads: { ...DEFAULT_AUDIENCE.consumer.heads, amway: openHead.has("amway"), brands: openHead.has("brands"), courses: true },
      bands: { ...Object.fromEntries(series.map((s) => [`series:${s.id}`, seriesOn(s)])), ...Object.fromEntries(brands.map((b) => [`brand:${b.id}`, openHead.has("brands")])) },
      // 系列沒有整個開，但是主辦單位有開放的那幾堂（例如安麗公司主辦）：一堂一堂列進「額外可看」
      extra: courses.filter((c) => c.head !== "brands" && (hosted(c) || (c.head === "amway" && openHead.has("amway"))) && !(c.series_id && seriesOn(series.find((s) => s.id === c.series_id)))).map((c) => `course:${c.id}`),
    };
    const charity = brands.filter((b) => topicsOf(doc, [`brand:${b.id}`]).includes("char")).map((b) => `brand:${b.id}`);
    const outsider = {
      ...consumer,
      heads: { ...DEFAULT_AUDIENCE.outsider.heads, amway: consumer.heads.amway, brands: consumer.heads.brands && charity.length > 0, courses: true },
      bands: { ...consumer.bands, ...Object.fromEntries(brands.map((b) => [`brand:${b.id}`, charity.includes(`brand:${b.id}`)])) },
      topics: { biz: false },
    };
    m.putSetting("audience", { partner, consumer, outsider });
  },
};

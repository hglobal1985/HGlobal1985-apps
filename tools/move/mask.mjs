/**
 * 做一份「打過碼」的舊資料，給本機開發和截圖用：真的內容結構，假的人。
 * 用法：node --no-warnings tools/move/mask.mjs <放舊資料的資料夾> <輸出資料夾>
 *
 * 會換掉：人名（全站每一段文字裡出現的都換，同一個人在三個資料庫換成同一個假名）、會員編號、安麗編號、
 * 信箱、電話、生日、LINE 編號、登入憑證、推播憑證、聊天內容、留言、私人檔案的名字和文字。
 * 不會換掉：課程、教材、系列、品牌、中心這些本來就公開的內容（裡面出現的人名一樣換掉）。
 * 打碼後的檔案也不可以提交到程式庫。
 */
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const [from, to] = process.argv.slice(2);
if (!from || !to) throw new Error("用法：node tools/move/mask.mjs <舊資料資料夾> <輸出資料夾>");
mkdirSync(to, { recursive: true });
const FILES = ["old-id", "old-learn", "old-chat"];
const salt = createHash("sha256").update(String(process.env.MASK_SALT ?? "hglobal-dev")).digest("hex");
const h = (s, n = 32) => createHash("sha256").update(salt + s).digest("hex").slice(0, n);
const num = (s, n) => String(BigInt("0x" + h(s, 24)) % 10n ** BigInt(n)).padStart(n, "0");

const dbs = Object.fromEntries(
  FILES.map((f) => {
    const p = join(to, `${f}.sqlite`);
    for (const x of ["", "-wal", "-shm"]) rmSync(p + x, { force: true });
    copyFileSync(join(from, `${f}.sqlite`), p);
    const d = new DatabaseSync(p);
    d.exec("PRAGMA journal_mode = MEMORY; PRAGMA synchronous = OFF; PRAGMA foreign_keys = OFF");
    return [f, d];
  }),
);
const all = (db, sql) => dbs[db].prepare(sql).all();
const has = (db, t) => !!dbs[db].prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);

// ── 一、收集真的人名 ───────────────────────────────
const names = new Set();
const NOT_NAMES = /^(寰宇|安麗|中心|總部|課程|會員|老師|講師|主持|分享|夫婦|全體|訪客|管理員|未填|無|其他|先生|小姐|朋友|家人|同事|同學|客服|秘書|祕書)/;
const add = (v) => {
  if (typeof v !== "string") return;
  let s = v;
  if (/^[[{]/.test(s.trim())) {
    try {
      const walk = (x) => (typeof x === "string" ? add(x) : Array.isArray(x) ? x.forEach(walk) : x && typeof x === "object" && Object.values(x).forEach(walk));
      return walk(JSON.parse(s));
    } catch {
      /* 不是 JSON，當一般文字 */
    }
  }
  for (const part of s.split(/[\s&＆、,，/／+＋()（）|｜・·\-－~～"「」]+/)) {
    const p = part.trim();
    if (/^[\p{Script=Han}]{2,4}$/u.test(p) && !NOT_NAMES.test(p)) names.add(p);
    else if (/^[A-Za-z][A-Za-z.]{2,20}$/.test(p) && !/^(amway|hglobal|line|app|the|and|for|com|www|http|https|mr|ms|dr|zoom|youtube)$/i.test(p)) names.add(p);
  }
};
const take = (db, table, ...cols) => {
  if (!has(db, table)) return;
  const own = new Set(dbs[db].prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map((c) => c.name));
  for (const c of cols.filter((x) => own.has(x))) for (const r of all(db, `SELECT DISTINCT "${c}" v FROM "${table}" WHERE "${c}" IS NOT NULL`)) add(r.v);
};
take("old-id", "members", "display_name");
take("old-id", "people", "display_name", "legal_name", "aliases", "upline_platinum", "upline_diamond", "after_meeting_group");
take("old-id", "couples", "a_name", "b_name", "short_name", "display", "a_short", "b_short");
for (const [t, keys] of [["profile_field_values", "'display_name','legal_name'"], ["amway_field_values", "'upline_platinum','upline_diamond','upline_crown_ambassador','after_meeting_group','referrer'"]])
  for (const r of all("old-id", `SELECT value FROM ${t} WHERE field_key IN (${keys})`)) add(r.value);
for (const r of all("old-id", "SELECT term FROM vocab_terms WHERE pool LIKE 'upline%'")) add(r.term);
for (const t of dbs["old-learn"].prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((x) => x.name))
  take("old-learn", t, "member_name", "sharer", "sharer_name", "owner_name", "by_name", "applicant_name", "decided_by_name", "actor_name", "legal_name", "friend_name", "collector_name", "author_name", "uploader_name", "created_name", "line_name", "chat_name", "member_name_snapshot", "ver_name", "name_key");
take("old-learn", "member_profiles", "name");
take("old-learn", "member_art_rights", "name");
take("old-learn", "transcribe_overrides", "name");
for (const r of all("old-learn", "SELECT DISTINCT extra_sharers v FROM lessons WHERE extra_sharers IS NOT NULL AND extra_sharers <> ''")) {
  try {
    for (const x of JSON.parse(r.v)) add(x.name);
  } catch {
    /* 不是 JSON */
  }
}
take("old-chat", "chat_people", "name");
take("old-chat", "chat_broadcasts", "by_name");

// 不是人名的常用詞（獎銜、分類、系列、品牌、中心、職稱、關鍵字）拿掉，不然「翡翠達標班」會被換成人名
const words = new Set(["全球", "表揚", "大會", "培訓", "直播", "新品", "活動", "台灣", "台北", "台中", "台南", "高雄", "營養", "健康", "生活", "美力", "天使", "團隊", "系統", "上午", "下午", "晚上", "星期", "日期", "時間", "地點"]);
const word = (v) => {
  if (typeof v !== "string") return;
  for (const p of v.split(/[\s、,，_&（）()・-]+/)) words.add(p);
  words.add(v);
};
for (const [db, table, col] of [
  ["old-learn", "ranks", "code"], ["old-learn", "ranks", "name"], ["old-learn", "courses", "category"], ["old-learn", "courses", "series"], ["old-learn", "courses", "title"], ["old-learn", "brand_logos", "name"], ["old-learn", "keywords", "value"], ["old-learn", "kw_words", "word"], ["old-learn", "lesson_keywords", "word"], ["old-learn", "center_names", "center_label"], ["old-learn", "recipe_categories", "name"], ["old-learn", "file_cats", "name"],
  ["old-id", "amway_options", "label"], ["old-id", "rank_badges", "value"],
])
  if (has(db, table)) for (const r of all(db, `SELECT DISTINCT "${col}" v FROM "${table}" WHERE "${col}" IS NOT NULL`)) word(r.v);
for (const r of all("old-id", "SELECT term FROM vocab_terms WHERE pool NOT LIKE 'upline%'")) word(r.term);
// 會員和人名簿裡三個字的名字一定是人，就算剛好也被拿來當關鍵字
const sure = new Set([...all("old-id", "SELECT display_name v FROM members"), ...all("old-id", "SELECT display_name v FROM people"), ...all("old-id", "SELECT legal_name v FROM people"), ...all("old-id", "SELECT value v FROM profile_field_values WHERE field_key IN ('legal_name','display_name')")].flatMap((r) => String(r.v ?? "").match(/[\p{Script=Han}]{3}/gu) ?? []));
for (const n of [...names]) if (sure.has(n) && n.length === 3) continue; else if (words.has(n) || (n.length === 2 && [...words].some((w) => w.length > 2 && w.length < 8 && w.includes(n)))) names.delete(n);

// ── 二、每個人一個假名（同樣字數，才不會影響排版的觀察）──────────
const FIRST = "林陳黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴周徐蘇葉莊呂江何蕭羅高潘簡朱鍾彭游詹胡施沈余盧梁趙顏柯翁魏孫戴";
const GIVEN = "明德志偉雅婷怡君俊宏淑芬美玲家豪宗翰欣怡佳穎冠宇承恩品妍柏翰詩涵子晴宥廷思妤羽彤哲瑋建宏惠雯麗華文彬素貞秀英國棟嘉玲靜宜信宏玉珍振源芳瑜";
const isLatin = (n) => /^[A-Za-z]/.test(n);
const lowWords = new Set([...words].map((w) => w.toLowerCase()));
const fake = new Map(); // 英文名字一律用小寫當鍵：大寫、小寫的寫法要換成同一個假名
const used = new Set();
for (const n of [...new Set([...names].map((x) => (isLatin(x) ? x.toLowerCase() : x)))].filter((x) => !isLatin(x) || !lowWords.has(x)).sort((a, b) => b.length - a.length || (a < b ? -1 : 1))) {
  for (let i = 0; ; i++) {
    const s = BigInt("0x" + h(`${n}#${i}`, 24));
    const f = isLatin(n) ? `User${Number(s % 9000n) + 1000}` : FIRST[Number(s % BigInt(FIRST.length))] + Array.from({ length: n.length - 1 }, (_, k) => GIVEN[Number((s >> BigInt(8 * (k + 1))) % BigInt(GIVEN.length))]).join("");
    if ((used.has(f) || names.has(f)) && i < 500) continue;
    used.add(f);
    fake.set(n, f);
    break;
  }
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const han = [...fake.keys()].filter((n) => !isLatin(n)).sort((a, b) => b.length - a.length);
const latin = [...fake.keys()].filter(isLatin).sort((a, b) => b.length - a.length);
const HAN = new RegExp(han.map(esc).join("|") || "(?!)", "g");
const LATIN = new RegExp(latin.length ? `(?<![A-Za-z0-9_/.@-])(?:${latin.map(esc).join("|")})(?![A-Za-z0-9_/.@-])` : "(?!)", "gi");
const swap = (s) => s.replace(HAN, (m) => fake.get(m)).replace(LATIN, (m) => (m === m.toLowerCase() ? fake.get(m).toLowerCase() : fake.get(m.toLowerCase())));

// ── 三、編號 ─────────────────────────────────
const people = new Set([...all("old-id", "SELECT id FROM members"), ...all("old-id", "SELECT id FROM people")].map((r) => r.id));
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const newId = (id) => (people.has(id) ? `${id.slice(0, 15)}${h(id, 3)}-${id.slice(19, 20)}${h(id + "b", 3)}-${h(id + "c", 12)}` : id);
const text = (s) =>
  s
    .replace(UUID, newId)
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, (m) => (/hglobal1985\.com$/.test(m) ? m : `u${h(m.toLowerCase(), 6)}@example.com`))
    .replace(/\b([A-Z]{2})(\d{4,10})\b/g, (m, c, d) => (c === "TW" || c === "SG" || c === "MY" || c === "HK" || c === "CN" || c === "US" ? `${c}${num(d, d.length)}` : m))
    .replace(/\bU[0-9a-f]{32}\b/g, (m) => `U${h(m)}`)
    .replace(/(?<!\d)(?:\+?886[- ]?|0)9\d{2}[- ]?\d{3}[- ]?\d{3}(?!\d)/g, (m) => `09${num(m, 8)}`)
    .replace(/https:\/\/(?:lh\d\.googleusercontent\.com|profile\.line-scdn\.net|platform-lookaside\.fbsbx\.com)\/[^\s"']+/g, "")
    .replace(/^[\s\S]*$/, swap);

// ── 四、整欄換掉的 ─────────────────────────────
const digits = (v) => (v == null || v === "" ? v : String(v).replace(/\d+/g, (d) => num(d, d.length)));
const secret = (v) => (v == null || v === "" ? v : h(String(v), Math.min(64, Math.max(16, String(v).length))));
const birthday = (v) => (v ? `19${60 + (parseInt(h(v, 4), 16) % 40)}-0${1 + (parseInt(h(v, 6), 16) % 9)}-1${parseInt(h(v, 5), 16) % 10}` : v);
let n = 0;
const line = (what) => (v) => (v ? `${what} ${++n}` : v);
const file = (v) => (v ? `示範檔案 ${++n}${/\.[A-Za-z0-9]{2,5}$/.exec(v)?.[0] ?? ""}` : v);
const para = (v) => (v ? "這是示範用的文字，不是真的內容。\n第二行也是示範。" : v);
/** 表.欄 → 怎麼換；寫 * ＝三個資料庫裡叫這個名字的欄位都一樣。 */
const RULES = {
  "old-id": {
    "members.google_sub": secret, "members.google_email": (v) => v && `u${h(v, 6)}@example.com`, "members.google_picture_url": () => null, "members.avatar_url": (v) => (v && /^https?:/.test(v) && !/hglobal1985/.test(v) ? null : v), "members.reserved_number": digits,
    "members.own_numbers": digits, "member_numbers.number": digits, "member_identities.subject": secret, "member_identities.email": (v) => v && `u${h(v, 6)}@example.com`,
    "public_code_history.code": (v) => v?.replace(/\d+/, (d) => num(d, d.length)),
    "app_webhooks.url": () => "https://learn.example.com/webhook", "notifications.payload": (v) => v,
    "member_passkeys.public_key": secret, "passkeys.public_key": secret,
  },
  "old-learn": {
    "course_comments.body": line("示範留言"), "locker_comments.body": line("示範留言"), "feedback_reports.body": line("示範回報"), "feedback_reports.audio_text": para, "feedback_reports.reply": para,
    "locker_items.name": file, "locker_items.body": para, "locker_items.ocr_text": para, "locker_items.url": (v) => v, "file_text.body": para, "doc_pages.text": para,
    "locker_transcripts.summary": para, "locker_transcript_parts.text": para, "locker_transcript_parts.raw": para, "line_inbox.text": para, "line_inbox.file_name": file,
    "transcribe_overrides.note": line("示範備註"), "locker_quota_overrides.note": line("示範備註"),
    "order_payments.last5": digits, "orders.pay_ref": (v) => v, "review_group_pay.account": digits, "review_group_pay.holder": line("示範戶名"), "review_group_pay.bank": () => "示範銀行",
    "drive_link.refresh_token": () => "masked", "drive_link.account_email": () => "u000000@example.com", "push_subscriptions.p256dh": secret, "push_subscriptions.auth": secret, "push_subscriptions.endpoint": (v) => v && `https://push.example.com/${h(v)}`,
    "lockers.link_token": secret, "lockers.invite_token": secret, "download_tickets.used_ip": () => null, "mail_prefs.token": secret, "sessions.token_hash": secret,
    "sharer_codes.code": (v) => v,
  },
  "old-chat": { "chat_msgs.body": (v, r) => (r.kind === "text" || !r.kind ? line("示範訊息")(v) : file(v)), "chat_members.last_text": line("示範訊息"), "chat_line_log.body": line("示範訊息"), "chat_broadcasts.body": line("示範廣播") },
};
const ANY = { token_hash: secret, cookie_hash: secret, refresh_hash: secret, previous_refresh_hash: secret, secret_hash: secret, client_secret_hash: secret, credential_id: secret, code_verifier: secret, nonce: secret, state_hash: secret, browser_hash: secret, code_hash: secret, nonce_hash: secret };
const FIELD = { birthday, phone: (v) => v && `09${num(v, 8)}`, contact_email: (v) => v && `u${h(v, 6)}@example.com`, bio: para, motto: line("示範座右銘"), interests: (v) => v, city: (v) => v };

// ── 五、一張一張表換 ────────────────────────────
let cells = 0;
for (const f of FILES) {
  const db = dbs[f];
  // 觸發器會讓更新變慢、又可能改到別的表：打碼的這一份不需要
  for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all()) db.exec(`DROP TRIGGER "${t.name}"`);
  for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%' AND sql NOT LIKE 'CREATE VIRTUAL%'").all()) {
    const cols = db.prepare(`SELECT name, type, pk, "notnull" nn FROM pragma_table_info('${t.name}')`).all();
    const pk = cols.filter((c) => c.pk).sort((a, b) => a.pk - b.pk);
    const rows = db.prepare(`SELECT * FROM "${t.name}"`).all();
    if (!rows.length) continue;
    const out = [];
    for (const r of rows) {
      const next = { ...r };
      for (const c of cols) {
        const v = r[c.name];
        if (v === null || typeof v === "number") continue;
        if (typeof v !== "string") continue;
        const rule = RULES[f][`${t.name}.${c.name}`] ?? ANY[c.name];
        let w = rule ? rule(v, r) : v;
        if (!rule && c.name === "value" && (t.name === "profile_field_values" || t.name === "amway_field_values") && FIELD[r.field_key]) w = FIELD[r.field_key](v);
        else if (typeof w === "string") w = text(w);
        next[c.name] = w ?? (rule ? null : w);
      }
      out.push(next);
    }
    db.exec("BEGIN");
    db.exec(`DELETE FROM "${t.name}"`);
    const put = db.prepare(`INSERT INTO "${t.name}" (${cols.map((c) => `"${c.name}"`).join(", ")}) VALUES (${cols.map((c) => (c.type === "BLOB" && c.nn ? "COALESCE(?, X'')" : "?")).join(", ")})`);
    let ok = 0;
    for (const r of out) {
      try {
        ok += Number(put.run(...cols.map((c) => r[c.name])).changes);
      } catch (e) {
        if (/UNIQUE/.test(String(e))) continue;
        // 不能是空的欄位被清成空：補成空字串再放一次
        if (!/NOT NULL/.test(String(e))) throw new Error(`${f} 的 ${t.name}：${e.message}`);
        ok += Number(put.run(...cols.map((c) => r[c.name] ?? (c.type.includes("INT") ? 0 : ""))).changes);
      }
      cells += cols.length;
    }
    db.exec("COMMIT");
    if (ok !== rows.length) console.log(`提醒：${f} 的 ${t.name} 原本 ${rows.length} 筆，換完剩 ${ok} 筆（主鍵 ${pk.map((c) => c.name).join(",")} 撞在一起）`);
  }
  db.exec("VACUUM");
}

// ── 六、檢查還有沒有真的名字、信箱漏掉 ─────────────────────
const left = new Map();
const REAL = new RegExp([...han.filter((x) => x.length >= 3).map(esc), latin.length ? LATIN.source : null].filter(Boolean).join("|"), "i");
for (const f of FILES)
  for (const t of dbs[f].prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%' AND sql NOT LIKE 'CREATE VIRTUAL%'").all())
    for (const r of dbs[f].prepare(`SELECT * FROM "${t.name}"`).all())
      for (const [k, v] of Object.entries(r))
        if (typeof v === "string" && (REAL.test(v) || /[\w.+-]+@(gmail|yahoo|hotmail|icloud|outlook|msa)\./i.test(v))) left.set(`${f}.${t.name}.${k}`, (left.get(`${f}.${t.name}.${k}`) ?? 0) + 1);
console.log(`換了 ${fake.size} 個人名、${people.size} 個會員編號，看過 ${cells} 格。`);
console.log(left.size ? `還有真的資料沒換到（要修規則）：\n${[...left].map(([k, v]) => `  ${k}：${v} 筆`).join("\n")}` : "檢查過：沒有漏掉的人名和信箱。");
if (left.size) process.exitCode = 1;

/** 搬資料的共用工具：每一區的轉換程式（domains/*.mjs）拿到的 m 就是這裡做的。說明見 tools/move/README.md。 */
import { createHash } from "node:crypto";
import { unitId } from "../../../packages/member-kit/src/unit-id.ts";
import { norm, splitList } from "../../../packages/shared/src/text.ts";
import { newTables } from "./dbs.mjs";

const flat = (v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v !== null && typeof v === "object" && !(v instanceof Uint8Array) ? JSON.stringify(v) : v);
export const json = (v, back) => {
  if (v === null || v === undefined || v === "") return back;
  try {
    return JSON.parse(v);
  } catch {
    return back;
  }
};

export function makeMove({ old, now, out, log = () => {} }) {
  const skipped = [];
  const problems = [];
  const notes = [];
  let area = "";

  // ── 時間 ──
  /** 任何寫法的時間 → UTC 的 ISO 文字；看不懂＝null。 */
  const iso = (v) => {
    if (v === null || v === undefined || v === "") return null;
    const t = typeof v === "number" ? (v < 1e11 ? v * 1000 : v) : Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d/.test(v) ? `${v.replace(" ", "T")}Z` : v);
    return Number.isFinite(t) ? new Date(t).toISOString() : null;
  };
  /** 台灣日期 YYYY-MM-DD。 */
  const twDay = (v) => {
    if (typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v)) return v;
    const t = iso(v);
    return t && new Date(Date.parse(t) + 8 * 3600_000).toISOString().slice(0, 10);
  };
  /** 固定編號：同樣的字每次算出來都一樣，重搬一次不會變。 */
  const idOf = (prefix, text) => `${prefix}${BigInt(`0x${createHash("sha256").update(text).digest("hex").slice(0, 16)}`).toString(36).padStart(12, "0").slice(0, 12)}`;

  // ── 中心 ──
  const centers = new Map();
  if (old.id.has("vocab_terms")) for (const r of old.id.all("SELECT term FROM vocab_terms WHERE pool = 'education_center'")) centers.set(norm(r.term), { id: /^寰宇總部$/.test(r.term.trim()) ? "hq" : unitId("center", r.term), name: r.term.trim() });
  centers.set(norm("寰宇總部"), { id: "hq", name: "寰宇總部" });
  /** 中心的名字或舊的鍵 → 固定編號；不在會員中心清單上的＝null（只留名字）。 */
  const unit = (name) => centers.get(norm(name))?.id ?? null;
  const unitName = (name) => centers.get(norm(name))?.name ?? String(name ?? "").trim();

  // ── 會員 ──
  const alive = new Set(old.id.has("members") ? old.id.all("SELECT id FROM members").map((r) => r.id) : []);
  const mergedTo = new Map();
  if (old.id.has("member_merges")) for (const r of old.id.rows("member_merges")) mergedTo.set(r.dropped, r.kept);
  if (old.learn.has("member_merges")) for (const r of old.learn.rows("member_merges")) if (!mergedTo.has(r.dropped)) mergedTo.set(r.dropped, r.kept);
  /** 會員編號 → 現在的會員編號（合併過的換成留下的那一個）；已經不在的＝null。 */
  const member = (id) => {
    let x = id;
    for (let i = 0; x && mergedTo.has(x) && i < 5; i++) x = mergedTo.get(x);
    return x && alive.has(x) ? x : null;
  };

  // ── 寫 ──
  const puts = new Map();
  const wrote = new Map();
  function put(db, table, rows) {
    const list = Array.isArray(rows) ? rows : [rows];
    if (!list.length) return 0;
    const d = out[db];
    if (!d) throw new Error(`沒有新資料庫 ${db}`);
    d.exec("BEGIN");
    try {
      for (const row of list) {
        const keys = Object.keys(row);
        const k = `${db}.${table}(${keys.join(",")})`;
        let st = puts.get(k);
        if (!st) puts.set(k, (st = d.prepare(`INSERT INTO "${table}" (${keys.map((x) => `"${x}"`).join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`)));
        try {
          st.run(...keys.map((x) => flat(row[x])));
        } catch (e) {
          throw new Error(`${area}：放進 ${db}.${table} 失敗：${e.message}\n${JSON.stringify(row).slice(0, 600)}`);
        }
      }
      d.exec("COMMIT");
    } catch (e) {
      d.exec("ROLLBACK");
      throw e;
    }
    wrote.set(`${db}.${table}`, (wrote.get(`${db}.${table}`) ?? 0) + list.length);
    return list.length;
  }

  // ── 設定（舊的 ui_settings 一個鍵一份；ui_config 裡面又分很多項）──
  const settingsRaw = new Map(old.learn.has("ui_settings") ? old.learn.rows("ui_settings").map((r) => [r.key, r.value]) : []);
  const config = json(settingsRaw.get("ui_config"), {});
  const readKeys = new Set();
  /** 讀一個舊設定，並且記下「這一項有人處理了」。寫法：founders、ui_config.sortGroups、ui_config.app.freshDays */
  const setting = (path, back = null) => {
    readKeys.add(path);
    const [head, ...rest] = path.split(".");
    let v = head === "ui_config" ? config : json(settingsRaw.get(head), settingsRaw.get(head) ?? null);
    for (const k of rest) v = v?.[k];
    return v ?? back;
  };
  /** 新的後台設定：值不是預設時才要寫。 */
  const putSetting = (key, value) => put("learn", "settings", { key, value_json: JSON.stringify(value), ver: 1, updated_at: now, by_id: "" });

  const m = {
    old, now, maps: {}, norm, splitList, json, iso, twDay, idOf, unit, unitName, member, members: alive, put, setting, putSetting,
    /** 這一筆沒有搬：what＝哪一種資料、id／name＝哪一筆、why＝為什麼、redo＝杜杜龍要在哪裡重設（不用重設就寫「不用」）。 */
    skip(what, id, name, why, redo = "不用") {
      skipped.push({ area, what, id: String(id ?? ""), name: String(name ?? "").slice(0, 80), why, redo });
    },
    note(text) {
      notes.push({ area, text });
    },
    /** 搬完核對：兩個數字（或文字）要一樣。 */
    same(what, got, want) {
      if (got !== want) problems.push({ area, text: `${what}：新的 ${got}、應該是 ${want}` });
    },
    problem(text) {
      problems.push({ area, text });
    },
    /** 查新的（核對用）。 */
    now_all: (db, sql, ...a) => out[db].prepare(sql).all(...a),
    count: (db, table, where = "1 = 1", ...a) => Number(out[db].prepare(`SELECT COUNT(*) n FROM "${table}" WHERE ${where}`).get(...a).n),
  };

  return {
    m,
    async run(domains) {
      const done = new Set();
      const left = [...domains];
      while (left.length) {
        const i = left.findIndex((d) => (d.after ?? []).every((x) => done.has(x) || !domains.some((y) => y.name === x)));
        if (i < 0) throw new Error(`誰先誰後繞成一圈：${left.map((d) => d.name).join("、")}`);
        const [d] = left.splice(i, 1);
        area = d.name;
        const t = Date.now();
        await d.run(m);
        done.add(d.name);
        log(`${d.name}：${Date.now() - t} 毫秒`);
      }
      for (const d of domains) {
        area = d.name;
        await d.check?.(m);
      }
      area = "";
      return cover(domains);
    },
  };

  /** 舊的每一張表、每一個設定都要有人認領；新的外鍵都要對得上。 */
  function cover(domains) {
    const owner = new Map();
    const reason = new Map();
    for (const d of domains) {
      for (const t of d.takes ?? []) owner.set(t, [...(owner.get(t) ?? []), d.name]);
      for (const [t, why] of Object.entries(d.skips ?? {})) {
        owner.set(t, [...(owner.get(t) ?? []), d.name]);
        reason.set(t, why);
      }
      for (const [k, why] of Object.entries(d.skipSettings ?? {})) {
        readKeys.add(k);
        notes.push({ area: d.name, text: `設定 ${k} 不搬：${why}` });
      }
    }
    const tables = Object.entries(old).flatMap(([k, o]) => [...o.tables].map((t) => ({ name: `${k}.${t}`, rows: o.count(t) })));
    const nobody = tables.filter((t) => !owner.has(t.name));
    const wrong = [...owner.keys()].filter((t) => !tables.some((x) => x.name === t));
    for (const t of wrong) problems.push({ area: owner.get(t).join("、"), text: `認領了不存在的舊表 ${t}` });
    const taken = (path) => [...readKeys].some((k) => k === path || path.startsWith(`${k}.`));
    const keys = [...settingsRaw.keys()].flatMap((k) => {
      if (k !== "ui_config") return [k];
      return Object.keys(config).flatMap((a) => (a === "app" || a === "share" ? Object.keys(config[a]).map((b) => `ui_config.${a}.${b}`) : [`ui_config.${a}`]));
    });
    const freeKeys = keys.filter((k) => !taken(k));
    for (const [name, d] of Object.entries(out)) {
      const bad = d.prepare("PRAGMA foreign_key_check").all();
      if (bad.length) problems.push({ area: name, text: `${bad.length} 筆指到不存在的東西（${[...new Set(bad.map((b) => `${b.table}→${b.parent}`))].join("、")}）` });
    }
    return {
      at: now,
      old: tables.map((t) => ({ ...t, by: owner.get(t.name) ?? [], skip: reason.get(t.name) ?? null })),
      new: Object.entries(out).flatMap(([k, d]) => [...newTables(d)].map((t) => ({ name: `${k}.${t}`, rows: Number(d.prepare(`SELECT COUNT(*) n FROM "${t}"`).get().n) }))),
      nobody, freeKeys, skipped, problems, notes,
    };
  }
}

/** 報告：給杜杜龍看的白話清單＋給自己核對的表。 */
export function reportText(r) {
  const by = new Map();
  for (const s of r.skipped) by.set(`${s.what}｜${s.why}｜${s.redo}`, [...(by.get(`${s.what}｜${s.why}｜${s.redo}`) ?? []), s]);
  const lines = [`# 搬資料報告（${r.at}）`, "", `- 舊的 ${r.old.length} 張表、${r.old.reduce((n, t) => n + t.rows, 0).toLocaleString()} 筆 → 新的 ${r.new.filter((t) => t.rows).length} 張表、${r.new.reduce((n, t) => n + t.rows, 0).toLocaleString()} 筆`, `- 對不上的地方：${r.problems.length}；沒人認領的舊表：${r.nobody.length}；沒人認領的設定：${r.freeKeys.length}；沒搬的資料：${r.skipped.length} 筆`, ""];
  if (r.problems.length) lines.push("## 對不上（要修好才能上線）", ...r.problems.map((p) => `- ${p.area}：${p.text}`), "");
  if (r.nobody.length) lines.push("## 還沒有人認領的舊表", ...r.nobody.map((t) => `- ${t.name}（${t.rows} 筆）`), "");
  if (r.freeKeys.length) lines.push("## 還沒有人認領的設定", ...r.freeKeys.map((k) => `- ${k}`), "");
  if (by.size) {
    lines.push("## 沒有搬的資料");
    for (const list of by.values()) lines.push(`- **${list[0].what}**（${list.length} 筆）：${list[0].why}；要重設嗎：${list[0].redo}`, ...list.slice(0, 200).map((s) => `  - ${s.name || s.id}`));
    lines.push("");
  }
  const not = r.old.filter((t) => t.skip && t.rows);
  if (not.length) lines.push("## 整張不搬的舊表", ...not.map((t) => `- ${t.name}（${t.rows} 筆）：${t.skip}`), "");
  if (r.notes.length) lines.push("## 備註", ...r.notes.map((n) => `- ${n.area}：${n.text}`), "");
  return lines.join("\n");
}

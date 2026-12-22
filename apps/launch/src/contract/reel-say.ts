/**
 * 「說一句話就能改」（試用，杜杜龍 2026-12-22；規則見 docs/rules/reels-recommend.md「說一句話就能改」）。
 * 整個功能只有這幾個檔：contract/reel-say.ts、core/reel-say.ts、routes/reel-say.ts、apps/mobile/src/features/reel-rec/say/，
 * 用功能開關 reels_rec_say 控制；要永久移除：刪掉這些檔，再拿掉匯入它們的那幾行。
 *
 * 做法：先用這裡的規則讀懂（免費、馬上有結果），讀不懂才問 AI。讀懂後只是「提議」，按「就這樣改」才進草稿，再按儲存才生效。
 */
import { maxOf, planOf, REC_COLORS, REC_GROUPS_MAX, REC_WHO, setWant, tagName, type RecDoc, type RecTagInfo, type RecVideo, type RecWant, type RecWho } from "./reel-rec.ts";

/** 要怎麼改：固定倍數、固定支數、比現在多或少幾倍、比現在加減幾支、恢復平常。 */
export type SayDo = { x: number } | { n: number } | { rel: number } | { add: number } | { normal: true };
export type SayOp = { who: RecWho[]; /** 某一色的編號，或「tag:」開頭的標籤（還沒有自己一色的話會新分一色）；"*"＝全部。 */ target: string; do: SayDo };
export type SayChange = { who: RecWho; id: string; name: string; color: string; from: number; to: number };
export type SayAnswer = { ops: SayOp[]; reply: string };

const S2T: Record<string, string> = Object.fromEntries([..."训訓业業会會员員经經营營费費丽麗现現点點两兩个個产產创創办辦价價值值别別给給让讓访訪数數关關减減种種样樣还還复復开開对對说說话話养養妆妝护護净淨锅鍋营營众眾爱愛们們这這"].reduce<string[][]>((a, c, i) => (i % 2 ? (a[a.length - 1]!.push(c), a) : [...a, [c]]), []));
export const toTrad = (s: string): string => [...s].map((c) => S2T[c] ?? c).join("");

const NUM: Record<string, number> = { 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
export function zhNum(s: string): number {
  if (/^\d+$/.test(s)) return Number(s);
  const m = /^([一二兩三四五六七八九])?(十)?([一二三四五六七八九])?$/.exec(s);
  if (!m) return NaN;
  return m[2] ? (m[1] ? NUM[m[1]]! : 1) * 10 + (m[3] ? NUM[m[3]]! : 0) : m[1] && !m[3] ? NUM[m[1]]! : NaN;
}
const N = "(\\d{1,3}|[一二兩三四五六七八九十]{1,3})";
/** 動作的說法（照順序試；一個小句子裡只能有一個動作，不然交給 AI）。 */
const ACTS: [RegExp, (m: RegExpExecArray) => SayDo | null][] = [
  [new RegExp(`(?:不要|別|不用)(?:那麼|這麼|太)(多|少)`), (m) => ({ rel: m[1] === "多" ? 0.6 : 1.5 })],
  [new RegExp(`(多|增加|加|提高|少|減少|減|降低)\\s*${N}\\s*(?:%|％|趴)`), (m) => ({ rel: /多|加|高/.test(m[1]!) ? 1 + zhNum(m[2]!) / 100 : Math.max(0, 1 - zhNum(m[2]!) / 100) })],
  [new RegExp(`(多|增加|加|少|減少|減)\\s*${N}\\s*(?:支|次|部)`), (m) => ({ add: (/多|加/.test(m[1]!) ? 1 : -1) * zhNum(m[2]!) })],
  [new RegExp(`(?:改成|變成|改為|設成|設為|設定|調成|調到|改到|變|到|只要|只)?\\s*${N}\\s*(?:支|次|部)`), (m) => ({ n: zhNum(m[1]!) })],
  [new RegExp(`${N}\\s*倍`), (m) => ({ x: zhNum(m[1]!) })],
  [/加倍/, () => ({ x: 2 })],
  [/(?:多|增加|提高)\s*一半/, () => ({ x: 1.5 })],
  [/(?:少|減少|減|剩|只要|只剩)?\s*(?:一半|減半)/, () => ({ x: 0.5 })],
  [/恢復(?:平常|正常|原本|預設)?|平常(?:就好)?|正常|還原|照舊/, () => ({ normal: true })],
  [/不要(?:再)?(?:出現|推|看到|播|放|給)?|不(?:再)?(?:出現|推|看|播|給|顯示)|別(?:再)?(?:推|播|給|出現)|排除|拿掉|關掉|移除|擋掉|去掉/, () => ({ x: 0 })],
  [/(?:再)?(?:多|增加|提高|加強|常)(?:一?(?:點|些))?(?:出現)?/, () => ({ rel: 1.5 })],
  [/(?:再)?(?:少|減少|降低|下降)(?:一?(?:點|些))?(?:出現)?/, () => ({ rel: 0.6 })],
];
const WHOS: [RegExp, RecWho[]][] = [
  [/(?:三種|所有|全部|每種|每一種)(?:的)?(?:身分|身份|會員|人)|大家|每個人|所有人/g, ["non", "con", "biz"]],
  [/非安麗(?:會員)?|不是安麗(?:的)?(?:會員|人)?|訪客|沒登入的人?/g, ["non"]],
  [/(?:安麗)?(?:事業)?經營者|直銷商|事業夥伴/g, ["biz"]],
  [/安麗會員(?:消費者)?|(?:安麗)?消費者/g, ["con"]],
];
/** 預設幾色的其他說法。 */
const ALIAS: Record<string, string[]> = { biz: ["培訓事業", "培訓", "事業"], char: ["希望工場", "慈善"], brand: ["品牌", "產品"], found: ["創辦人", "價值理念", "理念"], cult: ["文化"] };

export const sayTag = (key: string) => `tag:${key}`;
function namesOf(doc: RecDoc, tags: RecTagInfo[]): { name: string; target: string }[] {
  const out: { name: string; target: string }[] = [];
  const add = (name: string, target: string) => name.length >= 2 && !out.some((x) => x.name === name) && out.push({ name, target });
  for (const g of doc.groups) for (const n of [g.name, g.name.replace(/[・、／/\s]/g, ""), ...g.name.split(/[・、／/\s]+/), ...(ALIAS[g.id] ?? [])]) add(n, g.id);
  add("其他", "oth");
  for (const t of tags) for (const n of [t.label, ...t.label.split(/[\s（()）]+/)]) if (/[\u3400-\u9fff]/.test(n) || n.length >= 3) add(n, sayTag(t.key));
  return out.sort((a, b) => b.name.length - a.name.length);
}

/** 用規則讀一句話；有任何一小句讀不懂就回 null（交給 AI）。 */
export function parseSay(text: string, doc: RecDoc, tags: RecTagInfo[], who: RecWho): SayAnswer | null {
  const names = namesOf(doc, tags);
  const parts = toTrad(text).replace(/\s+/g, " ").split(/[，,。；;！!？?\n]|然後|並且|而且|另外|接著/).map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return null;
  const ops: SayOp[] = [];
  let whos: RecWho[] = [who];
  let lastTargets: string[] = [];
  for (const part of parts) {
    let s = part;
    const got = new Set<RecWho>();
    for (const [re, w] of WHOS) s = s.replace(re, () => (w.forEach((x) => got.add(x)), "｜"));
    if (got.size) whos = REC_WHO.map((w) => w.key).filter((k) => got.has(k));
    const targets: string[] = [];
    for (const { name, target } of names) {
      if (!s.includes(name)) continue;
      s = s.split(name).join("｜");
      if (!targets.includes(target)) targets.push(target);
    }
    if (!targets.length && /全部|所有|每一?色/.test(s)) targets.push("*");
    s = s.replace(/全部|所有|每一?色|都/g, "");
    let act: SayDo | null = null;
    for (const [re, f] of ACTS) {
      const m = re.exec(s);
      if (!m) continue;
      act = f(m);
      s = s.slice(0, m.index) + "｜" + s.slice(m.index + m[0].length);
      break;
    }
    // 還有別的動作＝一句裡講了好幾件事：交給 AI，不要猜。
    if (act && ACTS.some(([re]) => re.test(s))) return null;
    const rest = s.replace(/[｜\s的把讓給請幫我對於看到推播出現影片身分身份會員改成設定系列課程關鍵字跟和與及、還有也要想可以一下吧啦喔就了他們是看]/g, "");
    if (rest.length > 2) return null; // 有聽不懂的字
    if (!act) {
      if (!targets.length && got.size) continue; // 只講了身分：「非安麗會員，公益多一點」
      return null;
    }
    if ("n" in act && !Number.isFinite(act.n)) return null;
    const use = targets.length ? targets : lastTargets;
    if (!use.length) return null;
    if (use.includes("*") && !("normal" in act)) return null; // 「全部多一點」沒有意義
    lastTargets = use;
    for (const target of use) ops.push({ who: whos, target, do: act });
  }
  return ops.length ? { ops, reply: "" } : null;
}

/** 把提議套到設定上（標籤還沒有自己一色的，新分一色排在最前面）。 */
export function applySay(doc: RecDoc, ops: SayOp[], videos: RecVideo[], tags: RecTagInfo[]): { doc: RecDoc; changes: SayChange[]; miss: string[] } {
  let d = doc;
  const miss: string[] = [];
  for (const op of ops) {
    if (op.target === "*") {
      for (const w of op.who) d = { ...d, set: { ...d.set, [w]: {} } };
      continue;
    }
    let id = op.target;
    if (id.startsWith("tag:")) {
      const key = id.slice(4);
      const own = d.groups.find((g) => g.tags.length === 1 && g.tags[0] === key);
      if (own) id = own.id;
      else {
        const label = tags.find((t) => t.key === key)?.label ?? tagName(key);
        if (d.groups.length >= REC_GROUPS_MAX || !videos.some((v) => v.tags.includes(key))) {
          miss.push(label);
          continue;
        }
        let i = 1;
        while (d.groups.some((g) => g.id === `u${i}`)) i++;
        id = `u${i}`;
        const color = REC_COLORS.find((c) => !d.groups.some((g) => g.color === c)) ?? REC_COLORS[d.groups.length % REC_COLORS.length]!;
        d = { ...d, groups: [{ id, name: label.slice(0, 20), color, tags: [key] }, ...d.groups] };
      }
    } else if (id !== "oth" && !d.groups.some((g) => g.id === id)) {
      miss.push(id);
      continue;
    }
    for (const w of op.who) d = setWant(d, w, id, wantOf(d, w, id, op.do, videos));
  }
  return { doc: d, changes: changesOf(doc, d, videos), miss };
}
function wantOf(d: RecDoc, w: RecWho, id: string, act: SayDo, videos: RecVideo[]): RecWant | null {
  if ("normal" in act) return null;
  if ("x" in act) return { x: Math.min(20, act.x) };
  if ("n" in act) return { n: Math.min(act.n, maxOf(d, w, videos, id)) };
  const now = planOf(d, w, videos).rows.find((r) => r.group.id === id)?.n ?? 0;
  const next = "rel" in act ? (act.rel > 1 ? Math.max(now + 1, Math.round(now * act.rel)) : Math.floor(now * act.rel)) : now + act.add;
  return { n: Math.max(0, Math.min(next, maxOf(d, w, videos, id))) };
}
/** 有哪些數字真的變了（只列使用者講到的：設定不同的那幾色）。 */
export function changesOf(a: RecDoc, b: RecDoc, videos: RecVideo[]): SayChange[] {
  const out: SayChange[] = [];
  for (const { key: who } of REC_WHO) {
    const from = new Map(planOf(a, who, videos).rows.map((r) => [r.group.id, r.n]));
    for (const r of planOf(b, who, videos).rows) {
      if (JSON.stringify(a.set[who][r.group.id] ?? null) === JSON.stringify(b.set[who][r.group.id] ?? null)) continue;
      // 新分出來的一色：「原本幾支」用它平常的支數。
      out.push({ who, id: r.group.id, name: r.group.name, color: r.group.color, from: from.get(r.group.id) ?? r.base, to: r.n });
    }
  }
  return out;
}

/** 整理 AI 回的內容：不認得的身分、對象、動作一律丟掉。 */
export function cleanSay(v: unknown, doc: RecDoc, tags: RecTagInfo[]): SayAnswer {
  const o = (v && typeof v === "object" ? v : {}) as { reply?: unknown; ops?: unknown };
  const ok = new Set(["*", "oth", ...doc.groups.map((g) => g.id), ...tags.map((t) => sayTag(t.key))]);
  const ops: SayOp[] = [];
  for (const x of (Array.isArray(o.ops) ? o.ops : []).slice(0, 12) as { who?: unknown; target?: unknown; do?: unknown; n?: unknown }[]) {
    const who = REC_WHO.map((w) => w.key).filter((k) => (Array.isArray(x?.who) ? x.who : [x?.who]).includes(k));
    const n = Math.round(Number(x?.n));
    const act: SayDo | null =
      x?.do === "off" ? { x: 0 } : x?.do === "normal" ? { normal: true } : x?.do === "more" ? { rel: 1.5 } : x?.do === "less" ? { rel: 0.6 } : x?.do === "times" && Number(x.n) > 0 && Number(x.n) <= 20 ? { x: Number(x.n) } : x?.do === "set" && n >= 0 && n <= 100 ? { n } : null;
    if (who.length && typeof x?.target === "string" && ok.has(x.target) && act && (x.target !== "*" || "normal" in act)) ops.push({ who, target: x.target, do: act });
  }
  return { ops, reply: typeof o.reply === "string" ? o.reply.trim().slice(0, 200) : "" };
}

/**
 * 短影音推薦：三種身分各看到什麼（杜杜龍 2026-12-22，規則見 docs/rules/reels-recommend.md）。
 *
 * 一句話：把影片依標籤分成幾「色」，每種身分設定「他滑 100 支會看到幾支這一色」。
 * - 標籤四種來源：品牌 brand:編號、分類 cat:名稱、系列 series:名稱、關鍵字 kw:詞；brand:* ＝任何品牌。
 * - 一支影片符合好幾色時，算在排最前面的那一色；任何一色設成「不出現」，符合的影片就一定不出現（排除優先）。
 * - 沒設定的色＝平常（自動）：把剩下的位置照平常的比例分。三種身分都沒設定的色，就和以前完全一樣。
 * 這裡全部是純計算（前後台共用同一份，畫面上的格子和伺服器真正推的才會一致）。
 */
export type RecWho = "non" | "con" | "biz";
export const REC_WHO: { key: RecWho; label: string; short: string; note: string }[] = [
  { key: "non", label: "非安麗會員", short: "非安麗會員", note: "沒登入的訪客也用這一套" },
  { key: "con", label: "安麗會員消費者", short: "消費者", note: "" },
  { key: "biz", label: "安麗事業經營者", short: "經營者", note: "" },
];
/** 會員中心的身分代碼 → 推薦用的三種；不知道是誰（訪客、還沒查到）＝非安麗那一套（最保守，不會推到培訓、事業）。 */
export const recWhoOf = (identity: string | null | undefined): RecWho => (identity === "business" ? "biz" : identity === "consumer" ? "con" : "non");

export type RecTagKind = "brand" | "cat" | "series" | "kw";
export const REC_TAG_KINDS: { key: RecTagKind; label: string }[] = [
  { key: "brand", label: "品牌" },
  { key: "cat", label: "分類" },
  { key: "series", label: "系列" },
  { key: "kw", label: "關鍵字" },
];
export const ANY_BRAND = "brand:*";
export const tagKind = (t: string): RecTagKind => t.slice(0, t.indexOf(":")) as RecTagKind;
export const tagName = (t: string): string => t.slice(t.indexOf(":") + 1);
/** 標籤顯示的名字（品牌要查名稱；品牌已刪除＝空字串，畫面不顯示）。 */
export const tagsLabel = (key: string, brands: Map<string, string>): string => (tagKind(key) === "brand" ? (brands.get(tagName(key)) ?? "") : tagName(key));
export const isRecTag = (t: unknown): t is string => typeof t === "string" && t.length <= 90 && /^(brand|cat|series|kw):\S/.test(t);

/** 一色＝一組標籤。 */
export type RecGroup = { id: string; name: string; color: string; tags: string[] };
/** 一種身分對一色的設定：x＝平常的幾倍（0＝不出現）；n＝每 100 支固定幾支。兩個擇一；沒有這一筆＝平常。 */
export type RecWant = { x: number } | { n: number };
export type RecDoc = { groups: RecGroup[]; set: Record<RecWho, Record<string, RecWant>> };
/** 沒有對到任何一色的影片。 */
export const REC_OTHER: RecGroup = { id: "oth", name: "其他", color: "#C6CBC4", tags: [] };
export const allGroups = (d: RecDoc): RecGroup[] => [...d.groups, REC_OTHER];

/** 自訂的色輪流用這些顏色（和預設五色分得出來）。 */
export const REC_COLORS = ["#E5484D", "#F2A31B", "#0E9F6E", "#2F6BEB", "#8A5CF0", "#E0559E", "#12A5B8", "#8C5A2B", "#6E7F1E", "#5B6472"];
export const REC_STEPS: { x: number; label: string }[] = [
  { x: 0, label: "不出現" },
  { x: 0.5, label: "少一半" },
  { x: 1, label: "平常" },
  { x: 1.5, label: "多一半" },
  { x: 2, label: "兩倍" },
  { x: 3, label: "三倍" },
];
export const REC_GROUPS_MAX = 20;

/** 推薦用的一支影片：標籤＋平常每 100 支會出現幾次（小數）。 */
export type RecVideo = { id: string; tags: string[]; w: number };

export const groupHas = (g: RecGroup, tags: string[]): boolean => g.tags.some((t) => (t === ANY_BRAND ? tags.some((x) => x.startsWith("brand:")) : tags.includes(t)));
/** 這支影片算哪一色（排最前面、符合的那一色）。 */
export const groupOf = (d: RecDoc, tags: string[]): RecGroup => d.groups.find((g) => groupHas(g, tags)) ?? REC_OTHER;
const isOff = (w: RecWant | undefined): boolean => !!w && ("x" in w ? w.x <= 0 : w.n <= 0);
/** 對這種身分不出現：回傳是哪一色擋掉的（沒擋＝null）。 */
export function blockedBy(d: RecDoc, who: RecWho, tags: string[]): RecGroup | null {
  const set = d.set[who];
  for (const g of d.groups) if (isOff(set[g.id]) && groupHas(g, tags)) return g;
  return isOff(set[REC_OTHER.id]) && groupOf(d, tags) === REC_OTHER ? REC_OTHER : null;
}
/** 這種身分有沒有任何設定（沒有＝照原本的推薦，不分色）。 */
export const hasRules = (d: RecDoc, who: RecWho): boolean => Object.values(d.set[who]).some((w) => !("x" in w) || w.x !== 1);

/** 把小數分配成整數、總和剛好是 total（最大餘數法）。 */
export function roundTo(total: number, parts: number[]): number[] {
  const sum = parts.reduce((a, b) => a + b, 0);
  if (sum <= 0) return parts.map(() => 0);
  const raw = parts.map((p) => (p / sum) * total);
  const out = raw.map(Math.floor);
  const left = total - out.reduce((a, b) => a + b, 0);
  raw
    .map((r, i) => ({ i, f: r - Math.floor(r) }))
    .sort((a, b) => b.f - a.f || a.i - b.i)
    .slice(0, left)
    .forEach(({ i }) => out[i]!++);
  return out;
}

export type RecRow = { group: RecGroup; /** 每 100 支幾支（總和 100）。 */ n: number; /** 這一色照平常（其他設定不動）會是幾支。 */ base: number; /** 這一色有幾支影片。 */ videos: number; /** 這種身分自己設定過。 */ set: boolean; off: boolean };
export type RecPlan = { rows: RecRow[]; /** 對這種身分完全擋掉的影片數。 */ blocked: number };

/**
 * 一種身分的「100 支的組成」：①不出現的先拿掉；②指定幾支的（n）先拿走固定位置；③其餘照「平常的量 × 倍數」分剩下的位置。
 * 倍數是和其他色相比：「多一半」一定比沒調的多——不能只乘平常的支數，不然擋掉一大色之後，沒調的反而長得更多（杜杜龍 2026-12-22）。
 */
export function planOf(d: RecDoc, who: RecWho, videos: RecVideo[], withBase = true): RecPlan {
  const groups = allGroups(d);
  const at = new Map(groups.map((g, i) => [g.id, i]));
  const live = groups.map(() => 0);
  const count = groups.map(() => 0);
  let blocked = 0;
  for (const v of videos) {
    const i = at.get(groupOf(d, v.tags).id)!;
    count[i]!++;
    if (blockedBy(d, who, v.tags)) blocked++;
    else live[i]! += v.w;
  }
  const wants = groups.map((g) => d.set[who][g.id]);
  const share = (skip: number) => {
    const fixed = wants.map((w, i) => (i !== skip && w && "n" in w ? (live[i]! > 0 ? w.n : 0) : null));
    const left = Math.max(0, 100 - fixed.reduce<number>((a, f) => a + (f ?? 0), 0));
    const pull = wants.map((w, i) => (fixed[i] !== null ? 0 : live[i]! * (i !== skip && w && "x" in w ? w.x : 1)));
    const sum = pull.reduce((a, b) => a + b, 0);
    return roundTo(100, fixed.map((f, i) => f ?? (sum > 0 ? (left * pull[i]!) / sum : 0)));
  };
  const n = share(-1);
  const set = wants.map((w) => !!w && !("x" in w && w.x === 1));
  // 「平常」＝只把這一色改回平常；不出現的那一色改回平常時，被它擋掉的影片也會回來，所以整份重算。
  const base = groups.map((g, i) => (!withBase || !set[i] ? n[i]! : isOff(wants[i]) ? planOf(setWant(d, who, g.id, null), who, videos, false).rows[i]!.n : share(i)[i]!));
  return { rows: groups.map((g, i) => ({ group: g, n: n[i]!, base: base[i]!, videos: count[i]!, set: set[i]!, off: isOff(wants[i]) })), blocked };
}

/** 改一色的設定（want＝null 或平常＝拿掉設定）。 */
export function setWant(d: RecDoc, who: RecWho, id: string, want: RecWant | null): RecDoc {
  const mine = { ...d.set[who] };
  if (!want || ("x" in want && want.x === 1)) delete mine[id];
  else mine[id] = want;
  return { ...d, set: { ...d.set, [who]: mine } };
}
/** 這一色最多能設到幾支（別的「固定」設定已經佔走的不能再拿）。 */
export function maxOf(d: RecDoc, who: RecWho, videos: RecVideo[], id: string): number {
  return Math.max(0, 100 - planOf(d, who, videos, false).rows.reduce((a, r) => a + (r.group.id !== id && "n" in (d.set[who][r.group.id] ?? {}) ? r.n : 0), 0));
}
/** 多出來（或讓出去）的位置是誰的：和「這一色照平常」比較，回傳讓位最多的兩色名稱。 */
export function giveWay(d: RecDoc, who: RecWho, videos: RecVideo[], id: string): { dir: "from" | "to"; names: string[] } | null {
  const now = planOf(d, who, videos, false).rows;
  const was = planOf(setWant(d, who, id, null), who, videos, false).rows;
  const me = now.findIndex((r) => r.group.id === id);
  const diff = now[me]!.n - was[me]!.n;
  if (!diff) return null;
  const names = now
    .map((r, i) => ({ name: r.group.name, d: (was[i]!.n - r.n) * Math.sign(diff), i }))
    .filter((x) => x.i !== me && x.d > 0)
    .sort((a, b) => b.d - a.d)
    .slice(0, 2)
    .map((x) => x.name);
  return { dir: diff > 0 ? "from" : "to", names };
}

const G = (id: string, name: string, color: string, tags: string[]): RecGroup => ({ id, name, color, tags });
/**
 * 預設（杜杜龍 2026-12-22 指定的初步模型）：
 * 非安麗會員＝不推培訓、事業，公益與寰宇文化多一半；消費者＝培訓、事業只留兩成，品牌與寰宇文化多一半；經營者＝全部平常。
 */
export const DEFAULT_REC: RecDoc = {
  groups: [
    G("biz", "培訓・事業", "#E5484D", ["cat:培訓", "cat:事業opp", "brand:bcqhzfq6"]),
    G("char", "公益", "#F2A31B", ["brand:b6k7zky3"]),
    G("cult", "寰宇文化", "#0E9F6E", ["series:寰宇文化"]),
    G("brand", "品牌產品", "#2F6BEB", [ANY_BRAND]),
    G("found", "創辦人價值理念", "#8A5CF0", ["series:安麗創辦人價值理念", "cat:價值理念"]),
  ],
  set: {
    non: { biz: { x: 0 }, char: { x: 1.5 }, cult: { x: 1.5 } },
    con: { biz: { x: 0.2 }, brand: { x: 1.5 }, cult: { x: 1.5 } },
    biz: {},
  },
};

/** 整理前端送來的設定：格式不對的丟掉，同一種身分固定支數加起來最多 100。 */
export function cleanRec(v: unknown): RecDoc {
  const o = (v && typeof v === "object" ? v : {}) as Partial<RecDoc>;
  if (!Array.isArray(o.groups)) return DEFAULT_REC;
  const seen = new Set<string>([REC_OTHER.id]);
  const groups: RecGroup[] = [];
  for (const g of o.groups.slice(0, REC_GROUPS_MAX) as Partial<RecGroup>[]) {
    const id = typeof g?.id === "string" && /^[\w-]{1,24}$/.test(g.id) ? g.id : "";
    const name = typeof g?.name === "string" ? g.name.trim().slice(0, 20) : "";
    const tags = [...new Set((Array.isArray(g?.tags) ? g.tags : []).filter(isRecTag))].slice(0, 60);
    if (!id || seen.has(id) || !name || !tags.length) continue;
    seen.add(id);
    groups.push({ id, name, tags, color: typeof g.color === "string" && /^#[0-9a-f]{6}$/i.test(g.color) ? g.color : REC_COLORS[groups.length % REC_COLORS.length]! });
  }
  const set = Object.fromEntries(
    REC_WHO.map(({ key }) => {
      const src = ((o.set as Record<string, unknown> | undefined)?.[key] ?? {}) as Record<string, { x?: unknown; n?: unknown }>;
      let room = 100;
      const out: Record<string, RecWant> = {};
      for (const id of seen) {
        const w = src[id];
        if (!w || typeof w !== "object") continue;
        if (typeof w.n === "number" && Number.isFinite(w.n)) {
          const n = Math.min(room, Math.max(0, Math.round(w.n)));
          room -= n;
          out[id] = { n };
        } else if (typeof w.x === "number" && Number.isFinite(w.x) && w.x !== 1) out[id] = { x: Math.min(20, Math.max(0, Math.round(w.x * 100) / 100)) };
      }
      return [key, out];
    }),
  ) as RecDoc["set"];
  return { groups, set };
}

/** 兩份設定差在哪裡（修改紀錄、儲存前的一句話）：最多列三項。 */
export function recDiff(a: RecDoc, b: RecDoc, videos: RecVideo[]): string {
  const out: string[] = [];
  for (const w of REC_WHO) {
    const pa = new Map(planOf(a, w.key, videos).rows.map((r) => [r.group.id, r.n]));
    for (const r of planOf(b, w.key, videos).rows) {
      const same = JSON.stringify(a.set[w.key][r.group.id] ?? null) === JSON.stringify(b.set[w.key][r.group.id] ?? null);
      if (!same) out.push(`${w.short}：${r.group.name} ${pa.get(r.group.id) ?? 0} → ${r.n}`);
    }
  }
  const ga = new Map(a.groups.map((g) => [g.id, g]));
  for (const g of b.groups) {
    const old = ga.get(g.id);
    if (!old) out.push(`新增一色「${g.name}」`);
    else if (old.name !== g.name) out.push(`「${old.name}」改名「${g.name}」`);
    else if (JSON.stringify(old.tags) !== JSON.stringify(g.tags)) out.push(`改了「${g.name}」包含的標籤`);
  }
  for (const g of a.groups) if (!b.groups.some((x) => x.id === g.id)) out.push(`移除「${g.name}」這一色`);
  if (!out.length && JSON.stringify(a.groups.map((g) => g.id)) !== JSON.stringify(b.groups.map((g) => g.id))) out.push("調整顏色的先後順序");
  return out.length > 3 ? `${out.slice(0, 3).join("、")}…等 ${out.length} 項` : out.join("、");
}

// ───────────── 後台網址的資料格式 ─────────────
/** 影片清單的一列（後台用；t 標題、c 課程名稱、p 縮圖）。 */
export type RecVideoRow = RecVideo & { t: string; c: string; p: string | null };
export type RecTagInfo = { key: string; label: string; count: number };
export type RecLogRow = { id: number; at: string; by: string; text: string };
export type KwProgress = { total: number; /** 抓過關鍵字的。 */ done: number; /** 其中從逐字稿抓的。 */ byTr: number; /** 還沒抓的。 */ left: number };
export type RecStudio = { doc: RecDoc; videos: RecVideoRow[]; tags: RecTagInfo[]; log: RecLogRow[]; people: Record<RecWho, number>; kw: KwProgress };
export type RecTryItem = { id: string; t: string; c: string; p: string | null; group: string; why: string };
export type RecTry = { items: RecTryItem[] };

/** 關鍵字字典的一個詞。status：new 還沒看過（照樣算標籤）、on 留用、off 不要。into＝併進哪個詞。 */
export type KwWord = { w: string; n: number; status: "new" | "on" | "off"; also: string[]; near: string | null; sample: { t: string; p: string | null; quote: string } | null };
export type KwBook = { words: KwWord[]; off: string[]; progress: KwProgress };
/** 單支影片的標籤。 */
export type RecVideoTag = { key: string; label: string; src: "brand" | "cat" | "series" | "ai" | "me" };
export type RecVideoDetail = { id: string; t: string; c: string; p: string | null; courseId: string; tags: RecVideoTag[]; basis: "" | "title" | "tr"; locked: boolean; /** AI 從哪一句看到這個詞。 */ lines: { w: string; s: number | null; text: string }[] };

/** 關鍵字整理：去空白與標點，2～12 個字（英文最多 24）。不合格回空字串。 */
export function cleanKw(v: unknown): string {
  const s = typeof v === "string" ? v.normalize("NFKC").replace(/[「」『』《》〈〉【】［］()（）#＃"'“”‘’、，,。．.!！?？:：;；|｜/／\\]/g, " ").replace(/\s+/g, " ").trim() : "";
  const max = /[\u3400-\u9fff]/.test(s) ? 12 : 24;
  return s.length >= 2 && s.length <= max && !/^\d+$/.test(s) ? s : "";
}

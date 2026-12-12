import type { TeamLearningRow } from "@/api/client";

/**
 * 我的團隊組織圖的資料整理與排版（杜杜龍 2026-12-12，純計算、不碰畫面）。
 * **只照會員資料實際填寫的上手連線，沒填或對不到的人不替他決定位置**（杜杜龍 2026-12-12：「這些人不是我的下線，資料庫沒有記錄你就不要擅自決定」）：
 * - 每個人（名單裡的夥伴＋我自己）：上線＝他填的「上手白金」；沒填上手白金才用「上手鑽石」。
 * - 上手白金不是名單裡的人（只是一個名字）時，照樣畫一個圈圈；填這個上手白金的人寫的「上手鑽石」再畫在它上面。
 * - 名字對名單裡的人：本名或暱稱，夫妻寫法「甲&乙」拆開比；對到就是同一個圈圈，對不到就是只有名字的圈圈（不論是不是會員，有填就畫）。
 * - 「無、不固定、同上」不算名字；會後會小組不是上下線，不用來連線。
 * - 沒有任何上手的人各自是一棵樹，**所有的樹最上面共同的上線是「安麗公司」**（杜杜龍 2026-12-12 第二版）。我所在的那一棵排第一。
 */
type Badge = { url: string | null; art: TeamLearningRow["rankBadgeArt"] };
export type TreeNode = {
  id: string;
  row: TeamLearningRow | null;
  name: string;
  rank: string;
  children: TreeNode[];
  /** 頭像（沒有就用統一的人頭代表圖）。 */
  avatar?: string | null;
  /** 獎銜獎章圖（沒有就不畫）。 */
  badge?: Badge;
  center?: string;
  /** 全部職務（圈圈只顯示最高的一個，點頭像看全部）。 */
  roles?: string[];
  /** 我自己。 */
  me?: boolean;
  /** 最上面的「安麗公司」（所有人共同的上線；不是會員、不能點）。 */
  company?: boolean;
};
export type Placed = { node: TreeNode; /** 格子中線。 */ x: number; /** 頭像圓心（移到畫面中間時用）。 */ y: number; /** 格子上緣。 */ top: number; parent: Placed | null; hidden: number };
/** 一段連線（直角折線的一段，畫成一條直線）。 */
export type Seg = [number, number, number, number];
export const COMPANY_NAME = "安麗公司";

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, "");
const SKIP = new Set(["無", "不固定", "同上", "none", "-"]);
const parts = (s: string) => s.split(/[&＆、,，/／]+/).map(norm).filter((x) => x && !SKIP.has(x));
const clean = (s: string | undefined) => (parts(s ?? "").length ? (s ?? "").trim() : "");

/** 職務由高到低（圈圈上只顯示最高的一個；沒列到的排在後面、照中央給的順序）。 */
export const ROLE_ORDER = ["超級管理員", "總部秘書", "秘書", "會長", "審核員", "課務", "音控", "小編", "報名窗口", "收費窗口"];
export function topRole(roles: readonly string[] | undefined): string {
  const list = (roles ?? []).filter(Boolean);
  if (!list.length) return "";
  const rank = (r: string) => (ROLE_ORDER.indexOf(r) < 0 ? ROLE_ORDER.length : ROLE_ORDER.indexOf(r));
  return list.slice().sort((a, b) => rank(a) - rank(b))[0]!;
}

export type MeInfo = { id: string; name: string; rank: string; uplinePlatinum: string; uplineDiamond: string; names?: string[]; avatar?: string | null; badge?: Badge; center?: string; roles?: string[] };

export function buildTree(rows: TeamLearningRow[], me: MeInfo): TreeNode {
  const nodes = new Map<string, TreeNode>();
  const meNode: TreeNode = { id: me.id || "__me", row: null, name: me.name, rank: me.rank, children: [], me: true, avatar: me.avatar ?? null, badge: me.badge, center: me.center ?? "", roles: me.roles ?? [] };
  nodes.set(meNode.id, meNode);
  const byName = new Map<string, string>();
  for (const n of [me.name, ...(me.names ?? [])]) if (norm(n)) byName.set(norm(n), meNode.id);
  for (const r of rows) {
    if (nodes.has(r.memberId)) continue;
    nodes.set(r.memberId, { id: r.memberId, row: r, name: r.name || r.nick || "（未填姓名）", rank: r.rankLabel, children: [], avatar: r.avatarUrl ?? null, badge: r.rankBadge ? { url: r.rankBadge, art: r.rankBadgeArt ?? null } : undefined, center: r.center, roles: r.roles ?? [] });
    for (const n of [r.name, r.nick ?? ""]) if (norm(n) && !byName.has(norm(n))) byName.set(norm(n), r.memberId);
  }
  // 一個名字（可能是夫妻）→ 圈圈：對到名單裡的人就用他；否則建立「只有名字」的圈圈（同一個名字只建一個）。
  const nodeOf = (label: string): TreeNode | null => {
    const ps = parts(label);
    if (!ps.length) return null;
    const hit = ps.map((p) => byName.get(p)).find(Boolean);
    if (hit) return nodes.get(hit)!;
    const key = `name:${ps.slice().sort().join("&")}`;
    if (!nodes.has(key)) nodes.set(key, { id: key, row: null, name: label.trim(), rank: "", children: [] });
    return nodes.get(key)!;
  };
  const parentOf = new Map<string, string>();
  const link = (child: TreeNode, plat: string, diam: string) => {
    const p = nodeOf(plat);
    const d = nodeOf(diam);
    const up = p && p.id !== child.id ? p : d && d.id !== child.id ? d : null;
    if (up && !parentOf.has(child.id)) parentOf.set(child.id, up.id);
    // 上手白金只是名字（不是名單裡的人、自己沒有資料）：他的上線＝填他的人寫的上手鑽石。
    if (p && d && p.id !== d.id && !p.row && !p.me && !parentOf.has(p.id)) parentOf.set(p.id, d.id);
  };
  link(meNode, clean(me.uplinePlatinum), clean(me.uplineDiamond));
  for (const r of rows) link(nodes.get(r.memberId)!, clean(r.uplinePlatinum), clean(r.uplineDiamond));
  // 避免繞圈（甲填乙、乙填甲）：往上走會回到自己的，切斷這一段。
  for (const id of [...parentOf.keys()]) {
    let p = parentOf.get(id);
    for (let i = 0; p && i < 100; i++) {
      if (p === id) {
        parentOf.delete(id);
        break;
      }
      p = parentOf.get(p);
    }
  }
  const root: TreeNode = { id: "__amway", row: null, name: COMPANY_NAME, rank: "", children: [], company: true };
  for (const n of nodes.values()) {
    const up = parentOf.get(n.id);
    (up ? nodes.get(up)! : root).children.push(n);
  }
  const has = (n: TreeNode, id: string): boolean => n.id === id || n.children.some((c) => has(c, id));
  const sort = (n: TreeNode) => (n.children.sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name, "zh-Hant")), n.children.forEach(sort));
  sort(root);
  // 我所在的那一棵排第一。
  root.children.sort((a, b) => Number(has(b, meNode.id)) - Number(has(a, meNode.id)));
  return root;
}
/** 底下總共有幾位（不含自己）。 */
export const count = (n: TreeNode): number => n.children.reduce((s, c) => s + 1 + count(c), 0);
/** 從最上面走到某個人經過的每一位（不含他自己）。 */
export function pathTo(root: TreeNode, id: string): string[] {
  const out: string[] = [];
  const find = (n: TreeNode): boolean => (n.id === id ? true : n.children.some((k) => (find(k) ? (out.unshift(n.id), true) : false)));
  find(root);
  return out;
}

/** 一格的大小與格子裡各部分的位置（畫面照這些數字畫，連線才對得準）。 */
export const CELL_W = 100;
/** 頭像直徑。 */
export const AV = 64;
/** 頭像上緣離格子上緣（上面留空給右上角的獎章）。 */
export const AV_TOP = 12;
/** 文字區（名字、中心、職務）上緣。 */
export const TEXT_TOP = AV_TOP + AV + 4;
/** 收起／展開小按鈕上緣（文字區下面）。 */
export const FOLD_TOP = TEXT_TOP + 48;
export const FOLD_H = 20;
export const CELL_H = FOLD_TOP + FOLD_H;
const GAP_Y = 30;
/** 下線很多（都沒有再往下）時排成方陣，左邊留一條走線的空間。 */
const GUTTER = 16;
const GRID_MIN = 5;

type Item = { kind: "node"; node: TreeNode } | { kind: "grid"; nodes: TreeNode[]; cols: number };

/**
 * 排版（杜杜龍 2026-12-12 第二版）：每個人一格；下線排在他正下方。
 * - 有再往下的下線（分支）照順序排成一列；**沒有再往下的下線有 5 位以上時排成方陣**（以前全部排成一長列，整張圖太寬，看全圖時縮到看不見）。
 *   方陣幾欄由畫面決定（手機直拿就窄一點、平板橫放就寬一點），讓整張圖最放得進畫面。
 * - 連線一律直角折線：上線往下一小段 → 橫線 → 往下接到每一位；方陣走左邊的直線，每一排再橫接過去，線不會穿過任何人。
 * collapsed＝收起來的人（下線不畫，顯示收起了幾位）。
 */
export function layout(root: TreeNode, collapsed: Set<string>, /** 方陣最多幾欄（不給＝約略正方形）；畫面會試幾種、挑整張圖最放得進畫面的那一種。 */ cap?: number): { placed: Placed[]; segs: Seg[]; width: number; height: number } {
  const placed: Placed[] = [];
  const segs: Seg[] = [];
  const kidsOf = (n: TreeNode) => (collapsed.has(n.id) ? [] : n.children);
  const items = new Map<string, Item[]>();
  const size = new Map<string, { w: number; h: number }>();
  const gridSize = (n: number, cols: number) => {
    const rows = Math.ceil(n / cols);
    return { w: GUTTER + cols * CELL_W, h: rows * CELL_H + (rows - 1) * GAP_Y };
  };
  const itemSize = (it: Item) => (it.kind === "node" ? size.get(it.node.id)! : gridSize(it.nodes.length, it.cols));
  const measure = (n: TreeNode): { w: number; h: number } => {
    const kids = kidsOf(n);
    if (!kids.length) return (size.set(n.id, { w: CELL_W, h: CELL_H }), { w: CELL_W, h: CELL_H });
    kids.forEach(measure);
    const leaves = kids.filter((k) => !kidsOf(k).length);
    const list: Item[] =
      leaves.length >= GRID_MIN
        ? [...kids.filter((k) => kidsOf(k).length).map((k) => ({ kind: "node" as const, node: k })), { kind: "grid" as const, nodes: leaves, cols: Math.min(leaves.length, cap ?? Math.max(3, Math.ceil(Math.sqrt(leaves.length)))) }]
        : kids.map((k) => ({ kind: "node" as const, node: k }));
    items.set(n.id, list);
    const ss = list.map(itemSize);
    const out = { w: Math.max(CELL_W, ss.reduce((s, x) => s + x.w, 0)), h: CELL_H + GAP_Y + Math.max(...ss.map((x) => x.h)) };
    size.set(n.id, out);
    return out;
  };
  const avTop = (top: number) => top + AV_TOP;
  const place = (n: TreeNode, left: number, top: number, parent: Placed | null): Placed => {
    const s = size.get(n.id)!;
    const me: Placed = { node: n, x: left + s.w / 2, y: top + AV_TOP + AV / 2, top, parent, hidden: collapsed.has(n.id) ? count(n) : 0 };
    placed.push(me);
    const list = items.get(n.id);
    if (!list) return me;
    const rowTop = top + CELL_H + GAP_Y;
    const busY = rowTop - GAP_Y / 2;
    const total = list.reduce((sum, it) => sum + itemSize(it).w, 0);
    let x = left + (s.w - total) / 2;
    const attach: number[] = [];
    for (const it of list) {
      const w = itemSize(it).w;
      if (it.kind === "node") {
        const k = place(it.node, x, rowTop, me);
        attach.push(k.x);
        segs.push([k.x, busY, k.x, avTop(rowTop)]);
      } else {
        const trunk = x + GUTTER / 2;
        attach.push(trunk);
        const rows = Math.ceil(it.nodes.length / it.cols);
        segs.push([trunk, busY, trunk, busY + (rows - 1) * (CELL_H + GAP_Y)]);
        for (let r = 0; r < rows; r++) {
          const rt = rowTop + r * (CELL_H + GAP_Y);
          const by = rt - GAP_Y / 2;
          const row = it.nodes.slice(r * it.cols, (r + 1) * it.cols);
          let last = trunk;
          row.forEach((k, i) => {
            const p = place(k, x + GUTTER + i * CELL_W, rt, me);
            segs.push([p.x, by, p.x, avTop(rt)]);
            last = p.x;
          });
          segs.push([trunk, by, last, by]);
        }
      }
      x += w;
    }
    // 上線往下的一小段＋橫線（連到每一位的直線起點）。
    segs.push([me.x, top + CELL_H, me.x, busY]);
    const lo = Math.min(me.x, ...attach);
    const hi = Math.max(me.x, ...attach);
    if (hi > lo) segs.push([lo, busY, hi, busY]);
    return me;
  };
  const total = measure(root);
  place(root, 0, 0, null);
  return { placed, segs, width: total.w, height: total.h };
}

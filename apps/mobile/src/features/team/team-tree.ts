import type { TeamLearningRow } from "@/api/client";

/**
 * 我的團隊組織圖的資料整理與排版（杜杜龍 2026-12-12，純計算、不碰畫面）。
 * **只照會員資料實際填寫的上手連線，沒填或對不到的人不替他決定位置**（杜杜龍 2026-12-12：「這些人不是我的下線，資料庫沒有記錄你就不要擅自決定」）：
 * - 每個人（名單裡的夥伴＋我自己）：上線＝他填的「上手白金」；沒填上手白金才用「上手鑽石」。
 * - 上手白金不是名單裡的人（只是一個名字）時，照樣畫一個圈圈；填這個上手白金的人寫的「上手鑽石」再畫在它上面。
 * - 名字對名單裡的人：本名或暱稱，夫妻寫法「甲&乙」拆開比；對到就是同一個圈圈，對不到就是只有名字的圈圈（不論是不是會員，有填就畫）。
 * - 「無、不固定、同上」不算名字；會後會小組不是上下線，不用來連線。
 * - 沒有任何上手的人各自是一棵獨立的樹（排在旁邊，不連到我）。我所在的那一棵排第一。
 */
export type TreeNode = { id: string; row: TeamLearningRow | null; name: string; rank: string; children: TreeNode[]; /** 我自己。 */ me?: boolean; /** 看不見的總根（把好幾棵樹排在一起用，不畫圈圈、不畫線）。 */ virtual?: boolean };
export type Placed = { node: TreeNode; x: number; y: number; parent: Placed | null; hidden: number };

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, "");
const SKIP = new Set(["無", "不固定", "同上", "none", "-"]);
const parts = (s: string) => s.split(/[&＆、,，/／]+/).map(norm).filter((x) => x && !SKIP.has(x));
const clean = (s: string | undefined) => (parts(s ?? "").length ? (s ?? "").trim() : "");

export function buildTree(rows: TeamLearningRow[], me: { id: string; name: string; rank: string; uplinePlatinum: string; uplineDiamond: string; names?: string[] }): TreeNode {
  const nodes = new Map<string, TreeNode>();
  const meNode: TreeNode = { id: me.id || "__me", row: null, name: me.name, rank: me.rank, children: [], me: true };
  nodes.set(meNode.id, meNode);
  const byName = new Map<string, string>();
  for (const n of [me.name, ...(me.names ?? [])]) if (norm(n)) byName.set(norm(n), meNode.id);
  for (const r of rows) {
    if (nodes.has(r.memberId)) continue;
    nodes.set(r.memberId, { id: r.memberId, row: r, name: r.name || r.nick || "（未填姓名）", rank: r.rankLabel, children: [] });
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
  const forest: TreeNode = { id: "__forest", row: null, name: "", rank: "", children: [], virtual: true };
  for (const n of nodes.values()) {
    const up = parentOf.get(n.id);
    (up ? nodes.get(up)! : forest).children.push(n);
  }
  const has = (n: TreeNode, id: string): boolean => n.id === id || n.children.some((c) => has(c, id));
  const sort = (n: TreeNode) => (n.children.sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name, "zh-Hant")), n.children.forEach(sort));
  sort(forest);
  // 我所在的那一棵排第一。
  forest.children.sort((a, b) => Number(has(b, meNode.id)) - Number(has(a, meNode.id)));
  return forest;
}
/** 底下總共有幾位（不含自己）。 */
export const count = (n: TreeNode): number => n.children.reduce((s, c) => s + 1 + count(c), 0);

export const CELL_W = 92;
export const CELL_H = 104;
const GAP_Y = 26;

/**
 * 排版：每個圈圈佔一格；有下線的人，下線排在他正下方的同一列（圖可以拖曳、縮小，不換列）。
 * collapsed＝收起來的人（下線不畫，圈圈上顯示收起了幾位）。
 */
export function layout(root: TreeNode, collapsed: Set<string>): { placed: Placed[]; width: number; height: number } {
  const placed: Placed[] = [];
  const size = new Map<string, { w: number; h: number; rows: TreeNode[][] }>();
  const cellH = (n: TreeNode) => (n.virtual ? -GAP_Y : CELL_H); // 看不見的總根不佔高度
  const measure = (n: TreeNode): { w: number; h: number } => {
    const kids = collapsed.has(n.id) ? [] : n.children;
    if (!kids.length) return (size.set(n.id, { w: CELL_W, h: CELL_H, rows: [] }), { w: CELL_W, h: CELL_H });
    const sizes = kids.map(measure);
    // 同一個人的下線全部排在同一列（實測過「放不下就換列」：線會穿過別的圈圈、看不出誰是誰的下線；圖可以拖曳與縮小，所以不換列）。
    const max = Infinity;
    const rows: TreeNode[][] = [];
    let cur: TreeNode[] = [];
    let w = 0;
    kids.forEach((k, i) => {
      if (cur.length && w + sizes[i]!.w > max) (rows.push(cur), (cur = []), (w = 0));
      cur.push(k);
      w += sizes[i]!.w;
    });
    if (cur.length) rows.push(cur);
    const rowW = (r: TreeNode[]) => r.reduce((s, k) => s + size.get(k.id)!.w, 0);
    const rowH = (r: TreeNode[]) => Math.max(...r.map((k) => size.get(k.id)!.h));
    const out = { w: Math.max(CELL_W, ...rows.map(rowW)), h: cellH(n) + GAP_Y + rows.reduce((s, r) => s + rowH(r), 0) + GAP_Y * (rows.length - 1) };
    size.set(n.id, { ...out, rows });
    return out;
  };
  const place = (n: TreeNode, left: number, top: number, parent: Placed | null) => {
    const s = size.get(n.id)!;
    const me: Placed = { node: n, x: left + s.w / 2, y: top + CELL_H / 2, parent, hidden: collapsed.has(n.id) ? count(n) : 0 };
    if (!n.virtual) placed.push(me);
    let y = top + cellH(n) + GAP_Y;
    for (const r of s.rows) {
      const w = r.reduce((sum, k) => sum + size.get(k.id)!.w, 0);
      let x = left + (s.w - w) / 2;
      for (const k of r) {
        place(k, x, y, n.virtual ? null : me);
        x += size.get(k.id)!.w;
      }
      y += Math.max(...r.map((k) => size.get(k.id)!.h)) + GAP_Y;
    }
  };
  const total = measure(root);
  place(root, 0, 0, null);
  return { placed, width: total.w, height: total.h };
}

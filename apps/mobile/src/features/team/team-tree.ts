import type { TeamLearningRow } from "@/api/client";

/**
 * 我的團隊組織圖的資料整理與排版（杜杜龍 2026-12-12，純計算、不碰畫面）。
 * 上下線關係用名單裡每位夥伴的「上手白金 → 上手鑽石 → 會後會小組白金領導人」欄位，對到名單裡的人（本名或暱稱；夫妻寫法「甲&乙」拆開比）；
 * 對不到的直接掛在「我」底下。這只是畫圖用的排列，誰看得到誰仍由會員中心決定。
 */
export type TreeNode = { id: string; row: TeamLearningRow | null; name: string; rank: string; children: TreeNode[] };
export type Placed = { node: TreeNode; x: number; y: number; parent: Placed | null; hidden: number };

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, "");
const parts = (s: string) => s.split(/[&＆、,，/／]+/).map(norm).filter((x) => x && x !== "無" && x !== "不固定");

export function buildTree(rows: TeamLearningRow[], me: { name: string; rank: string }): TreeNode {
  const root: TreeNode = { id: "__me", row: null, name: me.name, rank: me.rank, children: [] };
  const nodes = new Map<string, TreeNode>(rows.map((r) => [r.memberId, { id: r.memberId, row: r, name: r.name || r.nick || "（未填姓名）", rank: r.rankLabel, children: [] }]));
  const byName = new Map<string, string>();
  for (const r of rows) for (const n of [r.name, r.nick ?? ""]) if (norm(n) && !byName.has(norm(n))) byName.set(norm(n), r.memberId);
  const parentOf = new Map<string, string>();
  for (const r of rows) {
    for (const field of [r.uplinePlatinum, r.uplineDiamond ?? "", r.afterMeetingGroup ?? ""]) {
      const hit = parts(field).map((n) => byName.get(n)).find((id) => id && id !== r.memberId);
      if (hit) {
        parentOf.set(r.memberId, hit);
        break;
      }
    }
  }
  // 避免繞圈（甲的上手填乙、乙的上手填甲）：往上走會回到自己的，改掛在「我」底下。
  for (const r of rows) {
    let p = parentOf.get(r.memberId);
    for (let i = 0; p && i < 50; i++) {
      if (p === r.memberId) {
        parentOf.delete(r.memberId);
        break;
      }
      p = parentOf.get(p);
    }
  }
  for (const r of rows) (nodes.get(parentOf.get(r.memberId) ?? "")?.children ?? root.children).push(nodes.get(r.memberId)!);
  const sort = (n: TreeNode) => (n.children.sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name, "zh-Hant")), n.children.forEach(sort));
  sort(root);
  return root;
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
    const out = { w: Math.max(CELL_W, ...rows.map(rowW)), h: CELL_H + GAP_Y + rows.reduce((s, r) => s + rowH(r), 0) + GAP_Y * (rows.length - 1) };
    size.set(n.id, { ...out, rows });
    return out;
  };
  const place = (n: TreeNode, left: number, top: number, parent: Placed | null) => {
    const s = size.get(n.id)!;
    const me: Placed = { node: n, x: left + s.w / 2, y: top + CELL_H / 2, parent, hidden: collapsed.has(n.id) ? count(n) : 0 };
    placed.push(me);
    let y = top + CELL_H + GAP_Y;
    for (const r of s.rows) {
      const w = r.reduce((sum, k) => sum + size.get(k.id)!.w, 0);
      let x = left + (s.w - w) / 2;
      for (const k of r) {
        place(k, x, y, me);
        x += size.get(k.id)!.w;
      }
      y += Math.max(...r.map((k) => size.get(k.id)!.h)) + GAP_Y;
    }
  };
  const total = measure(root);
  place(root, 0, 0, null);
  return { placed, width: total.w, height: total.h };
}

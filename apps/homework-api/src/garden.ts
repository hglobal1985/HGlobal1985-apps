/** 後花園的排名結算（不依賴框架的純函式）：依總分排出位置；每天只結算一次，同一天內位置不亂跳。 */
export type Scored = { id: string; total: number; joinedAt: string };

/** 總分高的在前；同分先加入的在前；再同就比編號（結果固定，不會每次不一樣）。 */
export function orderByScore(list: Scored[]): string[] {
  return [...list]
    .sort((a, b) => b.total - a.total || (a.joinedAt < b.joinedAt ? -1 : a.joinedAt > b.joinedAt ? 1 : 0) || (a.id < b.id ? -1 : 1))
    .map((x) => x.id);
}

/**
 * 今天的位置：有今天的結算紀錄就照它；當天才加入、紀錄裡沒有的人，接在最後面（依加入先後）。
 * snapshot＝今天已存的位置（memberId → pos），沒有就傳 null（呼叫的人要存起來）。
 */
export function positionsFor(list: Scored[], snapshot: Map<string, number> | null): { pos: Map<string, number>; fresh: boolean } {
  if (!snapshot || !snapshot.size) {
    const order = orderByScore(list);
    return { pos: new Map(order.map((id, i) => [id, i + 1])), fresh: true };
  }
  const pos = new Map<string, number>();
  const known = list.filter((x) => snapshot.has(x.id)).sort((a, b) => snapshot.get(a.id)! - snapshot.get(b.id)!);
  known.forEach((x, i) => pos.set(x.id, i + 1)); // 有人退出時補上空位，位置保持連號
  const extra = list.filter((x) => !snapshot.has(x.id)).sort((a, b) => (a.joinedAt < b.joinedAt ? -1 : a.joinedAt > b.joinedAt ? 1 : a.id < b.id ? -1 : 1));
  extra.forEach((x, i) => pos.set(x.id, known.length + i + 1));
  return { pos, fresh: false };
}

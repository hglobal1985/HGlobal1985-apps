/**
 * 上下線關係查詢（中央串接指令 2026-12-12.2，三、24、檢查清單第 77 項；杜杜龍 2026-12-12 決定 Line儲存櫃自動開放給自己團隊的上線＋下線）。
 * 用看的人本人的 Token 問中央「這些會員相對於我是不是上線／下線」；行動大學不自己比對名字或獎銜。
 * 結果只放記憶體最多 10 分鐘，不保存、不寫日誌；非 200 不放行（會員中心沒有回答時另外呼叫 onUnknown，不可以說成「沒有權限」）。
 */
import { assistCall } from "./central-assist.ts";
import { isUnknown } from "./central-base.ts";

const TTL = 600_000;
const memo = new Map<string, Map<string, { at: number; rel: boolean }>>();
/** 測試用：清掉記憶體裡的關係。 */
export const clearTeamRelated = () => memo.clear();

/** 回傳「和看的人是上下線」的會員 id（upline／downline／both 都算）。 */
export async function teamRelated(viewer: { sub: string; token: string }, ids: string[], onUnknown?: () => void): Promise<Set<string>> {
  const out = new Set<string>();
  const mine = memo.get(viewer.sub) ?? new Map<string, { at: number; rel: boolean }>();
  memo.set(viewer.sub, mine);
  if (memo.size > 500) memo.delete(memo.keys().next().value as string);
  const now = Date.now();
  const ask: string[] = [];
  for (const id of new Set(ids)) {
    if (id === viewer.sub) continue;
    const hit = mine.get(id);
    if (hit && now - hit.at < TTL) hit.rel && out.add(id);
    else ask.push(id);
  }
  for (let i = 0; i < ask.length; i += 100) {
    const chunk = ask.slice(i, i + 100);
    const r = await assistCall(viewer.token, "team/related", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ member_ids: chunk }) }).catch(() => null);
    if (!r || isUnknown(r.status)) onUnknown?.(); // 會員中心沒有回答：還不知道，不是「沒有關係」
    if (!r || r.status !== 200 || !Array.isArray(r.body?.related)) continue; // 非 200：先當作沒有關係，也不記（下次再問）
    const rel = new Map((r.body!.related as { member_id?: unknown; relation?: unknown }[]).map((x) => [String(x.member_id ?? ""), x.relation === "upline" || x.relation === "downline" || x.relation === "both"]));
    for (const id of chunk) {
      const yes = rel.get(id) === true;
      mine.set(id, { at: now, rel: yes });
      if (yes) out.add(id);
    }
    if (mine.size > 3000) mine.clear();
  }
  return out;
}

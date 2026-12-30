/**
 * 「不能看」都要說怎麼辦（杜杜龍 2026-12-29）：原因當標題，下面 1、2、3 寫怎麼做；有地方可以處理的多一顆按鈕。
 * 怎麼辦的字在 @shared/watch/mask.ts 的 solveShut。身分、獎銜、中心以外的原因（要報名、還沒上架…）回 false，由那一頁自己說。
 */
import { solveShut } from "@shared/watch/mask.ts";
import type { GateWhy } from "@shared/gate.ts";
import type { WatchKind } from "@shared/member.ts";
import { go } from "@kit/layers";
import { sessionStore } from "@kit/session";
import { choiceSheet } from "@kit/ui";

/** kinds＝這份內容開給哪幾種身分；不知道就不給。 */
export function explainShut(gate: { why: GateWhy | null; text: string }, kinds?: readonly WatchKind[]): boolean {
  const solve = solveShut(sessionStore.get().viewer, gate.why, kinds);
  if (!solve) return false;
  const { steps, say, key } = solve;
  void choiceSheet({ title: gate.text, message: [...steps.map((x, i) => `${i + 1}. ${x}`), say].filter(Boolean).join("\n"), cancel: "知道了", options: key ? [{ key: "go", label: key.label, tone: "primary" }] : [] }).then((pick) => pick === "go" && key && go(key.href));
  return true;
}

/**
 * 連點扭蛋送問 AI 的次數（杜杜龍 2027-01-01）：畫面只負責數，送不送、送幾次由伺服器決定（apps/learn 的 domains/ask/taps.ts）。
 * 連到第二下先去報到，之後每滿一次去領；一次一個照順序送，網路慢也不會亂掉。
 */
import { useMemo, useRef } from "react";
import { api, refresh } from "@kit/data";
import { flashText } from "@kit/ui";
import { ASK_RULES } from "@shared/ask-rules.ts";
import type { AskBoard, TapGift } from "@shared/asks.ts";

const PLAIN = { per: ASK_RULES.tapPer, gap: ASK_RULES.tapGap, boom: ASK_RULES.tapBoom, give: ASK_RULES.tapGive, rest: 0 };
/** 「×幾」下面那一行：快到了才寫，剩幾下送幾次。 */
export const comboTip = (n: number, { per, give, rest }: { per: number; give: number; rest: number }): string => {
  const left = per - (n % per);
  return rest > 0 && n % per && left * 2 <= per ? `再 ${left} 下，送 ${give} 次` : "";
};
export function useCombo(path: string, given: AskBoard["taps"]) {
  const { per, gap, boom, give, rest } = given ?? PLAIN;
  const run = useRef<{ id: string; rest: number; line: Promise<void> }>({ id: "", rest, line: Promise.resolve() });
  return useMemo(() => {
    const send = (body: () => object, done: (x: TapGift) => void) => {
      const r = run.current;
      // 斷線、或伺服器說不算：這一輪不送就好，不用打斷他玩。
      r.line = r.line.then(() => api<TapGift>("POST", "/ask/taps", body())).then(done, () => void (r.id = ""));
    };
    run.current.rest = rest;
    return {
      how: { chain: gap * 1000, boom, tip: (n: number) => comboTip(n, { per, give, rest: run.current.rest }) },
      boom: (n: number) => n > 0 && n % boom === 0,
      /** 連到第幾下了。 */
      count: (n: number) => {
        const r = run.current;
        if (r.rest <= 0) return;
        if (n === 2) send(() => ({ start: true }), (x) => void ((r.id = x.run), (r.rest = x.rest)));
        if (n < per || n % per) return;
        send(() => ({ run: r.id, step: n / per }), (x) => {
          r.rest = x.rest;
          if (!x.got) return;
          flashText(`連點 ${n} 下，送你 ${x.got} 次問 AI${x.rest ? "" : "；今天送的都拿到了，明天再來"}`);
          void refresh(path);
        });
      },
    };
  }, [path, per, gap, boom, give, rest]);
}

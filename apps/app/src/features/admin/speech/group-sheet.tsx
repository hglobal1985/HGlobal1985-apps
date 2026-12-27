/** 一整組要怎麼做：排進去、先做、停下來、付費馬上轉。 */
import { BottomSheet, SheetRow, useSheetDismiss } from "@kit/ui";
import type { SpeechGroup } from "@shared/speech.ts";
import { hours, PAY, start, stop, type What } from "./part.ts";

type P = { g: SpeechGroup; by: string; /** 現在不能付費的原因。 */ noPay?: string; onPay: (w: What) => void; onEach: () => void };
export default function GroupSheet({ onClose, ...p }: P & { onClose: () => void }) {
  return (
    <BottomSheet title={p.g.title} subtitle={`做好 ${p.g.done} 支，一共 ${p.g.n} 支、${hours(p.g.minutes)}`} onClose={onClose}>
      <Body {...p} />
    </BottomSheet>
  );
}
function Body({ g, by, noPay, onPay, onEach }: P) {
  const close = useSheetDismiss();
  const what: What = { by, id: g.id };
  const left = g.n - g.done;
  const why = left ? undefined : "都已經轉好了";
  const does = (run: () => unknown) => () => (void run(), close());
  return (
    <>
      <SheetRow icon="play" title="還沒做的排進去" subtitle={left ? `${left} 支，照免費額度慢慢轉` : undefined} why={why} onPress={does(() => start(what))} />
      <SheetRow icon="ph-arrow-up-bold" title="全部優先轉" subtitle="排到最前面" why={why} onPress={does(() => start(what, { first: true }))} />
      <SheetRow icon="pause" title="先停下來" subtitle="轉好的部分會留著" why={g.busy ? undefined : "現在沒有在排隊的"} onPress={does(() => stop(what))} />
      <SheetRow icon="cash-outline" title={PAY.title} subtitle={PAY.sub} why={why ?? noPay} onPress={() => close(() => onPay(what))} />
      <SheetRow icon="list" title="看這一組的每一支" chevron onPress={does(onEach)} />
    </>
  );
}

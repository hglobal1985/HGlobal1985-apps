/** 退回：選一個原因就送出。他會收到通知，看得到這句話，才知道要改什麼。 */
import { useState } from "react";
import { BottomSheet, Button, Field, SheetRow, SheetScroll, useSheetDismiss } from "@kit/ui";
import { WHY } from "./asks.ts";

type Props = { who: string; onBack: (why: string) => void };
export function WhySheet({ who, onBack, onClose }: Props & { onClose: () => void }) {
  return (
    <BottomSheet title={`退回${who}`} subtitle="他會收到通知，看得到原因" onClose={onClose}>
      <Body onBack={onBack} />
    </BottomSheet>
  );
}
function Body({ onBack }: Pick<Props, "onBack">) {
  const close = useSheetDismiss();
  const [text, setText] = useState("");
  const send = (why: string) => close(() => onBack(why));
  return (
    <SheetScroll>
      {WHY.map((w) => (
        <SheetRow key={w} title={w} onPress={() => send(w)} />
      ))}
      <SheetRow title="不寫原因" onPress={() => send("")} />
      <Field label="自己寫" value={text} onChange={setText} max={60} placeholder="例如：中心請選示範一中心" />
      <Button fullWidth variant="danger" label="退回" why={text.trim() ? undefined : "先寫原因，或選上面的一句"} onPress={() => send(text.trim())} />
    </SheetScroll>
  );
}

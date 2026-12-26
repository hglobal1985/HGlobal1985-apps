/** 需付費：先看這幾支最多多少錢，按同意才會花。用多少算多少，用到這個金額就停。 */
import { useEffect, useState } from "react";
import { api, errorText } from "@kit/data";
import { BottomSheet, Button, Card, flashText, SkeletonRows, Text, useSheetDismiss } from "@kit/ui";
import { moneyText } from "@shared/ai-models.ts";
import type { SpeechBoard, SpeechQuote } from "@shared/speech.ts";
import { again, BASE, hours, type What } from "./part.ts";

export default function PaySheet({ onClose, ...p }: { what: What; b?: SpeechBoard; onClose: () => void }) {
  return (
    <BottomSheet title="需付費" subtitle="每天的免費額度不夠用、又趕時間的時候" onClose={onClose}>
      <Body {...p} />
    </BottomSheet>
  );
}
function Body({ what, b }: { what: What; b?: SpeechBoard }) {
  const close = useSheetDismiss();
  const [q, setQ] = useState<SpeechQuote | null>(null);
  const [bad, setBad] = useState("");
  const [busy, setBusy] = useState(false);
  const [ask] = useState(what);
  useEffect(() => {
    let on = true;
    api<SpeechQuote>("POST", `${BASE}/quote`, ask).then((x) => on && setQ(x), (e) => on && setBad(errorText(e)));
    return () => void (on = false);
  }, [ask]);
  const yes = async () => {
    setBusy(true);
    try {
      await api("POST", `${BASE}/approve`, { id: q!.id, usd: q!.usd });
      flashText("開始轉了");
      close();
    } catch (e) {
      setBad(errorText(e));
      setQ(null);
    }
    setBusy(false);
    void again();
  };
  if (bad)
    return (
      <>
        <Text>{bad}</Text>
        <Button fullWidth variant="secondary" label="知道了" onPress={() => close()} />
      </>
    );
  if (!q) return <SkeletonRows count={2} />;
  return (
    <>
      <Card gap={6}>
        <Text variant="title">{`最多 ${moneyText(q.usd)}`}</Text>
        <Text>{`${q.files} 支、約 ${hours(q.minutes)}${q.skip ? `；另外 ${q.skip} 支已經轉好，不用付` : ""}`}</Text>
        {b ? <Text variant="callout" tone="muted">{`這個月已經付費 US$${b.paid.usd.toFixed(2)}，每月上限 US$${b.paid.cap}`}</Text> : null}
      </Card>
      <Text variant="callout" tone="muted">
        會先用免費額度，不夠的才付費。用多少算多少，用到這個金額或過了 24 小時就停，中途也可以按停。
      </Text>
      <Button fullWidth loading={busy} label={`同意，最多付 US$${q.usd.toFixed(2)}`} onPress={() => void yes()} />
      <Button fullWidth variant="cancel" label="不要，慢慢轉就好" onPress={() => close()} />
    </>
  );
}

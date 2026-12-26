/** 試試看：貼一段逐字稿，看詞庫會改成什麼樣子。不會存任何東西。 */
import { useState } from "react";
import { api, errorText } from "@kit/data";
import { BottomSheet, Button, Card, Field, flashText, Text } from "@kit/ui";

export default function TrySheet({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<{ after: string; hits: number } | null>(null);
  const go = async () => {
    setBusy(true);
    try {
      setR(await api("POST", "/admin/glossary/try", { text }));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  return (
    <BottomSheet title="試試看" subtitle="貼一段字，看會被改成什麼" tall onClose={onClose}>
      <Field value={text} onChange={(x) => (setText(x), setR(null))} multiline rows={5} max={3000} autoFocus placeholder="今天要介紹牛催來的蛋白素" />
      <Button fullWidth loading={busy} disabled={!text.trim()} label="看看結果" onPress={() => void go()} />
      {r ? (
        <Card gap={6}>
          <Text variant="callout" bold tone={r.hits ? "success" : "muted"}>
            {r.hits ? `換了 ${r.hits} 個地方` : "這一段沒有要換的字"}
          </Text>
          <Text>{r.after}</Text>
        </Card>
      ) : null}
    </BottomSheet>
  );
}

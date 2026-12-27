/** 試找一次：用現在畫面上的門檻（還沒發布也算）找，看會跑出什麼、差幾分。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Field, FormBlock, Pill, Text } from "@kit/ui";
import { FOUND, NEAR_KINDS, type SearchSetting, type SearchTry } from "@shared/walk/search.ts";

export function TryBox({ set }: { set: SearchSetting }) {
  const { sp } = useTheme();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [got, setGot] = useState<{ v: SearchTry; with: string } | { error: string } | null>(null);
  const now = JSON.stringify(set);
  const go = async () => {
    if (!q.trim()) return;
    setBusy(true);
    setGot(await api<SearchTry>("POST", "/admin/search/try", { q, set }).then((v) => ({ v, with: now }), (e) => ({ error: errorText(e) })));
    setBusy(false);
  };
  return (
    <FormBlock title="試找一次" hint="用下面的門檻找，還沒發布也算。調一個數字，再按一次比比看。">
      <Field kind="search" value={q} onChange={setQ} placeholder="例：晚安面膜" max={60} onEnter={() => void go()} />
      <Button fullWidth label={got && "v" in got && got.v.q === q.trim() && got.with !== now ? "門檻改了，再試一次" : "試試看"} loading={busy} disabled={!q.trim()} onPress={() => void go()} />
      {got && "error" in got ? <Text tone="danger">{got.error}</Text> : null}
      {got && "v" in got ? (
        <View style={{ gap: sp(14) }}>
          <Part title={got.v.how === "exact" ? `照字面找到 ${got.v.total} 筆` : got.v.how === "near" ? `沒有完全符合的，相近的 ${got.v.total} 筆` : "照字面找不到"} note={got.v.total > got.v.hits.length ? `前 ${got.v.hits.length} 筆` : ""}>
            {got.v.hits.map((x, i) => (
              <Line key={i} kind={FOUND[x.kind]} title={x.title} />
            ))}
          </Part>
          <Part title="照意思最像的" note={got.v.note || `${set.semanticMin} 分以上才會列出來`}>
            {got.v.near.map((x, i) => (
              <Line key={i} kind={NEAR_KINDS[x.kind]} title={x.title} score={x.score} pass={x.pass} />
            ))}
          </Part>
        </View>
      ) : null}
    </FormBlock>
  );
}
function Part({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(6) }}>
      <Text variant="callout" bold>
        {title}
      </Text>
      {note ? (
        <Text variant="caption" tone="muted">
          {note}
        </Text>
      ) : null}
      {children}
    </View>
  );
}
function Line({ kind, title, score, pass = true }: { kind: string; title: string; score?: number; pass?: boolean }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), opacity: pass ? 1 : 0.55 }}>
      <Pill label={kind} tone={pass ? "success" : "muted"} />
      <Text variant="callout" lines={2} style={{ flex: 1 }}>
        {title}
      </Text>
      {score === undefined ? null : (
        <Text variant="callout" bold tone={pass ? "success" : "muted"}>
          {score.toFixed(2)}
        </Text>
      )}
    </View>
  );
}

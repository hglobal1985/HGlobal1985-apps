/** 一個分類（系列、場地）：改名、和別的合在一起、全站拿掉、哪些課在用。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, Field, fromPic, Img, ListRow, Section, SkeletonRows, Text, useSheetDismiss } from "@kit/ui";
import { TERM_MAX, type TermCourse } from "@shared/terms.ts";
import { norm } from "@shared/text.ts";
import { type Item, saveName, TABS, TERMS } from "./part.ts";

const SHOW = 12;
export default function TermSheet({ x, others, onClose }: { x: Item; others: Item[]; onClose: () => void }) {
  const label = TABS.find((t) => t.key === x.tab)!.label;
  return (
    <BottomSheet tall title={x.name} subtitle={`${label}・${x.n ? `${x.n} 門課在用` : "沒有課在用"}`} onClose={onClose}>
      {x.fixed ? <Text tone="muted">還沒歸類的課都放在這裡，不能改名、也不能刪除。</Text> : <Rename x={x} others={others} label={label} />}
      <Used x={x} />
      {x.fixed ? null : <Remove x={x} label={label} />}
    </BottomSheet>
  );
}
function Rename({ x, others, label }: { x: Item; others: Item[]; label: string }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [to, setTo] = useState(x.name);
  const [busy, setBusy] = useState(false);
  const name = to.replace(/\s+/g, " ").trim();
  const same = others.find((o) => o.key !== x.key && norm(o.name) === norm(name));
  // 系列有自己的封面、網址，兩個系列不能只靠改名就合在一起。
  const no = x.tab === "series" && !!same;
  const run = async () => {
    setBusy(true);
    if (await saveName(x, same && !no ? same.name : name)) close();
    else setBusy(false);
  };
  return (
    <Card gap={sp(10)}>
      <Field label={`${label}的名字`} value={to} onChange={setTo} max={x.tab === "series" ? 60 : TERM_MAX[x.tab]} error={no ? "已經有這個系列了；要合在一起，請到課程裡改「系列」" : undefined} hint={same && !no ? `已經有「${same.name}」（${same.n} 門課），會合在一起` : undefined} />
      <Button fullWidth label={same && !no ? `和「${same.name}」合在一起` : `全站一起改名`} disabled={!name || name === x.name || no} loading={busy} onPress={() => void run()} />
      <Text variant="caption" tone="muted">
        {x.tab === "series" ? "改的是前台看到的名稱，舊的網址照樣能用。" : "每一門課上的都會跟著換；改錯了可以馬上復原。"}
      </Text>
    </Card>
  );
}
function Used({ x }: { x: Item }) {
  const { sz } = useTheme();
  const close = useSheetDismiss();
  const [all, setAll] = useState(false);
  const { data } = useApi<{ items: TermCourse[] }>(x.n ? withQuery(`${TERMS}/courses`, { kind: x.tab, name: x.key }) : null);
  if (!x.n) return null;
  const items = data?.items ?? [];
  const list = all ? items : items.slice(0, SHOW);
  return (
    <Section title="哪些課在用" look="plain">
      {data ? (
        <Card gap={0}>
          {list.map((k, i) => (
            <ListRow
              key={k.id} line={i < list.length - 1} title={k.title} titleLines={2} subtitle={k.sub} onPress={() => close(() => go(k.path))}
              leading={
                <View style={{ width: sz(80) }}>
                  <Img {...fromPic(k.pic)} w={80} ratio={16 / 9} radius={8} />
                </View>
              }
            />
          ))}
          {list.length < items.length ? <Button variant="ghost" fullWidth label={`看全部 ${items.length} 門`} onPress={() => setAll(true)} /> : null}
        </Card>
      ) : (
        <SkeletonRows count={4} />
      )}
    </Section>
  );
}
function Remove({ x, label }: { x: Item; label: string }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    if (await saveName(x, "")) close();
    else setBusy(false);
  };
  return (
    <View style={{ gap: sp(6) }}>
      <Button fullWidth variant="danger" label={`全站拿掉這個${label}`} loading={busy} onPress={() => void run()} />
      <Text variant="caption" tone="muted" style={{ textAlign: "center" }}>
        {x.tab === "series" ? `${x.n ? `底下 ${x.n} 門課會移到「未分類」，` : ""}課程本身都還在` : `${x.n} 門課會少掉「${x.name}」，課程本身都還在`}
      </Text>
    </View>
  );
}

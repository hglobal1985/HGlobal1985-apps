/** 一類資料：和現在差多少、差在哪裡、放回去。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, Check, confirmDanger, ErrorLine, flashText, Fold, Icon, ProgressBar, Text, useSheetDismiss } from "@kit/ui";
import type { BackupPart, RestoreMode } from "@shared/backup.ts";
import { BACKUPS, num } from "./part.ts";
import { type DiffSum, useDiff } from "./use-diff.ts";

export default function PartSheet({ path, name, p, onClose }: { path: string; /** 哪一天的備份。 */ name: string; p: BackupPart; onClose: () => void }) {
  const can = p.tables.filter((t) => !t.no);
  const [only, setOnly] = useState<string[]>([]);
  const { sum, ready } = useDiff(path, p.key, only.join(","));
  return (
    <BottomSheet tall title={p.label} subtitle={`${name}・${num(p.rows)} 筆`} onClose={onClose}>
      {can.length ? <Result sum={sum} ready={ready} what={(t) => p.tables.find((x) => x.t === t)?.what ?? t} /> : null}
      {can.length && ready && sum.missing + sum.changed ? <Back path={path} name={name} part={p} only={only} sum={sum} /> : null}
      {p.tables.length > 1 || !can.length ? (
        <Fold title="只看其中幾種" sub={only.length ? `選了 ${only.length} 種` : "沒有選＝全部"} defaultOpen={!can.length}>
          {p.tables.map((t) => (
            <Check key={t.t} label={t.what} sub={`${num(t.rows)} 筆`} why={t.no ? `只備份，不能從這裡放回去：${t.no}` : undefined} value={only.includes(t.t)} onChange={(v) => setOnly(v ? [...only, t.t] : only.filter((x) => x !== t.t))} />
          ))}
        </Fold>
      ) : null}
    </BottomSheet>
  );
}
function Result({ sum, ready, what }: { sum: DiffSum; ready: boolean; what: (t: string) => string }) {
  const { c, sp } = useTheme();
  if (sum.error) return <ErrorLine message={sum.error} />;
  if (!ready)
    return (
      <Card gap={10}>
        <Text>正在和現在的資料比…</Text>
        <ProgressBar value={sum.files ? sum.done / sum.files : 0} label="比對進度" />
        <Text variant="caption" tone="muted">
          比過 {num(sum.n)} 筆
        </Text>
      </Card>
    );
  if (!sum.missing && !sum.changed)
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), backgroundColor: c.successSoft, borderRadius: 18, padding: sp(14) }}>
        <Icon name="ph-check-circle-fill" size={28} color={c.success} />
        <Text style={{ flex: 1 }}>{num(sum.n)} 筆都還在，和那時候一模一樣，不用放回去。</Text>
      </View>
    );
  return (
    <>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <Tile n={sum.missing} label="現在不見了" />
        <Tile n={sum.changed} label="後來改過" />
      </View>
      <Text variant="caption" tone="muted">
        一共比了 {num(sum.n)} 筆。那天以後才新增的不算在裡面，也不會動到。
      </Text>
      <Fold title="差在哪裡" sub={sum.examples.length < sum.missing + sum.changed ? `先列 ${sum.examples.length} 筆` : undefined} count={sum.examples.length} defaultOpen={sum.examples.length <= 8}>
        {sum.examples.map((x) => (
          <View key={`${x.t}${x.k}`} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(6), borderBottomWidth: 1, borderBottomColor: c.border }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text lines={1}>{x.title || x.k}</Text>
              <Text variant="caption" tone="muted" lines={1}>
                {what(x.t)}
              </Text>
            </View>
            <Text variant="caption" tone={x.missing ? "danger" : "warning"}>
              {x.missing ? "不見了" : "改過"}
            </Text>
          </View>
        ))}
      </Fold>
    </>
  );
}
function Tile({ n, label }: { n: number; label: string }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: c.surfaceMuted, borderRadius: 18, padding: sp(14), gap: 2 }}>
      <Text variant="title">{num(n)}</Text>
      <Text variant="callout" tone="muted">
        {label}
      </Text>
    </View>
  );
}
function Back({ path, name, part, only, sum }: { path: string; name: string; part: BackupPart; only: string[]; sum: DiffSum }) {
  const [busy, setBusy] = useState<RestoreMode | "">("");
  const close = useSheetDismiss();
  const put = async (mode: RestoreMode) => {
    const back = sum.missing ? `不見的 ${num(sum.missing)} 筆補回來` : "";
    const say = mode === "all" ? `${[back, `改過的 ${num(sum.changed)} 筆換回那一天的樣子（${name}）`].filter(Boolean).join("，")}。` : `${back}${sum.changed ? "，改過的不動" : ""}。`;
    if (!(await confirmDanger(`把「${part.label}」放回去`, `${say}放回去以前，會先把現在的樣子存一份，弄錯了可以再換回來。`, "放回去"))) return;
    setBusy(mode);
    try {
      await api("POST", `${path}/restore`, { part: part.key, only, mode, ok: "ok" });
      void refresh(BACKUPS);
      flashText("開始放回去了，做到哪裡看這一頁");
      close(() => go(BACKUPS));
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy("");
    }
  };
  return (
    <>
      {sum.missing ? <Button fullWidth icon="ph-arrow-counter-clockwise-bold" loading={busy === "missing"} disabled={!!busy} label={`把不見的 ${num(sum.missing)} 筆補回來`} onPress={() => void put("missing")} /> : null}
      {sum.changed ? <Button fullWidth variant="secondary" loading={busy === "all"} disabled={!!busy} label={sum.missing ? "改過的也一起換回那一天" : `改過的 ${num(sum.changed)} 筆換回那一天`} onPress={() => void put("all")} /> : null}
    </>
  );
}

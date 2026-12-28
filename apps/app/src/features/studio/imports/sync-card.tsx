/** 一份設好的匯入：放在哪張卡、多久檢查一次、上次的結果；現在檢查、改設定、拿掉都在這裡。課程設定和管理中心共用。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, confirmDanger, flashText, Icon, type IconName, SheetRow, Text, undoBar, useSheetDismiss } from "@kit/ui";
import { SYNC_KINDS, type SyncBatch, type SyncDone, type SyncOutDone, type SyncRow, syncEvery, typeLabel } from "@shared/imports.ts";
import { agoText, twStamp } from "@shared/time.ts";
import { SyncSheet } from "./sync-sheet.tsx";

type Props = {
  x: SyncRow;
  /** 內容有變（加了、刪了教材）：編輯中的那張卡要重抓。 */
  onChanged?: () => void;
  /** 管理中心的清單：要寫出是放進哪張卡。 */
  showCourse?: boolean;
  onStep?: (by: -1 | 1) => void;
};
export function SyncCard({ x, onChanged, showCourse, onStep }: Props) {
  const { c, sz, sp, tint } = useTheme();
  const [menu, setMenu] = useState(false);
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const kind = SYNC_KINDS[x.kind];
  const name = x.label || kind.label;
  const { last } = x;
  const done = () => {
    void refresh("/imports");
    onChanged?.();
  };
  const run = async (back = false) => {
    setBusy(true);
    try {
      const r = await api<SyncDone>("POST", `/imports/syncs/${x.id}/run`, { back });
      if (r.undo) undoBar({ ...r.undo, label: `加了 ${r.added} ${kind.unit}` }, done);
      else flashText(r.added ? `加了 ${r.added} ${kind.unit}` : "檢查過了，沒有新的", r.added ? "good" : "plain");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
    done();
  };
  const facts = [x.block ? `「${x.block.title}」` : "", x.rule.monthly ? "每個月開一門課" : "", x.kind !== "list" && x.rule.types.length ? `只加 ${x.rule.types.map(typeLabel).join("、")}` : "", x.rule.only.length ? `只加有「${x.rule.only.join("、")}」的` : ""].filter(Boolean).join("・");
  return (
    <Card gap={10}>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ width: sz(44), height: sz(44), borderRadius: 13, backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
          <Icon name={kind.icon as IconName} size={24} color={tint(x.kind === "list" ? "teal" : "blue")} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text bold lines={2}>
            {name}
          </Text>
          {showCourse ? <Text variant="callout">{x.course ? `放進《${x.course.title}》` : "原本放的那張卡已經不在了"}</Text> : null}
          {facts ? (
            <Text variant="caption" tone="muted">
              {facts}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={{ gap: 2 }}>
        <Text variant="callout" tone={last && !last.ok ? "danger" : "default"} bold={!!last && !last.ok}>
          {!last ? "還沒檢查過" : last.ok ? `${agoText(last.at)}檢查過，${last.added ? `加了 ${last.added} ${kind.unit}` : "沒有新的"}` : `${agoText(last.at)}讀不到：${last.note}`}
        </Text>
        <Text variant="caption" tone="muted" lines={3}>
          {[syncEvery(x.every, x.weekday), last?.ok ? last.note : ""].filter(Boolean).join("。")}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth size="small" variant="secondary" label="現在檢查" loading={busy} disabled={!x.course} onPress={() => void run()} />
        </View>
        <View style={{ flex: 1 }}>
          <Button fullWidth size="small" variant="secondary" label="改設定" disabled={!x.course} onPress={() => setEdit(true)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button fullWidth size="small" variant="ghost" label="更多" onPress={() => setMenu(true)} />
        </View>
      </View>
      {x.batches.length && x.course ? <Batches x={x} onDone={done} /> : null}
      {menu ? (
        <BottomSheet title={name} closeLabel="關閉" onClose={() => setMenu(false)}>
          <More x={x} open={showCourse} onStep={onStep} onBack={() => void run(true)} onDone={done} />
        </BottomSheet>
      ) : null}
      {edit ? <SyncSheet x={x} onClose={() => setEdit(false)} onDone={done} /> : null}
    </Card>
  );
}
/** 每一次加了什麼：加錯了，隨時可以把那一次的整批拿掉（杜杜龍 2026-12-28）。先列最近一次，其他的按了再看。 */
function Batches({ x, onDone }: { x: SyncRow; onDone: () => void }) {
  const { c, sp } = useTheme();
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState("");
  const { unit } = SYNC_KINDS[x.kind];
  const out = async (b: SyncBatch) => {
    setBusy(b.at);
    try {
      const r = await api<SyncOutDone>("POST", `/imports/syncs/${x.id}/out`, { at: b.at });
      if (r.undo) undoBar({ ...r.undo, label: `已拿掉 ${r.n} ${unit}` }, onDone);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy("");
    onDone();
  };
  return (
    <View style={{ borderTopWidth: 1, borderColor: c.border, paddingTop: sp(8), gap: sp(6) }}>
      {(all ? x.batches : x.batches.slice(0, 1)).map((b) => (
        <View key={b.at} style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="callout" bold>
              {twStamp(b.at).slice(5).replace("-", "/")} 加的 {b.n} {unit}
            </Text>
            <Text variant="caption" tone="muted" lines={1}>
              {b.first}
              {b.n > 1 ? "…" : ""}
            </Text>
          </View>
          <Button size="small" variant="secondary" label="把這次加的拿掉" loading={busy === b.at} disabled={!!busy} onPress={() => void out(b)} />
        </View>
      ))}
      {x.batches.length > 1 ? <Button size="small" variant="ghost" label={all ? "收起" : `看之前的 ${x.batches.length - 1} 次`} onPress={() => setAll(!all)} /> : null}
    </View>
  );
}
function More({ x, open, onStep, onBack, onDone }: { x: SyncRow; open?: boolean; onStep?: (by: -1 | 1) => void; onBack: () => void; onDone: () => void }) {
  const close = useSheetDismiss();
  const { unit } = SYNC_KINDS[x.kind];
  const drop = async (lessons: boolean) => {
    if (lessons && !(await confirmDanger("連加進來的教材一起刪掉？", `從這一份加進來的教材會全部從《${x.course?.title ?? ""}》刪掉；五秒內可以復原，之後要到「舊版本」恢復。`, "全部刪掉"))) return;
    try {
      const r = await api<{ undo: { id: string; label: string } }>("DELETE", `/imports/syncs/${x.id}${lessons ? "?lessons=1" : ""}`);
      close(() => undoBar(r.undo, onDone));
      onDone();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  return (
    <View>
      {x.course && open ? <SheetRow icon="ph-arrow-square-out-bold" title={`打開《${x.course.title}》`} chevron onPress={() => close(() => go(x.course!.path))} /> : null}
      <SheetRow icon="ph-globe-bold" title={`看原本的${SYNC_KINDS[x.kind].label}`} subtitle={x.url} href={x.url} chevron />
      {x.gone ? <SheetRow icon="ph-arrow-counter-clockwise-bold" title={`把刪掉過的 ${x.gone} ${unit}加回來`} subtitle="平常刪掉的不會再加；按了才會" onPress={() => close(onBack)} /> : null}
      {onStep ? <SheetRow icon="ph-arrow-up-bold" title="往上移" onPress={() => onStep(-1)} /> : null}
      {onStep ? <SheetRow icon="ph-arrow-down-bold" title="往下移" onPress={() => onStep(1)} /> : null}
      <SheetRow icon="ph-link-break-bold" title="不要再自動加了" subtitle="拿掉這一份設定，已經加進來的教材都留著" onPress={() => void drop(false)} />
      {x.course ? <SheetRow icon="ph-trash-bold" danger title="連加進來的教材一起刪掉" onPress={() => void drop(true)} /> : null}
    </View>
  );
}

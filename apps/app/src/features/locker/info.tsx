/** 檔案頁的「資訊」：誰看得到、位置、標籤（主人可以改），下面是系統讀出來的；讀不到的不寫。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { openOutside } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, copyText, EditSheet, Field, flashText, Icon, Press, Text, undoBar, type UndoInfo } from "@kit/ui";
import { levelText, type LockerFacts, type LockerFilePage } from "@shared/locker.ts";
import { pagePath } from "./acts.ts";
import { lockerPath } from "./core.ts";
import { factRows, placeText } from "./facts.ts";
import { useReplace } from "./replace.tsx";

type Props = { d: LockerFilePage; onLevel: () => void; onMove: () => void };
export default function Info({ d, onLevel, onMove }: Props) {
  const { sp } = useTheme();
  const { file: f, edit } = d;
  const { data } = useApi<LockerFacts>(`${pagePath(f.id)}/facts`, { fresh: 600 });
  const [tags, setTags] = useState(false);
  const change = useReplace(f);
  const [busy, setBusy] = useState(false);
  const again = async () => {
    setBusy(true);
    try {
      await api("POST", `${pagePath(f.id)}/grab`);
      await refresh(pagePath(f.id));
      flashText("開始重新下載，好了這一頁會自己更新", "good");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  const source = data?.origin?.url ?? f.link;
  return (
    <View style={{ gap: sp(14) }}>
      <View>
        {edit ? <Row label="誰看得到" value={levelText(f.level).title} onPress={onLevel} /> : null}
        <Row label="位置" value={placeText(d)} onPress={edit ? onMove : undefined} />
        {edit || d.tags.length ? <Row label="標籤" value={d.tags.join("、") || "還沒有標籤"} onPress={edit ? () => setTags(true) : undefined} /> : null}
        {factRows(d, data).map(([label, value]) => (
          <Row key={label} label={label} value={value} />
        ))}
        {source ? <Row label={data?.origin ? "原始連結" : "網址"} value={source} onPress={() => openOutside(source)} onHold={() => void copyText(source, "已複製網址")} /> : null}
      </View>
      {edit ? (
        <View style={{ gap: sp(10) }}>
          {d.regrab ? <Button variant="secondary" icon="refresh" label="重新下載成影片" loading={busy} onPress={() => void again()} /> : null}
          <Button variant="secondary" icon="swap-horizontal" label={change.label} sub="分享出去的網址、留言和讚都不變" onPress={change.start} />
        </View>
      ) : null}
      <Button variant="ghost" icon="folder-open-outline" label={d.mine ? "打開我的雲端檔案" : `打開${d.who.name}的頻道`} href={d.mine ? "/me/space" : lockerPath(d.who)} />
      {change.node}
      {tags ? <TagsSheet d={d} onClose={() => setTags(false)} /> : null}
    </View>
  );
}
function Row({ label, value, onPress, onHold }: { label: string; value: string; onPress?: () => void; onHold?: () => void }) {
  const { c, sp, sz } = useTheme();
  const inside = (
    <>
      <Text tone="muted" style={{ width: sz(84) }}>
        {label}
      </Text>
      <Text selectable={!onPress} tone={onPress ? "accent" : "default"} lines={onPress ? 3 : undefined} style={{ flex: 1 }}>
        {value}
      </Text>
      {onPress ? <Icon name="chevron-forward" size={18} color={c.textMuted} /> : null}
    </>
  );
  const look = { flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: 46, paddingVertical: sp(8), borderBottomWidth: 1, borderColor: c.border } as const;
  return onPress ? (
    <Press squeeze="row" label={`${label}：${value}`} onPress={onPress} onLongPress={onHold} style={look}>
      {inside}
    </Press>
  ) : (
    <View style={look}>{inside}</View>
  );
}
function TagsSheet({ d, onClose }: { d: LockerFilePage; onClose: () => void }) {
  const first = d.tags.join("、");
  const [text, setText] = useState(first);
  const save = async () => {
    try {
      const { undo } = await api<{ undo?: UndoInfo | null }>("PUT", pagePath(d.file.id), { tags: text.split(/[、,，#＃\n]+/).map((t) => t.trim()).filter(Boolean) });
      void refresh(pagePath(d.file.id));
      if (undo) undoBar(undo, () => refresh(pagePath(d.file.id)));
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  return (
    <EditSheet title="標籤" subtitle="標籤找得到、也會寫在檔案資訊裡" dirty={text !== first} onSave={save} onClose={onClose}>
      <Field label="標籤" value={text} onChange={setText} placeholder="例如：產品、食譜、活動" hint="一個以上用「、」分開" autoFocus clearable />
    </EditSheet>
  );
}

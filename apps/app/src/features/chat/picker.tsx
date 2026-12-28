/** 選聊天的對象：上面分類和搜尋、中間頭像（可以選好幾位）、下面打一句話一起送。分享、傳名片都用它。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi, useMore, withQuery } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { BottomSheet, Button, EmptyState, ErrorView, Field, flashText, Icon, List, LoadingRow, Press, SkeletonRows, Text } from "@kit/ui";
import { type ChatPeer, type ChatRow, type ChatSearch, type ChatTab } from "@shared/chat.ts";
import { peerTitle } from "./core.ts";
import { Face } from "./face.tsx";
import { useLate } from "./late.ts";
import { Tabs } from "./tabs.tsx";

export type PickerProps = {
  title: string;
  /** 按鈕上的字：「分享」→「分享（3）」。 */
  button: string;
  /** 最多選幾位。 */
  most: number;
  /** 下面有沒有「打一句話一起送」。 */
  note?: string;
  onDone: (people: ChatPeer[], note: string) => Promise<boolean>;
  onClose: () => void;
};
export function Picker({ title, button, most, note, onDone, onClose }: PickerProps) {
  const { c, sp } = useTheme();
  const { width } = useLayout();
  const [tab, setTab] = useState<ChatTab>("all");
  const [q, setQ] = useState("");
  const [say, setSay] = useState("");
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<ReadonlyMap<string, ChatPeer>>(new Map());
  const key = useLate(q.trim());
  const list = useMore<ChatRow>(key ? null : withQuery("/chat", { tab: tab === "all" ? undefined : tab }));
  const found = useApi<ChatSearch>(key ? withQuery("/chat/search", { q: key }) : null, { keep: true });
  const people = (key ? (found.data?.people ?? []) : [...((list.first as { pins?: ChatRow[] } | undefined)?.pins ?? []), ...list.items]).map((r) => r.peer).filter((p) => !p.id.startsWith("@") && !p.gone);
  const all = people.length > 0 && people.every((p) => picked.has(p.id));
  const toggle = (some: ChatPeer[], on: boolean) => {
    const next = new Map(picked);
    for (const p of some) if (on) next.set(p.id, p);
    else next.delete(p.id);
    if (next.size > most) return flashText(`最多選 ${most} 位`, "bad");
    setPicked(next);
  };
  const go = async () => {
    setBusy(true);
    if (!(await onDone([...picked.values()], say.trim()).catch(() => false))) setBusy(false);
  };
  const wait = key ? found.loading : list.loading;
  const fail = key ? found.fail : list.fail;
  const cols = Math.max(4, Math.floor(Math.min(width, 640) / 100));
  return (
    <BottomSheet
      title={picked.size ? `${title}・已選 ${picked.size} 位` : title}
      onClose={onClose}
      tall
      footer={
        <View style={{ gap: sp(8) }}>
          {note ? <Field placeholder={note} value={say} onChange={setSay} multiline rows={1} max={2000} /> : null}
          <Button label={picked.size ? `${button}（${picked.size}）` : button} disabled={!picked.size} loading={busy} fullWidth onPress={() => void go()} />
        </View>
      }
      closeLabel={false}
    >
      <View style={{ gap: sp(10) }}>
        <Field kind="search" icon="search" placeholder="搜尋名字或會員編號" value={q} onChange={setQ} />
        {key ? null : <Tabs value={tab} onChange={setTab} noAi />}
        {most > 1 && people.length > 1 ? (
          <Press label="勾選全部" role="checkbox" onPress={() => toggle(people, !all)} squeeze="row" style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: 48 }}>
            <Mark on={all} />
            <Text>{`勾選全部（${people.length}${!key && list.more ? "＋" : ""}）`}</Text>
          </Press>
        ) : null}
        {wait ? (
          <SkeletonRows count={4} />
        ) : fail && !people.length ? (
          <ErrorView compact fail={fail} onRetry={() => void (key ? found.reload() : list.reload())} />
        ) : (
          <List
            items={people}
            keyOf={(p) => p.id}
            columns={cols}
            rowHeight={108}
            gap={sp(4)}
            more={key ? null : list.more}
            empty={<EmptyState compact icon="people-outline" title={key ? `找不到「${key}」` : "這一類還沒有人"} />}
            footer={!key && list.loadingMore ? <LoadingRow /> : null}
            render={(p) => <Head peer={p} on={picked.has(p.id)} onPress={() => (most === 1 ? setPicked(new Map([[p.id, p]])) : toggle([p], !picked.has(p.id)))} />}
          />
        )}
        <View style={{ height: 1, backgroundColor: c.surface }} />
      </View>
    </BottomSheet>
  );
}
function Head({ peer, on, onPress }: { peer: ChatPeer; on: boolean; onPress: () => void }) {
  const { sp } = useTheme();
  return (
    <Press label={peerTitle(peer)} role="checkbox" aria-checked={on} onPress={onPress} style={{ alignItems: "center", gap: 4, paddingVertical: sp(6) }}>
      <View>
        <Face peer={{ ...peer, badge: null }} size={58} />
        <View style={{ position: "absolute", right: -4, bottom: -2 }}>
          <Mark on={on} />
        </View>
      </View>
      <Text variant="caption" center lines={2} style={{ maxWidth: "96%" }}>
        {peerTitle(peer)}
      </Text>
    </Press>
  );
}
function Mark({ on }: { on: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : c.surface, alignItems: "center", justifyContent: "center" }}>
      {on ? <Icon fixed name="checkmark" size={18} color={c.textOnAccent} /> : null}
    </View>
  );
}

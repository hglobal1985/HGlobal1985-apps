/** 聊天首頁的搜尋：找人、找說過的話；在總部信箱裡可以找全部會員、在中心信箱裡可以找中心的會員。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, EmptyState, ErrorView, Field, GoneTag, Pill, Press, Section, SkeletonRows, Text, useSheetDismiss } from "@kit/ui";
import type { ChatSearch } from "@shared/chat.ts";
import { listTime, peerTitle, pieces, type Sec } from "./core.ts";
import { Face } from "./face.tsx";
import { useLate } from "./late.ts";

export default function Search({ sec, onClose }: { sec: Sec; onClose: () => void }) {
  return (
    <BottomSheet title={sec === "sec" ? "搜尋總部信箱" : sec ? "搜尋中心信箱" : "搜尋聊天"} onClose={onClose} tall>
      <Body sec={sec} />
    </BottomSheet>
  );
}
function Body({ sec }: { sec: Sec }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [text, setText] = useState("");
  const q = useLate(text.trim());
  const as = sec || undefined;
  const { data, fail, loading, reload } = useApi<ChatSearch>(q ? withQuery("/chat/search", { q, as, msgs: 1 }) : null, { keep: true });
  const to = (path: string) => close(() => go(path));
  const none = data && !data.people.length && !data.msgs.length && !data.members?.length;
  return (
    <View style={{ gap: sp(14) }}>
      <Field kind="search" icon="search" placeholder={sec ? "會員名字、編號，或說過的話" : "名字、會員編號，或說過的話"} value={text} onChange={setText} autoFocus />
      {!q ? null : !data && fail ? <ErrorView compact fail={fail} onRetry={() => void reload()} /> : loading || !data ? <SkeletonRows count={4} /> : none ? <EmptyState compact icon="search" title={`找不到「${q}」`} /> : null}
      {q && data?.people.length ? (
        <Section title="聊天對象">
          {data.people.map((r) => (
            <Item key={r.peer.id} peer={r.peer} hidden={r.hidden} q={q} sub={r.text || r.peer.rankName || ""} onPress={() => to(`/chat/${r.id ?? r.peer.id}${sec ? `?as=${sec}` : ""}`)} />
          ))}
        </Section>
      ) : null}
      {q && data?.msgs.length ? (
        <Section title="說過的話">
          {data.msgs.map((m) => (
            <Item key={`${m.id}-${m.seq}`} peer={m.peer} hidden={m.hidden} q={q} sub={m.text} at={listTime(m.at)} mark onPress={() => to(withQuery(`/chat/${m.id}`, { find: q, at: m.seq, as }))} />
          ))}
        </Section>
      ) : null}
      {q && data?.members?.length ? (
        <Section title={sec === "sec" ? "全部會員" : "中心的會員"}>
          {data.members.map((p) => (
            <Item key={p.id} peer={p} q={q} sub={p.code ?? ""} onPress={() => to(`/chat/${p.id}?as=${sec}`)} />
          ))}
        </Section>
      ) : null}
    </View>
  );
}
function Item({ peer, hidden, q, sub, at, mark, onPress }: { peer: Parameters<typeof Face>[0]["peer"] & { center: Parameters<typeof peerTitle>[0]["center"]; gone?: true }; hidden?: true; q: string; sub: string; at?: string; mark?: boolean; onPress: () => void }) {
  const { c, sp, sz } = useTheme();
  const hits = (t: string) =>
    pieces(t, q).map((p, i) => (
      <Text key={i} style={p.hit === undefined ? undefined : { color: c.accentText, fontWeight: "700" }}>
        {p.text}
      </Text>
    ));
  return (
    <Press label={`${peer.name}，${sub}`} onPress={onPress} squeeze="row" style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(64), paddingVertical: 6 }}>
      <Face peer={peer} size={44} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text bold lines={1} style={{ flexShrink: 1 }}>
            {mark ? peerTitle(peer) : hits(peerTitle(peer))}
          </Text>
          {peer.gone ? <GoneTag /> : null}
          {hidden ? <Pill label="已隱藏" /> : null}
        </View>
        <Text variant="callout" tone="muted" lines={mark ? 2 : 1}>
          {mark ? hits(sub) : sub}
        </Text>
      </View>
      {at ? (
        <Text variant="caption" tone="muted">
          {at}
        </Text>
      ) : null}
    </Press>
  );
}

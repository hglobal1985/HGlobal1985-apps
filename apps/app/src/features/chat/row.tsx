/** 聊天清單上的一列：頭像、名字、最後一則、時間、還沒讀幾則。長按可以釘選、分類。 */
import { memo } from "react";
import { View } from "react-native";
import { useLayout, useTheme } from "@kit/theme";
import { CountPill, Press, Text } from "@kit/ui";
import type { ChatRow } from "@shared/chat.ts";
import { isHq, listTime, peerTitle } from "./core.ts";
import { Face } from "./face.tsx";

export const ROW = 75;
export function RowFrame({ face, name, tag, text, at, unread, href, onPress, onLong, last }: { face: React.ReactNode; name: string; /** 名字旁邊的小標籤（官方）。 */ tag?: string; text: string; at: string; unread: number; href?: string; onPress?: () => void; onLong?: () => void; last?: boolean }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press
      label={`${name}，${text}${unread ? `，${unread} 則還沒讀` : ""}`}
      href={href}
      onPress={onPress}
      onLongPress={onLong}
      delayLongPress={400}
      squeeze="row"
      {...({ onContextMenu: (e: { preventDefault: () => void }) => (onLong ? (e.preventDefault(), onLong()) : undefined), style: undefined } as object)}
      style={[{ minHeight: sz(ROW), flexDirection: "row", alignItems: "center", gap: sp(12), paddingHorizontal: sp(14), borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }, { userSelect: "none", WebkitTouchCallout: "none" } as object]}
    >
      {face}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text variant="headline" lines={1} style={{ flexShrink: 1 }}>
            {name}
          </Text>
          {tag ? (
            <View style={{ borderRadius: 4, paddingHorizontal: 5, backgroundColor: c.accentSoft }}>
              <Text variant="tiny" bold style={{ color: c.accentText }}>
                {tag}
              </Text>
            </View>
          ) : null}
        </View>
        <Text variant="callout" tone="muted" lines={1}>
          {text}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end", gap: 4, minWidth: sp(40) }}>
        <Text variant="caption" tone="muted">
          {at}
        </Text>
        <View style={{ minHeight: 22, justifyContent: "center" }}>{unread ? <CountPill tone="danger" count={unread} /> : null}</View>
      </View>
    </Press>
  );
}
export const ConvRow = memo(function ConvRow({ row, sec, onLong, last }: { row: ChatRow; sec?: boolean; onLong?: (r: ChatRow) => void; last?: boolean }) {
  const { peer } = row;
  const { desk } = useLayout();
  const hq = isHq(peer);
  const text = row.text || (hq ? "有任何問題，都可以在這裡問秘書" : (peer.rankName ?? "點一下開始聊天"));
  return (
    <RowFrame
      face={<Face peer={peer} bell={hq ? undefined : row.bell} pinned={row.pinned} />}
      name={peerTitle(peer)}
      tag={hq ? "官方" : undefined}
      text={text}
      at={row.text ? listTime(row.at) : ""}
      unread={row.unread}
      href={`/chat/${row.id ?? peer.id}${sec ? "?as=sec" : ""}`}
      onLong={onLong && !hq ? () => onLong(row) : undefined}
      last={last || desk ? last : false}
    />
  );
});

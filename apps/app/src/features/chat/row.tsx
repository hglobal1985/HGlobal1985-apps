/** 聊天清單上的一列：頭像、名字、最後一則、時間、還沒讀幾則。左右滑、長按、「⋯」可以釘選、分類、隱藏（tools.tsx）。 */
import { memo } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { CountPill, GoneTag, Press, SlideRow, Text } from "@kit/ui";
import { CHAT_OWN_TABS, type ChatRow } from "@shared/chat.ts";
import { isHq, listTime, peerTitle, type Sec } from "./core.ts";
import { Face } from "./face.tsx";
import Tools from "./tools.tsx";

/** 釘選、好友、中心、上線、下線、隱藏。 */
const TOOLS = CHAT_OWN_TABS.length + 2;
export const ROW = 75;
export function RowFrame({ face, name, tag, gone, text, at, unread, seen, href, onPress, onLong, last }: { face: React.ReactNode; name: string; /** 名字旁邊的小標籤（官方）。 */ tag?: string; /** 已經刪除帳號。 */ gone?: boolean; text: string; at: string; unread: number; /** 對方看過了沒（只有總部、中心的信箱才標）。 */ seen?: boolean; href?: string; onPress?: () => void; onLong?: () => void; last?: boolean }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press
      label={`${name}${gone ? "（已刪除）" : ""}，${text}${unread ? `，${unread} 則還沒讀` : seen === undefined ? "" : `，對方${seen ? "已讀" : "未讀"}`}`}
      href={href}
      onPress={onPress}
      onLongPress={onLong}
      delayLongPress={400}
      squeeze="row"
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
          {gone ? <GoneTag /> : null}
          <Text variant="caption" tone="muted" style={{ marginLeft: "auto", flexShrink: 0 }}>
            {at}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 22 }}>
          <Text variant="callout" tone="muted" lines={1} style={{ flex: 1 }}>
            {text}
          </Text>
          {unread ? (
            <CountPill tone="danger" count={unread} />
          ) : seen === undefined ? null : (
            <Text variant="caption" bold={!seen} tone={seen ? "muted" : "accent"} style={{ flexShrink: 0 }}>
              {seen ? "已讀" : "未讀"}
            </Text>
          )}
        </View>
      </View>
    </Press>
  );
}
export const ConvRow = memo(function ConvRow({ row, sec, tools, last }: { row: ChatRow; sec?: Sec; /** 可以滑出工具列（總部那一列沒有）。 */ tools?: boolean; last?: boolean }) {
  const { sz, sp } = useTheme();
  const { peer } = row;
  const hq = isHq(peer);
  const text = row.text || (hq ? "有任何問題，都可以在這裡問秘書" : (peer.rankName ?? "點一下開始聊天"));
  const frame = (open?: () => void) => (
    <RowFrame
      face={<Face peer={peer} bell={hq || peer.gone ? undefined : row.bell} pinned={row.pinned} />}
      name={peerTitle(peer)}
      tag={hq ? "官方" : undefined}
      gone={peer.gone}
      text={text}
      at={row.text ? listTime(row.at) : ""}
      unread={row.unread}
      seen={sec ? row.seen : undefined}
      href={`/chat/${row.id ?? peer.id}${sec ? `?as=${sec}` : ""}`}
      onLong={open}
      last={last}
    />
  );
  return tools && !hq ? (
    <SlideRow name={peer.name} count={TOOLS} keep={sp(14) + sz(52) + sp(6)} tools={(close) => <Tools row={row} close={close} />}>
      {frame}
    </SlideRow>
  ) : (
    frame()
  );
});
